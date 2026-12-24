import { createFileRoute } from "@tanstack/react-router";

import { boardResponse } from "@/server/board-api";

// One of the account's boards (`default` for "Saved") with its items, for
// the MotionVideo MCP server's `get-board` tool. See src/server/board-api.ts.
export const Route = createFileRoute("/api/mcp/boards/$boardId")({
  server: {
    handlers: {
      GET: ({ request, params }) => boardResponse(request, params.boardId),
    },
  },
});
