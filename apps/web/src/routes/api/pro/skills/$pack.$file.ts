import { createFileRoute } from "@tanstack/react-router";

import { skillZipResponse } from "@/server/skills-api";

// One skill as a zip with its folder at the root
// (`/api/pro/skills/motion/motion-video.zip`), for claude.ai's skill upload.
// See src/server/skills-api.ts.
export const Route = createFileRoute("/api/pro/skills/$pack/$file")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        skillZipResponse(request, params.pack, params.file),
    },
  },
});
