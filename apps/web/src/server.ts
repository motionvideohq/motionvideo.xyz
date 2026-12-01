import type { AnyRouter } from "@tanstack/react-router";
import handler from "@tanstack/react-start/server-entry";
import { env } from "cloudflare:workers";

import { CACHE_CONTROL } from "@/constants/cache-control";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALES,
  NON_PAGE_PREFIXES,
  isLocale,
  isPagePath,
  localizedPath,
  withoutDefaultLocale,
} from "@/constants/locales";
import { PRERENDER_HEADER, ROUTES, STATIC_PAGES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { currentOffer } from "@/lib/offers";
import { UPLOAD_PATH_PREFIX } from "@/lib/uploads";
import { getRouter } from "@/router";
import { deleteExpiredAuthRows } from "@/server/cleanup";
import { oauthPreflight, withOAuthCors } from "@/server/oauth-cors";

// Durable Object classes must be exported from the Worker entry.
export { Presence } from "@/server/presence";

const PRESENCE_PATH = "/api/presence";

/** Prerendered pages, once per locale (`/about`, `/fr/about`, …). */
const STATIC_PATHS = new Set(
  LOCALES.flatMap((locale) =>
    STATIC_PAGES.map((page) => localizedPath(page, locale))
  )
);

/**
 * Locale for an unprefixed visit: an explicit choice in the cookie first, then
 * the browser's language list, then the default.
 */
const negotiateLocale = (request: Request) => {
  const cookie = request.headers
    .get("Cookie")
    ?.match(
      new RegExp(String.raw`(?:^|;\s*)${LOCALE_COOKIE}=([^;]+)`, "u")
    )?.[1];
  if (isLocale(cookie)) {
    return cookie;
  }
  const accepted = request.headers.get("Accept-Language") ?? "";
  for (const entry of accepted.split(",")) {
    const tag = entry.split(";")[0]?.trim().toLowerCase();
    const language = tag?.split("-")[0];
    if (isLocale(language)) {
      return language;
    }
  }
  return DEFAULT_LOCALE;
};

/**
 * English pages have no prefix, so a legacy `/en/about` moves permanently to
 * `/about`. An unprefixed page goes to the negotiated locale's URL when that
 * isn't English (`/about` → `/fr/about`). API, asset, and framework paths are
 * left alone.
 */
const localeRedirect = (request: Request): Response | null => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }
  const url = new URL(request.url);
  const { pathname } = url;
  if (!isPagePath(pathname)) {
    return null;
  }
  const [, segment] = pathname.split("/");
  if (segment === DEFAULT_LOCALE) {
    url.pathname = withoutDefaultLocale(pathname);
    return Response.redirect(url.toString(), 301);
  }
  if (isLocale(segment)) {
    return null;
  }
  const locale = negotiateLocale(request);
  if (locale === DEFAULT_LOCALE) {
    return null;
  }
  url.pathname = localizedPath(pathname, locale);
  // `Response.redirect` has immutable headers in Workers, so build the response
  // directly to add cache negotiation hints.
  return new Response(null, {
    headers: {
      "Cache-Control": CACHE_CONTROL.PRIVATE,
      Location: url.toString(),
      Vary: "Accept-Language, Cookie",
    },
    status: 307,
  });
};

/**
 * Short URLs kept in docs and agent configs for the two product pages, and
 * `/platform`, the landing's address before it replaced the gallery at `/`.
 * Applied before locale negotiation so `/fr/mcp` lands on the translated page
 * instead of a 404 under the old name.
 */
const PAGE_ALIASES = {
  "/mcp": ROUTES.MOTIONVIDEO_MCP,
  "/platform": ROUTES.HOME,
  "/skill": ROUTES.MOTIONVIDEO_SKILL,
} as const;

