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
  one.date === other.date && one.memo === other.memo;

/**
 * The move to a day that the calendars make. `shown` is what is on the screen,
 * which stays there while another part loads, so a move starts from where the
 * timeline is on its way to: the last one made is where it ends.
 */
export function useTimelineJump(shown: TimelineSearch): (date: string) => void {
  const router = useRouter();
  const repeated = useContext(RepeatedJump);
  if (repeated === null) {
    throw new Error(
      "useTimelineJump must be called inside a TimelineJumpProvider",
    );
  }

  /** `null` on the way to another screen. */
  const destination = (): TimelineSearch | null => {
    const { pathname, search } = router.latestLocation;
    return pathname === "/" ? timelineSearchSchema.parse(search) : null;
  };

  const moveTo = async (next: TimelineSearch) => {
    const left = destination();
    const back =
      sameTimeline(next, shown) && !(left && sameTimeline(left, shown));
    await router.navigate({ to: "/", search: next });
    // Back to the list on the screen before it was left: that one does not
    // start over, so its day has to be asked for.
    const arrived = destination();
    if (back && arrived && sameTimeline(next, arrived)) repeated.repeat();
  };

  return (date) => {
    const heading = destination();
    const mode = heading && timelineModeOf(heading);
    if (heading && mode?.kind === "date" && mode.date === date) {
      // Otherwise it is loading, and starts at its day by itself.
      if (sameTimeline(heading, shown)) repeated.repeat();
      return;
    }
    void moveTo({ date });
  };
}

/** How often a day was picked again. */
export const useRepeatedJumps = (): number =>
  useContext(RepeatedJump)?.times ?? 0;
