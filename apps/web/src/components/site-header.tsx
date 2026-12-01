import { Dialog } from "@base-ui/react/dialog";
import { useMatch, useRouterState } from "@tanstack/react-router";
import type { VariantProps } from "class-variance-authority";
import { getPathWithoutLocale } from "intlayer";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { useIntlayer } from "react-intlayer";
import { ChevronDown } from "reicon-react/icons/ChevronDown";
import { Menu } from "reicon-react/icons/Menu";
import { Xmark } from "reicon-react/icons/Xmark";

import { AccountMenu } from "@/components/account-avatar";
import { Brand } from "@/components/brand";
import { CommandMenu } from "@/components/command-menu";
import { OnlineCount } from "@/components/live-presence";
import { LocalizedLink as Link } from "@/components/localized-link";
import { NavPreviewMenu, loadNavPreviews } from "@/components/nav-previews";
import type {
  NavPreviewItem,
  NavPreviewsPromise,
} from "@/components/nav-previews";
import { SectionIcon } from "@/components/section-icon";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { LAUNCH_VIDEOS_LIVE } from "@/constants/launch-videos";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/registry/ui/button";

// The header's menus: Product is what you set up for your agents, Library
// the catalog they learn from, Resources the directories, the site's own
// writing and its own pages. Launch Videos sits next to Moves once its
// release flag is on.
const PRODUCT_LINKS = ["kit", "taste", "mcp", "skill", "docs"] as const;
const LIBRARY_LINKS = LAUNCH_VIDEOS_LIVE
  ? (["gallery", "moves", "launchVideos", "templates", "customize"] as const)
  : (["gallery", "moves", "templates", "customize"] as const);
const RESOURCE_LINKS = [
  "tools",
  "creatives",
  "skills",
  "extras",
  "blog",
  "changelog",
  "jobs",
  "compare",
  "about",
  "design",
  "contact",
  "sponsor",
] as const;

const MENUS = ["product", "library", "resources"] as const;
type MenuName = (typeof MENUS)[number];
// The item each menu previews when it opens.
const FIRST_ITEM = {
  product: PRODUCT_LINKS[0],
  library: LIBRARY_LINKS[0],
  resources: RESOURCE_LINKS[0],
} as const satisfies Record<MenuName, string>;

// Every panel is as tall as the longest list (32px rows, 1px apart, inside
// the panel's 4px padding) and as wide as the nav row (the menu is
// `anchored`: the popup sits under the whole row), so it keeps one size and one
// place whichever menu is open. At least 30rem, so the longest titles (with
// their counts) fit beside a preview in every locale.
const PANEL_ROWS = Math.max(
  PRODUCT_LINKS.length,
  LIBRARY_LINKS.length,
  RESOURCE_LINKS.length
);
const panelStyle = {
  height: `calc(${PANEL_ROWS} * 2rem + ${PANEL_ROWS - 1}px + 0.5rem)`,
};

// Every page a top-level link (or a menu item) points at.
const NAV_LINKS = {
  kit: ROUTES.KIT,
  taste: ROUTES.TASTE,
  mcp: ROUTES.MOTIONVIDEO_MCP,
  skill: ROUTES.MOTIONVIDEO_SKILL,
  docs: ROUTES.DOCS,
  gallery: ROUTES.GALLERY,
  moves: ROUTES.MOVES,
  launchVideos: ROUTES.LAUNCH_VIDEOS,
  templates: ROUTES.TEMPLATES,
  customize: ROUTES.CUSTOMIZE,
  tools: ROUTES.TOOLS,
  creatives: ROUTES.CREATIVES,
  skills: ROUTES.SKILLS,
  extras: ROUTES.EXTRAS,
  blog: ROUTES.BLOG,
  changelog: ROUTES.CHANGELOG,
  jobs: ROUTES.JOBS,
  compare: ROUTES.COMPARE,
  about: ROUTES.ABOUT,
  design: ROUTES.DESIGN,
  contact: ROUTES.CONTACT,
  sponsor: ROUTES.SPONSOR,
  pricing: ROUTES.PRO,
} as const;
type TopLinkName = keyof typeof NAV_LINKS;
type MenuItemName =
  | (typeof PRODUCT_LINKS)[number]
  | (typeof LIBRARY_LINKS)[number]
  | (typeof RESOURCE_LINKS)[number];

