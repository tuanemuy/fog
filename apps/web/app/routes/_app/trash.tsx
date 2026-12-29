import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { RetentionRail } from "@/components/trash/RetentionRail";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonRows } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderTrash = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { TrashFeed } = await import("@/components/trash/TrashFeed");
    return { Trash: renderServerComponent(<TrashFeed />) };
  });

/** P-12. */
export const Route = createFileRoute("/_app/trash")({
  staticData: {
    header: { kind: "back", title: "ゴミ箱", back: "/settings" },
    rail: true,
  },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const { Trash } = await renderTrash();
    return { Trash };
  },
  head: ({ match }) =>
    routeHead(match, { title: "ゴミ箱 — fog", path: "/trash" }),
  component: TrashPage,
});

function TrashPage() {
  const { Trash } = Route.useLoaderData();
  return (
    <Suspense fallback={<TrashPending />}>
      <Deferred promise={Trash} />
    </Suspense>
  );
}

function TrashPending() {
  return (
    <>
      <RetentionRail days={null} />
      <SkeletonRows />
    </>
  );
}
