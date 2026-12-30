import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  EditMemoView,
  TimelineItemView,
} from "@repo/core/application/memo/view";
import {
  act,
  createEvent,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import {
  actorLabel,
  conflictActorLabel,
  MemoEntry,
  type MemoEntryProps,
} from "@/components/timeline/MemoEntry";
import { TodayProvider } from "@/components/ui/Today";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  editMemoFn:
    vi.fn<
      (input: {
        data: { memoId: string; body: string; expectedVersion: number };
      }) => Promise<unknown>
    >(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
  editMemoFn: mocks.editMemoFn,
}));

afterEach(() => {
  vi.clearAllMocks();
  window.getSelection()?.removeAllRanges();
});

function memo(body: string, postedAt: Date): TimelineItemView {
  return {
    id: "m1",
    body,
    postedAt,
    updatedAt: postedAt,
    latestRevisionNumber: 1,
    version: 1,
    sourceDocuments: [],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The entry inside the frame's halves it reads: the toasts and today. */
const draw = (props: Partial<MemoEntryProps> & Pick<MemoEntryProps, "memo">) =>
  renderWithRouter(
    withToasts(
      <TodayProvider today="2026-01-03">
        <MemoEntry onDelete={() => {}} onSaved={() => {}} {...props} />
      </TodayProvider>,
    ),
  );

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "メモの操作" }));
  return screen.getByRole("dialog", { name: "メモの操作" });
}

const dialog = () => screen.queryByRole("dialog", { name: "メモを編集" });
const editor = () =>
  screen.queryByRole("textbox", {
    name: "メモの本文",
  }) as HTMLTextAreaElement | null;

function startEditing() {
  fireEvent.click(within(openMenu()).getByRole("button", { name: "編集" }));
  const textarea = editor() as HTMLTextAreaElement;
  const form = textarea.closest("form") as HTMLFormElement;
  return {
    form,
    textarea,
    save: () => {
      const [, submit] = within(form).getAllByRole("button");
      return submit as HTMLButtonElement;
    },
  };
}

