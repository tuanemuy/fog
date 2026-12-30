import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderSettings = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { SettingsFeed } = await import("@/components/settings/SettingsFeed");
    return { Settings: renderServerComponent(<SettingsFeed />) };
  });

export const Route = createFileRoute("/_app/settings")({
  staticData: { header: { kind: "top", title: "設定" } },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const { Settings } = await renderSettings();
    return { Settings };
  },
  head: ({ match }) =>
    routeHead(match, { title: "設定 — fog", path: "/settings" }),
  component: SettingsPage,
  pendingComponent: SettingsPending,
});

function SettingsPage() {
  const { Settings } = Route.useLoaderData();
  return (
    <Suspense fallback={<SettingsPending />}>
      <Deferred promise={Settings} />
    </Suspense>
  );
}

/**
 * Stands in for the list while it streams, and before that while the layouts'
 * checks, which run before the loader, are slow.
 */
function SettingsPending() {
  return (
    <div className="mt-xs pt-2xl lg:mt-[0] lg:pt-xl">
      <SkeletonCards even />
    </div>
  );
}
