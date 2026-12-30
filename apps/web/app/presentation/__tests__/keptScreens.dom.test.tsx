import {
  type AnyRoute,
  createMemoryHistory,
  notFound,
  RouterProvider,
  redirect,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type ReactNode, use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { MemoEntry } from "@/components/timeline/MemoEntry";
import { AppServerError } from "@/presentation/errorResponse";
import { useOpenChanged } from "@/presentation/useOpenChanged";
import { getRouter } from "@/router";

// The production router and route tree, over server functions that answer on
// cue: what is judged is what a failed reload leaves on the screen.

const mocks = vi.hoisted(() => {
  // The screens' freshness and the router's logging are production's.
  vi.stubEnv("DEV", false);
  return {
    answer: (_call: string): Promise<unknown> => Promise.resolve(),
    loadShell: (): Promise<unknown> => Promise.resolve(),
    checkSession: () => Promise.resolve({ authenticated: true }),
    readRequest: (): Promise<unknown> => Promise.resolve(),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (run: unknown) => () => mocks.answer(`${run}`),
    };
    return builder;
  },
}));

vi.mock("@/presentation/authState", () => ({
  readAuthStateFn: () => mocks.checkSession(),
}));
vi.mock("@/components/layout/shellData", () => ({
  loadShellFn: () => mocks.loadShell(),
}));
vi.mock("@/components/aiClients/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/aiClients/actions")>()),
  readAuthorizationRequestFn: () => mocks.readRequest(),
}));

const lost = () => new TypeError("Failed to fetch");

/** How a load goes wrong, by where the connection was lost. */
type Cut = "the call" | "the promise" | "the whole tree" | "a part of the tree";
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
const missingPart = () =>
  ({
    $$typeof: Symbol.for("react.lazy"),
    _payload: { status: "rejected" },
    _init: () => {
      throw lost();
    },
  }) as unknown as ReactNode;

const content = (page: ReactNode, cut: Cut | null): Promise<ReactNode> => {
  if (cut === "the promise") return Promise.reject(lost());
  if (cut === "the whole tree") {
    return Promise.resolve(streamed(Promise.reject(lost())));
  }
  if (cut === "a part of the tree") {
    return Promise.resolve(
      streamed(
        Promise.resolve(
          <div>
            {page}
            {missingPart()}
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
let loads: number;
/** When the content of a load has come, once its call is answered. */
let arrival: (load: number) => Promise<void>;
/** What a screen's load streams; the number tells one load from the next. */
let page: (load: number) => ReactNode;
let recentDocuments: () => Promise<ReactNode>;

beforeEach(() => {
  cut = null;
  refusal = lost;
  loads = 0;
  arrival = async () => {};
  page = (load) => (
    <>
      <p>{`${load}回目の内容`}</p>
      <Draft />
    </>
  );
  recentDocuments = async () => <p>最近のドキュメント</p>;
  mocks.checkSession = async () => ({ authenticated: true });
  mocks.loadShell = async () => ({ account: null, today: "2026-06-18" });
  mocks.readRequest = async () => ({
    ok: true,
    clientName: "Claude",
    email: "a@example.com",
  });
  mocks.answer = async (call) => {
    const name = /(\w+): (?:\(0, *)?\w*\.?renderServerComponent/.exec(call);
    if (name?.[1] === undefined) return { config: null };
    loads += 1;
    if (cut === "the call") throw refusal();
    const load = loads;
    const where = cut;
    const streaming = arrival(load).then(() => content(page(load), where));
    streaming.catch(() => {});
    return {
      [name[1]]: streaming,
      RecentDocuments: recentDocuments(),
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
  "/_app/": "/",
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

describe("a reload that fails", () => {
  it("is tested here for every route that loads something", () => {
    const { routesById } = getRouter();
    const loading = (Object.values(routesById) as AnyRoute[])
      .filter((route) => route.options.loader !== undefined)
      .map((route) => route.id);
    expect(loading.sort()).toEqual([...Object.keys(SCREENS), ...PLAIN].sort());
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
    mocks.answer = async (call) => {
      if (call.includes("Document:")) throw redirect({ to: "/trash" });
      return answer(call);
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

describe("a screen of several parts", () => {
  it("keeps the part that failed, beside the one that came", async () => {
    const router = await open("/");
    const card = await screen.findByText("最近のドキュメント");
    recentDocuments = () => Promise.reject(lost());
    await reload(router);
    expect(await screen.findByText("2回目の内容")).toBeTruthy();
    await notice();
    expect(card.isConnected).toBe(true);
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
