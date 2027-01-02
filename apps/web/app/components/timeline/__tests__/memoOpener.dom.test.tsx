import {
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
import { type ComponentType, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { useLandingFocus } from "@/components/layout/useLandingFocus";
import { useEditMemo, useOpenMemo } from "@/components/timeline/MemoOpener";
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

/** Every save the held memo's list heard of. */
const onSaved = vi.fn();

/** A row of a list that holds the memo whole, as the timeline does. */
function HeldRow() {
  const edit = useEditMemo();
  return (
    <button
      type="button"
      onClick={(event) => {
        // What a browser does with the focus on a press; jsdom does not.
        event.currentTarget.focus();
        edit(MEMO, onSaved);
      }}
    >
      m1の抜粋
    </button>
  );
}

/** Resolves once the page's own first load is over, as on a page in use. */
async function draw(Pressed: ComponentType = Row) {
  const drawn = await renderWithRouter(withShell(<Pressed />), {
    path: "/search",
  });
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

  it("stays open through the rest of the double click that opened it", async () => {
    const answer = deferred<unknown>();
    mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
    await draw();
    const pressTwice = (name: string) => {
      const button = within(dialog() as HTMLElement).getByRole("button", {
        name,
      });
      // `false`: the press neither takes the focus nor submits the form.
      expect(fireEvent.mouseDown(button, { detail: 2 })).toBe(false);
      expect(fireEvent.click(button, { detail: 2 })).toBe(false);
    };
    press();
    pressTwice("キャンセル");
    answer.resolve(FOUND);
    await editor();
    pressTwice("キャンセル");
    pressTwice("保存");
    expect(dialog()).not.toBeNull();
    expect(mocks.editMemoFn).not.toHaveBeenCalled();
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

  it("closes an unchanged body without a word or a refetch", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    mocks.editMemoFn.mockResolvedValue({
      result: "unchanged",
      memo: MEMO,
      conflict: null,
    });
    const { router } = await draw();
    const invalidate = vi.spyOn(router, "invalidate");
    press();
    await editor();
    fireEvent.click(submit());
    await waitFor(() => expect(dialog()).toBeNull());
    expect(toastsShown()).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("keeps what is written when the memo went to the trash meanwhile, and offers 再試行", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    mocks.editMemoFn.mockRejectedValue(
      new AppServerError({
        kind: "notFound",
        code: "MEMO_NOT_FOUND",
        message: "x",
      }),
    );
    await draw();
    press();
    fireEvent.change(await editor(), { target: { value: "書きかけ" } });
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "対象が見つかりません",
    );
    expect((await editor()).value).toBe("書きかけ");
    expect(submit("再試行").disabled).toBe(false);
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
    cancel();
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("keeps what is written when the session has ended", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    mocks.editMemoFn.mockRejectedValue(sessionEnded());
    const { router } = await draw();
    press();
    fireEvent.change(await editor(), { target: { value: "書きかけ" } });
    fireEvent.click(submit());
    expectSessionEnded(await screen.findByRole("alert"));
    expect((await editor()).value).toBe("書きかけ");
    expect(submit("再試行").disabled).toBe(false);
    expect(router.state.location.pathname).toBe("/search");
  });

  it.each([
    ["by its id", Row],
    ["whole", HeldRow],
  ])("refuses to run outside the shell, %s", (_, Pressed) => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Pressed />)).toThrow(/MemoOpenerProvider/);
    quiet.mockRestore();
  });
});

