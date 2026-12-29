import {
  type AnyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/AppShell";
import { TopicList } from "@/components/topics/TopicList";
import { RoutePendingFallback } from "@/components/ui/RoutePendingFallback";
import { Route } from "@/routes/_app/topics";
import { deferred, TODAY, topic } from "./fixtures";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/topics/actions", () => ({
  createTopicFn: vi.fn(),
  updateTopicFn: vi.fn(),
  trashTopicFn: vi.fn(),
}));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The production screen of `/topics` in the shell, over a loader of its own. */
async function draw({
  load,
  check,
}: {
  load: () => Promise<ReactNode>;
  check?: () => Promise<void>;
}) {
  let loadId = 0;
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    ...(check === undefined ? {} : { beforeLoad: check }),
    component: () => (
      <AppShell account={null} today={TODAY}>
        <Outlet />
      </AppShell>
    ),
  });
  const { component, pendingComponent, staticData } = Route.options;
  const topics: AnyRoute = createRoute({
    getParentRoute: () => app,
    path: "/topics",
    staticData,
    loaderDeps: ({ search }: { search: unknown }) => search,
    loader: () => {
      const Topics = load();
      Topics.catch(() => {});
      return { Topics, loadId: ++loadId };
    },
    component,
    pendingComponent,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([topics])]),
    history: createMemoryHistory({ initialEntries: ["/topics"] }),
    defaultPendingComponent: RoutePendingFallback,
    defaultPendingMs: 10,
    defaultPendingMinMs: 10,
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  return router;
}

const banner = () =>
  screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
const createButtons = () =>
  within(banner()).queryAllByRole("button", { name: "新規トピック" });
const search = () => within(banner()).queryByRole("link", { name: "検索" });
const listOf = (...names: string[]) => (
  <TopicList initial={{ topics: names.map((name) => topic(name, name)) }} />
);

describe("/topics while it loads", () => {
  it("has the header's controls from the start, and a draft outlives the list's arrival", async () => {
    const list = deferred<ReactNode>();
    await draw({ load: () => list.promise });
    expect(search()).not.toBeNull();
    const buttons = createButtons();
    // One for each width.
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0] as HTMLElement);
    const name = screen.getByLabelText<HTMLInputElement>("トピック名");
    fireEvent.change(name, { target: { value: "書きかけ" } });
    await act(async () => list.resolve(listOf("既存")));
    expect(screen.getByRole("link", { name: /^既存/ })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("トピック名").value).toBe(
      "書きかけ",
    );
    expect(createButtons()).toEqual(buttons);
  });

  it("leaves the creation to the invitation once the list turns out empty", async () => {
    const list = deferred<ReactNode>();
    await draw({ load: () => list.promise });
    await act(async () => list.resolve(listOf()));
    expect(screen.getByRole("button", { name: "トピックを作成" })).toBeTruthy();
    expect(createButtons()).toEqual([]);
    expect(search()).not.toBeNull();
  });

  it("keeps the header through a failed load, and 再試行 brings the list", async () => {
    let failing = true;
    await draw({
      load: async () => {
        if (failing) throw new TypeError("Failed to fetch");
        return listOf("既存");
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "読み込めませんでした",
    );
    expect(createButtons()).toHaveLength(2);
    failing = false;
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(await screen.findByRole("link", { name: /^既存/ })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("draws the same controls while the layout's check is slow", async () => {
    let check = () => Promise.resolve();
    const router = await draw({
      load: async () => listOf("既存"),
      check: () => check(),
    });
    await screen.findByRole("link", { name: /^既存/ });
    const slow = deferred<void>();
    check = () => slow.promise;
    void router.navigate({ to: "/topics", search: { again: 1 } } as never);
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: /^既存/ })).toBeNull(),
    );
    const buttons = createButtons();
    expect(buttons).toHaveLength(2);
    expect(search()).not.toBeNull();
    fireEvent.click(buttons[0] as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => slow.resolve());
    expect(await screen.findByRole("link", { name: /^既存/ })).toBeTruthy();
    expect(createButtons()).toHaveLength(2);
  });
});