/** Permanently move an alias (and its localized form) to the canonical page. */
const aliasRedirect = (request: Request): Response | null => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }
  const url = new URL(request.url);
  const [, first, ...rest] = url.pathname.split("/");
  const locale = isLocale(first) ? first : undefined;
  const path = (locale ? `/${rest.join("/")}` : url.pathname).replace(
    /\/+$/u,
    ""
  );
  const target = Object.entries(PAGE_ALIASES).find(
    ([alias]) => alias === path
  )?.[1];
  if (!target) {
    return null;
  }
  url.pathname = locale ? localizedPath(target, locale) : target;
  return Response.redirect(url.toString(), 301);
};

/**
 * The gallery's filters, from when it was the home page. `/` now serves the
 * landing, so a shared `/?category=…` (or `/fr?sort=newest`) link keeps
 * working at `/gallery` with its query intact.
 */
const GALLERY_PARAMS = ["q", "category", "type", "model", "color", "sort"];

/** Permanently move an old gallery search on `/` to `/gallery`. */
const galleryRedirect = (request: Request): Response | null => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }
  const url = new URL(request.url);
  if (!GALLERY_PARAMS.some((param) => url.searchParams.has(param))) {
    return null;
  }
  const [, first, ...rest] = url.pathname.replace(/\/+$/u, "").split("/");
  const locale = isLocale(first) ? first : undefined;
  if (rest.length > 0 || (first && !locale)) {
    return null;
  }
  url.pathname = locale
    ? localizedPath(ROUTES.GALLERY, locale)
    : ROUTES.GALLERY;
  return Response.redirect(url.toString(), 301);
};

// Sent with every page and API response (not the presence WebSocket). Framing
// is denied (clickjacking), MIME sniffing is off, and HTTPS is pinned.
const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
} as const;

const withSecurityHeaders = (response: Response) => {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    secured.headers.set(name, value);
  }
  return secured;
};

const API_PREFIX = "/api/";

// Route matching only; built on the first API request and reused.
let apiRouter: AnyRouter | undefined;

/**
 * API routes (src/routes/api) answer only the methods they have handlers
 * for, HEAD included with GET. Otherwise TanStack Start falls through to the
 * app, which renders the HTML shell with a 200. `null` when the method is
 * handled or no API route matches (the router's 404 then). Runs after the
 * OAuth preflights (oauthPreflight), which answer OPTIONS themselves.
 */
const methodNotAllowed = (request: Request, pathname: string) => {
  if (!pathname.startsWith(API_PREFIX)) {
    return null;
  }
  apiRouter ??= getRouter();
  const [, params, matched] = apiRouter.getMatchedRoutes(pathname);
  const handlers = matched?.options.server?.handlers;
  // `**` marks a fuzzy (not found) match.
  if (!handlers || params["**"] !== undefined) {
    return null;
  }
  const methods = Object.keys(
    // A route's handlers are a method map or, in Start's `createHandlers`
    // form, a function returning one (as Start resolves them per request).
    // oxlint-disable-next-line anti-slop/no-runtime-typeof
    typeof handlers === "function"
      ? handlers({ createHandlers: <Methods>(map: Methods) => map })
      : handlers
  );
  if (methods.includes("GET") && !methods.includes("HEAD")) {
    methods.push("HEAD");
  }
  if (methods.includes("ANY") || methods.includes(request.method)) {
    return null;
  }
  return Response.json(
    { error: "method_not_allowed" },
    {
      status: 405,
      headers: {
        Allow: methods.join(", "),
        "Cache-Control": CACHE_CONTROL.PRIVATE,
      },
    }
  );
};

/**
 * While an offer runs (src/lib/offers.ts), teaser included, for every
 * visitor (parity countries too: their prices skip the sale, see
 * src/server/visitor-pricing.ts),
 * marks the page (`<html data-offer="black-friday-2026" data-offer-phase=
 * "sale">`) so its banner shows (OfferBanner). Done here, not in the render,
 * so prerendered pages get it too. The marked copy goes out without
 * validators: a browser can't then revalidate it against a cached unmarked
 * one, or keep the mark once the offer is over. Build-time renders
 * (PRERENDER_HEADER) stay unmarked, or the mark would ship in the file.
 */
