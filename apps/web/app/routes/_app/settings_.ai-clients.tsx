import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import {
  SettingsPending,
  SettingsScreen,
} from "@/components/settings/SettingsScreen";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderAiClients = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { AiClientsFeed } = await import(
      "@/components/settings/SettingsFeed"
    );
    return { AiClients: renderServerComponent(<AiClientsFeed />) };
  });

/** P-13, AI クライアント. */
export const Route = createFileRoute("/_app/settings_/ai-clients")({
  staticData: {
    header: { kind: "back", title: "AI クライアント", back: "/settings" },
    rail: true,
  },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const { AiClients } = await renderAiClients();
    return { AiClients };
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "AI クライアント — fog",
      path: "/settings/ai-clients",
    }),
  component: AiClientsPage,
  pendingComponent: SettingsPending,
});

function AiClientsPage() {
  const { AiClients } = Route.useLoaderData();
  return (
    <SettingsScreen>
      <Suspense fallback={<SkeletonCards even />}>
        <Deferred promise={AiClients} />
      </Suspense>
    </SettingsScreen>
  );
}
