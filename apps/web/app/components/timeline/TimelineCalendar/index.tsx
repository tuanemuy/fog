"use client";

import { useNavigate } from "@tanstack/react-router";
import { useToday } from "@/components/ui/Today";
import { MonthCalendar } from "../MonthCalendar";
import { compactSearch, type TimelineSearch, timelineModeOf } from "../search";

/** The rail's calendar: pressing a day moves the timeline to it. */
export function TimelineCalendar({
  search,
}: Readonly<{ search: TimelineSearch }>) {
  const navigate = useNavigate();
  const today = useToday();
  const mode = timelineModeOf(search);
  return (
    <div className="rounded-xl bg-surface p-xl">
      <MonthCalendar
        selected={search.date ?? today}
        onSelect={(date) =>
          void navigate({
            to: "/",
            search: compactSearch({
              date,
              q: mode.kind === "memo" ? undefined : search.q,
            }),
          })
        }
      />
    </div>
  );
}
