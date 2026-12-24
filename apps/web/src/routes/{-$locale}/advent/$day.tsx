import { createFileRoute, notFound } from "@tanstack/react-router";

import { AdventGiftPage } from "@/components/advent";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ROUTES } from "@/constants/routes";
import { isDoor } from "@/lib/advent";
import { localizedRedirect } from "@/lib/localized-redirect";
import { createMetadata } from "@/seo/metadata";
import { getAdventGift } from "@/server/advent-functions";
import { getSessionFlag } from "@/server/functions";
import { getLocalPrices } from "@/server/plan-functions";

const AdventDoor = () => {
  const { gift, signedIn, prices } = Route.useLoaderData();
  return (
    <>
      <SiteHeader />
      <AdventGiftPage gift={gift} signedIn={signedIn} prices={prices} />
      <SiteFooter />
    </>
  );
};

// A door's page: `/advent/<day>`. A door that hasn't opened yet sends the
// visitor to the calendar, where it shows its date. Not indexed (see the
// locale layout): the move's own page is.
export const Route = createFileRoute("/{-$locale}/advent/$day")({
  component: AdventDoor,
  loader: async ({ params }) => {
    const day = Number(params.day);
    if (!isDoor(day) || String(day) !== params.day) {
      throw notFound();
    }
    // Prices only fill the locked prompt's price line once the calendar has
    // closed, so they stream in after the page.
    const prices = getLocalPrices();
    const [gift, signedIn] = await Promise.all([
      getAdventGift({ data: { day } }),
      getSessionFlag(),
    ]);
    if (gift.status === "shut") {
      throw localizedRedirect(ROUTES.ADVENT, params.locale);
    }
    return { gift, signedIn, prices };
  },
  head: ({ loaderData, params }) =>
    createMetadata({
      title: loaderData
        ? `Day ${params.day}: ${loaderData.gift.move.name}`
        : `Day ${params.day}`,
      description:
        loaderData?.gift.note ?? "A door of the MotionVideo Advent calendar.",
    }),
});
