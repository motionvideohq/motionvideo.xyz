import { createFileRoute } from "@tanstack/react-router";

import { claudeMarketplaceResponse } from "@/server/skills-api";

// The hosted Claude Code plugin marketplace for the Pro skill packs. Users
// register it in `extraKnownMarketplaces` with their personal token in the
// source's `headers` (see /docs/skill). See src/server/skills-api.ts.
export const Route = createFileRoute("/api/pro/claude/marketplace.json")({
  server: {
    handlers: {
      GET: ({ request }) => claudeMarketplaceResponse(request),
    },
  },
});
