import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { PasswordResetDonePending } from "@/components/settings/PasswordResetDoneScreen";
import { Deferred } from "@/components/ui/Deferred";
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
    <Suspense fallback={<PasswordResetDonePending />}>
      <Deferred promise={Done} />
    </Suspense>
  );
}
