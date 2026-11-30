import { createFileRoute } from "@tanstack/react-router";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { sitemapIndex } from "@/server/sitemap";

// The sitemap index (robots.txt points here); the section files are served
// by sitemap.$file.ts.
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () =>
        new Response(sitemapIndex(), {
          headers: {
            "Cache-Control": CACHE_CONTROL.PUBLIC_HOUR,
            "Content-Type": "application/xml; charset=utf-8",
          },
        }),
    },
  },
});
