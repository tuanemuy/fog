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
import { useRepeatedJumps } from "@/components/timeline/TimelineJump";
import { RoutePendingFallback } from "@/components/ui/RoutePendingFallback";
import { Route as Frame } from "@/routes/_app/_timeline";
import { Route as List } from "@/routes/_app/_timeline.index";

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
  {
    load,
    check,
    pendingMs = 10,
  }: { load: () => Page; check?: () => Promise<void>; pendingMs?: number },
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
  const { staticData, validateSearch } = Frame.options;
  const frame: AnyRoute = createRoute({
    getParentRoute: () => app,
    id: "_timeline",
    staticData,
    validateSearch,
    component: Frame.options.component,
  } as never);
  const { component, loaderDeps } = List.options;
  const timeline: AnyRoute = createRoute({
    getParentRoute: () => frame,
    path: "/",
    loaderDeps,
    loader: () => ({ ...load(), loadId: ++loadId }),
    component,
  } as never);
  const topics = createRoute({
    getParentRoute: () => app,
    path: "/topics",
    component: () => null,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([frame.addChildren([timeline]), topics]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    // The timer of a layout's own check needs one, as in production.
    defaultPendingComponent: RoutePendingFallback,
    defaultPendingMs: pendingMs,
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

/** In the list's place: how often its day was asked for while it stood. */
const Asked = () => <p>{`asked ${useRepeatedJumps()} times`}</p>;
const asked = async () => (await screen.findByText(/^asked/)).textContent;

describe("a move made while another part loads", () => {
  type Step = (router: Awaited<ReturnType<typeof draw>>) => void;
  const pick =
    (day: number): Step =>
    () => {
      fireEvent.click(screen.getByRole("button", { name: `6月${day}日` }));
    };
  const go =
    (search: Record<string, string>): Step =>
    (router) =>
      void router.navigate({ to: "/", search } as never);
  const leave: Step = (router) => void router.navigate({ to: "/topics" });
  const back: Step = (router) => router.history.back();
  const filter: Step = () => {
    const open = screen.queryByRole("button", {
      name: "タイムラインを絞り込む",
    });
    if (open !== null) fireEvent.click(open);
    fireEvent.change(keyword(), { target: { value: "散歩" } });
    fireEvent.submit(keyword().closest("form") as HTMLFormElement);
  };
  const close: Step = () => {
    fireEvent.click(screen.getByRole("button", { name: "絞り込みを閉じる" }));
  };

  /** Every step after the first is made with the first screen still there. */
  async function drawAndMove(path: string, before: Step[], steps: Step[]) {
    let check = () => Promise.resolve();
    const router = await draw(path, {
      load: () => ({
        ...answered("一覧"),
        Timeline: Promise.resolve(<Asked />),
      }),
      check: () => check(),
      pendingMs: 60_000,
    });
    await asked();
    const take = async (step: Step) => {
      step(router);
      await act(async () => {});
    };
    for (const step of before) {
      await take(step);
      await waitFor(() => expect(router.state.status).toBe("idle"));
    }
    const entries = router.history.length;
    let answer = () => {};
    const answers = new Promise<void>((resolve) => {
      answer = resolve;
    });
    check = () => answers;
    for (const step of steps) await take(step);
    await act(async () => answer());
    await waitFor(() => expect(router.state.status).toBe("idle"));
    return {
      search: router.state.location.search,
      asked: await asked(),
      entered: router.history.length - entries,
    };
  }

  const ON_18 = { date: "2026-06-18" };
  const ON_13 = { date: "2026-06-13" };
  const Q = { q: "散歩" };
  const from18 = "/?date=2026-06-18";
  const filtered18 = "/?q=散歩&date=2026-06-18";

  // The last column: the list that was never left does not start over, so it
  // is asked for its day. One that was drawn anew goes there by itself.
  it.each<[string, string, Step[], Step[], object, string]>([
    ["the day it left", from18, [], [pick(13), pick(18)], ON_18, "1"],
    [
      "the day it left, over a third",
      from18,
      [],
      [pick(13), pick(8), pick(18)],
      ON_18,
      "1",
    ],
    [
      "the day it left for another screen",
      from18,
      [],
      [leave, pick(18)],
      ON_18,
      "1",
    ],
    [
      "another day, after the one it left",
      from18,
      [],
      [pick(13), pick(18), pick(13)],
      ON_13,
      "0",
    ],
    [
      "a day picked twice around another",
      "/",
      [],
      [pick(18), pick(13), pick(18)],
      ON_18,
      "0",
    ],
    [
      "the day it left by the way back",
      "/",
      [pick(18)],
      [back, pick(18)],
      ON_18,
      "1",
    ],
    [
      "the day it left for the whole list",
      from18,
      [],
      [go({}), pick(18)],
      ON_18,
      "1",
    ],
    ["the whole list", "/", [], [pick(13), go({})], {}, "0"],
    [
      "the day it left for a memo",
      from18,
      [],
      [go({ memo: "m1" }), pick(18)],
      ON_18,
      "1",
    ],
    ["a memo", from18, [], [pick(13), go({ memo: "m1" })], { memo: "m1" }, "0"],
    [
      "another day under a new filter",
      from18,
      [],
      [filter, pick(13)],
      { ...Q, ...ON_13 },
      "0",
    ],
    [
      "a filter over a new day",
      from18,
      [],
      [pick(13), filter],
      { ...Q, ...ON_13 },
      "0",
    ],
    ["no filter over a new day", filtered18, [], [pick(13), close], ON_13, "0"],
    [
      "the same day without its filter",
      filtered18,
      [],
      [close, pick(18)],
      ON_18,
      "0",
    ],
    [
      "no filter, closed before it came",
      from18,
      [],
      [filter, close],
      ON_18,
      "1",
    ],
  ])("ends on %s", async (_name, path, before, steps, search, times) => {
    const end = await drawAndMove(path, before, steps);
    expect(end.search).toEqual(search);
    expect(end.asked).toBe(`asked ${times} times`);
  });

  it("goes to a day once, however often it is picked on the way", async () => {
    expect(
      await drawAndMove(from18, [], [pick(13), pick(13), pick(13)]),
    ).toEqual({ search: ON_13, asked: "asked 0 times", entered: 1 });
  });

  it("loads nothing when a filter is closed before it was used", async () => {
    const load = vi.fn(() => answered("一覧"));
    const router = await draw(from18, { load });
    await screen.findByText("一覧");
    fireEvent.click(
      screen.getByRole("button", { name: "タイムラインを絞り込む" }),
    );
    const { latestLocation } = router;
    close(router);
    await act(async () => {});
    expect(router.latestLocation).toBe(latestLocation);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
