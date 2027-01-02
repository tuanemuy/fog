import { type AnyRoute, notFound, redirect } from "@tanstack/react-router";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type ReactNode, use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Feed,
  answers as mocks,
  open,
  type Router,
  serve,
} from "./productionRoutes";

const { ScreenHeader } = await import("@/components/layout/PageHeader");
const { MemoEntry } = await import("@/components/timeline/MemoEntry");
const { useLoadedAt } = await import("@/components/ui/Loaded");
const { useOpenMemo } = await import("@/components/timeline/MemoOpener");
const { requireSessionBeforeLoad } = await import("@/presentation/authGuard");
const { AppServerError } = await import("@/presentation/errorResponse");
const { useOpenChanged } = await import("@/presentation/useOpenChanged");
const { getRouter } = await import("@/router");

// The production router and route tree, over server functions that answer on
// cue: what is judged is what a failed reload leaves on the screen.
//
// Limit: the streamed tree, and the `digest` that marks a failure of the
// server, imitate what `@tanstack/react-start-rsc` and React's decoder hand to
// the browser. Check a new version of either by hand (`serverTree.tsx`).

const lost = () => new TypeError("Failed to fetch");

/** How a load goes wrong, by where the connection was lost. */
type Cut = "the call" | "the promise" | "the whole tree" | "a part of the tree";
/** Where the server can fail while it renders, once the call is answered. */
type Rendered = Extract<Cut, "the whole tree" | "a part of the tree">;
const CUTS: Cut[] = [
  "the call",
  "the promise",
  "the whole tree",
  "a part of the tree",
];

/**
 * An element as `renderServerComponent` hands it to the browser: there at once,
 * while its tree is still being read.
 */
function streamed(tree: Promise<ReactNode>): ReactNode {
  tree.catch(() => {});
  const getTree = () => use(tree);
  const Drawn = () => getTree();
  return new Proxy(<Drawn />, {
    get: (element, key) =>
      key === Symbol.for("tanstack.rsc.getTree")
        ? getTree
        : Reflect.get(element, key),
  });
}

/** A part of a tree that did not come, as React's decoder leaves it there. */
const missingPart = (why: unknown) =>
  ({
    $$typeof: Symbol.for("react.lazy"),
    _payload: { status: "rejected" },
    _init: () => {
      throw why;
    },
  }) as unknown as ReactNode;

/**
 * What the browser gets of anything the server throws while it renders: that it
 * did, and nothing of what it was.
 */
const failedOnServer = () =>
  Object.assign(
    new Error("An error occurred in the Server Components render."),
    { digest: "" },
  );

const content = (
  page: ReactNode,
  cut: Cut | null,
  why: unknown,
): Promise<ReactNode> => {
  if (cut === "the promise") return Promise.reject(lost());
  if (cut === "the whole tree") {
    return Promise.resolve(streamed(Promise.reject(why)));
  }
  if (cut === "a part of the tree") {
    return Promise.resolve(
      streamed(
        Promise.resolve(
          <div>
            {page}
            {missingPart(why)}
          </div>,
        ),
      ),
    );
  }
  return Promise.resolve(streamed(Promise.resolve(page)));
};

