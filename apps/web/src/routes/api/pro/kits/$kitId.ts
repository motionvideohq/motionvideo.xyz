import { createFileRoute } from "@tanstack/react-router";

import { proKitResponse } from "@/server/kit-api";

// One Motion Kit compiled for agents, for personal tokens: the same answer
// as /api/mcp/kits/$kitId. See src/server/kit-api.ts.
export const Route = createFileRoute("/api/pro/kits/$kitId")({
  server: {
    handlers: {
      GET: ({ request, params }) => proKitResponse(request, params.kitId),
    },
  },
});
