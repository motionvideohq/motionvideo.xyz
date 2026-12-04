import { createFileRoute } from "@tanstack/react-router";

import { createMetadata } from "@/seo/metadata";

// The grid renders in the `/advent` layout; this route owns `/advent` itself.
export const Route = createFileRoute("/{-$locale}/advent/")({
  head: () =>
    createMetadata({
      title: "Advent calendar: 24 days of motion",
      description:
        "A door a day until Christmas Eve, each with a motion design move and its Pro prompt, free to copy until New Year’s Day.",
    }),
});
