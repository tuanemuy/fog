import {
  type AnyRoute,
  createMemoryHistory,
  RouterProvider,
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
import { getRouter } from "@/router";

// The production router and its screens as the build splits them, over a
// session check that answers on cue: what is judged is what the reader has
// begun around a list when the wait for the list ends.

const mocks = vi.hoisted(() => {
  // The screens' freshness and the router's logging are production's.
  vi.stubEnv("DEV", false);
  return {
    checkSession: (): Promise<unknown> => Promise.resolve(),
    answer: (_feed: string | undefined): unknown => null,
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      // A screen's function is known by the feed it renders.
      handler: (run: unknown) => async () =>
        mocks.answer(/(Timeline|Search|Trash)Feed/.exec(`${run}`)?.[1]),
    };
    return builder;
  },
}));

vi.mock("@/presentation/authState", () => ({
  readAuthStateFn: () => mocks.checkSession(),
}));

vi.mock("@/components/layout/shellData", () => ({
  loadShellFn: async () => ({ account: null, today: "2026-06-18" }),
}));

const signedIn = async () => ({ authenticated: true });

beforeEach(() => {
  mocks.checkSession = signedIn;
  mocks.answer = (feed) =>
    feed === undefined
      ? { config: null }
      : {
          [feed]: Promise.resolve(<p>{`${feed}の中身`}</p>),
          RecentDocuments: Promise.resolve(<p>最近のドキュメント</p>),
        };
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  // jsdom has none, and the router scrolls the shell's frame.
  Element.prototype.scrollTo = () => {};
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Gives a component what the build gives one it puts in a chunk of its own:
 * all of them, but where the route says otherwise. A match of such a route is
 * drawn as pending first, whether its chunk is there or not.
 */
function splitAsBuilt(routes: readonly AnyRoute[]) {
  for (const { id, options } of routes) {
    const { component, codeSplitGroupings: split = [["component"]] } = options;
    if (id === rootRouteId || component === undefined) continue;
    if (!split.flat().includes("component")) continue;
    Object.assign(component, { preload: async () => {} });
  }
}

async function open(path: string) {
  const router = getRouter();
  router.update({
    ...router.options,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  splitAsBuilt(Object.values(router.routesById));
  // The document around the page is the browser's here.
  Object.assign(router.routeTree.options, { shellComponent: undefined });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  return router;
}
type Router = Awaited<ReturnType<typeof open>>;

const loaded = (feed: string) => screen.findByText(`${feed}の中身`);
const skeleton = () => document.querySelector("[data-skeleton]");

/** Goes somewhere over a slow session check, up to the screen that waits. */
async function goSlowly(go: () => unknown) {
  let answer = () => {};
  mocks.checkSession = () =>
    new Promise((resolve) => {
      answer = () => resolve({ authenticated: true });
    });
  await act(async () => void go());
  await waitFor(() => expect(skeleton()).not.toBeNull());
  return async (feed: string) => {
    mocks.checkSession = signedIn;
    await act(async () => answer());
    await waitFor(() => expect(skeleton()).toBeNull());
    await loaded(feed);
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

    await arrive("Timeline");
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

    await arrive("Timeline");
    expect(field("タイムラインを絞り込む")).toBe(input);
    expect(input.value).toBe("散歩");
    expect(document.activeElement).toBe(input);
  });

  it("keeps the month the rail's calendar was turned to", async () => {
    const router = await open("/trash");
    const arrive = await goSlowly(() => toTimeline(router));
    press("前の月");
    expect(screen.getByText("2026年 5月")).toBeTruthy();

    await arrive("Timeline");
    expect(screen.getByText("2026年 5月")).toBeTruthy();
  });

  it("keeps the sheet and the field while the timeline goes to another day, slowly or not", async () => {
    const router = await open("/");
    await loaded("Timeline");
    press("タイムラインを絞り込む");
    const input = field("タイムラインを絞り込む");
    fireEvent.change(input, { target: { value: "散歩" } });
    press("日付を指定");
    const sheet = screen.getByRole("dialog");
    const kept = () => {
      expect(screen.getByRole("dialog")).toBe(sheet);
      expect(field("タイムラインを絞り込む")).toBe(input);
      expect(input.value).toBe("散歩");
    };
    const goTo = (date: string) =>
      router.navigate({ to: "/", search: { date } });

    await act(() => goTo("2026-06-12"));
    await loaded("Timeline");
    kept();

    const arrive = await goSlowly(() => goTo("2026-06-11"));
    kept();
    await arrive("Timeline");
    kept();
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
    await arrive("Timeline");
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
    await arrive("Timeline");
    await inOrder();
    expect(calendar()).toBe(waiting);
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

    await arrive("Search");
    expect(field("メモとドキュメントを検索")).toBe(input);
    expect(input.value).toBe("朝の散歩");
    expect(screen.getByRole("dialog")).toBe(sheet);
  });
});
