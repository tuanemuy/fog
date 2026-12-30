import type { AnyRouteMatch, AnyRouter } from "@tanstack/react-router";
import { reloadStateOf } from "./reloadState";

const failed = new WeakSet<object>();

/** Says that what a loader returned has failed since. */
export function markLoadFailed(data: object): void {
  failed.add(data);
}

/**
 * What a loader returns that does not wait for its promises, so that the screen
 * is there while they load. The router takes such a load for a success whatever
 * becomes of them; here the ones that fail are remembered. A failure that only
 * drawing brings out (one inside the stream, or in a page the server drew) is
 * for the screen's boundary to report with `markLoadFailed`.
 */
export function unawaited<T extends Readonly<Record<string, unknown>>>(
  data: T,
): T {
  for (const value of Object.values(data)) {
    if (value instanceof Promise) value.catch(() => markLoadFailed(data));
  }
  return data;
}

/** Also where something older was kept in place of the failure (`keptScreens`). */
const hasFailed = (match: AnyRouteMatch) =>
  reloadStateOf(match).reloadFailed === true ||
  (typeof match.loaderData === "object" &&
    match.loaderData !== null &&
    failed.has(match.loaderData));

/**
 * Loads a screen anew when it is opened after its load has failed: a preload
 * nobody saw, or a visit that was left. The router would show the failure again
 * for as long as the screen is fresh.
 *
 * A kept load is dropped, so that the screen starts from its skeleton. The one
 * on the screen is only marked stale: it is replaced in place, as by 再試行, and
 * what the user has begun around the list stays.
 */
export function withoutFailedLoads<TRouter extends AnyRouter>(
  router: TRouter,
): TRouter {
  if (router.isServer) return router;
  router.matchRoutes = new Proxy(router.matchRoutes, {
    apply: (matchRoutes, self, args) => {
      if (router.stores.cachedMatches.get().some(hasFailed)) {
        router.clearCache({ filter: hasFailed });
      }
      const matches: AnyRouteMatch[] = Reflect.apply(matchRoutes, self, args);
      for (const match of matches) {
        if (hasFailed(match)) match.invalid = true;
      }
      return matches;
    },
  });
  return router;
}
