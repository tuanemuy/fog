import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { AuthFrameRouteError } from "@/components/layout/AuthFrame";
import { loadShellFn } from "@/components/layout/shellData";
import { requireSessionBeforeLoad } from "@/presentation/authGuard";

/** 今日 is wrong past midnight; a navigation this long after rereads it. */
const SHELL_STALE_MS = 10 * 60_000;

/**
 * The signed-in screens with the app shell's navigation. Its `beforeLoad`
 * is the shared session check, which also marks every document under it
 * `Cache-Control: no-store` (`requireSessionBeforeLoad`).
 *
 * A screen's failure is drawn in the shell by the router's default; a
 * failure of this layout itself — the session check, the shell — is drawn
 * on the frame of the signed-out screens.
 */
export const Route = createFileRoute("/_app")({
  beforeLoad: requireSessionBeforeLoad,
  staleTime: SHELL_STALE_MS,
  loader: () => loadShellFn(),
  component: AppLayout,
  errorComponent: AuthFrameRouteError,
});

function AppLayout() {
  const { account, today } = Route.useLoaderData();
  return (
    <AppShell account={account} today={today}>
      <Outlet />
    </AppShell>
  );
}
