"use client";

import { useRouter } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  compactSearch,
  type TimelineSearch,
  timelineModeOf,
  timelineSearchSchema,
} from "../search";

const RepeatedJump = createContext<Readonly<{
  times: number;
  repeat: () => void;
}> | null>(null);

/**
 * Lets the calendars tell the board that the day it stands on was picked
 * again. The URL cannot say so, and a navigation that changes nothing else is
 * not one to the router: it would take the scroll options given with it over to
 * the next.
 */
export function TimelineJumpProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [times, setTimes] = useState(0);
  const value = useMemo(
    () => ({ times, repeat: () => setTimes((count) => count + 1) }),
    [times],
  );
  return (
    <RepeatedJump.Provider value={value}>{children}</RepeatedJump.Provider>
  );
}

const sameTimeline = (one: TimelineSearch, other: TimelineSearch): boolean =>
  one.q === other.q && one.date === other.date && one.memo === other.memo;

export type TimelineMoves = Readonly<{
  /** To a day, keeping the keyword. */
  jumpTo: (date: string) => void;
  /** To the memos of a keyword, or back to all of them, keeping the day. */
  filterBy: (keyword: string | undefined) => void;
}>;

/**
 * The moves the header and the calendars make. `shown` is what is on the
 * screen, which stays there while another part loads, so a move starts from
 * where the timeline is on its way to: the last one made is where it ends.
 */
export function useTimelineMoves(shown: TimelineSearch): TimelineMoves {
  const router = useRouter();
  const repeated = useContext(RepeatedJump);
  if (repeated === null) {
    throw new Error(
      "useTimelineMoves must be called inside a TimelineJumpProvider",
    );
  }

  /** `null` on the way to another screen. */
  const destination = (): TimelineSearch | null => {
    const { pathname, search } = router.latestLocation;
    return pathname === "/" ? timelineSearchSchema.parse(search) : null;
  };

  const move = async (search: TimelineSearch) => {
    const next = compactSearch(search);
    const left = destination();
    const back =
      sameTimeline(next, shown) && !(left && sameTimeline(left, shown));
    await router.navigate({ to: "/", search: next });
    // Back to the list on the screen before it was left: that one does not
    // start over, so its day has to be asked for.
    const arrived = destination();
    if (back && arrived && sameTimeline(next, arrived)) repeated.repeat();
  };

  return {
    jumpTo: (date) => {
      const heading = destination();
      const from = heading ?? shown;
      const mode = timelineModeOf(from);
      if (heading !== null && mode.kind === "date" && mode.date === date) {
        // Otherwise it is loading, and starts at its day by itself.
        if (sameTimeline(heading, shown)) repeated.repeat();
        return;
      }
      void move({ date, q: mode.kind === "memo" ? undefined : from.q });
    },
    filterBy: (keyword) => {
      const from = destination() ?? shown;
      const mode = timelineModeOf(from);
      const filtered = mode.kind !== "memo" && mode.keyword !== null;
      if (keyword === undefined && !filtered) return;
      void move({ q: keyword, date: from.date });
    },
  };
}

/** How often a day was picked again. */
export const useRepeatedJumps = (): number =>
  useContext(RepeatedJump)?.times ?? 0;
