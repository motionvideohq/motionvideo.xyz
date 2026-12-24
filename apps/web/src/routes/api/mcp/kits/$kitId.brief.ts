import { createFileRoute } from "@tanstack/react-router";

import { kitBriefResponse } from "@/server/kit-api";

// A release brief from one Motion Kit (`default` for the account's default),
// for the MotionVideo MCP server's `brief-motion-video` tool. See
// src/server/kit-api.ts.
export const Route = createFileRoute("/api/mcp/kits/$kitId/brief")({
  server: {
    handlers: {
      POST: ({ request, params }) => kitBriefResponse(request, params.kitId),
    },
  },
});
