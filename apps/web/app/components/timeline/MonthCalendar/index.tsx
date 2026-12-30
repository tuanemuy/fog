"use client";

import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { useToday } from "@/components/ui/Today";
import { formatCalendarDate, shiftDate } from "@/presentation/time";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

const weekdayOf = (ymd: string): number =>
  new Date(`${ymd}T00:00:00Z`).getUTCDay();

const firstOfMonth = (ymd: string): string => `${ymd.slice(0, 7)}-01`;

/** The whole weeks, from Sunday, that cover the month starting at `first`. */
export function weeksOf(first: string): readonly (readonly string[])[] {
  const nextMonth = firstOfMonth(shiftDate(first, 31));
  const weeks: string[][] = [];
  let day = shiftDate(first, -weekdayOf(first));
  while (day < nextMonth) {
    const start = day;
    weeks.push(WEEKDAYS.map((_, index) => shiftDate(start, index)));
    day = shiftDate(start, 7);
  }
  return weeks;
}

export type MonthCalendarProps = Readonly<{
  /** The marked day, as `YYYY-MM-DD`; the calendar opens on its month. */
  selected: string;
  onSelect: (date: string) => void;
}>;

/** One month of days to press, with the months before and after it. */
export function MonthCalendar({ selected, onSelect }: MonthCalendarProps) {
  const today = useToday();
  const [month, setMonth] = useState(firstOfMonth(selected));
  const [shownFor, setShownFor] = useState(selected);
  if (shownFor !== selected) {
    setShownFor(selected);
    setMonth(firstOfMonth(selected));
  }
  return (
    <div className="flex flex-col gap-md font-base">
      <div className="flex items-center justify-between">
        <IconButton
          icon="back"
          label="前の月"
          placement="bare"
          onClick={() => setMonth(firstOfMonth(shiftDate(month, -1)))}
        />
        <p className="text-label font-medium" aria-live="polite">
          {Number(month.slice(0, 4))}年 {Number(month.slice(5, 7))}月
        </p>
        <IconButton
          icon="chevron-right"
          label="次の月"
          placement="bare"
          onClick={() => setMonth(firstOfMonth(shiftDate(month, 31)))}
        />
      </div>
      <table className="w-full table-fixed text-center">
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th
                key={weekday}
                scope="col"
                className="h-day text-caption font-medium text-muted"
              >
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const outside = day.slice(0, 7) !== month.slice(0, 7);
                const look =
                  day === selected
                    ? "bg-dock text-surface"
                    : `hover:bg-canvas ${outside ? "text-muted" : "text-ink"}`;
                return (
                  <td key={day} className="pt-md">
                    <button
                      type="button"
                      aria-label={formatCalendarDate(day, today)}
                      aria-pressed={day === selected}
                      aria-current={day === today ? "date" : undefined}
                      onClick={() => onSelect(day)}
                      className={`mx-auto flex size-day cursor-pointer items-center justify-center rounded-full text-body font-semibold tracking-latin transition-colors focus-visible:outline-2 focus-visible:outline-focus ${look}`}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
