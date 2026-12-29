import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { z } from "zod";
import { ssoErrorSchema, ssoProviderSchema } from "@/components/auth/schema";
import {
  SettingsPending,
  SettingsScreen,
} from "@/components/settings/SettingsScreen";
import { SsoNotice } from "@/components/settings/SsoNotice";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderLoginMethods = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { LoginMethodsFeed } = await import(
      "@/components/settings/SettingsFeed"
    );
    return { LoginMethods: renderServerComponent(<LoginMethodsFeed />) };
  });

const searchSchema = z.object({
  sso: z.enum(["linked"]).optional(),
  sso_error: ssoErrorSchema.optional(),
  sso_provider: ssoProviderSchema.optional(),
});

/** P-13, ログイン方法. */
export const Route = createFileRoute("/_app/settings_/login-methods")({
  staticData: {
    header: { kind: "back", title: "ログイン方法", back: "/settings" },
    rail: true,
  },
  validateSearch: searchSchema,
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loader: async () => {
    const { LoginMethods } = await renderLoginMethods();
    return { LoginMethods };
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "ログイン方法 — fog",
      path: "/settings/login-methods",
    }),
  component: LoginMethodsPage,
  pendingComponent: SettingsPending,
});

function LoginMethodsPage() {
  const { LoginMethods } = Route.useLoaderData();
  const {
    sso,
    sso_error: ssoError,
    sso_provider: ssoProvider,
  } = Route.useSearch();
  return (
    <SettingsScreen>
      <SsoNotice sso={sso} ssoError={ssoError} ssoProvider={ssoProvider}>
        <Suspense fallback={<SkeletonCards even />}>
          <Deferred promise={LoginMethods} />
        </Suspense>
      </SsoNotice>
    </SettingsScreen>
  );
}
