import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withoutPreloadWhileLoading } from "@/presentation/preload";

const HOP_MS = 1_500;

const hop = (ms = HOP_MS) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Says that something was thrown even when it was `undefined`. */
class Fallen extends Component<{ children: ReactNode }, { fallen: boolean }> {
  override state = { fallen: false };
  static getDerivedStateFromError() {
    return { fallen: true };
  }
  override render() {
    return this.state.fallen ? "空の画面" : this.props.children;
  }
}

/** The app's shape: a session check above, and a loader of one more hop. */
function buildRouter() {
  const loader = vi.fn(async () => {
    await hop();
    return "設定の中身";
  });
  // Two checks sent together may be answered in either order. The later one is
  // here: that is the preload's, which then is the first at the loader.
  let checks = 0;
  const checkSession = () => {
    checks += 1;
    return hop(HOP_MS - checks * 10);
  };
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
    loader,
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
  return { router, loader };
}

type StubRouter = ReturnType<typeof buildRouter>["router"];

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** What a tap on a link does: the navigation, and 50ms later its preload. */
async function tap(router: StubRouter, to: "/topics" | "/settings") {
  act(() => void router.navigate({ to }));
  await advance(50);
  act(() => void router.preloadRoute({ to }));
}

async function leaveHalfway(router: StubRouter) {
  render(
    <Fallen>
      <RouterProvider router={router} />
    </Fallen>,
  );
  await advance(HOP_MS + 1_000);
  expect(document.body.textContent).toBe("タイムライン");
  await tap(router, "/topics");
  await advance(850);
  await tap(router, "/settings");
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("withoutPreloadWhileLoading", () => {
  it("shows the screen whose link was pressed while another was loading", async () => {
    const { router, loader } = buildRouter();
    await leaveHalfway(withoutPreloadWhileLoading(router));
    for (let at = 0; at < HOP_MS * 4; at += 100) {
      await advance(100);
      expect(screen.queryByText("空の画面")).toBeNull();
    }
    expect(document.body.textContent).toBe("設定の中身");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  // The negative control: green here means that the router no longer needs it.
  it("is there for a router that loses the screen without it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { router } = buildRouter();
    await leaveHalfway(router);
    await advance(HOP_MS * 4);
    expect(document.body.textContent).toBe("空の画面");
  });

  it("preloads as before while nothing is loading", async () => {
    const { router, loader } = buildRouter();
    withoutPreloadWhileLoading(router);
    render(<RouterProvider router={router} />);
    await advance(HOP_MS + 1_000);
    act(() => void router.preloadRoute({ to: "/settings" }));
    await advance(HOP_MS * 2);
    expect(loader).toHaveBeenCalledTimes(1);
    act(() => void router.navigate({ to: "/settings" }));
    await advance(HOP_MS * 2);
    expect(document.body.textContent).toBe("設定の中身");
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
