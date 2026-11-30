import { createFileRoute } from "@tanstack/react-router";

import { CACHE_CONTROL } from "@/constants/cache-control";
import { sitemapFile } from "@/server/sitemap";

// One section file of the sitemap index, e.g. `/sitemap/videos-1.xml`.
// Unprefixed; the file extension keeps the server from redirecting it to a
// locale.
export const Route = createFileRoute("/sitemap/$file")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const body = sitemapFile(params.file);
        return body === null
          ? new Response("Not found", { status: 404 })
          : new Response(body, {
              headers: {
                "Cache-Control": CACHE_CONTROL.PUBLIC_HOUR,
                "Content-Type": "application/xml; charset=utf-8",
              },
            });
      },
    },
  },
});
