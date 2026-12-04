import {
  Outlet,
  createFileRoute,
  getRouteApi,
  useParams,
} from "@tanstack/react-router";

import { AdventGrid } from "@/components/advent";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getAdventCalendar } from "@/server/advent-functions";
import { getSessionFlag } from "@/server/functions";
import { getLocalPrices } from "@/server/plan-functions";

const routeApi = getRouteApi("/{-$locale}/advent");

/**
 * The Advent calendar's grid. A door's gift opens as an overlay route over
 * it, which stays mounted with its scroll position, like the moves grid.
 */
const Advent = () => {
  const { calendar } = routeApi.useLoaderData();
  const params = useParams({ strict: false });
  return (
    <>
      <SiteHeader />
      <AdventGrid calendar={calendar} paused={Boolean(params.day)} />
      <Outlet />
      <SiteFooter />
    </>
  );
};

// Layout for `/advent` and the door overlays over it.
export const Route = createFileRoute("/{-$locale}/advent")({
  component: Advent,
  loader: async () => {
    // Prices only fill the locked prompt's price line once the calendar has
    // closed, so they stream in after the page.
    const prices = getLocalPrices();
    const [calendar, signedIn] = await Promise.all([
      getAdventCalendar(),
      getSessionFlag(),
    ]);
    return { calendar, prices, signedIn };
  },
});
