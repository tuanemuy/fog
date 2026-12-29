"use client";

import { useToday } from "@/components/ui/Today";
import { MonthCalendar } from "../MonthCalendar";
import type { TimelineSearch } from "../search";
import { useTimelineJump } from "../useTimelineJump";

/** The rail's calendar: pressing a day moves the timeline to it. */
export function TimelineCalendar({
  search,
}: Readonly<{ search: TimelineSearch }>) {
  const jump = useTimelineJump(search);
  const today = useToday();
  return (
    <div className="rounded-xl bg-surface p-xl">
      <MonthCalendar selected={search.date ?? today} onSelect={jump} />
    </div>
  );
}
