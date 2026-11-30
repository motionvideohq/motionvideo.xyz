import { z } from "zod";

import {
  brandDomain,
  extractBrand,
  isBlockedHostname,
  isPrivateIp,
  parseCss,
  parseHtml,
  pickStylesheets,
  resolveUrl,
  siteOf,
} from "@/lib/brand-extract";
import type { BrandExtraction } from "@/lib/brand-extract";
import type { BrandError } from "@/lib/brands";

// Server-only: fetches a homepage and its stylesheets for brand-extract.ts.
// Every request is checked before it is sent (http(s), default ports, a
// public hostname that resolves only to public addresses), redirects are
// followed by hand so each hop is checked too, and bodies are read up to a
// cap. Fetched content is only ever parsed as text.

const MAX_REDIRECTS = 3;
const HTML_MAX_BYTES = 1_500_000;
const CSS_MAX_BYTES = 500_000;
const HTML_TIMEOUT_MS = 8000;
const CSS_TIMEOUT_MS = 6000;
const DNS_TIMEOUT_MS = 3000;
const MAX_STYLESHEETS = 3;
const USER_AGENT =
  "Mozilla/5.0 (compatible; MotionVideoBrandScan/1.0; +https://motionvideo.xyz/kit/brand)";

/** A scan failure the page explains. */
export class BrandScanError extends Error {
  readonly code: BrandError;

  constructor(code: BrandError) {
    super(code);
    this.name = "BrandScanError";
    this.code = code;
  }
}

// A: 1, AAAA: 28.
const dnsResponse = z.object({
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/** The A or AAAA records for a hostname; null when the lookup failed. */
const lookup = async (hostname: string, type: "A" | "AAAA") => {
  try {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
      {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(DNS_TIMEOUT_MS),
      }
    );
    if (!response.ok) {
      return null;
    }
    const body = dnsResponse.safeParse(await response.json());
    return body.success
      ? (body.data.Answer ?? [])
          .filter((answer) => answer.type === 1 || answer.type === 28)
          .map((answer) => answer.data)
      : null;
  } catch {
    return null;
  }
};

/**
 * Throws unless the hostname resolves, and only to public addresses. Uses
 * DNS over HTTPS: Workers have no resolver API. Workers can't reach private
 * networks in production anyway; this also covers local dev.
 */
const assertPublicHost = async (hostname: string, checked: Set<string>) => {
  if (checked.has(hostname)) {
    return;
  }
  if (isBlockedHostname(hostname)) {
    throw new BrandScanError("blocked");
  }
  // Anything isPrivateIp accepts is a public IP literal: nothing to resolve.
  if (isPrivateIp(hostname)) {
    const lookups = await Promise.all([
      lookup(hostname, "A"),
      lookup(hostname, "AAAA"),
    ]);
    if (lookups.every((addresses) => addresses === null)) {
      throw new BrandScanError("unreachable");
    }
    const addresses = lookups.flatMap((found) => found ?? []);
    if (addresses.length === 0) {
      throw new BrandScanError("not-found");
    }
    if (addresses.some((address) => isPrivateIp(address))) {
      throw new BrandScanError("blocked");
    }
  }
  checked.add(hostname);
};

const assertFetchable = (url: URL) => {
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    (url.port !== "" && url.port !== "80" && url.port !== "443")
  ) {
    throw new BrandScanError("blocked");
  }
};

/** Reads the rest of a stream as text, up to `bytesLeft` bytes. */
const readCapped = async (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  bytesLeft: number,
  text = ""
): Promise<string> => {
  if (bytesLeft <= 0) {
    // The start of a page or sheet is what matters; drop the rest.
    await reader.cancel();
    return text + decoder.decode();
  }
  const { done, value } = await reader.read();
  if (done) {
    return text + decoder.decode();
  }
  const chunk = value.subarray(0, bytesLeft);
  return readCapped(
    reader,
    decoder,
    bytesLeft - chunk.byteLength,
    text + decoder.decode(chunk, { stream: true })
  );
};

