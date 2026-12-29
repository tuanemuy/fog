import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Suspense } from "react";
import { HeaderActions } from "@/components/layout/ShellSlots";
import { Deferred } from "@/components/ui/Deferred";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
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
});

function SettingsPage() {
  const { Settings } = Route.useLoaderData();
  return (
    <>
      <HeaderActions>
        <span className="flex lg:hidden">
          <IconButtonLink
            to="/search"
            icon="search"
            label="検索"
            placement="round"
          />
        </span>
      </HeaderActions>
      <Suspense
        fallback={
          <div className="mt-xs pt-2xl lg:mt-[0] lg:pt-xl">
            <SkeletonCards even />
          </div>
        }
      >
        <Deferred promise={Settings} />
      </Suspense>
    </>
  );
}
