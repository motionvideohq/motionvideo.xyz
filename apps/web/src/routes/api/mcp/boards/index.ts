import { createFileRoute } from "@tanstack/react-router";

import { boardListResponse, createBoardResponse } from "@/server/board-api";

// The account's boards, and new ones, for the MotionVideo MCP server's
// `list-boards` and `create-board` tools. See src/server/board-api.ts.
export const Route = createFileRoute("/api/mcp/boards/")({
  server: {
    handlers: {
      GET: ({ request }) => boardListResponse(request),
      POST: ({ request }) => createBoardResponse(request),
    },
  },
});
