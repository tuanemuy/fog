import {
  type AnyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsUnavailable } from "@/components/settings/SettingsUnavailable";
import { RoutePendingFallback } from "@/components/ui/RoutePendingFallback";
import { Route } from "@/routes/_app/settings";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({ logoutFn: vi.fn() }));

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The production screen of `/settings` in the shell, over a list of its own. */
async function draw(
  path: "/settings" | "/topics",
  { list, check }: { list: Promise<ReactNode>; check?: () => Promise<void> },
) {
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    ...(check === undefined ? {} : { beforeLoad: check }),
    component: () => (
      <AppShell account={null} today="2026-06-18">
        <Outlet />
      </AppShell>
    ),
  });
  const { component, pendingComponent, staticData } = Route.options;
  const settings: AnyRoute = createRoute({
    getParentRoute: () => app,
    path: "/settings",
    staticData,
    loader: () => ({ Settings: list }),
    component,
    pendingComponent,
  } as never);
  const topics = createRoute({
    getParentRoute: () => app,
    path: "/topics",
    component: () => <p>別のタブ</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([settings, topics])]),
    history: createMemoryHistory({ initialEntries: [path] }),
    // The timer of a layout's own check needs one, as in production.
    defaultPendingComponent: RoutePendingFallback,
    defaultPendingMs: 10,
    defaultPendingMinMs: 10,
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  return router;
}

const skeleton = () => document.querySelector("[data-skeleton]");

/** The sidebar of a wide screen has the search; the header does not. */
const expectNoSearchInHeader = () => {
  const header = screen.getByRole("banner");
  expect(
    within(header).getByRole("heading", { level: 1, name: "設定" }),
  ).toBeTruthy();
  expect(within(header).queryByRole("link", { name: "検索" })).toBeNull();
  expect(within(header).queryByRole("button", { name: "検索" })).toBeNull();
  expect(screen.getAllByRole("link", { name: "検索" })).toHaveLength(1);
};

// spec/pages/index.md: the search is opened from the other tabs' headers.
describe("the settings' route", () => {
  it("has no search in its header once it is there", async () => {
    await draw("/settings", { list: Promise.resolve(<p>設定の一覧</p>) });
    expect(await screen.findByText("設定の一覧")).toBeTruthy();
    expect(skeleton()).toBeNull();
    expectNoSearchInHeader();
  });

  it("has none when the account cannot be read", async () => {
    await draw("/settings", {
      list: Promise.resolve(<SettingsUnavailable userId="u1" />),
    });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "読み込めませんでした",
    );
    expectNoSearchInHeader();
  });

  it("has none while the list streams in", async () => {
    await draw("/settings", { list: new Promise(() => {}) });
    expect(skeleton()).not.toBeNull();
    expectNoSearchInHeader();
  });

  it("has none while the session check is on the way", async () => {
    let check = () => Promise.resolve();
    const router = await draw("/topics", {
      list: Promise.resolve(<p>設定の一覧</p>),
      check: () => check(),
    });
    expect(await screen.findByText("別のタブ")).toBeTruthy();

    check = () => new Promise(() => {});
    void router.navigate({ to: "/settings" } as never);
    await waitFor(() => expect(skeleton()).not.toBeNull());
    expectNoSearchInHeader();
  });
});