function Draft() {
  const [value, setValue] = useState("");
  return (
    <input
      aria-label="書きかけの欄"
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}

let cut: Cut | null;
/** What a cut call answers with. */
let refusal: () => unknown;
/** Why a cut tree did not come. */
let undrawn: () => unknown;
let loads: number;
/** When the content of a load has come, once its call is answered. */
let arrival: (load: number) => Promise<void>;
/** What a screen's load streams; the number tells one load from the next. */
let page: (load: number) => ReactNode;
let recentDocuments: () => Promise<ReactNode>;

beforeEach(() => {
  cut = null;
  refusal = lost;
  undrawn = lost;
  loads = 0;
  arrival = async () => {};
  page = (load) => (
    <>
      <p>{`${load}回目の内容`}</p>
      <Draft />
    </>
  );
  recentDocuments = async () => <p>最近のドキュメント</p>;
  serve(async (feed: Feed) => {
    loads += 1;
    if (cut === "the call") throw refusal();
    const load = loads;
    const where = cut;
    const streaming = arrival(load).then(() =>
      content(page(load), where, undrawn()),
    );
    streaming.catch(() => {});
    return { [feed]: streaming, RecentDocuments: recentDocuments() };
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const reload = (router: Router) => act(() => router.invalidate());
const NOTICE = /^最新の内容を読み込めませんでした。/;
const notice = () => screen.findByText(NOTICE);
const noNotice = () =>
  waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
/** The screen's own failure, in place of what it had to show. */
const routeError = () => screen.findByText("読み込めませんでした");
const pause = () => act(() => new Promise((done) => setTimeout(done, 50)));

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const retry = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
  });
const draft = () => screen.findByLabelText<HTMLInputElement>("書きかけの欄");
const write = (field: HTMLElement) =>
  fireEvent.change(field, { target: { value: "書きかけ" } });

/** Every route with a loader, and where to open it. */
const SCREENS: Record<string, string> = {
  "/_app/_timeline/": "/",
  "/_app/topics": "/topics",
  "/_app/search/": "/search?q=朝",
  "/_app/settings": "/settings",
  "/_app/settings_/ai-clients": "/settings/ai-clients",
  "/_app/settings_/login-methods": "/settings/login-methods",
  "/_app/settings_/password": "/settings/password",
  "/_app/settings_/retention": "/settings/retention",
  "/_app/trash": "/trash",
  "/_app/topics_/$topicId": "/topics/t1",
  "/_app/topics_/$topicId_/documents/new": "/topics/t1/documents/new",
  "/_app/documents_/$documentId": "/documents/d1",
  "/_app/documents_/$documentId_/edit": "/documents/d1/edit",
  "/_app/documents_/$documentId_/history": "/documents/d1/history",
  "/_app/memos_/$memoId/history": "/memos/m1/history",
  "/_auth/_authenticated/password-reset/done": "/password-reset/done",
};
/** Loaders of plain data, each with a test of its own below. */
const PLAIN = ["/_app", "/_auth/_authenticated/ai-clients/authorize"];
/** Their content brings the header along, as a topic's page does. */
const OWN_HEADER = [
  "/_app/topics_/$topicId",
  "/_app/topics_/$topicId_/documents/new",
];

/** The routes from the root to this one. */
const chainOf = (route: AnyRoute): AnyRoute[] =>
  route.parentRoute === undefined
    ? [route]
    : [...chainOf(route.parentRoute as AnyRoute), route];

describe("a reload that fails", () => {
  it("is tested here for every route that loads something", () => {
    const { routesById } = getRouter();
    const loading = (Object.values(routesById) as AnyRoute[])
      .filter((route) => route.options.loader !== undefined)
      .map((route) => route.id);
    expect(loading.sort()).toEqual([...Object.keys(SCREENS), ...PLAIN].sort());
  });

  // The session is asked for again after some failures, and a user without one
  // is sent to the login: right only where a session is needed to begin with.
  it("is of a route that needs a session", () => {
    const routes = Object.values(getRouter().routesById) as AnyRoute[];
    for (const route of routes.filter(({ options }) => options.loader)) {
      const guards = chainOf(route).map(({ options }) => options.beforeLoad);
      expect(guards, route.id).toContain(requireSessionBeforeLoad);
    }
  });

  describe.each(Object.entries(SCREENS))("on %s", (id, path) => {
    it.each(CUTS)(
      "leaves the screen and what was written on it when %s is cut",
      async (where) => {
        const body = page;
        if (OWN_HEADER.includes(id)) {
          page = (load) => (
            <>
              <ScreenHeader title="題" />
              {body(load)}
            </>
          );
        }
        const router = await open(path);
        const field = await draft();
        write(field);
        cut = where;
        await reload(router);
        await waitFor(() => expect(loads).toBe(2));
        await notice();
        expect(await draft()).toBe(field);
        expect(field.value).toBe("書きかけ");
        expect(screen.getByText("1回目の内容")).toBeTruthy();
        expect(screen.queryByText("読み込めませんでした")).toBeNull();
        expect(screen.queryByText("検索できませんでした")).toBeNull();
      },
    );
  });

  it("leaves the memo being written, over any screen, when it was the shell's", async () => {
    const router = await open("/trash");
    fireEvent.click(
      screen.getAllByRole("button", { name: "メモを書く" })[0] as HTMLElement,
    );
    const body = screen.getByRole("textbox", { name: "メモの本文" });
    write(body);
    mocks.loadShell = () => Promise.reject(lost());
    await reload(router);
    await notice();
    expect(screen.getByRole("textbox", { name: "メモの本文" })).toBe(body);
    expect(screen.getByDisplayValue("書きかけ")).toBe(body);
    // Under the dialog until it is closed, and then in reach.
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    fireEvent.click(await screen.findByRole("button", { name: "破棄する" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("alert").textContent).toMatch(NOTICE);
  });

  it("leaves the memo being edited in the list", async () => {
    page = () => (
      <MemoEntry
        memo={{
          id: "m1",
          body: "もとの本文",
          postedAt: new Date("2026-06-18T01:24:00Z"),
          updatedAt: new Date("2026-06-18T01:24:00Z"),
          latestRevisionNumber: 1,
          version: 1,
          sourceDocuments: [],
        }}
        onDelete={() => {}}
        onSaved={() => {}}
      />
    );
    const router = await open("/");
    fireEvent.click(await screen.findByRole("button", { name: "メモの操作" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "メモの操作" })).getByRole(
        "button",
        { name: "編集" },
      ),
    );
    const editing = screen.getByRole("dialog", { name: "メモを編集" });
    write(within(editing).getByRole("textbox", { name: "メモの本文" }));
    cut = "the promise";
    await reload(router);
    await notice();
    expect(screen.getByRole("dialog", { name: "メモを編集" })).toBe(editing);
    expect(within(editing).getByDisplayValue("書きかけ")).toBeTruthy();
    expect(screen.getByText("もとの本文")).toBeTruthy();
    expect(console.error).toHaveBeenCalledWith("Route error");
  });

  it.each(CUTS)(
    "leaves the sheet around the timeline's list, with the day picked in it, when %s is cut",
    async (where) => {
      const router = await open("/");
      write(await draft());
      fireEvent.click(screen.getByRole("button", { name: "日付を指定" }));
      const sheet = screen.getByRole("dialog", { name: "日付を指定" });
      fireEvent.click(within(sheet).getByRole("button", { name: "6月13日" }));
      cut = where;
      mocks.loadShell = () => Promise.reject(lost());
      await reload(router);
      await notice();
      expect(screen.getByRole("dialog")).toBe(sheet);
      expect(
        within(sheet).getByRole("button", { name: /13日.*に移動/ }),
      ).toBeTruthy();
      expect((await draft()).value).toBe("書きかけ");
    },
  );

  it.each(CUTS)(
    "leaves the words typed over the results of a search when %s is cut",
    async (where) => {
      const router = await open("/search?q=朝");
      write(await draft());
      const words = screen.getByRole<HTMLInputElement>("textbox", {
        name: "メモとドキュメントを検索",
      });
      fireEvent.change(words, { target: { value: "朝の散歩" } });
      cut = where;
      mocks.loadShell = () => Promise.reject(lost());
      await reload(router);
      await notice();
      expect(words.isConnected).toBe(true);
      expect(words.value).toBe("朝の散歩");
      expect((await draft()).value).toBe("書きかけ");
    },
  );

  it("leaves a screen outside the shell, which has the notice too", async () => {
    const router = await open("/ai-clients/authorize?request=r1");
    const allow = await screen.findByRole("button", { name: /許可/ });
    mocks.readRequest = () => Promise.reject(lost());
    await reload(router);
    await notice();
    expect(allow.isConnected).toBe(true);
    expect(console.error).toHaveBeenCalledWith("Route error");
  });

  // jsdom applies no CSS: that it is out of sight is a browser check.
  it("gives way to a failure in the screen's own place, which has 再試行 too", async () => {
    const router = await open("/trash");
    await draft();
    mocks.loadShell = () => Promise.reject(lost());
    await reload(router);
    expect(
      (await notice()).closest("[class*=':has([data-load-failed])']"),
    ).not.toBeNull();
    expect(document.querySelector("[data-load-failed]")).toBeNull();
    cut = "the call";
    await act(() => router.navigate({ to: "/settings" }));
    const failure = await routeError();
    expect(failure.closest("[data-load-failed]")).not.toBeNull();
  });

  it("does not read as if the change before it had failed", async () => {
    const router = await open("/trash");
    cut = "the call";
    await reload(router);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "最新の内容を読み込めませんでした。通信環境を確認してください。再試行",
    );
  });
});

describe("再試行 in the notice", () => {
  it("waits in its place, brings what is new, and goes", async () => {
    const router = await open("/trash");
    const field = await draft();
    write(field);
    cut = "the call";
    await reload(router);
    await notice();
    cut = null;
    const answer = deferred();
    arrival = () => answer.promise;
    screen.getByRole("button", { name: "再試行" }).focus();
    await retry();
    expect(await screen.findByText("読み込み中…")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    // What the focus was on has gone; the place it was in has not.
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByText("1回目の内容")).toBeTruthy();
    await act(async () => answer.resolve());
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    await noNotice();
    expect(screen.queryByText("読み込み中…")).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(field.value).toBe("書きかけ");
  });

  it("says so again when it fails again", async () => {
    const router = await open("/");
    cut = "a part of the tree";
    await reload(router);
    await notice();
    await retry();
    await waitFor(() => expect(loads).toBe(3));
    await notice();
    expect(screen.getByText("1回目の内容")).toBeTruthy();
  });

  it.each(["a reload of something else", "one that succeeds at once"])(
    "leaves the focus in its place when %s takes the button away",
    async (which) => {
      const router = await open("/trash");
      await draft();
      cut = "the call";
      await reload(router);
      await notice();
      const button = screen.getByRole("button", { name: "再試行" });
      button.focus();
      cut = null;
      const answer = deferred();
      if (which === "a reload of something else") {
        arrival = () => answer.promise;
        await reload(router);
        expect(await screen.findByText("読み込み中…")).toBeTruthy();
      } else {
        answer.resolve();
        await reload(router);
      }
      expect(button.isConnected).toBe(false);
      expect(document.activeElement).not.toBe(document.body);
      await act(async () => answer.resolve());
      await noNotice();
      expect(document.activeElement).not.toBe(document.body);
    },
  );

  it.each(["elsewhere", "nowhere"])(
    "leaves a focus that is %s alone",
    async (where) => {
      const router = await open("/trash");
      await draft();
      cut = "the call";
      await reload(router);
      await notice();
      const elsewhere = screen.getAllByRole("button", {
        name: "メモを書く",
      })[0] as HTMLElement;
      if (where === "elsewhere") elsewhere.focus();
      const focused = document.activeElement;
      cut = null;
      await reload(router);
      await noNotice();
      expect(document.activeElement).toBe(focused);
    },
  );

  it("reloads the shell when it was the shell's", async () => {
    let asked = 0;
    const router = await open("/trash");
    mocks.loadShell = async () => {
      asked += 1;
      if (asked === 1) throw lost();
      return { account: null, today: "2026-06-19" };
    };
    await reload(router);
    await notice();
    await retry();
    await noNotice();
    expect(asked).toBe(2);
  });
});

describe("a memo edited over another screen", () => {
  const MEMO = {
    id: "m1",
    body: "もとの本文",
    postedAt: new Date("2026-06-18T01:24:00Z"),
    updatedAt: new Date("2026-06-18T01:24:00Z"),
    latestRevisionNumber: 1,
    version: 1,
    sourceDocuments: [],
  };
  function Row() {
    const openMemo = useOpenMemo();
    return (
      <button type="button" onClick={(e) => openMemo("m1", e.currentTarget)}>
        メモの行
      </button>
    );
  }
  const editor = () => screen.queryByRole("dialog", { name: "メモを編集" });
  const press = (name: string) =>
    act(async () => {
      fireEvent.click(
        within(editor() as HTMLElement).getByRole("button", { name }),
      );
    });

  const openEditor = async (path: string) => {
    if (path === "/topics/t1") {
      page = () => (
        <>
          <ScreenHeader title="題" />
          <Row />
        </>
      );
    }
    const router = await open(path);
    fireEvent.click(await screen.findByRole("button", { name: "メモの行" }));
    return router;
  };
  const body = () => screen.findByRole("textbox", { name: "メモの本文" });

  beforeEach(() => {
    page = () => <Row />;
    mocks.loadMemo = async () => ({ state: "found", memo: MEMO });
    mocks.saveMemo = async () => ({
      result: "saved",
      memo: { ...MEMO, body: "書きかけ", version: 2 },
      conflict: null,
    });
  });

  it.each(["/search?q=朝", "/topics/t1", "/documents/d1", "/memos/m1/history"])(
    "stays with what is written while %s cannot be reloaded, and says so once closed",
    async (path) => {
      const router = await openEditor(path);
      write(await body());
      const dialog = editor();
      cut = "the promise";
      mocks.loadShell = () => Promise.reject(lost());
      await reload(router);
      await notice();
      expect(editor()).toBe(dialog);
      expect(screen.getByDisplayValue("書きかけ")).toBeTruthy();
      // The save goes through, and only the reload after it does not.
      await press("保存");
      await waitFor(() => expect(editor()).toBeNull());
      expect(screen.getByText("メモを保存しました")).toBeTruthy();
      expect(screen.getByRole("button", { name: "メモの行" })).toBeTruthy();
      await notice();
      cut = null;
      mocks.loadShell = async () => ({ account: null, today: "2026-06-18" });
      await retry();
      await noNotice();
    },
  );

  it("tells its own failure to open in itself, and not above the screen", async () => {
    mocks.loadMemo = () => Promise.reject(lost());
    await openEditor("/topics/t1");
    expect(
      await within(editor() as HTMLElement).findByText(
        /^メモを読み込めませんでした。/,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(NOTICE)).toBeNull();
    mocks.loadMemo = async () => ({ state: "found", memo: MEMO });
    await press("再試行");
    expect((await body()).textContent).toBe("もとの本文");
    expect(loads).toBe(1);
  });

  it.each([
    ["while it is written in", false],
    ["while its save is on its way", true],
  ])(
    "closes %s when the reload finds that the session has ended",
    async (_when, saving) => {
      const router = await openEditor("/topics/t1");
      write(await body());
      const answer = deferred();
      const save = mocks.saveMemo;
      mocks.saveMemo = () => answer.promise.then(save);
      if (saving) await press("保存");
      mocks.checkSession = vi
        .fn(async () => ({ authenticated: false }))
        .mockResolvedValueOnce({ authenticated: true });
      cut = "a part of the tree";
      undrawn = failedOnServer;
      await reload(router);
      await waitFor(() =>
        expect(router.state.location.pathname).toBe("/login"),
      );
      expect(editor()).toBeNull();
      await act(async () => answer.resolve());
      expect(router.state.location.pathname).toBe("/login");
      expect(screen.queryByText("メモを保存しました")).toBeNull();
    },
  );
});

describe("what was done on the screen is laid over the loads before it", () => {
  function Began() {
    return <p>{`開始 ${useLoadedAt()}`}</p>;
  }
  const began = async () =>
    Number((await screen.findByText(/^開始/)).textContent?.slice(3));

  // One that was asked for before a change and answered after it is older than
  // the change, however late its answer.
  it.each([
    "/",
    "/topics",
    "/trash",
    "/settings/retention",
    "/password-reset/done",
  ])("with the time that a load of %s was asked for", async (path) => {
    page = () => <Began />;
    const router = await open(path);
    const first = await began();
    await pause();
    const answer = mocks.answer;
    const call = deferred();
    mocks.answer = async (feed) => {
      await call.promise;
      return answer(feed);
    };
    void router.invalidate();
    await pause();
    const changed = Date.now();
    await pause();
    await act(async () => call.resolve());
    await waitFor(async () => expect(await began()).toBeGreaterThan(first));
    expect(await began()).toBeLessThan(changed);
  });
});

describe("the room a scroll leaves for the header", () => {
  const room = () =>
    document.documentElement.style.getPropertyValue("--space-notice");
  let measure: () => void;

  beforeEach(() => {
    measure = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe() {
          measure();
        }
        disconnect() {
          measure = () => {};
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("grows by the notice while it is there, and with it", async () => {
    const height = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockReturnValue(84);
    const router = await open("/");
    await draft();
    expect(room()).toBe("");
    cut = "the call";
    await reload(router);
    await notice();
    expect(room()).toBe("84px");
    height.mockReturnValue(108);
    act(() => measure());
    expect(room()).toBe("108px");
    // jsdom applies no CSS: that the row is as high is a browser check.
    const answer = deferred();
    arrival = () => answer.promise;
    cut = "the promise";
    await retry();
    const row = await screen.findByText("読み込み中…");
    expect(row.closest(".min-h-notice")).not.toBeNull();
    await act(async () => answer.resolve());
    await notice();
    expect(document.querySelector(".min-h-notice")).toBeNull();
    cut = null;
    await reload(router);
    await noNotice();
    expect(room()).toBe("");
  });
});

describe("what a failed reload left", () => {
  it.each([
    ["/trash", "/settings"],
    ["/topics", "/trash"],
  ])(
    "is not taken for new when %s is opened again",
    async (path, elsewhere) => {
      const router = await open(path);
      await draft();
      cut = "the call";
      await reload(router);
      await notice();
      cut = null;
      await act(() => router.navigate({ to: elsewhere }));
      expect(await screen.findByText("3回目の内容")).toBeTruthy();
      await noNotice();
      act(() => router.history.back());
      expect(await screen.findByText("4回目の内容")).toBeTruthy();
      expect(screen.queryByText("1回目の内容")).toBeNull();
    },
  );

  it("is there with the notice when a screen seen before is opened after a change", async () => {
    const router = await open("/trash");
    const field = await draft();
    write(field);
    await act(() => router.navigate({ to: "/settings" }));
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
    await reload(router);
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    cut = "the promise";
    act(() => router.history.back());
    expect(await screen.findByText("1回目の内容")).toBeTruthy();
    await notice();
    expect(screen.getByText("1回目の内容")).toBeTruthy();
    expect(screen.queryByText("読み込めませんでした")).toBeNull();
    cut = null;
    await retry();
    expect(await screen.findByText("5回目の内容")).toBeTruthy();
    await noNotice();
  });

  it("is loaded again by the next move when it is the shell's, and not by a preload", async () => {
    const router = await open("/trash");
    const loadShell = vi.fn(() => Promise.reject(lost()));
    mocks.loadShell = loadShell;
    await reload(router);
    await notice();
    expect(loadShell).toHaveBeenCalledTimes(1);
    await act(() => router.preloadRoute({ to: "/settings" }));
    expect(loadShell).toHaveBeenCalledTimes(1);
    mocks.loadShell = async () => ({ account: null, today: "2026-06-18" });
    await act(() => router.navigate({ to: "/settings" }));
    await noNotice();
  });
});

describe("the screen of what was just changed", () => {
  function Save() {
    const open = useOpenChanged();
    return (
      <button
        type="button"
        onClick={() =>
          void open({
            to: "/documents/$documentId",
            params: { documentId: "d1" },
          })
        }
      >
        保存
      </button>
    );
  }

  it("does not open as it was before the change when it cannot be loaded", async () => {
    const content = page;
    const router = await open("/documents/d1");
    await screen.findByText("1回目の内容");
    page = () => <Save />;
    await act(() =>
      router.navigate({
        to: "/documents/$documentId/edit",
        params: { documentId: "d1" },
      }),
    );
    const save = await screen.findByRole("button", { name: "保存" });
    page = content;
    cut = "the call";
    await act(async () => fireEvent.click(save));
    await routeError();
    expect(router.state.location.pathname).toBe("/documents/d1");
    expect(screen.queryByText("1回目の内容")).toBeNull();
    cut = null;
    await retry();
    expect(await screen.findByText(/回目の内容/)).toBeTruthy();
  });

  it("is what a screen left before is not: that one stays, with what is begun on it", async () => {
    const router = await open("/documents/d1");
    await draft();
    await act(() => router.navigate({ to: "/trash" }));
    await screen.findByText("2回目の内容");
    await reload(router);
    const answer = deferred();
    arrival = () => answer.promise;
    cut = "the promise";
    await act(() =>
      router.navigate({
        to: "/documents/$documentId",
        params: { documentId: "d1" },
      }),
    );
    const field = await draft();
    write(field);
    await act(async () => answer.resolve());
    await notice();
    expect(await draft()).toBe(field);
    expect(field.value).toBe("書きかけ");
  });
});

describe("what is not kept", () => {
  const KEPT = "1回目の内容";

  it("goes to the login once the session has ended", async () => {
    const router = await open("/trash");
    await screen.findByText(KEPT);
    mocks.checkSession = async () => ({ authenticated: false });
    await reload(router);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(screen.queryByText(KEPT)).toBeNull();
  });

  describe("a session that ended after the check", () => {
    const RENDERED: Rendered[] = ["the whole tree", "a part of the tree"];

    /** The check lets the reload through; whoever asks after it is told. */
    const endAfterCheck = () => {
      const checkSession = vi
        .fn(async () => ({ authenticated: false }))
        .mockResolvedValueOnce({ authenticated: true });
      mocks.checkSession = checkSession;
      return checkSession;
    };

    it.each(
      ["/documents/d1", "/", "/password-reset/done"].flatMap((path) =>
        RENDERED.map((where) => [path, where] as const),
      ),
    )(
      "goes to the login from %s when the server found it in %s",
      async (path, where) => {
        const router = await open(path);
        await screen.findByText(KEPT);
        endAfterCheck();
        cut = where;
        undrawn = failedOnServer;
        await reload(router);
        await waitFor(() =>
          expect(router.state.location.pathname).toBe("/login"),
        );
        expect(router.state.location.search).toEqual(
          path === "/" ? {} : { redirect: path },
        );
        expect(screen.queryByText(KEPT)).toBeNull();
        // Nor is it there for whoever signs in next.
        mocks.checkSession = async () => ({ authenticated: true });
        cut = null;
        await act(async () => router.history.push(path));
        expect(await screen.findByText("3回目の内容")).toBeTruthy();
        expect(screen.queryByText(KEPT)).toBeNull();
      },
    );

    it.each([
      ["is there", async () => ({ authenticated: true })],
      ["cannot be asked for", () => Promise.reject(lost())],
    ])(
      "is no reason to leave when the session %s",
      async (_what, checkSession) => {
        const router = await open("/documents/d1");
        await screen.findByText(KEPT);
        mocks.checkSession = checkSession;
        cut = "a part of the tree";
        undrawn = failedOnServer;
        await reload(router);
        await notice();
        expect(screen.getByText(KEPT)).toBeTruthy();
        expect(router.state.location.pathname).toBe("/documents/d1");
      },
    );

    it("is not asked for again for a screen that was left", async () => {
      const router = await open("/documents/d1");
      await screen.findByText(KEPT);
      const answer = deferred();
      arrival = (load) => (load === 2 ? answer.promise : Promise.resolve());
      cut = "the whole tree";
      undrawn = failedOnServer;
      await reload(router);
      cut = null;
      await act(() => router.navigate({ to: "/trash" }));
      expect(await screen.findByText("3回目の内容")).toBeTruthy();
      const checkSession = vi.fn(async () => ({ authenticated: false }));
      mocks.checkSession = checkSession;
      await act(async () => answer.resolve());
      await pause();
      expect(checkSession).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/trash");
    });

    it.each(CUTS)(
      "is not asked for again when the connection was lost in %s",
      async (where) => {
        const router = await open("/documents/d1");
        await screen.findByText(KEPT);
        const checkSession = endAfterCheck();
        cut = where;
        await reload(router);
        await notice();
        expect(checkSession).toHaveBeenCalledTimes(1);
      },
    );
  });

  it.each(["unauthorized", "forbidden", "notFound"] as const)(
    "gives way to an answer of %s",
    async (kind) => {
      const router = await open("/documents/d1/edit");
      await screen.findByText(KEPT);
      cut = "the call";
      refusal = () => new AppServerError({ kind, code: null, message: kind });
      await reload(router);
      await routeError();
      expect(screen.queryByText(KEPT)).toBeNull();
      expect(screen.queryByText(NOTICE)).toBeNull();
    },
  );

  it("gives way to a target that is gone", async () => {
    const router = await open("/documents/d1");
    await screen.findByText(KEPT);
    cut = "the call";
    refusal = () => notFound();
    await reload(router);
    expect(await screen.findByText("ページが見つかりません")).toBeTruthy();
    expect(screen.queryByText(KEPT)).toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("follows a redirect", async () => {
    const router = await open("/documents/d1");
    await screen.findByText(KEPT);
    const answer = mocks.answer;
    mocks.answer = async (feed) => {
      if (feed === "Document") throw redirect({ to: "/trash" });
      return answer(feed);
    };
    await reload(router);
    await waitFor(() => expect(router.state.location.pathname).toBe("/trash"));
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it.each([
    ["a redirect", () => redirect({ to: "/trash" })],
    ["not found", () => notFound()],
  ])(
    "gives way to %s in a load the screen did not wait for",
    async (_what, answer) => {
      const router = await open("/topics");
      await screen.findByText(KEPT);
      cut = "the call";
      refusal = answer;
      await reload(router);
      await routeError();
      expect(screen.queryByText(KEPT)).toBeNull();
      expect(screen.queryByText(NOTICE)).toBeNull();
    },
  );

  it.each(CUTS)(
    "says a first load has failed in the screen's place when %s is cut, and 再試行 brings it",
    async (where) => {
      cut = where;
      await open("/trash");
      await routeError();
      expect(screen.queryByText(NOTICE)).toBeNull();
      cut = null;
      await retry();
      expect(await screen.findByText("2回目の内容")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each(["/", "/trash"])(
    "goes back to the skeleton of %s while 再試行 loads what had failed",
    async (path) => {
      cut = "the promise";
      await open(path);
      await routeError();
      cut = null;
      const answer = deferred();
      arrival = () => answer.promise;
      await retry();
      await waitFor(() =>
        expect(document.querySelector("[data-skeleton]")).not.toBeNull(),
      );
      expect(screen.queryByRole("alert")).toBeNull();
      await act(async () => answer.resolve());
      expect(await screen.findByText("2回目の内容")).toBeTruthy();
    },
  );

  it.each(CUTS)(
    "keeps nothing of a screen that had failed when 再試行 fails too because %s is cut",
    async (where) => {
      cut = "the promise";
      const router = await open("/trash");
      await routeError();
      cut = where;
      await retry();
      await waitFor(() => expect(loads).toBe(2));
      await pause();
      await routeError();
      expect(screen.queryByText(NOTICE)).toBeNull();
      // Opened again, it is asked for again.
      cut = null;
      await act(() => router.navigate({ to: "/settings" }));
      expect(await screen.findByText("3回目の内容")).toBeTruthy();
      act(() => router.history.back());
      expect(await screen.findByText("4回目の内容")).toBeTruthy();
    },
  );

  it.each([
    ["/documents/d1", "/documents/d2"],
    ["/?date=2026-06-01", "/?date=2026-06-02"],
  ])("is never shown for another target (%s to %s)", async (from, to) => {
    const router = await open(from);
    await screen.findByText(KEPT);
    cut = "the promise";
    await act(async () => router.history.push(to));
    await routeError();
    expect(screen.queryByText(KEPT)).toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe("reloads that meet", () => {
  it("ends with the later one, whichever came first", async () => {
    const router = await open("/trash");
    await draft();
    const early = deferred();
    arrival = (load) => (load === 2 ? early.promise : Promise.resolve());
    await reload(router);
    await reload(router);
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    await act(async () => early.resolve());
    await pause();
    expect(screen.getByText("3回目の内容")).toBeTruthy();
    await noNotice();
  });

  it("does not say it is out of date once the later one has come", async () => {
    const router = await open("/trash");
    await draft();
    const early = deferred();
    arrival = (load) => (load === 2 ? early.promise : Promise.resolve());
    cut = "the promise";
    await reload(router);
    cut = null;
    await reload(router);
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    await act(async () => early.resolve());
    await pause();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText("3回目の内容")).toBeTruthy();
  });

  it("shows an earlier one that comes after a later one has failed, and still says it is out of date", async () => {
    const router = await open("/trash");
    const field = await draft();
    write(field);
    const early = deferred();
    arrival = (load) => (load === 2 ? early.promise : Promise.resolve());
    await reload(router);
    cut = "the promise";
    await reload(router);
    await waitFor(() => expect(loads).toBe(3));
    await act(async () => early.resolve());
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
    await notice();
    expect(field.value).toBe("書きかけ");
  });

  it("still says so when an earlier one fails last and the one between comes", async () => {
    const router = await open("/trash");
    await draft();
    const arrivals = [deferred(), deferred()];
    arrival = (load) => arrivals[load - 2]?.promise ?? Promise.resolve();
    cut = "the promise";
    await reload(router);
    cut = null;
    await reload(router);
    cut = "the promise";
    await reload(router);
    await waitFor(() => expect(loads).toBe(4));
    await pause();
    await act(async () => arrivals[0]?.resolve());
    await pause();
    await act(async () => arrivals[1]?.resolve());
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    await notice();
  });

  it("shows what has come while the next one is still asking for the session", async () => {
    const router = await open("/trash");
    await draft();
    const first = deferred();
    arrival = () => first.promise;
    await reload(router);
    mocks.checkSession = () => new Promise(() => {});
    act(() => void router.invalidate());
    await act(async () => first.resolve());
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
  });
});

describe("more reloads that meet", () => {
  /** Reloads that wait until they are told how they end, by their number. */
  const reloadAll = async (
    router: Router,
    ends: Record<number, Cut | null>,
  ) => {
    const answers = new Map(
      Object.keys(ends).map((load) => [Number(load), deferred()]),
    );
    arrival = async (load) => answers.get(load)?.promise;
    for (const end of Object.values(ends)) {
      cut = end;
      await reload(router);
    }
    cut = null;
    return async (load: number) => {
      await act(async () => answers.get(load)?.resolve());
      await pause();
    };
  };

  it("says it is out of date while the last one has failed, whatever came of the ones before", async () => {
    const router = await open("/topics");
    await draft();
    const finish = await reloadAll(router, {
      2: "the promise",
      3: null,
      4: "the promise",
    });
    await finish(4);
    await notice();
    await finish(2);
    await finish(3);
    expect(screen.getByText("3回目の内容")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(NOTICE);
    await act(() => router.navigate({ to: "/trash" }));
    expect(await screen.findByText("5回目の内容")).toBeTruthy();
    act(() => router.history.back());
    expect(await screen.findByText("6回目の内容")).toBeTruthy();
    await noNotice();
  });

  it("says nothing once the last one has come, whatever came of the ones before", async () => {
    const router = await open("/topics");
    await draft();
    const finish = await reloadAll(router, {
      2: "the promise",
      3: "the promise",
      4: null,
    });
    await finish(3);
    await finish(4);
    await finish(2);
    expect(screen.getByText("4回目の内容")).toBeTruthy();
    await noNotice();
  });

  it.each([2, 3])(
    "never puts an older list over a newer one that came with a failed part, and takes the newest of that part (%i first)",
    async (first) => {
      const cards: Record<number, () => Promise<ReactNode>> = {
        2: async () => <p>2回目のドキュメント</p>,
        3: () => Promise.reject(lost()),
      };
      const router = await open("/");
      await screen.findByText("最近のドキュメント");
      const answers = { 2: deferred(), 3: deferred() };
      arrival = async (load) => answers[load as 2 | 3]?.promise;
      recentDocuments = () => cards[loads]?.() ?? Promise.reject(lost());
      await reload(router);
      await reload(router);
      const finish = async (load: 2 | 3) => {
        await act(async () => answers[load].resolve());
        await pause();
      };
      await finish(first as 2 | 3);
      expect(screen.getByText(`${first}回目の内容`)).toBeTruthy();
      await finish(first === 2 ? 3 : 2);
      expect(screen.getByText("3回目の内容")).toBeTruthy();
      expect(screen.getByText("2回目のドキュメント")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toMatch(NOTICE);
    },
  );

  it("takes an older part that came late also after two newer ones have failed", async () => {
    const router = await open("/");
    await screen.findByText("最近のドキュメント");
    const late = deferred();
    recentDocuments = async () => {
      await late.promise;
      return <p>2回目のドキュメント</p>;
    };
    await reload(router);
    recentDocuments = () => Promise.reject(lost());
    await reload(router);
    expect(await screen.findByText("3回目の内容")).toBeTruthy();
    await reload(router);
    expect(await screen.findByText("4回目の内容")).toBeTruthy();
    await act(async () => late.resolve());
    expect(await screen.findByText("2回目のドキュメント")).toBeTruthy();
    expect(screen.getByText("4回目の内容")).toBeTruthy();
    await notice();
  });

  it("still takes what is shown for a failed load after an older one has come late", async () => {
    recentDocuments = () => Promise.reject(lost());
    const router = await open("/");
    await draft();
    const finish = await reloadAll(router, { 2: null, 3: null });
    await finish(3);
    await finish(2);
    expect(screen.getByText("3回目の内容")).toBeTruthy();
    recentDocuments = async () => <p>最近のドキュメント</p>;
    await act(() => router.navigate({ to: "/trash" }));
    expect(await screen.findByText("4回目の内容")).toBeTruthy();
    act(() => router.history.back());
    expect(await screen.findByText("5回目の内容")).toBeTruthy();
    expect(await screen.findByText("最近のドキュメント")).toBeTruthy();
  });

  it("keeps the newer of two that failed for the same part", async () => {
    const router = await open("/");
    await screen.findByText("最近のドキュメント");
    const answers = { 2: deferred(), 3: deferred(), 4: deferred() };
    arrival = async (load) => answers[load as 2 | 3 | 4]?.promise;
    recentDocuments = async () => <p>{`${loads}回目のドキュメント`}</p>;
    await reload(router);
    await reload(router);
    recentDocuments = () => Promise.reject(lost());
    await reload(router);
    for (const load of [4, 3, 2] as const) {
      await act(async () => answers[load].resolve());
      await pause();
    }
    expect(screen.getByText("4回目の内容")).toBeTruthy();
    expect(screen.getByText("3回目のドキュメント")).toBeTruthy();
    await notice();
  });
});

describe("a screen of several parts", () => {
  it("keeps the part that failed, beside the one that came", async () => {
    const router = await open("/");
    const card = await screen.findByText("最近のドキュメント");
    recentDocuments = () => Promise.reject(lost());
    await reload(router);
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
    await notice();
    expect(card.isConnected).toBe(true);
    recentDocuments = async () => <p>新しいドキュメント</p>;
    await retry();
    expect(await screen.findByText("新しいドキュメント")).toBeTruthy();
    await noNotice();
  });

  it("keeps the list also after the other part had failed before", async () => {
    recentDocuments = () => Promise.reject(lost());
    const router = await open("/");
    const field = await draft();
    write(field);
    cut = "the promise";
    await reload(router);
    await notice();
    expect(await draft()).toBe(field);
    expect(field.value).toBe("書きかけ");
  });
});

describe("the same search made again", () => {
  const heading = () =>
    screen.queryByRole("heading", { name: "「朝」の検索結果" });

  it("waits as a search does, and brings the results back if it fails", async () => {
    const router = await open("/search?q=朝");
    const field = await draft();
    field.focus();
    const answer = deferred();
    arrival = () => answer.promise;
    cut = "the promise";
    await reload(router);
    // The heading is the skeleton's: the results are not in sight.
    await waitFor(() => expect(heading()).not.toBeNull());
    expect(screen.queryByRole("textbox", { name: "書きかけの欄" })).toBeNull();
    expect(document.activeElement).not.toBe(field);
    await act(async () => answer.resolve());
    await notice();
    expect(heading()).toBeNull();
    expect(screen.getByRole("textbox", { name: "書きかけの欄" })).toBe(field);
    expect(screen.queryByText("検索できませんでした")).toBeNull();
  });
});
