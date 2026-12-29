import {
  type AnyRouteMatch,
  type AnyRouter,
  type ControlledPromise,
  createControlledPromise,
} from "@tanstack/react-router";

/** The store of the match on the screen, with what its declared type omits. */
type ShownMatch = ReturnType<AnyRouter["stores"]["getRouteMatchStore"]> & {
  subscribe: (onChange: () => void) => { unsubscribe: () => void };
};

/**
 * Gives a screen that is shown as loading something to wait for, whatever else
 * loads the same screen meanwhile.
 *
 * `@tanstack/react-router` 1.169.2 draws a `pending` match by throwing its
 * `loadPromise`, which every load of that match shares: a preload, a second
 * press of the link, a way back, an `invalidate()`. The load that ends first
 * clears it for all of them (`loadRouteMatch`), while its result goes to the
 * copy the latest navigation will put on the screen (`updateMatch`), or to no
 * copy at all if it was a preload. The match on the screen is then `pending`
 * with nothing to throw, and `MatchInner` throws `undefined`: past every error
 * boundary, to an empty page.
 *
 * Where the router has cleared the promise and the match on the screen is still
 * `pending`, this one reads as a promise for that match's next change, which is
 * the moment there is something else to draw.
 */
export function withPendingScreensWaiting<TRouter extends AnyRouter>(
  router: TRouter,
): TRouter {
  if (router.isServer) return router;
  // A match is copied from one navigation to the next, and this object with it.
  const held = new WeakSet<object>();

  const nextChange = ({ id, routeId }: AnyRouteMatch) => {
    const shown = router.stores.getRouteMatchStore(routeId) as ShownMatch;
    const match = shown.get();
    if (match?.id !== id || match.status !== "pending") return undefined;
    const change = createControlledPromise<void>(() => {
      subscription.unsubscribe();
    });
    const subscription = shown.subscribe(() => {
      change.resolve();
    });
    return change;
  };

  const hold = (match: AnyRouteMatch) => {
    const shared = match._nonReactive;
    if (held.has(shared)) return;
    held.add(shared);
    let load = shared.loadPromise;
    let change: ControlledPromise<void> | undefined;
    Object.defineProperty(shared, "loadPromise", {
      get: () => {
        if (load) return load;
        if (change?.status !== "pending") change = nextChange(match);
        return change;
      },
      set: (next: typeof load) => {
        load = next;
      },
    });
  };

  router.matchRoutes = new Proxy(router.matchRoutes, {
    apply: (matchRoutes, self, args) => {
      const matches: AnyRouteMatch[] = Reflect.apply(matchRoutes, self, args);
      matches.forEach(hold);
      return matches;
    },
  });
  return router;
}
