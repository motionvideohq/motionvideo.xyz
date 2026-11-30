import { createFileRoute } from "@tanstack/react-router";

import { kitResponse } from "@/server/kit-api";

// One Motion Kit (`default` for the account's default) compiled for agents,
// for the MotionVideo MCP server's `get-motion-kit` tool. See
// src/server/kit-api.ts.
export const Route = createFileRoute("/api/mcp/kits/$kitId")({
  server: {
    handlers: {
      GET: ({ request, params }) => kitResponse(request, params.kitId),
    },
  },
});
