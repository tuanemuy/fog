import { CatchBoundary, createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { AccountNotice } from "@/components/auth/AccountNotice";
import { Rail } from "@/components/layout/ShellSlots";
import {
  compactSearch,
  timelineSearchSchema,
} from "@/components/timeline/search";
import { Deferred } from "@/components/ui/Deferred";
import { Loaded } from "@/components/ui/Loaded";
import { RouteError } from "@/components/ui/RouteError";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { reportRouteError } from "@/presentation/errorDisplay";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { markLoadFailed, unawaited } from "@/presentation/failedLoads";
import { begun } from "@/presentation/madeHere";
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

export const Route = createFileRoute("/_app/_timeline/")({
  // Mandatory for the streaming variant: a re-run loader hands out a fresh
  // promise and would re-suspend the boundary on every revisit.
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  // Without `account`: taking it out of the URL must not load the list again.
  loaderDeps: ({ search }) => compactSearch(search),
  // Not awaited, so that a slow or failed call waits and fails where the memos
  // stand: the header and the calendar are drawn from the URL alone.
  loader: ({ deps }) => {
    const page = renderTimeline({ data: deps });
    const Timeline = begun(page.then(({ Timeline }) => Timeline));
    const RecentDocuments = page.then(({ RecentDocuments }) => RecentDocuments);
    // `loadId` tells one load from the next: a new one clears the last one's
    // failure.
    return unawaited({ Timeline, RecentDocuments, loadId: Date.now() });
  },
  component: TimelinePage,
});

function TimelinePage() {
  const load = Route.useLoaderData();
  const { Timeline, RecentDocuments, loadId } = load;
  const search = Route.useSearch();
  return (
    <>
      <AccountNotice account={search.account} />
      {/* Another part of the timeline starts over; a refetch of this one
          leaves it on the screen (`Deferred`). */}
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
          <Loaded promise={Timeline} />
        </Suspense>
      </CatchBoundary>
      <Rail>
        {/* A side card: it is left out while it loads and when it cannot. */}
        <CatchBoundary
          getResetKey={() => loadId}
          errorComponent={() => null}
          onCatch={() => markLoadFailed(load)}
        >
          <Suspense fallback={null}>
            <Deferred promise={RecentDocuments} />
          </Suspense>
        </CatchBoundary>
      </Rail>
    </>
  );
}
