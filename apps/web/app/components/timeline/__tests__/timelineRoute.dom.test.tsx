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
import { toastsShown } from "@/components/__tests__/toastFrame";
import { ACCOUNT_CREATED_MESSAGE } from "@/components/auth/AccountNotice";
import { AppShell } from "@/components/layout/AppShell";
import { RoutePendingFallback } from "@/components/ui/RoutePendingFallback";
import { Route } from "@/routes/_app/index";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Page = {
  Timeline: Promise<ReactNode>;
  RecentDocuments: Promise<ReactNode>;
};

const answered = (list: string): Page => ({
  Timeline: Promise.resolve(<p>{list}</p>),
  RecentDocuments: Promise.resolve(<p>最近のドキュメント</p>),
});
const failed = (): Page => {
  const failure = Promise.reject<never>(new TypeError("Failed to fetch"));
  failure.catch(() => {});
  return { Timeline: failure, RecentDocuments: failure };
};
const waiting = (): Page => ({
  Timeline: new Promise(() => {}),
  RecentDocuments: new Promise(() => {}),
});

/** The production screen of `/` in the shell, over a loader of its own. */
async function draw(
  path: string,
  { load, check }: { load: () => Page; check?: () => Promise<void> },
) {
  let loadId = 0;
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
  const {
    component,
    loaderDeps,
    pendingComponent,
    staticData,
    validateSearch,
  } = Route.options;
  const timeline: AnyRoute = createRoute({
    getParentRoute: () => app,
    path: "/",
    ...(staticData === undefined ? {} : { staticData }),
    validateSearch,
    loaderDeps,
    loader: () => ({ ...load(), loadId: ++loadId }),
    component,
    pendingComponent,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([timeline])]),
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

const keyword = () =>
  within(screen.getByRole("banner")).getByRole<HTMLInputElement>("textbox", {
    name: "タイムラインを絞り込む",
  });
const calendar = () => screen.getByRole("button", { name: "前の月" });
const skeleton = () => document.querySelector("[data-skeleton]");

describe("the timeline's route", () => {
  it("waits and fails where the memos stand, and leaves out a rail card that did not come", async () => {
    let page = waiting();
    await draw("/?q=喫茶", { load: () => page });
    expect(skeleton()).not.toBeNull();
    expect(keyword().value).toBe("喫茶");
    expect(calendar()).toBeTruthy();

    page = failed();
    fireEvent.change(keyword(), { target: { value: "散歩" } });
    fireEvent.submit(keyword().closest("form") as HTMLFormElement);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("読み込めませんでした");
    expect(keyword().value).toBe("散歩");
    expect(calendar()).toBeTruthy();
    expect(screen.queryByText("最近のドキュメント")).toBeNull();

    page = answered("散歩のメモ");
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(await screen.findByText("散歩のメモ")).toBeTruthy();
    expect(await screen.findByText("最近のドキュメント")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("starts another keyword from the skeleton, and keeps the list through a refetch of this one", async () => {
    let page = answered("最初の一覧");
    const router = await draw("/", { load: () => page });
    expect(await screen.findByText("最初の一覧")).toBeTruthy();

    page = waiting();
    await act(() => router.invalidate());
    expect(screen.getByText("最初の一覧")).toBeTruthy();
    expect(skeleton()).toBeNull();

    await act(async () => {
      await router.navigate({ to: "/", search: { q: "喫茶" } } as never);
    });
    expect(screen.queryByText("最初の一覧")).toBeNull();
    expect(skeleton()).not.toBeNull();
  });

  // spec/pages/index.md P-02
  it("says once that the account was created, and keeps the list while the URL drops the mark", async () => {
    let page = answered("一覧");
    const router = await draw("/?q=喫茶&account=created", {
      load: () => {
        const current = page;
        page = waiting();
        return current;
      },
    });
    await waitFor(() =>
      expect(toastsShown()).toEqual([ACCOUNT_CREATED_MESSAGE]),
    );
    expect(ACCOUNT_CREATED_MESSAGE).toBe("アカウントを作成しました");
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "喫茶" }),
    );
    expect(router.history.length).toBe(1);
    expect(screen.getByText("一覧")).toBeTruthy();
    expect(skeleton()).toBeNull();
  });

  it("leaves a list that is there in place as the mark comes and goes", async () => {
    const router = await draw("/", { load: () => answered("一覧") });
    const list = await screen.findByText("一覧");
    await act(async () => {
      await router.navigate({
        to: "/",
        search: { account: "created" },
      } as never);
    });
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(toastsShown()).toEqual([ACCOUNT_CREATED_MESSAGE]);
    expect(list.isConnected).toBe(true);
  });

  it("says nothing on a timeline opened any other way", async () => {
    await draw("/", { load: () => answered("一覧") });
    expect(await screen.findByText("一覧")).toBeTruthy();
    expect(toastsShown()).toEqual([]);
  });

  it("keeps the field and the calendar while the session check is on the way", async () => {
    let check = () => Promise.resolve();
    const router = await draw("/", {
      load: () => answered("一覧"),
      check: () => check(),
    });
    expect(await screen.findByText("一覧")).toBeTruthy();

    check = () => new Promise(() => {});
    void router.navigate({ to: "/", search: { q: "喫茶" } } as never);
    await waitFor(() => expect(skeleton()).not.toBeNull());
    expect(keyword().value).toBe("喫茶");
    expect(calendar()).toBeTruthy();
  });

  it("keeps the focus in the field from one keyword to the next, and follows the browser's back", async () => {
    const router = await draw("/?q=喫茶", { load: () => answered("一覧") });
    const input = keyword();
    input.focus();
    fireEvent.change(input, { target: { value: "散歩" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "散歩" }),
    );
    expect(keyword()).toBe(input);
    expect(document.activeElement).toBe(input);

    act(() => router.history.back());
    await waitFor(() => expect(input.value).toBe("喫茶"));
  });
});
