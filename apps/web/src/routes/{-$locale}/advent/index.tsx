import { createFileRoute } from "@tanstack/react-router";

import { AdventGrid } from "@/components/advent";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { createMetadata } from "@/seo/metadata";
import { getAdventCalendar } from "@/server/advent-functions";

const Advent = () => {
  const { calendar } = Route.useLoaderData();
  return (
    <>
      <SiteHeader />
      <AdventGrid calendar={calendar} />
      <SiteFooter />
    </>
  );
};

// The Advent calendar: every door, and the indexed page for the season. A
// door opens onto its own page, `/advent/<day>`.
export const Route = createFileRoute("/{-$locale}/advent/")({
  component: Advent,
  loader: async () => ({ calendar: await getAdventCalendar() }),
  head: () =>
    createMetadata({
      title: "Advent calendar: 24 days of motion",
      description:
        "A door a day until Christmas Eve, each with a motion design move and its Pro prompt, free to copy until New Year’s Day.",
    }),
});
