import { createFileRoute } from "@tanstack/react-router";

import { proKitListResponse } from "@/server/kit-api";

// The account's Motion Kits, for personal tokens (CI, curl): the same answer
// as /api/mcp/kits. See src/server/kit-api.ts.
export const Route = createFileRoute("/api/pro/kits/")({
  server: {
    handlers: {
      GET: ({ request }) => proKitListResponse(request),
    },
  },
});
