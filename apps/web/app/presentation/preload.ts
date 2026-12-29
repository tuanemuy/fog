import type { AnyRouter } from "@tanstack/react-router";

/**
 * Lets no link preload while a navigation is loading.
 *
 * `@tanstack/router-core` 1.169.2 breaks the screen being loaded if its own
 * link preloads it as well, which a quick click or a tap does: `Link` starts
 * the preload 50ms after the pointer came, and by then the navigation is on its
 * way. The two share the match's promises. A preload that reaches the loader
 * first keeps its result to itself (`preloadRoute`'s `updateMatch`), yet clears
 * `loadPromise` for both (`loadRouteMatch`), so the match on the screen stays
 * `pending` with nothing to wait for and `MatchInner` throws `undefined`: past
 * every error boundary, to an empty page.
 */
export function withoutPreloadWhileLoading<TRouter extends AnyRouter>(
  router: TRouter,
): TRouter {
  const preloadRoute = router.preloadRoute;
  router.preloadRoute = async (options) =>
    router.state.status === "pending" ? undefined : preloadRoute(options);
  return router;
}
