/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cleanFamily,
  contrastRatio,
  extractBrand,
  isBlockedHostname,
  isPrivateIp,
  normalizeBrandInput,
  parseColor,
  parseCss,
  pickStylesheets,
  parseHtml,
  resolveVars,
  siteOf,
  svgToDataUrl,
} from "../src/lib/brand-extract.ts";

const PAGE = "https://www.acme.dev/";

const HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme &ndash; Ship launch films in minutes</title>
  <meta name="description" content="Acme turns your changelog into launch films. Built for product teams that ship weekly and want every release to look its best.">
  <meta property="og:site_name" content="Acme">
  <meta property="og:image" content="/og.png">
  <meta name="theme-color" content="#0f0f10" media="(prefers-color-scheme: dark)">
  <meta name="theme-color" content="#5b4cf5">
  <link rel="icon" href="/favicon-32.png" sizes="32x32">
  <link rel="icon" type="image/svg+xml" href="/icon.svg">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/_next/static/css/app.css">
  <link rel="stylesheet" href="https://static.acme.dev/theme.css">
  <link rel="stylesheet" href="https://cdn.other.com/widget.css">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700&family=JetBrains+Mono&display=swap">
  <style>body{color:#16161a}</style>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme Inc.","logo":"https://www.acme.dev/logo.png"}</script>
  <script>document.title = "<svg>not a logo</svg>";</script>
</head>
<body>
  <header>
    <a href="/" aria-label="Acme home"><svg viewBox="0 0 24 24" onload="alert(1)"><path d="M0 0h24v24H0z" fill="#5b4cf5"/><script>alert(1)</script></svg></a>
    <nav><a href="/pricing">Pricing</a></nav>
  </header>
  <main><h1>Launch films, <em>on brand</em></h1></main>
</body>
</html>`;

const CSS = `
/* theme */
:root {
  --color-bg-primary: #ffffff;
  --color-text-primary: var(--gray-12);
  --gray-12: #16161a;
  --color-text-secondary: #6b6b76;
  --color-brand: #5b4cf5;
  --color-accent: oklch(0.7 0.18 40);
  --color-border: rgb(229 229 234);
  --font-sans: "__Space_Grotesk_a1b2c3", "__Space_Grotesk_Fallback_a1b2c3", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
}
:root.dark { --color-bg-primary: #0f0f10; }
@media (min-width: 640px) { .btn-primary { background-color: #5b4cf5; color: #fff; } }
body { background: var(--color-bg-primary); font-family: var(--font-sans); }
h1, h2 { font-family: "Fraunces", Georgia, serif; }
.card { border: 1px solid #e5e5ea; background: #fafafa; }
@font-face { font-family: "Fraunces"; src: url("data:font/woff2;base64,AAAA;BBBB") format("woff2"); }
@import url("more.css");
`;

describe("normalizeBrandInput", () => {
  it("adds https and keeps the path", () => {
    assert.equal(
      normalizeBrandInput("linear.app")?.href,
      "https://linear.app/"
    );
    assert.equal(
      normalizeBrandInput(" https://vercel.com/home#top ")?.href,
      "https://vercel.com/home"
    );
  });

  it("rejects other schemes, credentials, odd ports and internal hosts", () => {
    for (const input of [
      "ftp://example.org",
      // oxlint-disable-next-line no-script-url -- must be rejected
      "javascript:alert(1)",
      "file:///etc/passwd",
      "https://user:pass@example.org",
      "https://example.org:8080",
      "localhost",
      "http://127.0.0.1",
      "http://10.1.2.3/",
      "http://[::1]/",
      "http://169.254.169.254/latest/meta-data",
      "http://2130706433/",
      "printer.local",
      "app.internal",
      "foo bar.com",
      "",
    ]) {
      assert.equal(normalizeBrandInput(input), undefined, input);
    }
  });
});

describe("isPrivateIp / isBlockedHostname", () => {
  it("classifies addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.5.4",
      "192.168.1.1",
      "100.64.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "::ffff:7f00:1",
      "[::1]",
      "not-an-ip",
    ]) {
      assert.equal(isPrivateIp(ip), true, ip);
    }
    for (const ip of ["1.1.1.1", "76.76.21.21", "2606:4700::6810:84e5"]) {
      assert.equal(isPrivateIp(ip), false, ip);
    }
  });

  it("blocks single-label and reserved names, allows public ones", () => {
    assert.equal(isBlockedHostname("localhost"), true);
    assert.equal(isBlockedHostname("api.localhost"), true);
    assert.equal(isBlockedHostname("0x7f.1"), true);
    assert.equal(isBlockedHostname("linear.app"), false);
    assert.equal(isBlockedHostname("8.8.8.8"), false);
  });
});

describe("parseColor", () => {
  it("reads hex, rgb, hsl, oklch and names", () => {
    assert.equal(parseColor("#FFF"), "#ffffff");
    assert.equal(parseColor("#5b4cf5"), "#5b4cf5");
    assert.equal(parseColor("#5b4cf5ff"), "#5b4cf5");
    assert.equal(parseColor("rgb(91, 76, 245)"), "#5b4cf5");
    assert.equal(parseColor("rgb(91 76 245 / 90%)"), "#5b4cf5");
    assert.equal(parseColor("hsl(0, 100%, 50%)"), "#ff0000");
    assert.equal(parseColor("oklch(1 0 0)"), "#ffffff");
    assert.equal(parseColor("white"), "#ffffff");
  });

  it("drops non-colours and mostly transparent colours", () => {
    assert.equal(parseColor("transparent"), undefined);
    assert.equal(parseColor("var(--x)"), undefined);
    assert.equal(parseColor("rgba(0,0,0,0.1)"), undefined);
    assert.equal(parseColor("#00000010"), undefined);
    assert.equal(parseColor("linear-gradient(#fff, #000)"), undefined);
  });
});

describe("parseCss", () => {
  it("collects variables, root rules, fonts and imports", () => {
    const facts = parseCss([CSS]);
    // Plain :root wins over the themed variant.
    assert.equal(facts.vars.get("--color-bg-primary"), "#ffffff");
    assert.equal(
      resolveVars("var(--color-text-primary)", facts.vars),
      "#16161a"
    );
    assert.deepEqual(facts.fontFaces, ["Fraunces"]);
    assert.deepEqual(facts.imports, ["more.css"]);
    assert.equal(facts.actionColors.get("#5b4cf5"), 1);
    assert.ok(facts.root.some((decl) => decl.property === "background"));
  });

  it("survives semicolons inside data URLs and unbalanced input", () => {
    const facts = parseCss([
      `.a{background:url("data:image/svg+xml;utf8,<svg></svg>");color:#123456}.b{color:#abcdef`,
    ]);
    assert.equal(facts.textColors.get("#123456"), 1);
    assert.equal(facts.textColors.get("#abcdef"), 1);
  });
});

