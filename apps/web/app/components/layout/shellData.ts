import { createServerFn } from "@tanstack/react-start";
import type { ShellAccount } from "@/components/layout/Sidebar";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { noStoreMiddleware } from "@/presentation/noStoreMiddleware";
import { loadServerDeps } from "@/presentation/serverAction";
import { calendarDateOf } from "@/presentation/time";

export type ShellData = Readonly<{
  account: ShellAccount | null;
  /** The calendar date of the display time zone, for 今日 / 昨日. */
  today: string;
}>;

/**
 * What the shell itself shows. An account that cannot be read leaves the
 * shell without its name rather than without its screens; the settings
 * screen reports that failure.
 *
 * Referenced only from the `_app` route module, which the RSC manifest
 * already sees; no side-effect import in `__root.tsx` is needed.
 */
export const loadShellFn = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .handler(async (): Promise<ShellData> => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/identity/getCurrentUser"),
    );
    const today = calendarDateOf(container.clock.now());
    try {
      const { email } = await module.getCurrentUser({
        container,
        input: { userId },
      });
      return { account: { userId, email }, today };
    } catch (error) {
      container.logger.warn("The shell's account could not be read", {
        cause: error,
      });
      return { account: null, today };
    }
  });
