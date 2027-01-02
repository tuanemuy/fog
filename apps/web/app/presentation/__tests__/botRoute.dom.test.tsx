import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { botRouteOptions } from "../botRoute";

describe("botRouteOptions", () => {
  it("loads a screen when it is opened, each time, and never ahead", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const loader = vi.fn(async () => "会話");
    const root = createRootRoute();
    const home = createRoute({
      getParentRoute: () => root,
      path: "/",
      component: () => "タイムライン",
    });
    const bot = createRoute({
      getParentRoute: () => root,
      path: "/bot",
      ...botRouteOptions,
      loader,
      component: () => "会話",
    });
    const router = createRouter({
      routeTree: root.addChildren([home, bot]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
      defaultPreload: "intent",
    });
    await act(async () => {
      render(<RouterProvider router={router} />);
    });
    await act(() => router.preloadRoute({ to: "/bot" }));
    expect(loader).not.toHaveBeenCalled();

    await act(() => router.navigate({ to: "/bot" }));
    await act(() => router.navigate({ to: "/" }));
    // Nothing of it is kept for the next visit to draw first.
    expect(
      router.stores.cachedMatches
        .get()
        .filter(({ routeId }) => routeId === bot.id),
    ).toEqual([]);
    await act(() => router.navigate({ to: "/bot" }));
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
