import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import {
  KnowledgeBody,
  KnowledgeSkeleton,
} from "@/components/knowledge/KnowledgeBody";
import { RetentionRail } from "@/components/trash/RetentionRail";
import { Loaded } from "@/components/ui/Loaded";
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
    // When it began: what was done here after that is laid over it (`TrashBoard`).
    const loadId = Date.now();
    const { Trash } = await renderTrash();
    return { Trash, loadId };
  },
  head: ({ match }) =>
    routeHead(match, { title: "ゴミ箱 — fog", path: "/trash" }),
  pendingComponent: TrashPending,
  component: TrashPage,
});

function TrashPage() {
  const { Trash, loadId } = Route.useLoaderData();
  return (
    <Suspense fallback={<TrashPending />}>
      <KnowledgeBody>
        <Loaded promise={Trash} loadId={loadId} />
      </KnowledgeBody>
    </Suspense>
  );
}

function TrashPending() {
  return (
    <>
      <RetentionRail days={null} />
      <KnowledgeSkeleton />
    </>
  );
}
