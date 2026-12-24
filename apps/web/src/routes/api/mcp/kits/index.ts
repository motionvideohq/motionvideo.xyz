import { createFileRoute } from "@tanstack/react-router";

import { kitListResponse } from "@/server/kit-api";

// The account's Motion Kits, for the MotionVideo MCP server's
// `list-motion-kits` tool. See src/server/kit-api.ts.
export const Route = createFileRoute("/api/mcp/kits/")({
  server: {
    handlers: {
      GET: ({ request }) => kitListResponse(request),
    },
  },
});
