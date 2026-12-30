import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLoaderData,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type ReactElement, Suspense, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { SourceMemos } from "@/components/documents/SourceMemos";
import { useLandingFocus } from "@/components/layout/useLandingFocus";
import { HistorySubjectMissing } from "@/components/memoHistory/HistorySubject";
import { RevisionHistory } from "@/components/memoHistory/RevisionHistory";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { RelatedMemos } from "@/components/topics/RelatedMemos";
import { Deferred } from "@/components/ui/Deferred";
import { AppServerError } from "@/presentation/errorResponse";

type Input<T> = { data: T };

const mocks = vi.hoisted(() => ({
  loadMemoToEditFn:
    vi.fn<(input: Input<{ memoId: string }>) => Promise<unknown>>(),
  editMemoFn: vi.fn<(input: Input<unknown>) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: mocks.loadMemoToEditFn,
  editMemoFn: mocks.editMemoFn,
}));

vi.mock("@/components/memoHistory/actions", () => ({
  diffMemoRevisionsFn: vi.fn(),
  rollbackMemoFn: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

const MEMO = {
  id: "m1",
  body: "鴨川を歩くなら、\n朝のうちに。",
  postedAt: new Date("2026-06-18T01:24:00Z"),
  updatedAt: new Date("2026-06-18T01:24:00Z"),
  latestRevisionNumber: 3,
  version: 4,
};
const FOUND = { state: "found", memo: MEMO };
const SAVED = {
  result: "saved",
  memo: { ...MEMO, body: "書き直した", version: 5 },
  conflict: null,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function Row({ memoId = "m1" }: Readonly<{ memoId?: string }>) {
  const open = useOpenMemo();
  return (
    <button
      type="button"
      onClick={(event) => open(memoId, event.currentTarget)}
    >
      {memoId}の抜粋
    </button>
  );
}

/** Resolves once the page's own first load is over, as on a page in use. */
async function draw() {
  const drawn = await renderWithRouter(withShell(<Row />), { path: "/search" });
  await waitFor(() =>
    expect(drawn.router.state.resolvedLocation).toBeDefined(),
  );
  return drawn;
}

const row = () => screen.getByRole("button", { name: "m1の抜粋" });
const press = () => fireEvent.click(row());
const dialog = () => screen.queryByRole("dialog", { name: "メモを編集" });
const editor = () =>
  screen.findByRole<HTMLTextAreaElement>("textbox", { name: "メモの本文" });
const submit = (name = "保存") =>
  within(dialog() as HTMLElement).getByRole<HTMLButtonElement>("button", {
    name,
  });
const cancel = () =>
  fireEvent.click(
    within(dialog() as HTMLElement).getByRole("button", { name: "キャンセル" }),
  );
/** Lets an answer that was given, or dropped, reach the screen. */
const settle = () => act(async () => {});

describe("opening a memo named by another screen", () => {
  it("shows at once that it is loading, then the whole body with when it was posted", async () => {
    const answer = deferred<unknown>();
    mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
    const { router } = await draw();
    const before = router.state.location.href;
    press();
    const loading = dialog() as HTMLElement;
    expect(within(loading).getByRole("status").textContent).toBe("読み込み中…");
    expect(within(loading).queryByRole("textbox")).toBeNull();
    expect(submit().disabled).toBe(true);
    expect(mocks.loadMemoToEditFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });

    answer.resolve(FOUND);
    const textarea = await editor();
    expect(textarea.value).toBe(MEMO.body);
    expect(document.activeElement).toBe(textarea);
    expect(dialog()?.textContent).toContain("6月18日　10:24");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(submit().disabled).toBe(false);
    expect(router.state.location.href).toBe(before);
  });

  it("never leaves the screen bare between loading and the editor", async () => {
    const answer = deferred<unknown>();
    mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
    await draw();
    press();
    const bare: boolean[] = [];
    const observer = new MutationObserver(() => {
      bare.push(document.querySelector("dialog[open]") === null);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    answer.resolve(FOUND);
    await editor();
    observer.disconnect();
    expect(bare.length).toBeGreaterThan(0);
    expect(bare).not.toContain(true);
  });

  it("opens one editor however often a row is pressed", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    await renderWithRouter(
      withShell(
        <>
          <Row />
          <Row memoId="m2" />
        </>,
      ),
    );
    act(() => {
      press();
      press();
      fireEvent.click(screen.getByRole("button", { name: "m2の抜粋" }));
    });
    await editor();
    expect(mocks.loadMemoToEditFn.mock.calls).toEqual([
      [{ data: { memoId: "m1" } }],
    ]);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("gives the focus back to the row, and reads the memo anew the next time", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    await draw();
    press();
    fireEvent.change(await editor(), { target: { value: "捨てる" } });
    cancel();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(row());
    expect(mocks.editMemoFn).not.toHaveBeenCalled();

    mocks.loadMemoToEditFn.mockResolvedValue({
      state: "found",
      memo: { ...MEMO, body: "別の端末で書いた" },
    });
    press();
    expect((await editor()).value).toBe("別の端末で書いた");
  });

  it("saves on the version it read, says so and refetches the screen under it", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    mocks.editMemoFn.mockResolvedValue(SAVED);
    const { router } = await draw();
    const before = router.state.location.href;
    const invalidate = vi.spyOn(router, "invalidate");
    press();
    fireEvent.change(await editor(), { target: { value: "書き直した" } });
    fireEvent.click(submit());
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(mocks.editMemoFn).toHaveBeenCalledWith({
      data: { memoId: "m1", body: "書き直した", expectedVersion: 4 },
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(row());
    expect(toastsShown()).toEqual(["メモを保存しました"]);
    expect(router.state.location.href).toBe(before);
  });

  it("keeps what is written when a refetch takes the row away under it", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    let refetch = () => {};
    function Screen() {
      const [there, setThere] = useState(true);
      refetch = () => setThere(false);
      return there ? <Row /> : <p>何もない</p>;
    }
    const { router } = await renderWithRouter(withShell(<Screen />));
    press();
    fireEvent.change(await editor(), { target: { value: "書きかけ" } });
    act(() => refetch());
    await act(() => router.invalidate());
    expect(screen.getByText("何もない")).toBeTruthy();
    expect((await editor()).value).toBe("書きかけ");
  });

  it("refuses to run outside the shell", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Row />)).toThrow(/MemoOpenerProvider/);
    quiet.mockRestore();
  });
});

describe("a memo that cannot be opened", () => {
  it.each([
    ["trashed", "指定されたメモはゴミ箱にあります"],
    ["notFound", "指定されたメモが見つかりません"],
  ])(
    "says that it is %s and stays on the refetched screen",
    async (state, text) => {
      mocks.loadMemoToEditFn.mockResolvedValue({ state });
      const { router } = await draw();
      const before = router.state.location.href;
      const invalidate = vi.spyOn(router, "invalidate");
      press();
      await waitFor(() => expect(toastsShown()).toEqual([text]));
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(row());
      expect(invalidate).toHaveBeenCalledTimes(1);
      expect(router.state.location.href).toBe(before);
    },
  );

  it("says why the read failed and offers 再試行, which loads and then opens", async () => {
    // An answer of the wrong shape is a failure, not a memo.
    mocks.loadMemoToEditFn.mockResolvedValueOnce({ status: 500 });
    await draw();
    press();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("メモを読み込めませんでした。");
    expect(submit().disabled).toBe(true);

    mocks.loadMemoToEditFn.mockRejectedValueOnce(
      new AppServerError({ kind: "unauthorized", code: null, message: "x" }),
    );
    const retry = within(alert).getByRole("button", { name: "再試行" });
    retry.focus();
    fireEvent.click(retry);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      within(dialog() as HTMLElement).getByRole("status").textContent,
    ).toBe("読み込み中…");
    const second = await screen.findByRole("alert");
    expect(second.textContent).toContain("認証が必要です");
    // The button that had the focus went with the first failure.
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement?.contains(second)).toBe(true);
    });

    mocks.loadMemoToEditFn.mockResolvedValueOnce(FOUND);
    fireEvent.click(within(second).getByRole("button", { name: "再試行" }));
    expect((await editor()).value).toBe(MEMO.body);
    expect(toastsShown()).toEqual([]);
  });

  it.each([
    ["a memo", FOUND],
    ["a trashed one", { state: "trashed" }],
    ["a failure", { status: 500 }],
  ])("drops %s that arrives after the editor was closed", async (_, late) => {
    const answer = deferred<unknown>();
    mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
    const { router } = await draw();
    const invalidate = vi.spyOn(router, "invalidate");
    press();
    cancel();
    expect(document.activeElement).toBe(row());
    answer.resolve(late);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toastsShown()).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("a row that leaves the screen under the editor", () => {
  const LINE = { memoId: "m1", snippet: "抜粋", postedAt: MEMO.postedAt };
  const related = (deleted: boolean) => (
    <RelatedMemos memos={[{ ...LINE, deleted }]} />
  );
  const sources = (deleted: boolean) => (
    <SourceMemos memos={[{ ...LINE, deleted, linkedAt: MEMO.postedAt }]} />
  );
  const history = (
    <RevisionHistory
      memoId="m1"
      memo={{ body: MEMO.body, postedAt: MEMO.postedAt, isTrashed: false }}
      revisions={[
        {
          revisionNumber: 1,
          createdAt: MEMO.postedAt,
          actor: { kind: "user" },
        },
      ]}
    />
  );
  const historyGone = (
    <HistorySubjectMissing title="メモが見つかりません">
      <a href="/">タイムラインへ →</a>
    </HistorySubjectMissing>
  );

  /**
   * One screen as its route draws it: the loader hands over what streams in,
   * and a reload keeps the old content until the answer to it is there.
   */
  async function drawStreamed(first: ReactElement) {
    let content: Promise<ReactElement> = Promise.resolve(first);
    const root = createRootRoute({ component: () => withShell(<Outlet />) });
    const page = createRoute({
      getParentRoute: () => root,
      path: "/",
      staleTime: Number.POSITIVE_INFINITY,
      loader: () => ({ content }),
      component: function Page() {
        const loaded: { content: Promise<ReactElement> } = useLoaderData({
          strict: false,
        });
        return (
          <>
            <h1>画面</h1>
            <Suspense fallback={null}>
              <Deferred promise={loaded.content} />
            </Suspense>
          </>
        );
      },
    });
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await router.load();
    await act(async () => {
      render(<RouterProvider router={router} />);
    });
    return {
      router,
      /** What the next reload answers, once it is told to. */
      answerWith: (next: ReactElement) => {
        const answer = deferred<ReactElement>();
        content = answer.promise;
        return () => act(async () => answer.resolve(next));
      },
    };
  }

  const open = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole("button", { name }));

  it.each([
    ["関連メモ", related, /抜粋$/],
    ["元になったメモ", sources, /抜粋$/],
  ])(
    "keeps the focus in %s when the refetch tells the memo is deleted",
    async (name, section, button) => {
      mocks.loadMemoToEditFn.mockResolvedValue({ state: "trashed" });
      const { answerWith } = await drawStreamed(section(false));
      const arrive = answerWith(section(true));
      open(button);
      await waitFor(() => expect(toastsShown()).toHaveLength(1));
      await settle();
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: button }),
      );
      await arrive();
      expect(screen.getByText("削除済みのメモ")).toBeTruthy();
      expect(screen.queryByRole("button", { name: button })).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole("region", { name }),
        ),
      );
    },
  );

  it.each([
    ["the memo above it", "メモを開く"],
    ["the right column", "6月18日 10:24のメモを開く"],
  ])(
    "goes to the heading when the whole history is replaced, opened from %s",
    async (_, button) => {
      mocks.loadMemoToEditFn.mockResolvedValue({ state: "trashed" });
      const { answerWith } = await drawStreamed(history);
      const arrive = answerWith(historyGone);
      open(button);
      await waitFor(() => expect(toastsShown()).toHaveLength(1));
      await arrive();
      expect(screen.getByText("メモが見つかりません")).toBeTruthy();
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole("heading", { name: "画面" }),
        ),
      );
    },
  );

  it("finds a place on closing when the row had left before", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const { router, answerWith } = await drawStreamed(related(false));
    const arrive = answerWith(related(true));
    open(/抜粋$/);
    await editor();
    await act(() => router.invalidate());
    await arrive();
    expect(document.activeElement).toBe(await editor());
    cancel();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "関連メモ" }),
      ),
    );
  });

  it("leaves a focus that the reader has moved on where it is", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue({ state: "trashed" });
    const { answerWith } = await drawStreamed(
      <>
        {related(false)}
        <button type="button">ほか</button>
      </>,
    );
    const arrive = answerWith(
      <>
        {related(true)}
        <button type="button">ほか</button>
      </>,
    );
    open(/抜粋$/);
    await waitFor(() => expect(toastsShown()).toHaveLength(1));
    const other = screen.getByRole("button", { name: "ほか" });
    other.focus();
    await arrive();
    expect(screen.getByText("削除済みのメモ")).toBeTruthy();
    await settle();
    expect(document.activeElement).toBe(other);
  });
});

