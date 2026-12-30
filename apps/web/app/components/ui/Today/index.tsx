"use client";

import { createContext, type ReactNode, useContext } from "react";
import { calendarDateOf } from "@/presentation/time";

const Today = createContext<string | null>(null);

/** Hands the server's calendar date to the screens under the frame. */
export function TodayProvider({
  today,
  children,
}: Readonly<{ today: string; children: ReactNode }>) {
  return <Today.Provider value={today}>{children}</Today.Provider>;
}

/**
 * Today as `YYYY-MM-DD` of the display time zone, for deciding 今日 / 昨日 and
 * whether a date needs its year. It is the server's, so that hydration draws
 * what the server drew.
 */
export function useToday(): string {
  return useContext(Today) ?? calendarDateOf(new Date());
}
