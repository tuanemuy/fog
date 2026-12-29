import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withPendingScreensWaiting } from "@/presentation/pendingScreen";
import { withoutPreloadWhileLoading } from "@/presentation/preload";
import {
  advance,
  buildSlowRouter,
  HOP_MS,
  openHome,
  type SlowRouter,
} from "./slowRoutes";

/** A quick click while another screen loads: the navigation, then its preload. */
async function click(router: SlowRouter) {
  act(() => void router.navigate({ to: "/topics" }));
  await advance(50);
  act(() => void router.navigate({ to: "/settings" }));
  await advance(50);
  act(() => void router.preloadRoute({ to: "/settings" }));
  await advance(HOP_MS * 8);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("withoutPreloadWhileLoading", () => {
  it("loads the screen of a quick click once", async () => {
    const { router, settingsLoader } = buildSlowRouter();
    await openHome(
      withoutPreloadWhileLoading(withPendingScreensWaiting(router)),
    );
    await click(router);
    expect(document.body.textContent).toBe("設定の中身");
    expect(settingsLoader).toHaveBeenCalledTimes(1);
  });

  // The negative control: red here means that the router no longer needs it.
  it("is there for a router that loads it twice", async () => {
    const { router, settingsLoader } = buildSlowRouter();
    await openHome(withPendingScreensWaiting(router));
    await click(router);
    expect(document.body.textContent).toBe("設定の中身");
    expect(settingsLoader).toHaveBeenCalledTimes(2);
  });

  it("preloads as before while nothing is loading", async () => {
    const { router, settingsLoader } = buildSlowRouter();
    await openHome(withoutPreloadWhileLoading(router));
    act(() => void router.preloadRoute({ to: "/settings" }));
    await advance(HOP_MS * 4);
    expect(settingsLoader).toHaveBeenCalledTimes(1);
    act(() => void router.navigate({ to: "/settings" }));
    await advance(HOP_MS * 4);
    expect(document.body.textContent).toBe("設定の中身");
    expect(settingsLoader).toHaveBeenCalledTimes(1);
  });
});
