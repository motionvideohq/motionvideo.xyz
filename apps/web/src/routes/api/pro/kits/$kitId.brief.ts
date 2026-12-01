import { createFileRoute } from "@tanstack/react-router";

import { proKitBriefResponse } from "@/server/kit-api";

// A release brief from one Motion Kit, for personal tokens (the release
// workflow in /docs/release-videos). See src/server/kit-api.ts.
export const Route = createFileRoute("/api/pro/kits/$kitId/brief")({
  server: {
    handlers: {
      POST: ({ request, params }) => proKitBriefResponse(request, params.kitId),
    },
  },
});
