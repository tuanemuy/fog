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

const renderPassword = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { PasswordFeed } = await import("@/components/settings/SettingsFeed");
    return { Password: renderServerComponent(<PasswordFeed />) };
  });

/** P-13, パスワード変更. */
export const Route = createFileRoute("/_app/settings_/password")({
  staticData: {
    header: {
      kind: "back",
      title: "パスワード変更",
      back: "/settings/login-methods",
    },
    rail: true,
  },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const { Password } = await renderPassword();
    return { Password };
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "パスワード変更 — fog",
      path: "/settings/password",
    }),
  component: PasswordPage,
  pendingComponent: SettingsPending,
});

function PasswordPage() {
  const { Password } = Route.useLoaderData();
  return (
    <SettingsScreen>
      <Suspense fallback={<SkeletonCards even />}>
        <Deferred promise={Password} />
      </Suspense>
    </SettingsScreen>
  );
}
