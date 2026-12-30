import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "@/router";

// The production router and its screens, over server functions that answer on
// cue: what is judged is which visit asks the server, and what it shows.

type Feed = "Timeline" | "Topics" | "Search";

const mocks = vi.hoisted(() => {
  // The screens' freshness and the router's logging are production's.
  vi.stubEnv("DEV", false);
  return {
    answer: (_feed: string | undefined): Promise<unknown> => Promise.resolve(),
    checkSession: () => Promise.resolve({ authenticated: true }),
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
      handler: (run: unknown) => () =>
        mocks.answer(/(Timeline|Topics|Search|Trash)Feed/.exec(`${run}`)?.[1]),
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

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

/** A feed the server failed to render: the call answers, the drawing throws. */
function Broken(): ReactNode {
  throw new Error("the stream failed");
}

type Answer = (page: ReactNode) => Promise<ReactNode>;
const works: Answer = (page) => Promise.resolve(page);

/** Every load of a screen by its feed, in order. */
let asked: string[];
const asks = (feed: Feed) => asked.filter((other) => other === feed).length;

/** Whether the calls of the screens under test get an answer. */
let online: boolean;
const cut = () => {
  online = false;
};
const mend = () => {
  online = true;
};

/** What the calls that are answered stream. */
let list: Answer;
let recentDocuments: Answer;

beforeEach(() => {
  asked = [];
  mend();
  list = works;
  recentDocuments = works;
  mocks.checkSession = () => Promise.resolve({ authenticated: true });
  mocks.answer = async (feed) => {
    if (feed === undefined) return { config: null };
    if (feed === "Trash") {
      return { Trash: Promise.resolve(<p>ゴミ箱の中身</p>) };
    }
    asked.push(feed);
    if (!online) return offline();
    return {
      [feed]: list(<p>{`${feed} ${asks(feed as Feed)}`}</p>),
      RecentDocuments: recentDocuments(<p>最近のドキュメント</p>),
    };
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  // jsdom has none, and the router scrolls the shell's frame.
  Element.prototype.scrollTo = () => {};
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function open(path: string) {
  const router = getRouter();
  router.update({
    ...router.options,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  // The document around the page is the browser's here.
  Object.assign(router.routeTree.options, { shellComponent: undefined });
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
  return router;
}
type Router = Awaited<ReturnType<typeof open>>;

type Screen = {
  feed: Feed;
  path: string;
  failure: string;
  /** What stands around the list whatever becomes of it. */
  frame: () => HTMLElement;
  go: (router: Router) => Promise<void>;
  preload: (router: Router) => Promise<unknown>;
};

const SCREENS: [name: string, screen: Screen][] = [
  [
    "the timeline",
    {
      feed: "Timeline",
      path: "/",
      failure: "読み込めませんでした",
      frame: () => screen.getByRole("button", { name: "前の月" }),
      go: (router) => router.navigate({ to: "/" }),
      preload: (router) => router.preloadRoute({ to: "/" }),
    },
  ],
  [
    "the topics",
    {
      feed: "Topics",
      path: "/topics",
      failure: "読み込めませんでした",
      frame: () =>
        screen.getAllByRole("button", {
          name: "新規トピック",
        })[0] as HTMLElement,
      go: (router) => router.navigate({ to: "/topics" }),
      preload: (router) => router.preloadRoute({ to: "/topics" }),
    },
  ],
  [
    "the search",
    {
      feed: "Search",
      path: "/search?q=朝",
      failure: "検索できませんでした",
      frame: () =>
        screen.getByRole("textbox", { name: "メモとドキュメントを検索" }),
      go: (router) => router.navigate({ to: "/search", search: { q: "朝" } }),
      preload: (router) =>
        router.preloadRoute({ to: "/search", search: { q: "朝" } }),
    },
  ],
];

const idle = (router: Router) =>
  waitFor(() => expect(router.state.status).toBe("idle"));
const leave = async (router: Router) => {
  await act(() => router.navigate({ to: "/trash" }));
  expect(await screen.findByText("ゴミ箱の中身")).toBeTruthy();
  await idle(router);
};
const failedWith = async (failure: string) => {
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(failure);
};
const retry = () => screen.getByRole("button", { name: "再試行" });

/** Every way back to a screen that was left. */
const RETURNS: [name: string, go: (router: Router, to: Screen) => unknown][] = [
  ["the browser's back", (router) => router.history.back()],
  ["its link", (router, to) => to.go(router)],
];

describe.each(SCREENS)("%s", (_name, target) => {
  const { feed, path, failure, frame } = target;

  it("is loaded when it is opened after its preload has failed", async () => {
    const router = await open("/trash");
    cut();
    await act(() => target.preload(router));
    expect(asks(feed)).toBe(1);
    mend();
    await act(() => target.go(router));
    expect(await screen.findByText(`${feed} 2`)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(asks(feed)).toBe(2);
  });

  it("is shown as it was preloaded when that went well", async () => {
    const router = await open("/trash");
    await act(() => target.preload(router));
    await act(() => target.go(router));
    expect(await screen.findByText(`${feed} 1`)).toBeTruthy();
    await leave(router);
    act(() => router.history.back());
    expect(await screen.findByText(`${feed} 1`)).toBeTruthy();
    expect(asks(feed)).toBe(1);
  });

  it.each(RETURNS)(
    "is loaded again by %s after it has failed",
    async (_way, go) => {
      cut();
      const router = await open(path);
      await failedWith(failure);
      expect(frame()).toBeTruthy();
      mend();
      await leave(router);
      await act(async () => void go(router, target));
      expect(await screen.findByText(`${feed} 2`)).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(asks(feed)).toBe(2);
    },
  );

  it("waits, and does not show the old failure, while the session is checked on the way back", async () => {
    cut();
    const router = await open(path);
    await failedWith(failure);
    mend();
    await leave(router);
    let answer = () => {};
    mocks.checkSession = () =>
      new Promise((resolve) => {
        answer = () => resolve({ authenticated: true });
      });
    act(() => router.history.back());
    await waitFor(frame);
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => answer());
    expect(await screen.findByText(`${feed} 2`)).toBeTruthy();
  });

  it("fails again while the connection is still lost, and 再試行 brings it", async () => {
    cut();
    const router = await open(path);
    await failedWith(failure);
    await leave(router);
    await act(() => target.go(router));
    await waitFor(() => expect(asks(feed)).toBe(2));
    await failedWith(failure);
    expect(frame()).toBeTruthy();
    mend();
    fireEvent.click(retry());
    expect(await screen.findByText(`${feed} 3`)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is loaded again by its own link while its failure is on the screen", async () => {
    cut();
    const router = await open(path);
    await failedWith(failure);
    const around = frame();
    mend();
    await act(() => target.go(router));
    expect(await screen.findByText(`${feed} 2`)).toBeTruthy();
    // Replaced in place: what stands around the list never left.
    expect(frame()).toBe(around);
  });

  it("is loaded again after a failure that only the drawing met", async () => {
    list = () => Promise.resolve(<Broken />);
    const router = await open(path);
    await failedWith(failure);
    list = works;
    await leave(router);
    act(() => router.history.back());
    expect(await screen.findByText(`${feed} 2`)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the timeline's side card", () => {
  it.each<[string, Answer]>([
    ["did not come", offline],
    ["could not be drawn", () => Promise.resolve(<Broken />)],
  ])("is asked for again on the way back when it %s", async (_how, answer) => {
    recentDocuments = answer;
    const router = await open("/");
    expect(await screen.findByText("Timeline 1")).toBeTruthy();
    expect(screen.queryByText("最近のドキュメント")).toBeNull();
    recentDocuments = works;
    await leave(router);
    act(() => router.history.back());
    expect(await screen.findByText("最近のドキュメント")).toBeTruthy();
  });
});

const field = () =>
  screen.getByRole<HTMLInputElement>("textbox", {
    name: "メモとドキュメントを検索",
  });
const searchFor = async (keyword: string) => {
  fireEvent.change(field(), { target: { value: keyword } });
  await act(async () => {
    fireEvent.submit(field().closest("form") as HTMLFormElement);
  });
};

describe("a search made before", () => {
  it("is made anew when it is the one on the screen, with the field left alone", async () => {
    const router = await open("/search?q=朝");
    expect(await screen.findByText("Search 1")).toBeTruthy();
    const input = field();
    input.focus();
    await searchFor("朝");
    expect(await screen.findByText("Search 2")).toBeTruthy();
    expect(field()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(router.history.length).toBe(1);
  });

  it("is made anew after others, and the browser's back shows the results as they were", async () => {
    const router = await open("/search?q=朝");
    expect(await screen.findByText("Search 1")).toBeTruthy();
    await searchFor("昼");
    expect(await screen.findByText("Search 2")).toBeTruthy();
    await searchFor("夜");
    expect(await screen.findByText("Search 3")).toBeTruthy();
    await searchFor("朝");
    expect(await screen.findByText("Search 4")).toBeTruthy();
    act(() => router.history.back());
    expect(await screen.findByText("Search 3")).toBeTruthy();
    act(() => router.history.back());
    expect(await screen.findByText("Search 2")).toBeTruthy();
    expect(asks("Search")).toBe(4);
  });
});