interface FetchOptions {
  accept: string;
  maxBytes: number;
  types: RegExp;
  signal: AbortSignal;
  checked: Set<string>;
}

/** GET with checked redirects; the final URL and the capped body text. */
const fetchText = async (
  url: URL,
  options: FetchOptions,
  redirects = 0
): Promise<{ url: URL; text: string }> => {
  assertFetchable(url);
  await assertPublicHost(url.hostname, options.checked);
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "manual",
      headers: { accept: options.accept, "user-agent": USER_AGENT },
      signal: options.signal,
    });
  } catch (error) {
    throw new BrandScanError(
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : "unreachable"
    );
  }
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && location) {
    await response.body?.cancel();
    if (redirects >= MAX_REDIRECTS || !URL.canParse(location, url)) {
      throw new BrandScanError("unreachable");
    }
    return fetchText(new URL(location, url), options, redirects + 1);
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new BrandScanError("unreachable");
  }
  if (!options.types.test(response.headers.get("content-type") ?? "")) {
    await response.body.cancel();
    throw new BrandScanError("not-html");
  }
  try {
    const text = await readCapped(
      response.body.getReader(),
      new TextDecoder(),
      options.maxBytes
    );
    return { url, text };
  } catch {
    throw new BrandScanError("timeout");
  }
};

/** One stylesheet's text, or null: a missing sheet means fewer colours. */
const fetchStylesheet = async (href: string, checked: Set<string>) => {
  try {
    return await fetchText(new URL(href), {
      accept: "text/css,*/*;q=0.1",
      maxBytes: CSS_MAX_BYTES,
      types: /text\/css|text\/plain|^$/iu,
      signal: AbortSignal.timeout(CSS_TIMEOUT_MS),
      checked,
    });
  } catch {
    return null;
  }
};

/**
 * Linked stylesheets, then the same-site sheets they `@import`, up to three
 * in all. Each wave is fetched in parallel.
 */
const fetchStylesheets = async (
  queue: string[],
  site: string,
  checked: Set<string>,
  fetched: { url: string; text: string }[] = []
): Promise<{ url: string; text: string }[]> => {
  const wave = queue.slice(0, MAX_STYLESHEETS - fetched.length);
  if (wave.length === 0) {
    return fetched;
  }
  const results = await Promise.all(
    wave.map((href) => fetchStylesheet(href, checked))
  );
  const sheets = [
    ...fetched,
    ...results.flatMap((result) =>
      result ? [{ url: result.url.href, text: result.text }] : []
    ),
  ];
  const seen = new Set([...queue, ...sheets.map((sheet) => sheet.url)]);
  const imports = sheets.slice(fetched.length).flatMap((sheet) =>
    parseCss([sheet.text]).imports.flatMap((imported) => {
      const url = resolveUrl(imported, sheet.url);
      if (!url || seen.has(url) || siteOf(new URL(url).hostname) !== site) {
        return [];
      }
      seen.add(url);
      return [url];
    })
  );
  return fetchStylesheets(imports, site, checked, sheets);
};

/** Reads a homepage and its stylesheets into a brand extraction. */
export const scanBrand = async (start: URL): Promise<BrandExtraction> => {
  const checked = new Set<string>();
  const page = await fetchText(start, {
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    maxBytes: HTML_MAX_BYTES,
    types: /text\/html|application\/xhtml\+xml/iu,
    signal: AbortSignal.timeout(HTML_TIMEOUT_MS),
    checked,
  });
  const pageUrl = page.url.href;
  const html = parseHtml(page.text, pageUrl);
  const sheets = await fetchStylesheets(
    pickStylesheets(html, pageUrl),
    siteOf(page.url.hostname),
    checked
  );
  const extraction = extractBrand({
    pageUrl,
    html,
    css: sheets.map((sheet) => sheet.text),
    stylesheets: sheets.map((sheet) => sheet.url),
  });
  // Saved under the domain that was asked for, even if it redirected.
  return { ...extraction, domain: brandDomain(start) };
};
