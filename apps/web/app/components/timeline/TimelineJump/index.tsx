"use client";

import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { compactSearch, type TimelineSearch, timelineModeOf } from "../search";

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

/** Moves the timeline to a day, keeping its keyword. */
export function useTimelineJump(
  search: TimelineSearch,
): (date: string) => void {
  const navigate = useNavigate();
  const repeated = useContext(RepeatedJump);
  if (repeated === null) {
    throw new Error(
      "useTimelineJump must be called inside a TimelineJumpProvider",
    );
  }
  const mode = timelineModeOf(search);
  return (date) => {
    if (mode.kind === "date" && mode.date === date) {
      repeated.repeat();
      return;
    }
    void navigate({
      to: "/",
      search: compactSearch({
        date,
        q: mode.kind === "memo" ? undefined : search.q,
      }),
    });
  };
}

/** How often a day was picked again. */
export const useRepeatedJumps = (): number =>
  useContext(RepeatedJump)?.times ?? 0;
