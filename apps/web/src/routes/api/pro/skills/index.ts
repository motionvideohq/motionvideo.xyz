import { createFileRoute } from "@tanstack/react-router";

import { skillsManifestResponse } from "@/server/skills-api";

// The skill packs the caller can download: version, sha256, files and URLs.
// Session or personal token; see src/server/skills-api.ts.
export const Route = createFileRoute("/api/pro/skills/")({
  server: {
    handlers: {
      GET: ({ request }) => skillsManifestResponse(request),
    },
  },
});
