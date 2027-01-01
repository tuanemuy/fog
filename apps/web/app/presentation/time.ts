/**
 * Display time zone for the timeline's date headings. Fixed so that the
 * server-rendered grouping and the hydrated one agree; the browser's own zone
 * is not known during SSR.
 */
export const DISPLAY_TIME_ZONE = "Asia/Tokyo";

const partsFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: DISPLAY_TIME_ZONE,
});

type DateParts = Record<
  "year" | "month" | "day" | "weekday" | "hour" | "minute",
  string
>;

function partsOf(date: Date): DateParts {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return parts as DateParts;
}

/**
 * 「6月18日」, with the year in front once it is not `today`'s. `today` is a
 * parameter rather than the clock so that the server's rendering and the
 * hydrated one agree (`useToday`).
 */
export function formatDate(date: Date, today: string): string {
  const { year, month, day } = partsOf(date);
  const monthDay = `${month}月${day}日`;
  return today.startsWith(`${year}-`) ? monthDay : `${year}年${monthDay}`;
}

/** 「10:24」. */
export function formatTime(date: Date): string {
  const { hour, minute } = partsOf(date);
  return `${hour}:${minute}`;
}

/** 「6月18日 10:24」. */
export function formatDateTime(date: Date, today: string): string {
  return `${formatDate(date, today)} ${formatTime(date)}`;
}

/** 「6月18日　10:24」, the line over a memo being edited. */
export function formatPostedAt(date: Date, today: string): string {
  return `${formatDate(date, today)}　${formatTime(date)}`;
}

/**
 * The timeline's day headings, in the two parts the screen sets apart: 「今日」
 * or 「昨日」, when the day is one, and 「6月18日（木）」.
 */
export function formatDayHeading(
  ymd: string,
  today: string,
): Readonly<{ near: "今日" | "昨日" | null; label: string }> {
  const date = dayRange(ymd).date;
  const label = `${formatDate(date, today)}（${partsOf(date).weekday}）`;
  if (ymd === today) return { near: "今日", label };
  return { near: ymd === shiftDate(today, -1) ? "昨日" : null, label };
}

/** `formatDate` for a `YYYY-MM-DD` of the display time zone. */
export function formatCalendarDate(ymd: string, today: string): string {
  return formatDate(dayRange(ymd).date, today);
}

/** The calendar date `days` after `ymd` (before it, when negative). */
export function shiftDate(ymd: string, days: number): string {
  return ymdOf(
    new Date(
      Date.UTC(
        Number(ymd.slice(0, 4)),
        Number(ymd.slice(5, 7)) - 1,
        Number(ymd.slice(8, 10)) + days,
      ),
    ),
  );
}

/**
 * The fixed offset of `DISPLAY_TIME_ZONE`. Asia/Tokyo observes no daylight
 * saving, so a calendar day there is always `[00:00+09:00, next 00:00+09:00)`;
 * the two are held together so a change to one is a change to both.
 */
export const DISPLAY_UTC_OFFSET = "+09:00";

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` naming a real day (`2026-02-30` is not one). */
export function isCalendarDate(value: string): boolean {
  const match = CALENDAR_DATE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function ymdOf(utc: Date): string {
  return utc.toISOString().slice(0, 10);
}

/**
 * The instants bounding a calendar date in the display time zone: the
 * inputs `jumpToDate` takes (`spec/usecases/memo.md`). The interpretation
 * of a date is the presentation's, which is why it happens here and not in
 * the Durable Object.
 */
export function dayRange(ymd: string): { date: Date; dayEnd: Date } {
  if (!isCalendarDate(ymd)) throw new RangeError(`not a calendar date: ${ymd}`);
  const start = new Date(`${ymd}T00:00:00${DISPLAY_UTC_OFFSET}`);
  return {
    date: start,
    dayEnd: new Date(`${shiftDate(ymd, 1)}T00:00:00${DISPLAY_UTC_OFFSET}`),
  };
}

/** The calendar date of an instant as the display time zone sees it. */
export function calendarDateOf(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: DISPLAY_TIME_ZONE,
  }).format(instant);
  return parts;
}
