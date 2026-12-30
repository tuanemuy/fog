import { type AnyRouter, useMatch, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Makes a change that other screens show and this one does not, as the bot's
 * are. The router keeps those screens as they were and would open them so; they
 * are dropped, and load anew when they are opened. The answer may come after
 * the user has moved on: the screen that is open by then is loaded again.
 *
 * A change that failed may still have been made, and counts as one.
 */
export function useChangeElsewhere(): <T>(
  change: () => Promise<T>,
) => Promise<T> {
  const router = useRouter();
  const here = useMatch({ strict: false, select: ({ pathname }) => pathname });
  return useCallback(
    async (change) => {
      try {
        return await change();
      } finally {
        void loadAnew(router, here);
      }
    },
    [router, here],
  );
}

/** Loads anew whatever the router holds or shows, but for the screen at `here`. */
async function loadAnew(router: AnyRouter, here: string): Promise<void> {
  // What is being loaded may be from before the change, and the router drops
  // an `invalidate()` of a match whose loader still runs.
  await Promise.all(loadsOf(router));
  router.clearCache();
  if (router.latestLocation.pathname !== here) await router.invalidate();
}

/**
 * `loaderPromise` is internal to `@tanstack/react-router` 1.169.2: a match has
 * it for as long as its loader runs (`loadRouteMatch`).
 */
const loadsOf = ({ latestLoadPromise, stores }: AnyRouter) =>
  [
    latestLoadPromise,
    ...stores.matches
      .get()
      .map(
        ({ _nonReactive }) =>
          (_nonReactive as { loaderPromise?: Promise<void> }).loaderPromise,
      ),
  ].filter((load) => load !== undefined);
