import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";

import { AdventGiftOverlay } from "@/components/advent";
import { ROUTES } from "@/constants/routes";
import { useLocalizedNavigate } from "@/hooks/use-localized-navigate";
import { isDoor } from "@/lib/advent";
import { localizedRedirect } from "@/lib/localized-redirect";
import { createMetadata } from "@/seo/metadata";
import { getAdventGift } from "@/server/advent-functions";

const layoutApi = getRouteApi("/{-$locale}/advent");

const AdventDoorRoute = () => {
  const { gift } = Route.useLoaderData();
  const { calendar, signedIn, prices } = layoutApi.useLoaderData();
  const navigate = useLocalizedNavigate();
  // Stepping replaces the entry, so Back still leaves the overlay.
  const open = (day: number) =>
    navigate({
      to: ROUTES.ADVENT_DOOR,
      params: { day: String(day) },
      replace: true,
      resetScroll: false,
    });
  return (
    <AdventGiftOverlay
      gift={gift}
      signedIn={signedIn}
      prices={prices}
      previous={gift.day > 1 ? () => open(gift.day - 1) : undefined}
      next={
        gift.day < calendar.openCount ? () => open(gift.day + 1) : undefined
      }
      onClose={() => navigate({ to: ROUTES.ADVENT, resetScroll: false })}
    />
  );
};

// A door's gift: `/advent/<day>`, over the calendar. A door that hasn't
// opened yet sends the visitor back to the calendar, where it shows its date.
export const Route = createFileRoute("/{-$locale}/advent/$day")({
  component: AdventDoorRoute,
  loader: async ({ params }) => {
    const day = Number(params.day);
    if (!isDoor(day) || String(day) !== params.day) {
      throw notFound();
    }
    const gift = await getAdventGift({ data: { day } });
    if (gift.status === "shut") {
      throw localizedRedirect(ROUTES.ADVENT, params.locale);
    }
    return { gift };
  },
  head: ({ loaderData, params }) =>
    createMetadata({
      title: loaderData
        ? `Door ${params.day}: ${loaderData.gift.move.name}`
        : `Door ${params.day}`,
      description:
        loaderData?.gift.note ?? "A door of the MotionVideo Advent calendar.",
    }),
});
