import { useRouter } from "@tanstack/react-router";
import { flushSync } from "react-dom";

/**
 * The way out of a screen whose subject has just gone to the trash: `close`
 * takes the question away, `go` is the move.
 *
 * Everything the router holds was read before the delete, the screen ahead
 * included. Dropping the cache is what makes that screen load fresh, and it is
 * the only reconciliation that leaves this screen's own loader alone:
 * `router.invalidate()` ends in `load()`, which re-runs the loaders of the
 * matches still mounted whenever they are stale (`staleTime: 0` under
 * `pnpm dev`) — this one would answer not found and draw it over the page
 * before the navigation lands.
 *
 * It returns nothing to wait for. React holds the router's own updates back
 * while the action of a transition runs, so a delete that waited for the move
 * would keep the screen ahead, its skeleton and its failure behind a page that
 * is stuck. The move's failure is that screen's to say.
 */
export function useLeaveTrashed(): (
  close: () => void,
  go: () => Promise<void>,
) => void {
  const router = useRouter();
  // The screen just left is in the cache by then, holding what is no longer
  // there.
  const dropLeft = () => router.clearCache();
  return (close, go) => {
    // Before the move, not beside it: a screen that is hidden while the next
    // one loads takes no more updates, and a modal left open in it, though out
    // of sight, blocks the whole page.
    flushSync(close);
    router.clearCache();
    go().then(dropLeft, dropLeft);
  };
}
