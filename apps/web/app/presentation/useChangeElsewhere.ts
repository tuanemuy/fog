import { type AnyRouter, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";

/**
 * Makes a change that other screens show and this one does not, as the bot's
 * are. The router keeps those screens as they were and would open them so; they
 * are dropped, and load anew when they are opened. The answer may come after
 * the user has left this screen: the one that is open by then is loaded again.
 *
 * A change that failed may still have been made, and counts as one.
 */
export function useChangeElsewhere(): <T>(
  change: () => Promise<T>,
) => Promise<T> {
  const router = useRouter();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(
    async (change) => {
      const loadAnew = async () => {
        await loadsEnd(router);
        router.clearCache();
        if (!mounted.current) await router.invalidate();
      };
      try {
        return await change();
      } finally {
        void loadAnew();
      }
    },
    [router],
  );
}

/**
 * Resolves once nothing is being loaded. What is may be from before a change,
 * and the router drops an `invalidate()` of a match whose loader still runs.
 */
async function loadsEnd(router: AnyRouter): Promise<void> {
  for (;;) {
    while (router.latestLoadPromise) await router.latestLoadPromise;
    const loads = loadersOf(router);
    if (loads.length === 0) return;
    // The router settles no load of a match that was left before its end.
    let stop = () => {};
    const left = new Promise<void>((resolve) => {
      stop = router.subscribe("onBeforeLoad", () => resolve());
    });
    await Promise.race([Promise.all(loads), left]);
    stop();
  }
}

/**
 * `loaderPromise` is internal to `@tanstack/react-router` 1.169.2: a match has
 * it for as long as its loader runs (`loadRouteMatch`).
 */
const loadersOf = ({ stores }: AnyRouter) =>
  stores.matches
    .get()
    .map(
      ({ _nonReactive }) =>
        (_nonReactive as { loaderPromise?: Promise<void> }).loaderPromise,
    )
    .filter((load) => load !== undefined);
