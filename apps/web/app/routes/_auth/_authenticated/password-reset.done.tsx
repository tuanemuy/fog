import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { type ReactNode, Suspense } from "react";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Deferred } from "@/components/ui/Deferred";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";

const renderDone = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { PasswordResetDoneFeed } = await import(
      "@/components/settings/PasswordResetDoneFeed"
    );
    return { Done: renderServerComponent(<PasswordResetDoneFeed />) };
  });

/**
 * P-03 after the reset: authenticated by the session the
 * reset just started.
 */
export const Route = createFileRoute(
  "/_auth/_authenticated/password-reset/done",
)({
  staleTime: 0,
  ...streamingRouteOptions,
  loader: async () => {
    const { Done } = await renderDone();
    return { Done };
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "再設定が完了しました — fog",
      path: "/password-reset/done",
    }),
  component: PasswordResetDonePage,
  pendingComponent: PasswordResetDonePending,
});

function PasswordResetDonePage() {
  const { Done } = Route.useLoaderData();
  return (
    <PasswordResetDoneFrame>
      <Suspense fallback={<SkeletonCards />}>
        <Deferred promise={Done} />
      </Suspense>
    </PasswordResetDoneFrame>
  );
}

function PasswordResetDonePending() {
  return (
    <PasswordResetDoneFrame>
      <SkeletonCards />
    </PasswordResetDoneFrame>
  );
}

function PasswordResetDoneFrame({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <AuthTitle dense lead="心当たりのない連携や接続を解除してください。">
        再設定が完了しました
      </AuthTitle>
      <div className="mt-2xl lg:mt-xl lg:pt-lg">{children}</div>
    </>
  );
}