describe("opening a memo its list holds whole", () => {
  it("opens the editor at once, without reading the memo", async () => {
    await draw(HeldRow);
    press();
    expect(
      within(dialog() as HTMLElement).getByRole<HTMLTextAreaElement>("textbox")
        .value,
    ).toBe(MEMO.body);
    expect(mocks.loadMemoToEditFn).not.toHaveBeenCalled();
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

  describe("when the refetch takes the row away", () => {
    /** A row whose place says that it is gone, or goes with it. */
    async function drawFading(
      gone: "told" | "left out",
      answer: Readonly<{ state: string }> = { state: "trashed" },
    ) {
      mocks.loadMemoToEditFn.mockResolvedValue(answer);
      let refetched = () => {};
      function Screen() {
        const [there, setThere] = useState(true);
        refetched = () => setThere(false);
        return (
          <section aria-label="一覧">
            {there ? (
              <li key="m1">
                <Row />
              </li>
            ) : gone === "told" ? (
              <li key="m1">削除済みのメモ</li>
            ) : null}
            <button type="button">次の操作</button>
          </section>
        );
      }
      const drawn = await renderWithRouter(withShell(<Screen />), {
        path: "/search",
      });
      await waitFor(() =>
        expect(drawn.router.state.resolvedLocation).toBeDefined(),
      );
      press();
      if (answer.state === "trashed") {
        await waitFor(() => expect(dialog()).toBeNull());
        expect(document.activeElement).toBe(row());
      } else {
        await editor();
      }
      return { ...drawn, refetched: () => act(async () => refetched()) };
    }

    it.each([
      ["what stands in its place", "told", () => screen.getByRole("listitem")],
      ["what held it", "left out", () => screen.getByRole("region")],
    ] as const)("puts the focus on %s", async (_, gone, place) => {
      const { refetched } = await drawFading(gone);
      await refetched();
      expect(document.activeElement).toBe(place());
    });

    it("leaves alone a reader who has moved on", async () => {
      const { refetched } = await drawFading("told");
      const next = screen.getByRole("button", { name: "次の操作" });
      next.focus();
      await refetched();
      expect(document.activeElement).toBe(next);
      act(() => next.blur());
      await refetched();
      expect(document.activeElement).toBe(document.body);
    });

    it.each([
      ["a key", () => fireEvent.keyDown(document.body, { key: "Tab" })],
      ["a press", () => fireEvent.pointerDown(document.body)],
    ])("does nothing after %s", async (_, touch) => {
      const { refetched } = await drawFading("told");
      touch();
      await refetched();
      expect(document.activeElement).toBe(document.body);
    });

    it.each([
      ["after the editor closed", undefined],
      ["that closes the editor", FOUND],
    ])(
      "leaves the focus to the next screen after a move %s",
      async (_, answer) => {
        const { refetched, router } = await drawFading("told", answer);
        await act(() =>
          router.navigate({ to: "/search", search: { q: "朝" } }),
        );
        await waitFor(() => expect(dialog()).toBeNull());
        await refetched();
        expect(document.activeElement).toBe(document.body);
      },
    );
  });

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
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.contains(second)).toBe(true);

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

describe.each([
  ["by its id", Row],
  ["whole", HeldRow],
])("leaving the screen over which a memo was opened %s", (how, Pressed) => {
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
              <Pressed />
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

  it.runIf(how === "by its id")(
    "opens nothing over the next screen when the memo comes only then",
    async () => {
      const answer = deferred<unknown>();
      mocks.loadMemoToEditFn.mockReturnValue(answer.promise);
      const router = await drawScreens();
      press();
      await back(router);
      answer.resolve(FOUND);
      await settle();
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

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
    // The list hears of it although it was left.
    expect(onSaved.mock.calls).toEqual(how === "whole" ? [[SAVED.memo]] : []);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "タイムライン" }),
      ),
    );
  });

  it("closes with a save that ends before the next screen is there, and leaves the focus to that screen", async () => {
    const { answer, finishMove } = await leaveWhileSaving();
    answer.resolve(SAVED);
    await waitFor(() => expect(dialog()).toBeNull());
    expect(toastsShown()).toEqual(["メモを保存しました"]);
    await finishMove();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "タイムライン" }),
      ),
    );
  });

  it("keeps a failure that comes after a second move, back to where the memo was opened", async () => {
    const { router, answer, finishMove } = await leaveWhileSaving();
    await finishMove();
    await act(() => router.navigate({ href: "/search" }));
    await screen.findByRole("heading", { name: "検索" });
    expect(submit("保存中").disabled).toBe(true);
    answer.resolve({ status: 500 });
    await screen.findByRole("alert");
    expect((await editor()).value).toBe("書き直した");

    cancel();
    expect(dialog()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "検索" }),
      ),
    );
  });

  it("leaves the focus on a row that is there again when a save kept the editor open", async () => {
    blockFocusBehindDialog();
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const answer = deferred<unknown>();
    mocks.editMemoFn.mockReturnValueOnce(answer.promise);
    const { router } = await draw(Pressed);
    press();
    fireEvent.change(await editor(), { target: { value: "書き直した" } });
    fireEvent.click(submit());
    await act(() => router.navigate({ to: "/search", search: { q: "朝" } }));
    answer.resolve({ status: 500 });
    await screen.findByRole("alert");
    cancel();
    await settle();
    expect(document.activeElement).toBe(row());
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
    const { router } = await draw(Pressed);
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

  it("leaves the focus to the next screen when what says that it is loading comes first", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const router = await drawScreens();
    press();
    await editor();
    act(() => router.history.back());
    await screen.findByRole("heading", { name: "読み込み中" });
    await act(async () => arrive());
    const heading = await screen.findByRole("heading", {
      name: "タイムライン",
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("leaves the focus to the next screen when the editor was closed before the move", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const router = await drawScreens();
    press();
    await editor();
    cancel();
    expect(document.activeElement).toBe(row());
    const heading = await back(router);
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("closes when the same screen goes to another search, and not when it reloads", async () => {
    mocks.loadMemoToEditFn.mockResolvedValue(FOUND);
    const { router } = await draw(Pressed);
    press();
    await editor();
    await act(() => router.invalidate());
    expect(dialog()).not.toBeNull();
    await act(() => router.navigate({ to: "/search", search: { q: "朝" } }));
    await waitFor(() => expect(dialog()).toBeNull());
  });
});
