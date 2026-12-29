import { CatchBoundary, createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { type ReactNode, Suspense } from "react";
import { AccountNotice } from "@/components/auth/AccountNotice";
import { Rail } from "@/components/layout/ShellSlots";
import {
  compactSearch,
  timelineSearchSchema,
} from "@/components/timeline/search";
import { TimelineCalendar } from "@/components/timeline/TimelineCalendar";
import { TimelineHeader } from "@/components/timeline/TimelineHeader";
import { TimelineJumpProvider } from "@/components/timeline/TimelineJump";
import { Deferred } from "@/components/ui/Deferred";
import { RouteError } from "@/components/ui/RouteError";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { reportRouteError } from "@/presentation/errorDisplay";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { markLoadFailed, unawaited } from "@/presentation/failedLoads";
import { routeHead } from "@/presentation/head";
import { accountSearchSchema } from "@/presentation/redirectSearch";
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

const searchSchema = timelineSearchSchema.extend(accountSearchSchema.shape);

export const Route = createFileRoute("/_app/")({
  staticData: { header: { kind: "top", title: "タイムライン" }, rail: true },
  // Mandatory for the streaming variant: a re-run loader hands out a fresh
  // promise and would re-suspend the boundary on every revisit.
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  // Never throws: every entry falls back to "absent" (`search.ts`).
  validateSearch: (search) => searchSchema.parse(search),
  // Without `account`: taking it out of the URL must not load the list again.
  loaderDeps: ({ search }) => compactSearch(search),
  // Not awaited, so that a slow or failed call waits and fails where the memos
  // stand: the header and the calendar are drawn from the URL alone.
  loader: ({ deps }) => {
    const page = renderTimeline({ data: deps });
    const Timeline = page.then(({ Timeline }) => Timeline);
    const RecentDocuments = page.then(({ RecentDocuments }) => RecentDocuments);
    // `loadId` tells one load from the next: a new one clears the last one's
    // failure.
    return unawaited({ Timeline, RecentDocuments, loadId: Date.now() });
  },
  head: ({ match }) =>
    routeHead(match, { title: "タイムライン — fog", path: "/" }),
  component: TimelinePage,
  pendingComponent: TimelinePending,
});

function TimelinePage() {
  const load = Route.useLoaderData();
  const { Timeline, RecentDocuments, loadId } = load;
  const search = Route.useSearch();
  return (
    <TimelineFrame
      notice={<AccountNotice account={search.account} />}
      // Another part of the timeline starts over; a refetch of this one
      // leaves it on the screen (`Deferred`).
      list={
        <CatchBoundary
          key={JSON.stringify(compactSearch(search))}
          getResetKey={() => loadId}
          errorComponent={RouteError}
          onCatch={(error) => {
            markLoadFailed(load);
            reportRouteError(error);
          }}
        >
          <Suspense fallback={<SkeletonCards />}>
            <Deferred promise={Timeline} />
          </Suspense>
        </CatchBoundary>
      }
      recentDocuments={
        // A side card: it is left out while it loads and when it cannot.
        <CatchBoundary
          getResetKey={() => loadId}
          errorComponent={() => null}
          onCatch={() => markLoadFailed(load)}
        >
          <Suspense fallback={null}>
            <Deferred promise={RecentDocuments} />
          </Suspense>
        </CatchBoundary>
      }
    />
  );
}

/** The layouts' checks run before the loader: a slow one waits here. */
function TimelinePending() {
  return <TimelineFrame list={<SkeletonCards />} />;
}

/** What the URL alone decides, around the list. */
function TimelineFrame({
  list,
  recentDocuments,
  notice,
}: Readonly<{
  list: ReactNode;
  recentDocuments?: ReactNode;
  notice?: ReactNode;
}>) {
  const search = compactSearch(Route.useSearch());
  return (
    <TimelineJumpProvider>
      {notice}
      <TimelineHeader search={search} />
      {list}
      <Rail>
        <TimelineCalendar search={search} />
        {recentDocuments}
      </Rail>
    </TimelineJumpProvider>
  );
}
