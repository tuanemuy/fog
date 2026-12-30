import { createRouter } from "@tanstack/react-router";
import type { PageHeaderDeclaration } from "./components/layout/PageHeader";
import { SCREEN_SCROLL_SELECTOR } from "./components/layout/screen";
import { NotFound } from "./components/ui/NotFound";
import { RouteError } from "./components/ui/RouteError";
import { RoutePendingFallback } from "./components/ui/RoutePendingFallback";
import { reportRouteError } from "./presentation/errorDisplay";
import { withoutFailedLoads } from "./presentation/failedLoads";
import { withKeptScreens } from "./presentation/keptScreens";
import { withPendingScreensWaiting } from "./presentation/pendingScreen";
import { withoutPreloadWhileLoading } from "./presentation/preload";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    // The shell's frame scrolls, not the window, and scroll restoration only
    // resets the window by default — a new screen would otherwise open at the
    // previous one's offset.
    scrollToTopSelectors: [SCREEN_SCROLL_SELECTOR],
    defaultPreload: "intent",
    // A screen's failure and its not-found are drawn in its layout's frame by
    // these two. The root and the two layouts under it declare their own error
    // component; no route declares a not-found component, because a loader's
    // `notFound()` is drawn by the nearest route up the tree that has one —
    // any declared above a screen would pull its 404 out of the frame.
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: NotFound,
    defaultOnCatch: reportRouteError,
    // A URL no route serves is answered at the root, which frames it as a
    // signed-out screen — never in whichever layout matched a prefix of it.
    notFoundMode: "root",
    defaultPendingComponent: RoutePendingFallback,
    // Skip the fallback for sub-200ms navigations so it doesn't flash...
    defaultPendingMs: 200,
    // ...and once shown, keep it up for at least 300ms to avoid a flicker.
    defaultPendingMinMs: 300,
  });
  return withoutPreloadWhileLoading(
    withoutFailedLoads(withKeptScreens(withPendingScreensWaiting(router))),
  );
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
  interface StaticDataRouteOption {
    /**
     * The header `AppShell` draws for this route.
     * Every screen under `_app` declares one; the deepest declaring match
     * wins. The signed-out frame (`_auth`) draws no header, and its screens
     * declare none.
     */
    header?: PageHeaderDeclaration;
    /**
     * The screen puts cards into the shell's right rail (`Rail`), so its
     * column stands beside one from `xl` instead of in the middle.
     */
    rail?: boolean;
  }
}