const MENU_LINKS: Record<MenuName, readonly MenuItemName[]> = {
  product: PRODUCT_LINKS,
  library: LIBRARY_LINKS,
  resources: RESOURCE_LINKS,
};

/** A menu item's icon; the gallery shares the videos section's. */
const NavIcon = ({ name }: { name: MenuItemName }) => (
  <SectionIcon section={name === "gallery" ? "videos" : name} />
);

// Muted until hovered, open, or holding the current page; the list's pill
// supplies the hover fill.
const topLevelClass = cn(
  navigationMenuTriggerStyle(),
  "text-muted-foreground hover:text-foreground data-popup-open:text-foreground aria-[current=page]:text-foreground data-[current=true]:text-foreground relative z-1 transition-colors"
);
// Mobile: every top-level entry the same size; each menu's pages are indented
// under it.
const mobileLinkClass =
  "text-muted-foreground hover:text-foreground [&[aria-current=page]]:text-foreground focus-visible:ring-ring flex items-center gap-3 rounded-md py-2 text-2xl font-semibold tracking-tight transition-colors outline-none focus-visible:ring-2";
const mobileSubLinkClass = cn(mobileLinkClass, "pl-5 [&>svg]:size-5");
const roundIconClass =
  "bg-secondary text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex size-8 items-center justify-center rounded-full transition-colors outline-none hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] focus-visible:ring-3";

/** The header's CTA: the Pro page, with plans and prices. */
const GetProLink = ({
  variant,
  size,
  onClick,
}: Pick<VariantProps<typeof buttonVariants>, "variant" | "size"> & {
  onClick?: () => void;
}) => {
  const content = useIntlayer("site-header");
  return (
    <Link
      to={ROUTES.PRO}
      onClick={onClick}
      data-track="get_pro"
      className={buttonVariants({ variant, size })}
    >
      {content.getPro}
    </Link>
  );
};

/** Which menu holds the current page, to mark it. */
const useCurrentSection = (): MenuName | null => {
  const inGallery = useMatch({
    from: "/{-$locale}/_gallery",
    shouldThrow: false,
  });
  // App paths: section routes are compared without the locale prefix.
  const pathname = useRouterState({
    select: (state) => getPathWithoutLocale(state.location.pathname),
  });
  const under = (name: MenuItemName) => {
    const path = NAV_LINKS[name];
    return pathname === path || pathname.startsWith(`${path}/`);
  };
  // Every gallery page (/category/…, /videos/…) belongs to the Library.
  if (inGallery) {
    return "library";
  }
  return MENUS.find((menu) => MENU_LINKS[menu].some(under)) ?? null;
};

/**
 * One page link, marked when the current page is it or sits under it. A
 * menu's pages share it, so the mark follows the link, not its menu.
 */
const TopLink = ({
  name,
  ...props
}: { name: TopLinkName } & Omit<ComponentProps<"a">, "href">) => {
  const pathname = useRouterState({
    select: (state) => getPathWithoutLocale(state.location.pathname),
  });
  const to = NAV_LINKS[name];
  const current = pathname === to || pathname.startsWith(`${to}/`);
  return (
    <Link to={to} aria-current={current ? "page" : undefined} {...props} />
  );
};

