import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Rail } from "@/components/layout/ShellSlots";
import {
  compactSearch,
  timelineSearchSchema,
} from "@/components/timeline/search";
import { TimelineCalendar } from "@/components/timeline/TimelineCalendar";
import { TimelineHeader } from "@/components/timeline/TimelineHeader";
import { TimelineJumpProvider } from "@/components/timeline/TimelineJump";
import { routeHead } from "@/presentation/head";
import { accountSearchSchema } from "@/presentation/redirectSearch";

const searchSchema = timelineSearchSchema.extend(accountSearchSchema.shape);

/**
 * The timeline around its list: what the URL alone decides. A route of its own,
 * so that a sheet opened or a month turned to here outlasts the wait for the
 * list.
 */
export const Route = createFileRoute("/_app/_timeline")({
  staticData: {
    header: { kind: "top", title: "タイムライン", lockup: true },
    rail: true,
  },
  // The router takes a route whose component is a chunk of its own for one that
  // loads: it would draw a stand-in first, and this frame anew after it.
  codeSplitGroupings: [],
  // Never throws: every entry falls back to "absent" (`search.ts`).
  validateSearch: (search) => searchSchema.parse(search),
  head: ({ match }) =>
    routeHead(match, { title: "タイムライン — fog", path: "/" }),
  component: TimelineFrame,
});

function TimelineFrame() {
  const search = compactSearch(Route.useSearch());
  return (
    <TimelineJumpProvider>
      <TimelineHeader search={search} />
      <Rail>
        <TimelineCalendar search={search} />
      </Rail>
      <Outlet />
    </TimelineJumpProvider>
  );
}