describe("MemoEntry", () => {
  it("stamps the ISO instant and the Asia/Tokyo wall-clock time", async () => {
    // 14:05 UTC is 23:05 in Tokyo.
    const postedAt = new Date("2026-01-01T14:05:00Z");
    const { container } = await draw({ memo: memo("body", postedAt) });
    const time = container.querySelector("time");
    expect(time?.getAttribute("datetime")).toBe("2026-01-01T14:05:00.000Z");
    expect(time?.textContent).toBe("23:05");
    expect(screen.getByRole("button", { name: "メモの操作" })).toBeTruthy();
    expect(
      container.querySelector("article")?.hasAttribute("aria-current"),
    ).toBe(false);
  });

  it("writes the time in the grey of supplementary text", async () => {
    await draw({ memo: memo("body", new Date("2026-01-01T14:05:00Z")) });
    const look = screen.getByText("23:05").closest("p")?.classList;
    expect(look?.contains("text-meta")).toBe(true);
    expect(look?.contains("text-muted")).toBe(true);
    expect(look?.contains("font-semibold")).toBe(false);
  });

  it("reads the same whether the memo was ever edited or not", async () => {
    const written = memo("body", new Date("2026-01-01T14:05:00Z"));
    const text = (container: HTMLElement) =>
      container.querySelector("article")?.textContent;
    const once = await draw({ memo: written });
    expect(text(once.container)).toBe("23:05body");
    once.unmount();
    const edited = await draw({
      memo: { ...written, latestRevisionNumber: 2, version: 2 },
    });
    expect(text(edited.container)).toBe("23:05body");
  });

  it("marks the memo a position-specified visit asked for as current", async () => {
    const { container } = await draw({
      memo: memo("body", new Date(0)),
      highlighted: true,
    });
    expect(
      container.querySelector("article")?.getAttribute("aria-current"),
    ).toBe("true");
  });

  it("renders a Markdown list as list items", async () => {
    await draw({ memo: memo("- a\n- b", new Date(0)) });
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["a", "b"]);
  });

  it("never inserts a script element from the body", async () => {
    const { container } = await draw({
      memo: memo(
        "before <script>alert(1)</script> after\n\n<script>alert(2)</script>",
        new Date(0),
      ),
    });
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("<script");
    // Without rehype-raw the tags stay visible as text — inline and
    // block-level alike — so the author's input is neither run nor lost.
    const body = screen.getByText(
      "before <script>alert(1)</script> after",
    ).parentElement;
    expect(body?.textContent?.trim()).toBe(
      "before <script>alert(1)</script> after\n<script>alert(2)</script>",
    );
  });

  it("draws the documents made from it under the body, and nothing for none", async () => {
    const { unmount } = await draw({ memo: memo("plain", new Date(0)) });
    expect(screen.queryByRole("navigation")).toBeNull();
    unmount();
    await draw({
      memo: {
        ...memo("cited", new Date(0)),
        sourceDocuments: [
          { documentId: "d1", title: "設計メモ", isTrashed: false },
        ],
      },
    });
    expect(
      screen
        .getByText("cited")
        .compareDocumentPosition(
          screen.getByRole("link", { name: "設計メモ" }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("actorLabel", () => {
  it("names the user あなた and an AI client by its name", () => {
    expect(actorLabel({ kind: "user" })).toBe("あなた");
    expect(actorLabel({ kind: "aiClient", clientName: "Claude" })).toBe(
      "Claude",
    );
  });
});

describe("conflictActorLabel", () => {
  it("names the bot 「bot」 and everybody else as the history does", () => {
    expect(
      conflictActorLabel({
        kind: "aiClient",
        clientName: "fog bot · Anthropic · claude-x",
      }),
    ).toBe("bot");
    for (const actor of [
      { kind: "user" },
      { kind: "aiClient", clientName: "Claude" },
    ] as const) {
      expect(conflictActorLabel(actor)).toBe(actorLabel(actor));
    }
  });
});

describe("MemoEntry menu", () => {
  it("offers edit, the history and delete, and hands the delete to its owner", async () => {
    const onDelete = vi.fn();
    const item = memo("body", new Date(0));
    const { expectInternalHrefsToResolve } = await draw({
      memo: item,
      onDelete,
    });
    const menu = openMenu();
    expect(
      within(menu)
        .getAllByRole("listitem")
        .map((el) => el.textContent),
    ).toEqual(["編集", "履歴", "この投稿について相談", "削除"]);
    expect(
      within(menu).getByRole("link", { name: "履歴" }).getAttribute("href"),
    ).toBe("/memos/m1/history");
    expect(
      within(menu)
        .getByRole("link", { name: "この投稿について相談" })
        .getAttribute("href"),
    ).toBe("/bot/new?memo=m1");
    expectInternalHrefsToResolve();

    fireEvent.click(within(menu).getByRole("button", { name: "削除" }));
    expect(onDelete).toHaveBeenCalledWith(item);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("MemoEntry edit", () => {
  const item = memo("original body", new Date("2026-01-01T14:05:00Z"));
  const savedView = {
    id: "m1",
    body: "edited body",
    postedAt: item.postedAt,
    updatedAt: new Date("2026-01-02T00:00:00Z"),
    latestRevisionNumber: 2,
    version: 2,
  };

  it("opens on when it was posted and its body, focused at the end, and refuses a blank one", async () => {
    await draw({ memo: item });
    expect(dialog()).toBeNull();
    const { textarea, save } = startEditing();
    expect(dialog()?.textContent).toContain("1月1日　23:05");
    expect(textarea.value).toBe("original body");
    expect(document.activeElement).toBe(textarea);
    expect(textarea.selectionStart).toBe("original body".length);
    expect(save().textContent).toBe("保存");
    expect(save().disabled).toBe(false);
    fireEvent.change(textarea, { target: { value: " \n　" } });
    expect(save().disabled).toBe(true);
    expect(mocks.editMemoFn).not.toHaveBeenCalled();
  });

  it("writes the placeholder of an emptied body in the grey of every other field", async () => {
    await draw({ memo: item });
    const { textarea } = startEditing();
    fireEvent.change(textarea, { target: { value: "" } });
    expect(textarea.value).toBe("");
    expect(textarea.placeholder).toBe("メモを入力");
    expect(
      textarea.className
        .split(" ")
        .filter((name) => name.startsWith("placeholder:")),
    ).toEqual(["placeholder:text-muted"]);
  });

  it("saves with the version it started from, reports the memo, closes and says so", async () => {
    const edit = deferred<unknown>();
    mocks.editMemoFn.mockReturnValue(edit.promise);
    const onSaved = vi.fn();
    const { router } = await draw({ memo: item, onSaved });
    const invalidate = vi.spyOn(router, "invalidate");
    const { form, textarea, save } = startEditing();
    fireEvent.change(textarea, { target: { value: "edited body" } });
    // One act: the second arrives before the first has rendered anything.
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    await waitFor(() => expect(save().textContent).toBe("保存中"));
    expect(mocks.editMemoFn).toHaveBeenCalledTimes(1);
    expect(mocks.editMemoFn).toHaveBeenCalledWith({
      data: { memoId: "m1", body: "edited body", expectedVersion: 1 },
    });
    expect(textarea.disabled).toBe(true);
    expect(toastsShown()).toEqual([]);

    edit.resolve({
      result: "saved",
      memo: savedView,
      conflict: null,
    } satisfies EditMemoView);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(savedView));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(dialog()).toBeNull();
    expect(toastsShown()).toEqual(["メモを保存しました"]);
  });

  it("closes without reporting or saying anything when nothing changed", async () => {
    mocks.editMemoFn.mockResolvedValue({
      result: "unchanged",
      memo: { ...savedView, body: "original body", version: 1 },
      conflict: null,
    });
    const onSaved = vi.fn();
    const { router } = await draw({ memo: item, onSaved });
    const invalidate = vi.spyOn(router, "invalidate");
    const { form } = startEditing();
    fireEvent.submit(form);
    await waitFor(() => expect(dialog()).toBeNull());
    expect(onSaved).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
  });

  it("names the other writer, when, and what overwriting does, then saves on top of theirs", async () => {
    mocks.editMemoFn
      .mockResolvedValueOnce({
        result: "conflict",
        memo: { ...savedView, body: "somebody else wrote this", version: 5 },
        conflict: {
          currentBody: "somebody else wrote this",
          currentVersion: 5,
          latestRevision: {
            revisionNumber: 4,
            actor: { kind: "aiClient", clientName: "Claude" },
            createdAt: new Date("2026-01-02T03:04:00Z"),
          },
        },
      })
      .mockResolvedValueOnce({
        result: "saved",
        memo: { ...savedView, body: "mine", version: 6 },
        conflict: null,
      });
    const onSaved = vi.fn();
    await draw({ memo: item, onSaved });
    const { form, textarea, save } = startEditing();
    fireEvent.change(textarea, { target: { value: "mine" } });
    fireEvent.submit(form);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "編集中にClaudeがメモを更新しました（1月2日 12:04）。上書きすると、あなたの編集内容が保存されます。",
    );
    await waitFor(() => expect(save().textContent).toBe("上書き保存"));
    expect(editor()?.value).toBe("mine");
    expect(onSaved).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);

    fireEvent.submit(form);
    await waitFor(() =>
      expect(mocks.editMemoFn).toHaveBeenLastCalledWith({
        data: { memoId: "m1", body: "mine", expectedVersion: 5 },
      }),
    );
    await waitFor(() => expect(dialog()).toBeNull());
    expect(toastsShown()).toEqual(["メモを保存しました"]);
  });

  it("calls the bot 「bot」 in the notice, without its provider and model", async () => {
    mocks.editMemoFn.mockResolvedValueOnce({
      result: "conflict",
      memo: savedView,
      conflict: {
        currentBody: "somebody else wrote this",
        currentVersion: 5,
        latestRevision: {
          revisionNumber: 4,
          actor: {
            kind: "aiClient",
            clientName: "fog bot · Anthropic · claude-x",
          },
          createdAt: new Date("2026-01-02T03:04:00Z"),
        },
      },
    });
    await draw({ memo: item });
    const { form, textarea } = startEditing();
    fireEvent.change(textarea, { target: { value: "mine" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "編集中にbotがメモを更新しました（",
    );
  });

  it("keeps the version it started from when the memo is refetched under it", async () => {
    mocks.editMemoFn.mockResolvedValue({
      result: "saved",
      memo: savedView,
      conflict: null,
    });
    let refetch = () => {};
    function Refetched() {
      const [version, setVersion] = useState(1);
      refetch = () => setVersion(7);
      return (
        <MemoEntry
          memo={{ ...item, version }}
          onDelete={() => {}}
          onSaved={() => {}}
        />
      );
    }
    await renderWithRouter(withToasts(<Refetched />));
    const { form } = startEditing();
    act(() => refetch());
    fireEvent.submit(form);
    await waitFor(() =>
      expect(mocks.editMemoFn).toHaveBeenCalledWith({
        data: { memoId: "m1", body: "original body", expectedVersion: 1 },
      }),
    );
  });

  it("keeps the editor and the body on a failure, and offers a retry", async () => {
    mocks.editMemoFn
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        result: "saved",
        memo: savedView,
        conflict: null,
      });
    const { router } = await draw({ memo: item });
    const invalidate = vi.spyOn(router, "invalidate");
    const { form, textarea, save } = startEditing();
    fireEvent.change(textarea, { target: { value: "will fail" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "保存できませんでした。変更内容は残っています。",
    );
    expect(editor()?.value).toBe("will fail");
    await waitFor(() => expect(save().textContent).toBe("再試行"));
    expect(invalidate).not.toHaveBeenCalled();

    fireEvent.click(save());
    await waitFor(() => expect(dialog()).toBeNull());
    expect(mocks.editMemoFn).toHaveBeenLastCalledWith({
      data: { memoId: "m1", body: "will fail", expectedVersion: 1 },
    });
  });

  it("says what the domain refused in its own words", async () => {
    mocks.editMemoFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "EMPTY_BODY",
        message: "x",
      }),
    );
    await draw({ memo: item });
    fireEvent.submit(startEditing().form);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "メモを入力してください",
    );
  });

  it("refetches the list after losing a write race, with the editor still open", async () => {
    mocks.editMemoFn.mockRejectedValue(
      new AppServerError({
        kind: "conflict",
        code: "OPTIMISTIC_LOCK_FAILURE",
        message: "x",
      }),
    );
    const { router } = await draw({ memo: item });
    const invalidate = vi.spyOn(router, "invalidate");
    fireEvent.submit(startEditing().form);
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(dialog()).not.toBeNull();
  });

  it("discards the changes on cancel", async () => {
    await draw({ memo: item });
    const { form, textarea } = startEditing();
    fireEvent.change(textarea, { target: { value: "discarded" } });
    fireEvent.click(within(form).getByRole("button", { name: "キャンセル" }));
    expect(dialog()).toBeNull();
    expect(screen.getByText("original body")).toBeTruthy();
    expect(startEditing().textarea.value).toBe("original body");
    expect(mocks.editMemoFn).not.toHaveBeenCalled();
  });
});

const INDEX_CSS = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../../styles/index.css"),
  "utf8",
);

/** The selector `index.css` writes `declaration` under. */
function selectorOf(declaration: string): string {
  const found = [
    ...INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(
      /([^{};]+)\{([^{}]*)\}/g,
    ),
  ].filter(([, , declarations]) => declarations.includes(declaration));
  expect(found, declaration).toHaveLength(1);
  return found[0][1].trim();
}

describe("MemoEntry body", () => {
  const item = {
    ...memo(
      "# 京都\n\n[**地図**](https://example.com/map)を見ながら歩く",
      new Date("2026-01-01T14:05:00Z"),
    ),
    sourceDocuments: [
      { documentId: "d1", title: "設計メモ", isTrashed: false },
      { documentId: "d2", title: "古い設計", isTrashed: true },
    ],
  };
  const text = () => screen.getByText(/を見ながら歩く/);
  const press = (element: Element) => {
    fireEvent.pointerDown(element);
    fireEvent.pointerUp(element);
    return fireEvent.click(element);
  };
  /** A click `ms` after now: a screen reader's comes with no press before it. */
  const clickLater = (element: Element, ms: number) => {
    const click = createEvent.click(element);
    const at = click.timeStamp + ms;
    Object.defineProperty(click, "timeStamp", { value: at });
    fireEvent(element, click);
  };
  const textIn = (element: Element) => element.firstChild as Text;

  it("opens the edit on a press anywhere in it", async () => {
    await draw({ memo: item });
    press(text());
    expect(editor()?.value).toBe(item.body);
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(dialog()).toBeNull();
    press(screen.getByRole("heading", { name: "京都" }));
    expect(dialog()).not.toBeNull();
  });

  it("leaves a link to go where it points, pressed on the words inside it too", async () => {
    await draw({ memo: item });
    const link = screen.getByRole("link", { name: "地図" });
    // `true`: nobody called `preventDefault`, so the browser follows it.
    expect(press(link)).toBe(true);
    expect(press(screen.getByText("地図"))).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("does not open over a selection just made, nor on the press that lets one go", async () => {
    await draw({ memo: item });
    const selection = window.getSelection() as Selection;
    fireEvent.pointerDown(text());
    selection.selectAllChildren(text());
    fireEvent.pointerUp(text());
    fireEvent.click(text());
    expect(dialog()).toBeNull();
    expect(selection.isCollapsed).toBe(false);

    fireEvent.pointerDown(text());
    selection.removeAllRanges();
    fireEvent.pointerUp(text());
    fireEvent.click(text());
    expect(dialog()).toBeNull();

    press(text());
    expect(dialog()).not.toBeNull();
  });

  it("takes a click that comes a little after its press for that press's", async () => {
    await draw({ memo: item });
    const selection = window.getSelection() as Selection;
    selection.selectAllChildren(text());
    fireEvent.pointerDown(text());
    selection.removeAllRanges();
    fireEvent.pointerUp(text());
    clickLater(text(), 350);
    expect(dialog()).toBeNull();
  });

  it.each<[string, () => void]>([
    [
      "is dragged out of it",
      () => {
        fireEvent.pointerDown(text());
        fireEvent.pointerUp(document.body);
      },
    ],
    [
      "is dragged out of it, and another into it",
      () => {
        fireEvent.pointerDown(text());
        fireEvent.pointerUp(document.body);
        fireEvent.pointerDown(document.body);
        fireEvent.pointerUp(text());
      },
    ],
    [
      "is a long one",
      () => {
        fireEvent.pointerDown(text());
        fireEvent.contextMenu(text());
        fireEvent.pointerUp(text());
      },
    ],
    [
      "is of the right button",
      () => {
        fireEvent.pointerDown(text(), { button: 2 });
        fireEvent.pointerUp(text(), { button: 2 });
      },
    ],
  ])(
    "opens on a click with no press of its own after a press on a selection that %s",
    async (_, pressWithoutClick) => {
      await draw({ memo: item });
      window.getSelection()?.selectAllChildren(text());
      pressWithoutClick();
      window.getSelection()?.removeAllRanges();
      clickLater(text(), 1000);
      expect(dialog()).not.toBeNull();
    },
  );

  // The first click closed what was drawn over the body, such as the menu.
  it("does not open on the rest of a double click that began over it", async () => {
    await draw({ memo: item });
    fireEvent.click(text(), { detail: 2 });
    expect(dialog()).toBeNull();
    fireEvent.click(text(), { detail: 1 });
    expect(dialog()).not.toBeNull();
  });

  it("stays open through the rest of the double click that opened it", async () => {
    await draw({ memo: item });
    press(text());
    for (const name of ["キャンセル", "保存"]) {
      const button = screen.getByRole("button", { name });
      // `false`: the press neither takes the focus nor submits the form.
      expect(fireEvent.mouseDown(button, { detail: 2 })).toBe(false);
      expect(fireEvent.click(button, { detail: 2 })).toBe(false);
    }
    expect(dialog()).not.toBeNull();
    expect(mocks.editMemoFn).not.toHaveBeenCalled();
  });

  it("answers a double click of its own", async () => {
    await draw({ memo: item });
    press(text());
    const cancel = screen.getByRole("button", { name: "キャンセル" });
    expect(fireEvent.mouseDown(cancel, { detail: 1 })).toBe(true);
    expect(fireEvent.mouseDown(cancel, { detail: 2 })).toBe(true);
    fireEvent.click(cancel, { detail: 2 });
    expect(dialog()).toBeNull();
  });

  it("opens whatever is selected outside it", async () => {
    await draw({ memo: item });
    window.getSelection()?.selectAllChildren(screen.getByText("古い設計"));
    press(text());
    expect(dialog()).not.toBeNull();
  });

  it("opens over a selection outside it that only reaches its edge", async () => {
    await draw({ memo: { ...item, body: "- 朝の散歩\n- 夜の読書" } });
    const selection = window.getSelection() as Selection;
    const time = textIn(screen.getByText("23:05"));
    const after = textIn(screen.getByText("古い設計"));
    const first = textIn(screen.getByText("朝の散歩"));
    const last = textIn(screen.getByText("夜の読書"));

    selection.setBaseAndExtent(time, 0, first, 0);
    press(screen.getByText("朝の散歩"));
    expect(dialog()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));

    selection.setBaseAndExtent(last, last.length, after, after.length);
    press(screen.getByText("朝の散歩"));
    expect(dialog()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));

    // One character further in, and there is text of the body to let go.
    selection.setBaseAndExtent(time, 0, first, 1);
    press(screen.getByText("朝の散歩"));
    expect(dialog()).toBeNull();
    selection.setBaseAndExtent(last, last.length - 1, after, after.length);
    press(screen.getByText("朝の散歩"));
    expect(dialog()).toBeNull();
  });

  it("does not open over a selection of nothing but a space inside it", async () => {
    await draw({ memo: { ...item, body: "morning walk" } });
    const words = screen.getByText("morning walk");
    window.getSelection()?.setBaseAndExtent(textIn(words), 7, textIn(words), 8);
    press(words);
    expect(dialog()).toBeNull();
  });

  // A browser gives no click for a press on a disabled control, and jsdom,
  // which applies no CSS, does. So what is asked is whether the rule that sends
  // the press on to the body reaches the checkbox, not whether a click on it
  // opens the edit.
  it("lets a press on a task's checkbox through to it, and keeps a link's", async () => {
    await draw({
      memo: { ...item, body: "- [ ] [牛乳](https://example.com/milk)を買う" },
    });
    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.disabled).toBe(true);
    const passedOn = selectorOf("pointer-events: none");
    expect(checkbox.matches(passedOn)).toBe(true);
    expect(screen.getByRole("link", { name: "牛乳" }).matches(passedOn)).toBe(
      false,
    );
    press(checkbox.parentElement as Element);
    expect(dialog()).not.toBeNull();
  });

  it("is a pressable surface without the browser's tap square", async () => {
    await draw({ memo: item });
    // The property is inherited, so the rule may sit on what is around it.
    const cleared = selectorOf("-webkit-tap-highlight-color: transparent");
    expect(text().closest(cleared)).not.toBeNull();
    expect(screen.getByText("23:05").closest(cleared)).toBeNull();
  });

  it.each(["metaKey", "ctrlKey", "shiftKey", "altKey"])(
    "leaves a press with %s to the browser",
    async (key) => {
      await draw({ memo: item });
      fireEvent.click(text(), { [key]: true });
      expect(dialog()).toBeNull();
    },
  );

  it("does not answer for the time, the menu and the documents around it", async () => {
    await draw({ memo: item });
    press(screen.getByText("23:05"));
    press(screen.getByText("古い設計"));
    press(screen.getByRole("button", { name: "メモの操作" }));
    expect(dialog()).toBeNull();
    expect(screen.getByRole("dialog", { name: "メモの操作" })).toBeTruthy();
  });

  it("keeps what is inside it readable, and is no button itself", async () => {
    await draw({ memo: item });
    expect(screen.getByRole("heading", { name: "京都" })).toBeTruthy();
    expect(text().closest("button, [role], [tabindex]")).toBeNull();
  });
});