describe("leaving the screen the editor was opened over", () => {
  let arrive: () => void = () => {};

  function Root() {
    useLandingFocus();
    return withShell(<Outlet />);
  }

  /** `/search` was reached from `/`, whose loader answers on `arrive`. */
  async function drawScreens() {
    const root = createRootRoute({ component: Root });
    let slow = false;
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: "/",
          // Read anew by the way back, not drawn from the cache.
          gcTime: 0,
          loader: () =>
            slow
              ? new Promise<void>((resolve) => {
                  arrive = resolve;
                })
              : undefined,
          component: () => <h1>タイムライン</h1>,
        }),
        createRoute({
          getParentRoute: () => root,
          path: "/search",
          component: () => (
            <>
              <h1>検索</h1>
              <Row />
            </>
          ),
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
      defaultPendingMs: 0,
      defaultPendingMinMs: 0,
      defaultPendingComponent: () => <h1>読み込み中</h1>,
    });
    await router.load();
    render(<RouterProvider router={router} />);
    await act(() => router.navigate({ href: "/search" }));
    slow = true;
    await screen.findByRole("button", { name: "m1の抜粋" });
    return router;
  }

  const back = async (router: Awaited<ReturnType<typeof drawScreens>>) => {
    act(() => router.history.back());
    await waitFor(() => expect(dialog()).toBeNull());
    expect(screen.queryByRole("heading", { name: "タイムライン" })).toBeNull();
    await act(async () => arrive());
    return screen.findByRole("heading", { name: "タイムライン" });
  };

  it("closes with the browser's back, before the next screen is there, and leaves the focus to that screen", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const router = await drawScreens();
    press();
    await editor();
    const heading = await back(router);
    expect(dialog()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("opens nothing over the next screen when the memo comes only then", async () => {
    const answer = deferred<unknown>();
    mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
    const router = await drawScreens();
    press();
    await back(router);
    answer.resolve(FOUND);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  /** jsdom knows no `inert`: behind a modal dialog nothing takes the focus. */
  const blockFocusBehindDialog = () => {
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
      this: HTMLElement,
      options,
    ) {
      const modal = document.querySelector("dialog[open]");
      if (modal === null || modal.contains(this)) focus.call(this, options);
    });
  };

  /** Saves, and goes back to `/` before the answer is there. */
  async function leaveWhileSaving() {
    blockFocusBehindDialog();
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const answer = deferred<unknown>();
    mocks.editMemoFn.mockReturnValueOnce(answer.promise);
    const router = await drawScreens();
    press();
    fireEvent.change(await editor(), { target: { value: "書き直した" } });
    fireEvent.click(submit());
    act(() => router.history.back());
    await waitFor(() => expect(router.state.status).toBe("pending"));
    expect(submit("保存中").disabled).toBe(true);
    const finishMove = async () => {
      await act(async () => arrive());
      await screen.findByRole("heading", { name: "タイムライン" });
      await waitFor(() => expect(router.state.status).toBe("idle"));
    };
    return { router, answer, finishMove };
  }

  it("waits for a save under way, says that it went through and leaves the focus to the next screen", async () => {
    const { answer, finishMove } = await leaveWhileSaving();
    await finishMove();
    expect((await editor()).value).toBe("書き直した");
    expect(toastsShown()).toEqual([]);
    answer.resolve(SAVED);
    await waitFor(() => expect(toastsShown()).toEqual(["メモを保存しました"]));
    expect(dialog()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "タイムライン" }),
      ),
    );
  });

  const CONFLICT = {
    result: "conflict",
    memo: { ...MEMO, body: "別の端末で書いた", version: 7 },
    conflict: {
      currentBody: "別の端末で書いた",
      currentVersion: 7,
      latestRevision: {
        revisionNumber: 4,
        actor: { kind: "user" },
        createdAt: new Date("2026-06-18T02:00:00Z"),
      },
    },
  };

  it.each([
    [
      "a failure",
      "before",
      { status: 500 },
      /保存できませんでした。/,
      "再試行",
    ],
    ["a failure", "after", { status: 500 }, /保存できませんでした。/, "再試行"],
    ["a conflict", "before", CONFLICT, /^編集中に/, "上書き保存"],
    ["a conflict", "after", CONFLICT, /^編集中に/, "上書き保存"],
  ])(
    "keeps what is written with %s that comes %s the next screen, until the move after",
    async (_, when, given, reason, button) => {
      const { router, answer, finishMove } = await leaveWhileSaving();
      if (when === "after") await finishMove();
      answer.resolve(given);
      expect((await screen.findByRole("alert")).textContent).toMatch(reason);
      if (when === "before") await finishMove();
      const textarea = await editor();
      expect(textarea.value).toBe("書き直した");
      await waitFor(() => expect(document.activeElement).toBe(textarea));
      expect(submit(button).disabled).toBe(false);

      await act(() => router.navigate({ href: "/search" }));
      await waitFor(() => expect(dialog()).toBeNull());
    },
  );

  /** `/search` on its way to `/topics`, which it reaches on `release`. */
  async function drawOnItsWay() {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const { router } = await draw();
    let release: () => void = () => {};
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { "/topics": topics } = router.routesByPath;
    Object.assign(topics.options, {
      loader: () => waiting,
      pendingMs: 60_000,
    });
    act(() => {
      void router.navigate({ to: "/topics" });
    });
    press();
    await editor();
    return async () => {
      await act(async () => release());
      await waitFor(() => expect(router.state.status).toBe("idle"));
      expect(router.state.location.pathname).toBe("/topics");
    };
  }

  it("closes when a navigation already under way arrives", async () => {
    const finishMove = await drawOnItsWay();
    await finishMove();
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it("stays when such a navigation arrives while a save is on its way", async () => {
    const finishMove = await drawOnItsWay();
    const answer = deferred<unknown>();
    mocks.editMemoFn.mockReturnValueOnce(answer.promise);
    fireEvent.change(await editor(), { target: { value: "書き直した" } });
    fireEvent.click(submit());
    await finishMove();
    answer.resolve({ status: 500 });
    await screen.findByRole("alert");
    expect((await editor()).value).toBe("書き直した");
  });

  it("closes when the same screen goes to another search, and not when it reloads", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const { router } = await draw();
    press();
    await editor();
    await act(() => router.invalidate());
    expect(dialog()).not.toBeNull();
    await act(() => router.navigate({ to: "/search", search: { q: "朝" } }));
    await waitFor(() => expect(dialog()).toBeNull());
  });
});
