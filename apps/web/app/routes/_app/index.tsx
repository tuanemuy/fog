import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { Rail } from "@/components/layout/ShellSlots";
import { timelineSearchSchema } from "@/components/timeline/search";
import { TimelineCalendar } from "@/components/timeline/TimelineCalendar";
import { TimelineHeader } from "@/components/timeline/TimelineHeader";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";
import { validateInput } from "@/presentation/validator";

// Returns the UNRESOLVED promises so navigation settles at once and the list
// streams in under the skeleton.
const renderTimeline = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .inputValidator(validateInput(timelineSearchSchema))
  .handler(async ({ data }) => {
    const [{ TimelineFeed }, { RecentDocumentsFeed }] = await Promise.all([
      import("@/components/timeline/TimelineFeed"),
      import("@/components/timeline/RecentDocuments/Feed"),
    ]);
    return {
      Timeline: renderServerComponent(<TimelineFeed search={data} />),
      RecentDocuments: renderServerComponent(<RecentDocumentsFeed />),
    };
  });

export const Route = createFileRoute("/_app/")({
  staticData: { header: { kind: "top", title: "タイムライン" }, rail: true },
  // Mandatory for the streaming variant: a re-run loader hands out a fresh
  // promise and would re-suspend the boundary on every revisit.
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  // Never throws: every entry falls back to "absent" (`search.ts`).
  validateSearch: (search) => timelineSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const { Timeline, RecentDocuments } = await renderTimeline({ data: deps });
    return { Timeline, RecentDocuments };
  },
  head: ({ match }) =>
    routeHead(match, { title: "タイムライン — fog", path: "/" }),
  component: TimelinePage,
});

function TimelinePage() {
  const { Timeline, RecentDocuments } = Route.useLoaderData();
  const search = Route.useSearch();
  return (
    <>
      <TimelineHeader search={search} />
      <Suspense fallback={<SkeletonCards />}>
        <Deferred promise={Timeline} />
      </Suspense>
      <Rail>
        <TimelineCalendar search={search} />
        <Suspense fallback={null}>
          <Deferred promise={RecentDocuments} />
        </Suspense>
      </Rail>
    </>
  );
}
