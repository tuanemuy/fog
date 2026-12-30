import type { IconName } from "@/components/ui/Icon";

export type NavItem = Readonly<{
  to: "/" | "/topics" | "/search" | "/bot" | "/trash" | "/settings";
  label: string;
  icon: IconName;
  match: (path: string) => boolean;
}>;

/**
 * The destinations of the common layout (`spec/pages/index.md`), in the order
 * the sidebar lists them. `match` decides which item marks the current place.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    to: "/",
    label: "タイムライン",
    icon: "history",
    match: (path) => path === "/" || path.startsWith("/memos"),
  },
  {
    to: "/topics",
    label: "トピック",
    icon: "grid",
    match: (path) =>
      path.startsWith("/topics") || path.startsWith("/documents"),
  },
  {
    to: "/search",
    label: "検索",
    icon: "search",
    match: (path) => path === "/search",
  },
  {
    to: "/bot",
    label: "bot",
    icon: "chat",
    match: (path) => path === "/bot" || path.startsWith("/bot/"),
  },
  {
    to: "/trash",
    label: "ゴミ箱",
    icon: "delete",
    match: (path) => path === "/trash",
  },
  {
    to: "/settings",
    label: "設定",
    icon: "settings",
    match: (path) => path.startsWith("/settings"),
  },
];

export type DockTab = Readonly<{
  to: "/" | "/topics" | "/bot" | "/settings";
  label: string;
  icon: IconName;
}>;

/**
 * The tabs of the narrow screen's dock, on each side of 「メモを書く」. The
 * dock is drawn on exactly these screens.
 */
export const DOCK_TABS: Readonly<{
  before: readonly DockTab[];
  after: readonly DockTab[];
}> = {
  before: [
    { to: "/", label: "タイムライン", icon: "home" },
    { to: "/topics", label: "トピック", icon: "grid-outline" },
  ],
  after: [
    { to: "/bot", label: "チャット", icon: "chat" },
    { to: "/settings", label: "設定", icon: "settings" },
  ],
};

export const isDockScreen = (path: string): boolean =>
  [...DOCK_TABS.before, ...DOCK_TABS.after].some((tab) => tab.to === path);

const FORM_SCREENS: readonly RegExp[] = [
  /^\/topics\/[^/]+\/documents\/new\/?$/,
  /^\/documents\/[^/]+\/edit\/?$/,
  /^\/settings\/password\/?$/,
  /^\/bot\/[^/]+\/?$/,
];

/** A screen that is a form: leaving it throws away what is typed in it. */
export const isFormScreen = (path: string): boolean =>
  FORM_SCREENS.some((screen) => screen.test(path));
