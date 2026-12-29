import { createFileRoute } from "@tanstack/react-router";
import { ExportPanel } from "@/components/settings/ExportPanel";
import { SettingsRail } from "@/components/settings/SettingsRail";
import { routeHead } from "@/presentation/head";

/** P-13, エクスポート. */
export const Route = createFileRoute("/_app/settings_/export")({
  staticData: {
    header: { kind: "back", title: "エクスポート", back: "/settings" },
    rail: true,
  },
  head: ({ match }) =>
    routeHead(match, {
      title: "エクスポート — fog",
      path: "/settings/export",
    }),
  component: ExportPage,
});

function ExportPage() {
  return (
    <>
      <SettingsRail />
      <ExportPanel />
    </>
  );
}
