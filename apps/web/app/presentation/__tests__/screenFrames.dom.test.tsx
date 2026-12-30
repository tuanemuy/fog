import {
  type AnyRoute,
  HeadContent,
  RouterContextProvider,
  rootRouteId,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Feed,
  holdSession,
  open as openApp,
  type Router,
  serve,
} from "./productionRoutes";

// The production router and its screens as the build splits them, over a
// session check that answers on cue: what is judged is what the reader has
// begun around a list when the wait for the list ends.

/** Whether the lists' calls get an answer. */
let online: boolean;

beforeEach(() => {
  online = true;
  serve(async (feed) => {
    if (!online) throw new TypeError("Failed to fetch");
    return {
      [feed]: Promise.resolve(<p>{`${feed}の中身`}</p>),
      RecentDocuments: Promise.resolve(<p>最近のドキュメント</p>),
    };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Gives a component what the build gives one it puts in a chunk of its own:
 * all of them, but where the route says otherwise. A match of such a route is
 * drawn as pending first, whether its chunk is there or not.
 */
function splitAsBuilt(router: Router) {
  const routes: AnyRoute[] = Object.values(router.routesById);
  for (const { id, options } of routes) {
    const { component, codeSplitGroupings: split = [["component"]] } = options;
    if (id === rootRouteId || component === undefined) continue;
    if (!split.flat().includes("component")) continue;
    Object.assign(component, { preload: async () => {} });
  }
}

const open = (path: string) => openApp(path, splitAsBuilt);

const loaded = (feed: Feed) => screen.findByText(`${feed}の中身`);
const skeleton = () => document.querySelector("[data-skeleton]");

/** Goes somewhere over a slow session check, up to the screen that waits. */
async function goSlowly(go: () => unknown) {
  const answer = holdSession();
  await act(async () => void go());
  await waitFor(() => expect(skeleton()).not.toBeNull());
  return async (shown: () => Promise<unknown>) => {
    await act(async () => answer());
    await waitFor(() => expect(skeleton()).toBeNull());
    await shown();
  };
}

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const field = (name: string) =>
  screen.getByRole<HTMLInputElement>("textbox", { name });
const toTimeline = (router: Router) => router.navigate({ to: "/" });
const leave = async (router: Router) => {
  await act(() => router.navigate({ to: "/trash" }));
  await loaded("Trash");
};

describe("the timeline, when the list comes after a slow session check", () => {
  it("keeps the calendar's sheet open on the day picked in it", async () => {
    const router = await open("/trash");
    const arrive = await goSlowly(() => toTimeline(router));
    press("日付を指定");
    const sheet = screen.getByRole("dialog", { name: "日付を指定" });
    fireEvent.click(within(sheet).getByRole("button", { name: "6月13日" }));

    await arrive(() => loaded("Timeline"));
    expect(screen.getByRole("dialog")).toBe(sheet);
    fireEvent.click(
      within(sheet).getByRole("button", { name: /13日.*に移動/ }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-06-13" }),
    );
  });

  it("keeps the filter's field with what was typed in it and the focus", async () => {
    const router = await open("/trash");
    const arrive = await goSlowly(() => toTimeline(router));
    press("タイムラインを絞り込む");
    const input = field("タイムラインを絞り込む");
    fireEvent.change(input, { target: { value: "散歩" } });

    await arrive(() => loaded("Timeline"));
    expect(field("タイムラインを絞り込む")).toBe(input);
    expect(input.value).toBe("散歩");
    expect(document.activeElement).toBe(input);
  });

  it("keeps the sheet and the field when the list has failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const router = await open("/trash");
    online = false;
    const arrive = await goSlowly(() => toTimeline(router));
    press("タイムラインを絞り込む");
    const input = field("タイムラインを絞り込む");
    fireEvent.change(input, { target: { value: "散歩" } });
    press("日付を指定");
    const sheet = screen.getByRole("dialog", { name: "日付を指定" });

    await arrive(() => screen.findByText(/読み込めませんでした/));
    expect(screen.getByRole("dialog")).toBe(sheet);
    expect(field("タイムラインを絞り込む")).toBe(input);
    expect(input.value).toBe("散歩");
  });

  it("keeps the sheet while the timeline goes to another day, slowly or not", async () => {
    const router = await open("/");
    await loaded("Timeline");
    press("日付を指定");
    const sheet = screen.getByRole("dialog");
    const goTo = (date: string) =>
      router.navigate({ to: "/", search: { date } });

    await act(() => goTo("2026-06-12"));
    await loaded("Timeline");
    expect(screen.getByRole("dialog")).toBe(sheet);

    const arrive = await goSlowly(() => goTo("2026-06-11"));
    expect(screen.getByRole("dialog")).toBe(sheet);
    await arrive(() => loaded("Timeline"));
    expect(screen.getByRole("dialog")).toBe(sheet);
  });

  it("starts with the sheet and the field closed when it is opened again", async () => {
    const router = await open("/");
    await loaded("Timeline");
    press("タイムラインを絞り込む");
    press("日付を指定");
    expect(screen.getByRole("dialog")).toBeTruthy();
    const closed = () => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
    };

    await leave(router);
    closed();
    await act(async () => router.history.back());
    await loaded("Timeline");
    closed();

    await leave(router);
    const arrive = await goSlowly(() =>
      router.navigate({ to: "/", search: { date: "2026-06-12" } }),
    );
    closed();
    await arrive(() => loaded("Timeline"));
    closed();
  });

  it("puts the recent documents under the calendar, whichever came first", async () => {
    const calendar = () => screen.getByRole("button", { name: "前の月" });
    const inOrder = async () => {
      const recent = await screen.findByText("最近のドキュメント");
      const { DOCUMENT_POSITION_FOLLOWING } = Node;
      expect(calendar().compareDocumentPosition(recent)).toBe(
        DOCUMENT_POSITION_FOLLOWING,
      );
    };
    const router = await open("/");
    await inOrder();

    await leave(router);
    const arrive = await goSlowly(() =>
      router.navigate({ to: "/", search: { date: "2026-06-12" } }),
    );
    const waiting = calendar();
    await arrive(() => loaded("Timeline"));
    await inOrder();
    expect(calendar()).toBe(waiting);
  });

  it("gives the page its title once the list has come", async () => {
    // Vitest leaves the stylesheets' addresses empty, which React reports.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const router = await open("/trash");
    render(
      <RouterContextProvider router={router}>
        <HeadContent />
      </RouterContextProvider>,
    );
    expect(document.title).toBe("ゴミ箱 — fog");
    const arrive = await goSlowly(() => toTimeline(router));
    await arrive(() => loaded("Timeline"));
    expect(document.title).toBe("タイムライン — fog");
  });

  it("stands under the one title of the screen while it waits", async () => {
    const router = await open("/trash");
    await goSlowly(() => toTimeline(router));
    const titles = screen.getAllByRole("heading", { level: 1 });
    expect(titles.map((title) => title.textContent)).toEqual(["タイムライン"]);
  });
});

describe("the search, when the results come after a slow session check", () => {
  it("keeps what was typed since and the topics' sheet", async () => {
    const router = await open("/trash");
    const arrive = await goSlowly(() =>
      router.navigate({ to: "/search", search: { q: "朝" } }),
    );
    const input = field("メモとドキュメントを検索");
    fireEvent.change(input, { target: { value: "朝の散歩" } });
    press("トピックで絞り込む");
    const sheet = screen.getByRole("dialog");

    await arrive(() => loaded("Search"));
    expect(field("メモとドキュメントを検索")).toBe(input);
    expect(input.value).toBe("朝の散歩");
    expect(screen.getByRole("dialog")).toBe(sheet);
  });
});
