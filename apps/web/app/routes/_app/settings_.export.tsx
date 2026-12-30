import { createFileRoute } from "@tanstack/react-router";
import { ExportPanel } from "@/components/settings/ExportPanel";
import {
  SettingsPending,
  SettingsScreen,
} from "@/components/settings/SettingsScreen";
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
  pendingComponent: SettingsPending,
});

function ExportPage() {
  return (
    <SettingsScreen>
      <ExportPanel />
    </SettingsScreen>
  );
}
