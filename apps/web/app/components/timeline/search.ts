import { z } from "zod";
import { isCalendarDate } from "@/presentation/time";

/**
 * The URL of P-04 (`spec/pages/index.md`; decisions J-C / J-I of the
 * timeline slice). Every entry falls back to "absent" rather than failing
 * the route, so a hand-typed URL degrades to the plain timeline.
 *
 * - `date`: a calendar day of the display time zone to jump to
 * - `memo`: show this memo's position; it takes precedence
 */
export const timelineSearchSchema = z.object({
  date: z.string().refine(isCalendarDate).optional().catch(undefined),
  memo: z.string().trim().min(1).max(200).optional().catch(undefined),
});

export type TimelineSearch = z.infer<typeof timelineSearchSchema>;

export type TimelineMode =
  | Readonly<{ kind: "memo"; memoId: string }>
  | Readonly<{ kind: "date"; date: string }>
  | Readonly<{ kind: "list" }>;

/** Which read the screen performs for a search, in precedence order. */
export function timelineModeOf(search: TimelineSearch): TimelineMode {
  if (search.memo !== undefined) return { kind: "memo", memoId: search.memo };
  if (search.date !== undefined) return { kind: "date", date: search.date };
  return { kind: "list" };
}

/**
 * What of the URL is the timeline's own, without the keys whose value is
 * absent. The router hands a route the keys its schema does not know as well.
 */
export function compactSearch(search: TimelineSearch): TimelineSearch {
  const out: { date?: string; memo?: string } = {};
  if (search.date !== undefined) out.date = search.date;
  if (search.memo !== undefined) out.memo = search.memo;
  return out;
}
