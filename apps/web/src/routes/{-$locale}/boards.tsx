import { Outlet, createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

// Boards share the site chrome. They are never indexed: the index is an
// account page, and a shared board is one person's private link.
const BoardsLayout = () => (
  <>
    <SiteHeader />
    <Outlet />
    <SiteFooter />
  </>
);

export const Route = createFileRoute("/{-$locale}/boards")({
  component: BoardsLayout,
  staticData: { noIndex: true },
});
