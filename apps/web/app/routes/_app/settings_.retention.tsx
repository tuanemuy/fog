import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import {
  SettingsPending,
  SettingsScreen,
} from "@/components/settings/SettingsScreen";
import { Loaded } from "@/components/ui/Loaded";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { begun } from "@/presentation/madeHere";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderRetention = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { RetentionFeed } = await import(
      "@/components/settings/SettingsFeed"
    );
    return { Retention: renderServerComponent(<RetentionFeed />) };
  });

/** P-13, 保持期間. */
export const Route = createFileRoute("/_app/settings_/retention")({
  staticData: {
    header: { kind: "back", title: "保持期間", back: "/settings" },
    rail: true,
  },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const at = Date.now();
    const { Retention } = await renderRetention();
    return { Retention: begun(Retention, at) };
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "保持期間 — fog",
      path: "/settings/retention",
    }),
  component: RetentionPage,
  pendingComponent: SettingsPending,
});

function RetentionPage() {
  const { Retention } = Route.useLoaderData();
  return (
    <SettingsScreen>
      <Suspense fallback={<SkeletonCards even />}>
        <Loaded promise={Retention} />
      </Suspense>
    </SettingsScreen>
  );
}
