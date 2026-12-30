import { CatchBoundary, createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { TopicsBoard, TopicsHeader } from "@/components/topics/TopicsBoard";
import { Loaded } from "@/components/ui/Loaded";
import { RouteError } from "@/components/ui/RouteError";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { reportRouteError } from "@/presentation/errorDisplay";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { markLoadFailed, unawaited } from "@/presentation/failedLoads";
import { routeHead } from "@/presentation/head";
import { begun } from "@/presentation/madeHere";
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
    const Topics = begun(renderTopics().then(({ Topics }) => Topics));
    // `loadId` tells one load from the next: a new one clears the last one's
    // failure.
    return unawaited({ Topics, loadId: Date.now() });
  },
  head: ({ match }) =>
    routeHead(match, { title: "トピック — fog", path: "/topics" }),
  pendingComponent: TopicsPending,
  component: TopicsPage,
});

function TopicsPage() {
  const load = Route.useLoaderData();
  const { Topics, loadId } = load;
  return (
    <TopicsBoard>
      <CatchBoundary
        getResetKey={() => loadId}
        errorComponent={RouteError}
        onCatch={(error) => {
          markLoadFailed(load);
          reportRouteError(error);
        }}
      >
        <Suspense fallback={<TopicsSkeleton />}>
          <Loaded promise={Topics} />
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
