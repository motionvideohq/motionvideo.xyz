import { createFileRoute } from "@tanstack/react-router";

import { skillPackResponse } from "@/server/skills-api";

// One skill pack as a zip (`/api/pro/skills/motion.zip`): the dashboard's
// download button, the Claude Code marketplace's archive source and curl.
// See src/server/skills-api.ts.
export const Route = createFileRoute("/api/pro/skills/$file")({
  server: {
    handlers: {
      GET: ({ request, params }) => skillPackResponse(request, params.file),
    },
  },
});
