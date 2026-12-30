import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { PasswordResetDonePending } from "@/components/settings/PasswordResetDoneScreen";
import { Loaded } from "@/components/ui/Loaded";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { begun } from "@/presentation/madeHere";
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
    const at = Date.now();
    const { Done } = await renderDone();
    return { Done: begun(Done, at) };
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
      <Loaded promise={Done} />
    </Suspense>
  );
}