const withOffer = (request: Request, response: Response) => {
  if (
    !response.headers.get("Content-Type")?.startsWith("text/html") ||
    request.headers.has(PRERENDER_HEADER)
  ) {
    return response;
  }
  const current = currentOffer(Date.now());
  if (!current) {
    return response;
  }
  const marked = new HTMLRewriter()
    .on("html", {
      element: (element) => {
        // An HTMLRewriter element, not a DOM node: it has no `dataset`.
        // oxlint-disable-next-line unicorn/prefer-dom-node-dataset
        element.setAttribute("data-offer", current.offer.id);
        // oxlint-disable-next-line unicorn/prefer-dom-node-dataset
        element.setAttribute("data-offer-phase", current.phase);
      },
    })
    .transform(response);
  const headers = new Headers(marked.headers);
  headers.delete("ETag");
  headers.delete("Last-Modified");
  headers.set("Cache-Control", "private, no-cache");
  return new Response(marked.body, { headers, status: marked.status });
};

// Worker entry. `www.` is attached as a custom domain too; send it to the
// apex so auth cookies and BETTER_AUTH_URL only ever see one origin.
const route = async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  if (url.hostname === `www.${SITE.DOMAIN}`) {
    url.hostname = SITE.DOMAIN;
    return Response.redirect(url.toString(), 301);
  }
  const aliased = aliasRedirect(request) ?? galleryRedirect(request);
  if (aliased) {
    return aliased;
  }
  // One URL per page: `/fr/tools/` (and `/fr/`) move permanently to the
  // slashless form the router renders, rather than through the router's own
  // temporary redirect; a legacy `/en/tools/` goes straight to `/tools`. API
  // and framework paths keep their exact form.
  if (
    url.pathname.length > 1 &&
    url.pathname.endsWith("/") &&
    !NON_PAGE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
  ) {
    url.pathname = withoutDefaultLocale(
      url.pathname.replace(/\/+$/u, "") || "/"
    );
    return Response.redirect(url.toString(), 308);
  }
  const localized = localeRedirect(request);
  if (localized) {
    return localized;
  }
  // Uploaded logos and covers (POST /api/upload), straight from R2.
  if (request.method === "GET" && url.pathname.startsWith(UPLOAD_PATH_PREFIX)) {
    const object = await env.UPLOADS.get(url.pathname.slice(1));
    if (!object) {
      return new Response("Not found", { status: 404 });
    }
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("ETag", object.httpEtag);
    // Uploads are images only; never let a browser treat one as a page.
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    return new Response(object.body, { headers });
  }
  // Prerendered at build time: serve the HTML file. It doesn't exist yet
  // while the build itself prerenders these pages, so render instead. While
  // an offer runs the file is fetched whole (no validators), so it can be
  // marked (withOffer) rather than answered with a 304 for the unmarked copy.
  if (STATIC_PATHS.has(url.pathname)) {
    let assetRequest = request;
    if (currentOffer(Date.now())) {
      const headers = new Headers(request.headers);
      headers.delete("If-None-Match");
      headers.delete("If-Modified-Since");
      assetRequest = new Request(request, { headers });
    }
    const page = await env.ASSETS.fetch(assetRequest);
    if (page.status !== 404) {
      return page;
    }
  }
  return methodNotAllowed(request, url.pathname) ?? handler.fetch(request);
};

export default {
  async fetch(request: Request) {
    const url = new URL(request.url);
    // Live presence WebSockets go straight to the one site-wide instance,
    // only from our own pages (other sites can't open sockets that count
    // against the Durable Object's free quota).
    if (url.pathname === PRESENCE_PATH) {
      const origin = request.headers.get("Origin");
      if (origin !== url.origin) {
        return new Response("Forbidden", { status: 403 });
      }
      const presence = env.PRESENCE.get(env.PRESENCE.idFromName("site"));
      return presence.fetch(request);
    }
    const preflight = oauthPreflight(request);
    if (preflight) {
      return preflight;
    }
    return withSecurityHeaders(
      withOAuthCors(request, withOffer(request, await route(request)))
    );
  },
  // Daily Cron Trigger (cloudflare.config.ts `triggers`).
  async scheduled() {
    await deleteExpiredAuthRows();
  },
};
