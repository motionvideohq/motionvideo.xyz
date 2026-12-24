import { Outlet, createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getLandingData } from "@/server/functions";

const ExamplesLayout = () => (
  <>
    <SiteHeader />
    <Outlet />
    <SiteFooter />
  </>
);

// Layout for `/examples` and `/examples/$slug`: the child routes own the page
// body and head tags. Sponsors fill the index intro's sponsor slots.
export const Route = createFileRoute("/{-$locale}/examples")({
  component: ExamplesLayout,
  loader: () => getLandingData(),
});
