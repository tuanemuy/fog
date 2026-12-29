import type { AnyRouter } from "@tanstack/react-router";

/**
 * Lets no link preload while a navigation is loading.
 *
 * `Link` starts its preload 50ms after the pointer came, and a quick click has
 * begun the navigation by then. A preload of a match that is already loading
 * keeps its result to itself (`preloadRoute`, `@tanstack/router-core` 1.169.2):
 * it asks for the session once more, and if it reaches the loader first the
 * navigation waits for it and then loads the screen again.
 */
export function withoutPreloadWhileLoading<TRouter extends AnyRouter>(
  router: TRouter,
): TRouter {
  const preloadRoute = router.preloadRoute;
  router.preloadRoute = async (options) =>
    router.state.status === "pending" ? undefined : preloadRoute(options);
  return router;
}
