import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { vi } from "vitest";

/** One answer of the server: the session check, and then the screen's data. */
export const HOP_MS = 300;

/** What the document reads once something was thrown past every boundary. */
export const EMPTY = "空の画面";

const hop = (ms = HOP_MS) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Says that something was thrown even when it was `undefined`. */
class Fallen extends Component<{ children: ReactNode }, { fallen: boolean }> {
  override state = { fallen: false };
  static getDerivedStateFromError() {
    return { fallen: true };
  }
  override render() {
    return this.state.fallen ? EMPTY : this.props.children;
  }
}

/**
 * The app's shape: a session check above, and a loader of one more hop. Checks
 * sent together may be answered in either order: each one answers `gain` ms
 * sooner than the one before it.
 *
 * Limit: the routes are stubs, and that `app/router.tsx` passes its router
 * through the wrappers under test is not held here.
 */
export function buildSlowRouter(gain = 10) {
  let checks = 0;
  const checkSession = () => {
    checks += 1;
    return hop(Math.max(HOP_MS - checks * gain, 25));
  };
  const settingsLoader = vi.fn(async () => {
    await hop();
    return "設定の中身";
  });
  const rootRoute = createRootRoute();
  const layout = createRoute({
    getParentRoute: () => rootRoute,
    id: "layout",
    beforeLoad: checkSession,
    component: Outlet,
  });
  const home = createRoute({
    getParentRoute: () => layout,
    path: "/",
    component: () => "タイムライン",
  });
  const topics = createRoute({
    getParentRoute: () => layout,
    path: "/topics",
    loader: () => hop(),
    component: () => "トピックの中身",
  });
  const settings = createRoute({
    getParentRoute: () => layout,
    path: "/settings",
    loader: settingsLoader,
    staleTime: Number.POSITIVE_INFINITY,
    component: () => settings.useLoaderData(),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layout.addChildren([home, topics, settings]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    defaultPreload: "intent",
    defaultPendingComponent: () => "読み込み中",
    defaultPendingMs: 200,
    defaultPendingMinMs: 300,
  });
  return { router, settingsLoader };
}

export type SlowRouter = ReturnType<typeof buildSlowRouter>["router"];

export const advance = (ms: number) =>
  act(() => vi.advanceTimersByTimeAsync(ms));

/** Replaces whatever was drawn before with `/`, loaded. */
export async function openHome(router: SlowRouter) {
  cleanup();
  render(
    <Fallen>
      <RouterProvider router={router} />
    </Fallen>,
  );
  await advance(HOP_MS * 4);
}
