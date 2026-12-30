"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { useToday } from "@/components/ui/Today";
import { formatCalendarDate } from "@/presentation/time";
import { MonthCalendar } from "../MonthCalendar";

export type DateJumpProps = Readonly<{
  /** The day the timeline stands on now, as `YYYY-MM-DD`. */
  date: string | undefined;
  onJump: (date: string) => void;
}>;

/** The header's calendar: a sheet to pick a day in and go to it. */
export function DateJump({ date, onJump }: DateJumpProps) {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <>
      <IconButton
        icon="calendar"
        label="日付を指定"
        placement="round"
        aria-haspopup="dialog"
        aria-expanded={picked !== null}
        onClick={() => setPicked(date ?? today)}
      />
      {picked === null ? null : (
        <SheetDialog title="日付を指定" onClose={() => setPicked(null)}>
          <div className="w-rail max-w-full rounded-xl bg-surface p-xl">
            <MonthCalendar selected={picked} onSelect={setPicked} />
          </div>
          <div className="mt-md flex flex-col">
            <Button
              variant="primary"
              onClick={() => {
                setPicked(null);
                onJump(picked);
              }}
            >
              {formatCalendarDate(picked, today)}に移動
            </Button>
          </div>
        </SheetDialog>
      )}
    </>
  );
}
