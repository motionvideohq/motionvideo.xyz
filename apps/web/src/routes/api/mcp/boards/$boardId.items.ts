import { createFileRoute } from "@tanstack/react-router";

import { addBoardItemResponse } from "@/server/board-api";

// Files a catalog item on one of the account's boards (`default` for
// "Saved"), for the MotionVideo MCP server's `add-to-board` tool. See
// src/server/board-api.ts.
export const Route = createFileRoute("/api/mcp/boards/$boardId/items")({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        addBoardItemResponse(request, params.boardId),
    },
  },
});
