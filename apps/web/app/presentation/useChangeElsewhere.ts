import { useMatch, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Makes a change that other screens show and this one does not, as the bot's
 * are. The router keeps those screens as they were and would open them so; they
 * are dropped, and load anew when they are opened. The answer may come after
 * the user has moved on: the screen that is open by then is loaded again.
 *
 * A change that failed may still have been made. `isMade` tells of one that was
 * answered whether there is anything to show.
 */
export function useChangeElsewhere(): <T>(
  change: () => Promise<T>,
  isMade?: (answer: T) => boolean,
) => Promise<T> {
  const router = useRouter();
  const here = useMatch({ strict: false, select: ({ pathname }) => pathname });
  return useCallback(
    async (change, isMade = () => true) => {
      let mayBeMade = true;
      try {
        const answer = await change();
        mayBeMade = isMade(answer);
        return answer;
      } finally {
        if (mayBeMade) {
          router.clearCache();
          if (router.latestLocation.pathname !== here) {
            void router.invalidate();
          }
        }
      }
    },
    [router, here],
  );
}
