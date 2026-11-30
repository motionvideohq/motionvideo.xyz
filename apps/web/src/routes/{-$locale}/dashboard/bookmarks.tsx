import { createFileRoute } from "@tanstack/react-router";

import { ROUTES } from "@/constants/routes";
import { localizedRedirect } from "@/lib/localized-redirect";

// Bookmarks became boards; the old list is the default "Saved" board.
export const Route = createFileRoute("/{-$locale}/dashboard/bookmarks")({
  beforeLoad: ({ params }) => {
    throw localizedRedirect(ROUTES.BOARDS, params.locale, {
      statusCode: 301,
    });
  },
});