describe("parseHtml", () => {
  it("skips script contents and finds the header logo", () => {
    const facts = parseHtml(HTML, PAGE);
    assert.equal(facts.inlineSvgs.length, 1);
    assert.equal(facts.inlineSvgs[0].inHomeLink, true);
    assert.equal(facts.inlineSvgs[0].inHeader, true);
    assert.deepEqual(facts.googleFonts, ["Space Grotesk", "JetBrains Mono"]);
    assert.equal(facts.themeColor, "#5b4cf5");
    assert.equal(facts.jsonLd.name, "Acme Inc.");
  });

  it("keeps same-site stylesheets only, at most three", () => {
    const facts = parseHtml(HTML, PAGE);
    assert.deepEqual(pickStylesheets(facts, PAGE), [
      "https://www.acme.dev/_next/static/css/app.css",
      "https://static.acme.dev/theme.css",
    ]);
    assert.equal(siteOf("www.bbc.co.uk"), "bbc.co.uk");
  });
});

describe("svgToDataUrl", () => {
  it("strips scripts, handlers and external references", () => {
    const url = svgToDataUrl(
      `<svg onload="x()"><script>x()</script><image href="https://evil.test/a.png"/><use href="#a"/></svg>`
    );
    assert.ok(url);
    const svg = decodeURIComponent(url.slice("data:image/svg+xml,".length));
    assert.doesNotMatch(svg, /script|onload|evil/u);
    assert.match(svg, /href="#a"/u);
    assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/u);
  });
});

