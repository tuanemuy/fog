import { CatchBoundary, createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import {
  LoadedTopics,
  TopicsBoard,
  TopicsHeader,
} from "@/components/topics/TopicsBoard";
import { RouteError } from "@/components/ui/RouteError";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { reportRouteError } from "@/presentation/errorDisplay";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderTopics = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { TopicsFeed } = await import("@/components/topics/TopicsFeed");
    return { Topics: renderServerComponent(<TopicsFeed />) };
  });

/** P-06. */
export const Route = createFileRoute("/_app/topics")({
  staticData: { header: { kind: "top", title: "トピック" } },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  // Not awaited, so that a slow or failed call waits and fails where the cards
  // stand, under a header that already works.
  loader: () => {
    const Topics = renderTopics().then(({ Topics }) => Topics);
    // Its reader is the screen; one that has left by then reads it no more.
    Topics.catch(() => {});
    // When it began, which tells one load from the next: a new one clears the
    // last one's failure, and carries what was changed before it (`TopicsBoard`).
    return { Topics, loadId: Date.now() };
  },
  head: ({ match }) =>
    routeHead(match, { title: "トピック — fog", path: "/topics" }),
  pendingComponent: TopicsPending,
  component: TopicsPage,
});

function TopicsPage() {
  const { Topics, loadId } = Route.useLoaderData();
  return (
    <TopicsBoard loadId={loadId}>
      <CatchBoundary
        getResetKey={() => loadId}
        errorComponent={RouteError}
        onCatch={reportRouteError}
      >
        <Suspense fallback={<TopicsSkeleton />}>
          <LoadedTopics promise={Topics} loadId={loadId} />
        </Suspense>
      </CatchBoundary>
    </TopicsBoard>
  );
}

/** The layouts' checks run before the loader: a slow one waits here. */
function TopicsPending() {
  return (
    <>
      <TopicsHeader create="waiting" />
      <TopicsSkeleton />
    </>
  );
}

function TopicsSkeleton() {
  return (
    <div className="mt-md lg:mt-xs">
      <SkeletonCards close />
    </div>
  );
}
