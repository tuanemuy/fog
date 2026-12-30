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
import { withKeptScreens } from "@/presentation/keptScreens";
import { begun } from "@/presentation/madeHere";
import { Route } from "@/routes/_app/topics";
import { deferred, TODAY, topic, topicView } from "./fixtures";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

const mocks = vi.hoisted(() => ({
  createTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  updateTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  trashTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@/components/topics/actions", () => mocks);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

/** The production screen of `/topics` in the shell, over a loader of its own. */
async function draw({
  load,
  check,
}: {
  load: () => Promise<ReactNode>;
  check?: () => Promise<void>;
}) {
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
      const Topics = begun(load());
      Topics.catch(() => {});
      return { Topics, loadId: Date.now() };
    },
    component,
    pendingComponent,
  } as never);
  const elsewhere = createRoute({
    getParentRoute: () => app,
    path: "/settings",
    component: () => <p>別の画面</p>,
  });
  const router = withKeptScreens(
    createRouter({
      routeTree: root.addChildren([app.addChildren([topics, elsewhere])]),
      history: createMemoryHistory({ initialEntries: ["/topics"] }),
      defaultPendingComponent: RoutePendingFallback,
      defaultPendingMs: 10,
      defaultPendingMinMs: 10,
    }),
  );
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

/**
 * The server's own list, behind every load and every action, so that what the
 * screen shows can be judged by what there is. `next` decides the loads to
 * come; one takes its list when it begins, as a request does.
 */
function server(...names: string[]) {
  let topics = names.map((name) => topic(name, name));
  let loads = 0;
  let answer = (list: ReactNode): Promise<ReactNode> => Promise.resolve(list);
  mocks.createTopicFn.mockImplementation(async ({ data }) => {
    const { name } = data as { name: string };
    topics = [...topics, topic(name, name)];
    return topicView(name, name);
  });
  mocks.updateTopicFn.mockImplementation(async ({ data }) => {
    const { topicId, name } = data as { topicId: string; name: string };
    topics = topics.map((known) =>
      known.id === topicId ? topic(topicId, name, { version: 1 }) : known,
    );
    return topicView(topicId, name, { version: 1 });
  });
  mocks.trashTopicFn.mockImplementation(async ({ data }) => {
    const { topicId } = data as { topicId: string };
    topics = topics.filter(({ id }) => id !== topicId);
    return { topicId, trashedDocumentIds: [] };
  });
  return {
    load: () => {
      loads += 1;
      return answer(<TopicList initial={{ topics }} />);
    },
    loads: () => loads,
    next: (how: typeof answer) => {
      answer = how;
    },
    works: () => {
      answer = (list) => Promise.resolve(list);
    },
    fails: () => {
      answer = () => Promise.reject(new TypeError("Failed to fetch"));
    },
  };
}

const cards = () =>
  screen
    .queryAllByRole("link", { hidden: true })
    .filter((link) => link.getAttribute("href")?.startsWith("/topics/"))
    .map((link) => link.querySelector("span span")?.textContent);
const showsCards = (...names: string[]) =>
  waitFor(() => expect(cards()).toEqual(names));
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const rename = async (name: string) =>
  fireEvent.change(await screen.findByLabelText("トピック名"), {
    target: { value: name },
  });
const failedReload = () =>
  screen.findByText(/^最新の内容を読み込めませんでした。/);

async function createTopic(name: string) {
  fireEvent.click(createButtons()[0] as HTMLElement);
  await rename(name);
  await press("作成する");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

async function choose(name: string, action: string) {
  fireEvent.contextMenu(
    screen.getByRole("link", { name: new RegExp(`^${name}`) }),
  );
  await press(action);
}

async function deleteTopic(name: string) {
  await choose(name, "トピックを削除");
  await press("ゴミ箱に移動");
}

describe("/topics when a reload after a change fails", () => {
  it("does not bring a topic back that was made and deleted here", async () => {
    const at = server("既存");
    await draw({ load: at.load });
    await showsCards("既存");
    await createTopic("幽霊A");
    await showsCards("幽霊A", "既存");
    await deleteTopic("幽霊A");
    await showsCards("既存");
    await createTopic("幽霊B");
    await showsCards("幽霊B", "既存");
    at.fails();
    await deleteTopic("幽霊B");
    await failedReload();
    expect(cards()).toEqual(["既存"]);
    // A second failure goes the same way.
    const failures = at.loads();
    await press("再試行");
    await waitFor(() => expect(at.loads()).toBe(failures + 1));
    await failedReload();
    expect(cards()).toEqual(["既存"]);
    at.works();
    await press("再試行");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(cards()).toEqual(["既存"]);
  });

  it("shows every kind of change after a failure and 再試行", async () => {
    const at = server("直す", "消える");
    await draw({ load: at.load });
    await showsCards("直す", "消える");
    // The reloads after these never answer: what is on the screen is the old
    // list with the changes over it.
    at.next(() => new Promise(() => {}));
    await createTopic("新しい");
    await choose("直す", "トピックを編集");
    await rename("直した");
    await press("保存");
    await showsCards("新しい", "直した", "消える");
    at.fails();
    await deleteTopic("消える");
    await failedReload();
    expect(cards()).toEqual(["新しい", "直した"]);
    at.works();
    await press("再試行");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(cards()).toEqual(["新しい", "直した"]);
  });

  it("carries a delete on its way through the failure, and tells how it ended", async () => {
    const at = server("既存", "消える");
    const trash = deferred<unknown>();
    const router = await draw({ load: at.load });
    await showsCards("既存", "消える");
    mocks.trashTopicFn.mockReturnValueOnce(trash.promise);
    await deleteTopic("消える");
    await showsCards("既存");
    at.fails();
    await act(async () => router.invalidate());
    await failedReload();
    expect(cards()).toEqual(["既存"]);
    at.works();
    await press("再試行");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await act(async () => trash.reject(new TypeError("Failed to fetch")));
    // Refused, it is still there, with the failure under it.
    await showsCards("既存", "消える");
    expect(screen.getByRole("alert").textContent).toContain(
      "トピックを削除できませんでした。",
    );
    await press("再試行");
    await showsCards("既存");
  });

  it("keeps the draft of an edit through the failure", async () => {
    const at = server("直す");
    const router = await draw({ load: at.load });
    await showsCards("直す");
    await choose("直す", "トピックを編集");
    await rename("直した");
    at.fails();
    await act(async () => router.invalidate());
    await failedReload();
    expect(cards()).toEqual(["直す"]);
    expect(screen.getByLabelText<HTMLInputElement>("トピック名").value).toBe(
      "直した",
    );
    at.works();
    await press("保存");
    await showsCards("直した");
  });

  it("does not show a deleted topic on the way back to a screen left before the answer", async () => {
    let check = () => Promise.resolve();
    const at = server("既存", "消える");
    const real = mocks.trashTopicFn.getMockImplementation();
    const sent = deferred<void>();
    mocks.trashTopicFn.mockImplementation(async (input) => {
      await sent.promise;
      return real?.(input);
    });
    const router = await draw({ load: at.load, check: () => check() });
    await showsCards("既存", "消える");
    await deleteTopic("消える");
    await act(async () => router.navigate({ to: "/settings" } as never));
    await screen.findByText("別の画面");
    await act(async () => sent.resolve());
    const reload = deferred<ReactNode>();
    at.next((list) => reload.promise.then(() => list));
    // While the check runs, the router draws what the cache has of the screen.
    const slow = deferred<void>();
    check = () => slow.promise;
    void router.navigate({ to: "/topics" } as never);
    await waitFor(() => expect(createButtons()).toHaveLength(2));
    expect(screen.queryByRole("link", { name: /^消える/ })).toBeNull();
    await act(async () => slow.resolve());
    expect(screen.queryByRole("link", { name: /^消える/ })).toBeNull();
    await act(async () => reload.resolve(null));
    await showsCards("既存");
  });
});