describe("cleanFamily", () => {
  it("undoes build-tool family names", () => {
    assert.equal(cleanFamily('"__Inter_d65c78"'), "Inter");
    assert.equal(cleanFamily("__Space_Grotesk_a1b2c3"), "Space Grotesk");
    assert.equal(cleanFamily("'Geist'"), "Geist");
  });
});

describe("extractBrand", () => {
  const brand = extractBrand({
    pageUrl: PAGE,
    html: parseHtml(HTML, PAGE),
    css: [CSS],
    stylesheets: ["https://www.acme.dev/_next/static/css/app.css"],
  });

  it("reads name and promise with sources", () => {
    assert.equal(brand.domain, "acme.dev");
    assert.deepEqual(brand.name, {
      value: "Acme",
      source: "og:site_name",
      confidence: 0.9,
    });
    assert.equal(brand.promise.source, "meta description");
    assert.equal(
      brand.promise.value,
      "Acme turns your changelog into launch films."
    );
  });

  it("ranks the header SVG first and sanitizes it", () => {
    assert.equal(brand.logo.source, "inline-svg");
    assert.match(brand.logo.value, /^data:image\/svg\+xml,/u);
    assert.doesNotMatch(decodeURIComponent(brand.logo.value), /alert/u);
    const kinds = brand.logos.map((logo) => logo.kind);
    assert.ok(kinds.includes("json-ld"));
    assert.ok(kinds.includes("apple-touch-icon"));
    assert.ok(kinds.includes("og-image"));
    assert.equal(kinds.at(-1), "og-image");
    for (const logo of brand.logos) {
      assert.match(logo.url, /^(?:https:|data:image\/svg\+xml,)/u);
    }
  });

  it("builds a palette with roles", () => {
    assert.equal(brand.palette.background.value, "#ffffff");
    assert.equal(brand.palette.background.source, "css body background");
    assert.equal(brand.palette.foreground.value, "#16161a");
    assert.equal(brand.palette.primary.value, "#5b4cf5");
    assert.equal(brand.palette.primary.source, "css --color-brand");
    assert.equal(brand.palette.muted.value, "#6b6b76");
    assert.equal(brand.palette.border.value, "#e5e5ea");
    assert.match(brand.palette.accent.value, /^#[\da-f]{6}$/u);
    assert.notEqual(brand.palette.accent.value, brand.palette.primary.value);
    assert.ok(
      contrastRatio(
        brand.palette.foreground.value,
        brand.palette.background.value
      ) > 7
    );
    assert.ok(brand.swatches.includes("#5b4cf5"));
  });

  it("finds heading, body and mono fonts", () => {
    assert.equal(brand.fonts.body.value, "Space Grotesk");
    assert.equal(brand.fonts.heading.value, "Fraunces");
    assert.equal(brand.fonts.mono.value, "JetBrains Mono");
    assert.ok(brand.fontCandidates.includes("Fraunces"));
    assert.ok(
      !brand.fontCandidates.some((family) => /fallback/iu.test(family))
    );
  });

  it("falls back sensibly on a bare page", () => {
    const bare = extractBrand({
      pageUrl: "https://tiny.example.org/",
      html: parseHtml("<title>Tiny</title>", "https://tiny.example.org/"),
    });
    assert.equal(bare.name.value, "Tiny");
    assert.equal(bare.palette.background.source, "default");
    assert.equal(bare.palette.foreground.value, "#000000");
    assert.equal(bare.logo.source, "favicon");
    assert.equal(bare.fonts.body.value, "");
  });

  it("treats markup in fields as text", () => {
    const hostile = extractBrand({
      pageUrl: PAGE,
      html: parseHtml(
        `<meta property="og:site_name" content="&lt;img src=x onerror=alert(1)&gt;"><meta name="description" content="ok"><link rel="icon" href="javascript:alert(1)">`,
        PAGE
      ),
    });
    assert.equal(hostile.name.value, "<img src=x onerror=alert(1)>");
    assert.ok(hostile.logos.every((logo) => logo.url.startsWith("https:")));
  });
});