/** A top-level menu and its panel, which fetches the previews when near. */
const NavMenu = ({
  name,
  current,
  onWarm,
  children,
}: {
  name: MenuName;
  current: boolean;
  onWarm: () => void;
  children: ReactNode;
}) => {
  const content = useIntlayer("site-header");
  return (
    <NavigationMenuItem value={name}>
      <NavigationMenuTrigger
        className={topLevelClass}
        data-current={current}
        onPointerEnter={onWarm}
        onFocus={onWarm}
      >
        {content[name]}
      </NavigationMenuTrigger>
      <NavigationMenuContent
        className="w-(--navigation-menu-width) min-w-120"
        style={panelStyle}
      >
        {children}
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
};

/**
 * Desktop: Product, Library and Resources list their pages beside a preview
 * of the one under the pointer; Pricing is a plain link.
 */
const DesktopNav = () => {
  const content = useIntlayer("site-header");
  const section = useCurrentSection();
  const [open, setOpen] = useState<MenuName | null>(null);
  const [active, setActive] = useState<Record<MenuName, string>>(FIRST_ITEM);
  // Fetched the first time a menu is about to open; shared after that.
  const [previews, setPreviews] = useState<NavPreviewsPromise | null>(null);
  const warm = () => {
    setPreviews(loadNavPreviews());
  };

  const item = (
    name: MenuItemName,
    preview: Pick<NavPreviewItem, "count" | "detail" | "media">
  ): NavPreviewItem => ({
    key: name,
    link: <TopLink name={name} />,
    title: content[name],
    icon: <NavIcon name={name} />,
    ...preview,
  });

  // Motion Kit and Taste preview a gallery clip; MCP, Skill and Docs their
  // icon. Library pages show a clip and how many entries they list.
  const productItems = PRODUCT_LINKS.map((name) => {
    const icon = <NavIcon name={name} />;
    return item(name, {
      detail: () => content.menuNotes[name],
      media: (data) =>
        name === "kit" || name === "taste"
          ? { kind: "video", video: data[name].video }
          : { kind: "icon", icon },
    });
  });
  const libraryItems = LIBRARY_LINKS.map((name) =>
    item(name, {
      count: (data) => data[name].count,
      detail: () => content.menuNotes[name],
      media: (data) => ({ kind: "video", video: data[name].video }),
    })
  );
  // Directories show their first cover; the blog and changelog their newest
  // entry; Jobs its open roles; About the site's share image; Compare and the
  // site's other pages their icon.
  const resourceItems = RESOURCE_LINKS.map((name) => {
    if (name === "blog" || name === "changelog") {
      return item(name, {
        count: (data) => data[name].count,
        detail: (data) => data[name].title,
        media: (data) => ({ kind: "video", video: data[name].video }),
      });
    }
    const icon = <NavIcon name={name} />;
    if (name === "jobs") {
      return item(name, {
        count: (data) => data.jobs.count,
        detail: () => content.menuNotes.jobs,
        // No open roles: the icon tile, like the other pages without
        // imagery; the caption still says what the page is.
        media: (data) =>
          data.jobs.listings.length > 0
            ? { kind: "jobs", listings: data.jobs.listings }
            : { kind: "icon", icon },
      });
    }
    if (name === "about") {
      return item(name, {
        detail: () => content.menuNotes.about,
        media: () => ({ kind: "cover", src: "/og.jpg" }),
      });
    }
    if (
      name === "compare" ||
      name === "design" ||
      name === "contact" ||
      name === "sponsor"
    ) {
      return item(name, {
        detail: () => content.menuNotes[name],
        media: () => ({ kind: "icon", icon }),
      });
    }
    return item(name, {
      count: (data) => data[name].count,
      detail: () => content.menuNotes[name],
      media: (data) => ({ kind: "cover", src: data[name].cover }),
    });
  });
  const menuItems: Record<MenuName, NavPreviewItem[]> = {
    product: productItems,
    library: libraryItems,
    resources: resourceItems,
  };

  return (
    <NavigationMenu
      anchored
      className="-ml-2 hidden lg:flex"
      onValueChange={(value) => {
        const menu = MENUS.find((name) => name === value) ?? null;
        if (menu && menu !== open) {
          // Each opening starts on the menu's first item.
          setActive((current) => ({ ...current, [menu]: FIRST_ITEM[menu] }));
          warm();
        }
        setOpen(menu);
      }}
    >
      <NavigationMenuList>
        {MENUS.map((menu) => (
          <NavMenu
            key={menu}
            name={menu}
            current={section === menu}
            onWarm={warm}
          >
            <NavPreviewMenu
              items={menuItems[menu]}
              active={active[menu]}
              onActive={(key) =>
                setActive((current) => ({ ...current, [menu]: key }))
              }
              previews={previews}
              open={open === menu}
            />
          </NavMenu>
        ))}
        <NavigationMenuItem>
          <NavigationMenuLink
            render={<TopLink name="pricing" />}
            className={cn(topLevelClass, "p-0 px-3")}
          >
            {content.pricing}
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  );
};

/** A collapsible group in the mobile sheet: its pages indent under it. */
const MobileNavGroup = ({
  name,
  section,
  onNavigate,
}: {
  name: MenuName;
  section: MenuName | null;
  onNavigate: () => void;
}) => {
  const content = useIntlayer("site-header");
  return (
    <Collapsible defaultOpen={section === name}>
      <CollapsibleTrigger
        className={cn(mobileLinkClass, "group w-full justify-between")}
      >
        {content[name]}
        {/* Centred on the close button's icon: the trigger ends at the
            popup's padding, and the 32px round button centres its icon
            16px in, so the 16px chevron gets an 8px inset. */}
        <ChevronDown
          aria-hidden="true"
          className="me-2 size-4 transition-transform group-data-panel-open:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col">
        {MENU_LINKS[name].map((item) => (
          <TopLink
            key={item}
            name={item}
            onClick={onNavigate}
            className={mobileSubLinkClass}
          >
            <NavIcon name={item} />
            {content[item]}
          </TopLink>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
};

/**
 * Below lg: Product, Library and Resources open in place with their pages
 * indented under them, then Pricing, all the same size, with the Get Pro CTA
 * at the bottom. Account items and preferences stay in the avatar popover,
 * as on desktop.
 */
const MobileMenu = () => {
  const content = useIntlayer("site-header");
  const section = useCurrentSection();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={content.openMenu.value}
        className={roundIconClass}
      >
        <Menu aria-hidden="true" className="size-4" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Popup
          aria-label={content.navigation.value}
          className="bg-background text-foreground fixed inset-0 z-50 flex flex-col overflow-y-auto px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] transition-opacity duration-200 outline-none data-ending-style:opacity-0 data-starting-style:opacity-0"
        >
          {/* 32px, same as the header's controls, so the close button lands on
              the menu button it replaces. shrink-0 keeps the dialog's flex
              column from squeezing this bar when the list overflows, and the
              nav's mt-9 holds the list at the same 80px as the 36px bar did. */}
          <div className="flex h-8 shrink-0 items-center justify-between">
            <Brand />
            <Dialog.Close
              aria-label={content.closeMenu.value}
              className={roundIconClass}
            >
              <Xmark aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </div>
          <nav
            aria-label={content.navigation.value}
            className="mt-9 flex flex-col"
          >
            {MENUS.map((menu) => (
              <MobileNavGroup
                key={menu}
                name={menu}
                section={section}
                onNavigate={close}
              />
            ))}
            <TopLink name="pricing" onClick={close} className={mobileLinkClass}>
              {content.pricing}
            </TopLink>
          </nav>
          <div className="mt-auto flex flex-col pt-8">
            <GetProLink onClick={close} variant="gradient" size="xl" />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

// The header's frame, shared with BrandHeader so the logo lands on the same
// spot on every page.
const headerFrameClass = "mx-auto w-full max-w-[1800px] px-4 py-3 sm:px-6";
// The header's row height: every control is 32px, so the row is too at every
// width. A fixed grid row (not left to the tallest control), so BrandHeader
// can match it exactly.
const headerRowClass = "grid grid-rows-[2rem] items-center";

// One header for every page. Left: brand + navigation menu. Right: search,
// Get Pro, and account. Mobile: brand left; search, avatar, menu right.
// The online count sits before search (number only on phones).
// The account chip reads the session on the client, so nothing here waits on
// a page loader.
export const SiteHeader = () => (
  <header
    className={cn(
      headerFrameClass,
      headerRowClass,
      "grid-cols-[minmax(0,1fr)_auto] gap-x-2 md:gap-x-3"
    )}
  >
    <div className="flex min-w-0 items-center gap-x-3 lg:gap-x-4">
      <Brand />
      <DesktopNav />
    </div>
    <div className="flex items-center gap-2 justify-self-end">
      <OnlineCount className="sm:mr-1" />
      <CommandMenu />
      <div className="max-md:hidden">
        <GetProLink variant="gradient" />
      </div>
      <AccountMenu />
      {/* Below lg one menu holds sections, account, and preferences. */}
      <div className="lg:hidden">
        <MobileMenu />
      </div>
    </div>
  </header>
);

/**
 * Just the brand, for pages without navigation (/sign-in). Same frame and
 * row height as SiteHeader, so the logo sits exactly where it does on every
 * other page, at every width.
 */
export const BrandHeader = ({ className }: { className?: string }) => (
  <header
    className={cn(
      headerFrameClass,
      headerRowClass,
      "justify-items-start",
      className
    )}
  >
    <Brand />
  </header>
);
