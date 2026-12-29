"use client";

import { useNavigate, useRouterState } from "@tanstack/react-router";
import { compactSearch, type TimelineSearch, timelineModeOf } from "./search";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** How often the day of the URL was asked for again. */
    timelineJump?: number | undefined;
  }
}

/**
 * Moves the timeline to a day, keeping its keyword. The day it already stands
 * on is asked for again rather than ignored: the URL cannot say so, and the
 * board reads it from `useRepeatedJump`.
 */
export function useTimelineJump(
  search: TimelineSearch,
): (date: string) => void {
  const navigate = useNavigate();
  const repeated = useRepeatedJump(search);
  const mode = timelineModeOf(search);
  return (date) => {
    const again = mode.kind === "date" && mode.date === date;
    void navigate({
      to: "/",
      search: compactSearch({
        date,
        q: mode.kind === "memo" ? undefined : search.q,
      }),
      ...(again
        ? {
            state: { timelineJump: (repeated ?? 0) + 1 },
            replace: true,
            // The board scrolls to the day; the top of the list is not it.
            resetScroll: false,
          }
        : {}),
    });
  };
}

/** Changes with every repeated jump to the day `search` stands on. */
export function useRepeatedJump(search: TimelineSearch): number | undefined {
  return useRouterState({
    // The location runs ahead of the screen while the next one loads.
    select: ({ location }) =>
      timelineModeOf(location.search).kind === "date" &&
      location.search.date === search.date
        ? location.state.timelineJump
        : undefined,
  });
}
