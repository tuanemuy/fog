import type {
  TrashItemView,
  TrashListView,
} from "@repo/core/application/trash/view";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arriving } from "@/components/__tests__/arriving";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastRegion } from "@/components/__tests__/toastFrame";
import { TrashBoard } from "@/components/trash/TrashBoard";
import { remainingLabel, titleOf } from "@/components/trash/TrashRow";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  listTrashFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  loadRestoreDestinationsFn: vi.fn<(input: unknown) => Promise<unknown>>(),
  restoreMemoFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  restoreDocumentFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  restoreTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  hardDeleteTrashItemFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  emptyTrashFn: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("@/components/trash/actions", () => mocks);

afterEach(() => {
  vi.resetAllMocks();
});

const NOW = new Date();
const trashedAt = new Date(NOW.getTime() - 2 * 86_400_000);
const inDays = (days: number) =>
  new Date(NOW.getTime() + (days - 1) * 86_400_000 + 3_600_000);

const MEMO: TrashItemView = {
  kind: "memo",
  id: "m1",
  excerpt: "三条の川辺で夕方の光を撮る。",
  trashedAt,
  expiresAt: inDays(29),
};
const TOPIC: TrashItemView = {
  kind: "topic",
  id: "t1",
  name: "春の展示",
  setDocumentIds: ["d1"],
  firstSetDocumentTitle: "展示の記録",
  trashedAt,
  expiresAt: inDays(23),
};
const IN_SET: TrashItemView = {
  kind: "document",
  id: "d1",
  title: "展示の記録",
  topicId: "t1",
  topic: { state: "trashed", name: "春の展示" },
  deletedWithTopic: true,
  trashedAt,
  expiresAt: inDays(23),
};
const HOMELESS: TrashItemView = {
  kind: "document",
  id: "d2",
  title: "印刷の見積もり",
  topicId: "t9",
  topic: { state: "gone" },
  deletedWithTopic: false,
  trashedAt,
  expiresAt: inDays(4),
};
const ALL = [MEMO, TOPIC, IN_SET, HOMELESS];

const list = (
  items: TrashItemView[],
  overrides: Partial<TrashListView> = {},
): TrashListView => ({
  items,
  totalCount: items.length,
  retentionDays: 30,
  page: 1,
  limit: 100,
  ...overrides,
});

const drawBoard = (initial: TrashListView) => <TrashBoard initial={initial} />;

async function draw(initial: TrashListView) {
  const rendered = await renderWithRouter(
    withShell(arriving(initial, drawBoard).element),
    { path: "/trash" },
  );
  // The reload answers with the same list: what the test sees move, the
  // screen moved itself.
  const invalidate = vi
    .spyOn(rendered.router, "invalidate")
    .mockResolvedValue();
  return { ...rendered, invalidate };
}

function deferred() {
  let resolve: (value: unknown) => void = () => {};
  const promise = new Promise<unknown>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const offline = () =>
  new AppServerError({
    kind: "system",
    code: "DATABASE_ERROR",
    message: "x",
    retryable: true,
  });
const VANISHED = "項目は別の画面で復元されたか、完全に削除されました。";

const notFound = (code: string) =>
  new AppServerError({ kind: "notFound", code, message: "x" });

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const rows = () => screen.queryAllByRole("listitem");
const texts = () => rows().map((row) => row.textContent);
const rowOf = (item: TrashItemView) => {
  const row = rows().find((candidate) =>
    within(candidate).queryByText(titleOf(item)),
  );
  if (row === undefined) throw new Error(`no row of ${item.id}`);
  return row;
};
const heading = () =>
  screen.getByRole("heading", { level: 2, name: /項目|残り/ });
const dialogOf = (name: string) => screen.findByRole("dialog", { name });
const confirm = (dialog: HTMLElement, name: string) =>
  fireEvent.click(within(dialog).getByRole("button", { name }));
const toasted = (text: string) =>
  waitFor(() => expect(toastRegion().textContent).toBe(text));

describe("remainingLabel", () => {
  it("rounds the days up and says imminent past the deadline", () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms);
    expect(remainingLabel(at(12 * 86_400_000 + 1), NOW)).toBe("残り 13日");
    expect(remainingLabel(at(1), NOW)).toBe("残り 1日");
    expect(remainingLabel(at(0), NOW)).toBe("まもなく削除");
    expect(remainingLabel(at(-1), NOW)).toBe("まもなく削除");
  });
});

describe("the list", () => {
  it("draws each item with its kind, days left and how it stands to its topic", async () => {
    await draw(list(ALL));
    expect(heading().textContent).toBe("削除した項目");
    expect(texts()).toEqual([
      "メモ残り 29日三条の川辺で夕方の光を撮る。復元完全に削除",
      "トピック残り 23日春の展示ドキュメント1件「展示の記録」復元完全に削除",
      "ドキュメント残り 23日展示の記録「春の展示」と一緒に削除復元完全に削除",
      "ドキュメント残り 4日印刷の見積もり元のトピックは完全に削除されています復元完全に削除",
    ]);
    expect(button("春の展示 を復元").textContent).toBe("復元");
    expect(button("春の展示 を完全に削除").textContent).toBe("完全に削除");
    expect(
      rows().map((row) =>
        within(row).getByText(/^残り/).classList.contains("text-urgent"),
      ),
    ).toEqual([false, false, false, true]);
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    expect(screen.queryByText("ゴミ箱は空です")).toBeNull();
  });

  it("counts a larger set, and says nothing of a topic without one or a lone document", async () => {
    await draw(
      list([
        { ...TOPIC, setDocumentIds: ["d1", "d3"] },
        {
          ...TOPIC,
          id: "t2",
          name: "空のトピック",
          setDocumentIds: [],
          firstSetDocumentTitle: null,
        },
        {
          ...IN_SET,
          id: "d5",
          title: "ひとりの文書",
          deletedWithTopic: false,
          topic: { state: "live", name: "京都の週末" },
        },
      ]),
    );
    expect(texts()).toEqual([
      "トピック残り 23日春の展示ドキュメント2件「展示の記録」ほか復元完全に削除",
      "トピック残り 23日空のトピック復元完全に削除",
      "ドキュメント残り 23日ひとりの文書復元完全に削除",
    ]);
  });

  it("says the trash is empty, for how long it keeps things, with 空にする out of reach", async () => {
    await draw(list([], { retentionDays: 14 }));
    expect(screen.getByText("ゴミ箱は空です")).toBeTruthy();
    expect(
      screen.getByText("削除した項目はここに14日間残ります。"),
    ).toBeTruthy();
    expect(button("空にする").disabled).toBe(true);
    expect(rows()).toEqual([]);
  });

  it("leads from the right column to the retention setting", async () => {
    const { expectInternalHrefsToResolve } = await draw(
      list(ALL, { retentionDays: 14 }),
    );
    const rail = within(
      screen.getByRole("complementary", { name: "補足" }),
    ).getByRole("navigation", { name: "保持期間" });
    expect(
      within(rail)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["14日間", "/settings/retention"],
      ["設定で変更する", "/settings/retention"],
    ]);
    expectInternalHrefsToResolve();
  });
});

describe("restoring", () => {
  it("keeps the row busy without its actions, then takes it out with a toast", async () => {
    const answer = deferred();
    mocks.restoreMemoFn.mockReturnValueOnce(answer.promise);
    const { invalidate } = await draw(list(ALL));
    button("三条の川辺で夕方の光を撮る。 を復元").focus();
    press("三条の川辺で夕方の光を撮る。 を復元");
    await waitFor(() =>
      expect(rowOf(MEMO).textContent).toBe(
        "メモ復元中…三条の川辺で夕方の光を撮る。",
      ),
    );
    expect(rowOf(MEMO).getAttribute("aria-busy")).toBe("true");
    expect(button("春の展示 を復元").disabled).toBe(false);
    expect(document.activeElement).toBe(rowOf(MEMO));
    // Emptying now would race with it.
    expect(button("空にする").disabled).toBe(true);
    expect(toastRegion().textContent).toBe("");
    answer.resolve({ memoId: "m1" });
    await toasted("元の位置に復元しました");
    expect(rows()).toHaveLength(3);
    expect(button("空にする").disabled).toBe(false);
    expect(mocks.restoreMemoFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });
    expect(invalidate).toHaveBeenCalledTimes(1);
    // The focus moves in an effect, after the render that took the row out.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "削除した項目" }),
      ),
    );
  });

  it("brings a topic back with its set, whose rows wait for it", async () => {
    const answer = deferred();
    mocks.restoreTopicFn.mockReturnValueOnce(answer.promise);
    await draw(list(ALL));
    press("春の展示 を復元");
    await waitFor(() =>
      expect(button("展示の記録 を復元").disabled).toBe(true),
    );
    expect(button("展示の記録 を完全に削除").disabled).toBe(true);
    expect(within(rowOf(IN_SET)).queryByText("復元中…")).toBeNull();
    answer.resolve({ topicId: "t1", restoredDocumentIds: ["d1"] });
    await toasted("元の位置に復元しました");
    expect(texts().map((text) => text?.includes("春の展示"))).toEqual([
      false,
      false,
    ]);
  });

  it("tells a failure under its row, and 再試行 there tries again", async () => {
    mocks.restoreMemoFn
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ memoId: "m1" });
    await draw(list(ALL));
    button("三条の川辺で夕方の光を撮る。 を復元").focus();
    press("三条の川辺で夕方の光を撮る。 を復元");
    const alert = await screen.findByRole("alert");
    expect(rowOf(MEMO).contains(alert)).toBe(true);
    expect(document.activeElement).toBe(
      button("三条の川辺で夕方の光を撮る。 を復元"),
    );
    expect(within(alert).getByText("復元できませんでした。")).toBeTruthy();
    expect(within(rowOf(MEMO)).getByText("残り 29日")).toBeTruthy();
    expect(toastRegion().textContent).toBe("");
    confirm(alert, "再試行");
    await toasted("元の位置に復元しました");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(rows()).toHaveLength(3);
  });

  it("goes to the login when the session has ended", async () => {
    mocks.restoreDocumentFn.mockRejectedValueOnce(sessionEnded());
    const { router } = await draw(list(ALL));
    press("印刷の見積もり を復元");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  it("carries two failures at once, each under its own row", async () => {
    mocks.restoreMemoFn.mockRejectedValue(offline());
    mocks.restoreTopicFn.mockResolvedValue("not an answer");
    await draw(list(ALL));
    press("三条の川辺で夕方の光を撮る。 を復元");
    press("春の展示 を復元");
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(within(rowOf(MEMO)).getByRole("alert")).toBeTruthy();
    expect(within(rowOf(TOPIC)).getByRole("alert")).toBeTruthy();
  });

  it("asks before bringing the topic back with its document, and does both", async () => {
    mocks.restoreDocumentFn
      .mockResolvedValueOnce({
        result: "setRestoreConfirmationRequired",
        documentId: "d1",
        topicId: "t1",
        topicName: "春の展示",
      })
      .mockResolvedValueOnce({
        result: "restored",
        documentId: "d1",
        restoredTopicId: "t1",
      });
    await draw(list([...ALL, { ...IN_SET, id: "d3", title: "搬入の段取り" }]));
    press("展示の記録 を復元");
    const dialog = await dialogOf("トピックも一緒に復元しますか？");
    expect(
      within(dialog).getByText(
        "「展示の記録」を復元するには、元のトピック「春の展示」も復元する必要があります。",
      ),
    ).toBeTruthy();
    expect(rows()).toHaveLength(5);
    expect(toastRegion().textContent).toBe("");
    confirm(dialog, "一緒に復元");
    await toasted("元の位置に復元しました");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.restoreDocumentFn.mock.calls.map(([input]) => input)).toEqual([
      { data: { documentId: "d1" } },
      { data: { documentId: "d1", confirmSetRestore: true } },
    ]);
    expect(rows()).toEqual([rowOf(MEMO), rowOf(HOMELESS)]);
  });

  it("leaves everything as it was when that is declined", async () => {
    mocks.restoreDocumentFn.mockResolvedValue({
      result: "setRestoreConfirmationRequired",
      documentId: "d1",
      topicId: "t1",
      topicName: "春の展示",
    });
    const { invalidate } = await draw(list(ALL));
    button("展示の記録 を復元").focus();
    press("展示の記録 を復元");
    confirm(await dialogOf("トピックも一緒に復元しますか？"), "キャンセル");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button("展示の記録 を復元"));
    expect(rows()).toHaveLength(4);
    expect(button("展示の記録 を復元").disabled).toBe(false);
    expect(mocks.restoreDocumentFn).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("says the document may be back already when its topic was restored elsewhere", async () => {
    mocks.restoreDocumentFn
      .mockResolvedValueOnce({
        result: "setRestoreConfirmationRequired",
        documentId: "d1",
        topicId: "t1",
        topicName: "春の展示",
      })
      .mockRejectedValueOnce(notFound("TRASH_ITEM_NOT_FOUND"));
    await draw(list(ALL));
    press("展示の記録 を復元");
    confirm(await dialogOf("トピックも一緒に復元しますか？"), "一緒に復元");
    expect(await screen.findByText(VANISHED)).toBeTruthy();
    expect(toastRegion().textContent).toBe("");
  });

  it("asks anew when the topic was erased while the confirmation stood", async () => {
    mocks.restoreDocumentFn
      .mockResolvedValueOnce({
        result: "setRestoreConfirmationRequired",
        documentId: "d1",
        topicId: "t1",
        topicName: "春の展示",
      })
      .mockResolvedValueOnce({
        result: "destinationSelectionRequired",
        documentId: "d1",
      });
    mocks.loadRestoreDestinationsFn.mockResolvedValue({ topics: [] });
    await draw(list(ALL));
    press("展示の記録 を復元");
    confirm(await dialogOf("トピックも一緒に復元しますか？"), "一緒に復元");
    expect(await dialogOf("復元先のトピック")).toBeTruthy();
    expect(rows()).toHaveLength(4);
    expect(toastRegion().textContent).toBe("");
  });
});

describe("choosing where a document without its topic goes", () => {
  const TOPICS = [
    { id: "tA", name: "京都の週末", status: "active" },
    { id: "tB", name: "小さな本づくり", status: "archived" },
  ];
  beforeEach(() => {
    mocks.restoreDocumentFn.mockResolvedValueOnce({
      result: "destinationSelectionRequired",
      documentId: "d2",
    });
    mocks.loadRestoreDestinationsFn.mockResolvedValue({ topics: TOPICS });
  });
  const open = async () => {
    const drawn = await draw(list(ALL));
    press("印刷の見積もり を復元");
    const sheet = await dialogOf("復元先のトピック");
    return { ...drawn, sheet };
  };
  const options = (sheet: HTMLElement) =>
    within(sheet)
      .queryAllByRole<HTMLInputElement>("radio")
      .map((radio) => [radio.closest("label")?.textContent, radio.checked]);
  const choose = async (sheet: HTMLElement, name: RegExp) =>
    fireEvent.click(await within(sheet).findByLabelText(name));
  const nameField = (sheet: HTMLElement) =>
    within(sheet).getByRole<HTMLInputElement>("textbox", {
      name: "トピック名",
    });
  const lastRequest = () => mocks.restoreDocumentFn.mock.lastCall?.[0];

  it("offers the topics there are, completed ones too, and restores into the chosen one", async () => {
    const { sheet } = await open();
    await waitFor(() =>
      expect(options(sheet)).toEqual([
        ["京都の週末", true],
        ["小さな本づくり　·　完了済み", false],
        ["トピックを作成", false],
      ]),
    );
    expect(within(sheet).queryByRole("textbox")).toBeNull();
    await choose(sheet, /^小さな本づくり/);
    const answer = deferred();
    mocks.restoreDocumentFn.mockReturnValueOnce(answer.promise);
    confirm(sheet, "ここに復元");
    const busy = await within(sheet).findByRole<HTMLButtonElement>("button", {
      name: "復元中…",
    });
    expect(busy.disabled).toBe(true);
    // What is in flight is not left behind by Escape.
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(sheet, cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(sheet.isConnected).toBe(true);
    answer.resolve({
      result: "restored",
      documentId: "d2",
      restoredTopicId: null,
    });
    await toasted("復元しました");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(lastRequest()).toEqual({
      data: {
        documentId: "d2",
        destination: { kind: "existing", topicId: "tB" },
      },
    });
    expect(rows()).toHaveLength(3);
  });

  it("restores into a new topic, refusing a blank or too long name with the input kept", async () => {
    const { sheet } = await open();
    await choose(sheet, /トピックを作成/);
    const field = nameField(sheet);
    // The white card is the field: the focus is drawn at its edge, once.
    expect(field.closest("[data-card]")?.className).toContain(
      "inset-ring-dock",
    );
    expect(field.className).not.toContain("focus-visible:");
    fireEvent.change(field, { target: { value: "　 " } });
    confirm(sheet, "作成して復元");
    expect(within(sheet).getByText("名前を入力してください")).toBeTruthy();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
    const long = "あ".repeat(101);
    fireEvent.change(field, { target: { value: long } });
    expect(field.getAttribute("aria-invalid")).toBeNull();
    confirm(sheet, "作成して復元");
    expect(
      within(sheet).getByText("トピック名は100文字以内で入力してください"),
    ).toBeTruthy();
    expect(field.value).toBe(long);
    expect(mocks.restoreDocumentFn).toHaveBeenCalledTimes(1);

    mocks.restoreDocumentFn.mockResolvedValueOnce({
      result: "restored",
      documentId: "d2",
      restoredTopicId: "tNew",
    });
    // 100 characters, not 100 UTF-16 units.
    const name = "𠮟".repeat(100);
    fireEvent.change(field, { target: { value: ` ${name} ` } });
    confirm(sheet, "作成して復元");
    await toasted("復元しました");
    expect(lastRequest()).toEqual({
      data: {
        documentId: "d2",
        destination: { kind: "new", name, description: null },
      },
    });
  });

  it("puts what the server refuses of the name on the field", async () => {
    const { sheet } = await open();
    await choose(sheet, /トピックを作成/);
    fireEvent.change(nameField(sheet), { target: { value: "活版印刷" } });
    mocks.restoreDocumentFn.mockRejectedValueOnce(
      new AppServerError({
        kind: "business",
        code: "TOPIC_NAME_MULTILINE",
        message: "x",
      }),
    );
    confirm(sheet, "作成して復元");
    expect(
      await within(sheet).findByText("トピック名に改行は使えません"),
    ).toBeTruthy();
    expect(nameField(sheet).getAttribute("aria-invalid")).toBe("true");
    expect(nameField(sheet).value).toBe("活版印刷");
  });

  it("offers only a new one when there is no topic", async () => {
    mocks.loadRestoreDestinationsFn.mockResolvedValue({ topics: [] });
    const { sheet } = await open();
    await waitFor(() =>
      expect(options(sheet)).toEqual([["トピックを作成", true]]),
    );
    expect(nameField(sheet)).toBeTruthy();
  });

  it("reads the topics again when the chosen one is gone, keeping the document in the trash", async () => {
    const { sheet } = await open();
    await waitFor(() => expect(options(sheet)).toHaveLength(3));
    mocks.restoreDocumentFn.mockRejectedValueOnce(notFound("TOPIC_NOT_FOUND"));
    mocks.loadRestoreDestinationsFn.mockResolvedValue({
      topics: TOPICS.slice(1),
    });
    confirm(sheet, "ここに復元");
    expect(
      await within(sheet).findByText(
        "選んだトピックが見つかりません。ほかのトピックを選んでください。",
      ),
    ).toBeTruthy();
    // The same request would only be refused again.
    expect(within(sheet).queryByRole("button", { name: "再試行" })).toBeNull();
    await waitFor(() =>
      expect(options(sheet)).toEqual([
        ["小さな本づくり　·　完了済み", true],
        ["トピックを作成", false],
      ]),
    );
    expect(rows()).toHaveLength(4);
    await choose(sheet, /トピックを作成/);
    expect(within(sheet).queryByRole("alert")).toBeNull();
  });

  it("keeps the choice when the restore fails", async () => {
    const { sheet } = await open();
    await choose(sheet, /^小さな本づくり/);
    mocks.restoreDocumentFn.mockRejectedValueOnce(offline());
    within(sheet).getByRole("button", { name: "ここに復元" }).focus();
    confirm(sheet, "ここに復元");
    expect(
      await within(sheet).findByText("復元できませんでした。"),
    ).toBeTruthy();
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(options(sheet)[1]?.[1]).toBe(true);
    expect(
      within(sheet).getByRole<HTMLButtonElement>("button", {
        name: "ここに復元",
      }).disabled,
    ).toBe(false);
  });

  it("goes to the login for a topic that was only chosen when the session has ended", async () => {
    const { sheet, router } = await open();
    await choose(sheet, /^小さな本づくり/);
    mocks.restoreDocumentFn.mockRejectedValueOnce(sessionEnded());
    confirm(sheet, "ここに復元");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  it("keeps the new topic's name when the session has ended", async () => {
    const { sheet, router } = await open();
    await choose(sheet, /トピックを作成/);
    fireEvent.change(nameField(sheet), { target: { value: "活版印刷" } });
    mocks.restoreDocumentFn.mockRejectedValueOnce(sessionEnded());
    confirm(sheet, "作成して復元");
    expectSessionEnded(await within(sheet).findByRole("alert"));
    expect(router.state.location.pathname).toBe("/trash");
    expect(nameField(sheet).value).toBe("活版印刷");
  });

  it("restores into the same new topic on 再試行", async () => {
    const { sheet } = await open();
    await choose(sheet, /トピックを作成/);
    fireEvent.change(nameField(sheet), { target: { value: "活版印刷" } });
    mocks.restoreDocumentFn.mockRejectedValueOnce(offline());
    confirm(sheet, "作成して復元");
    const retry = async () => {
      const again = await within(sheet).findByRole("button", {
        name: "再試行",
      });
      again.focus();
      fireEvent.click(again);
    };
    mocks.restoreDocumentFn.mockRejectedValueOnce(offline());
    await retry();
    await waitFor(() =>
      expect(mocks.restoreDocumentFn).toHaveBeenCalledTimes(3),
    );
    await waitFor(() =>
      expect(sheet.contains(document.activeElement)).toBe(true),
    );
    const answer = deferred();
    mocks.restoreDocumentFn.mockReturnValueOnce(answer.promise);
    await retry();
    expect(
      await within(sheet).findByRole("button", { name: "復元中…" }),
    ).toBeTruthy();
    expect(within(sheet).queryByRole("alert")).toBeNull();
    answer.resolve({
      result: "restored",
      documentId: "d2",
      restoredTopicId: null,
    });
    await toasted("復元しました");
    expect(mocks.restoreDocumentFn).toHaveBeenCalledTimes(4);
    expect(lastRequest()).toEqual({
      data: {
        documentId: "d2",
        destination: { kind: "new", name: "活版印刷", description: null },
      },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes over a document that left the trash meanwhile", async () => {
    const { sheet } = await open();
    await waitFor(() => expect(options(sheet)).toHaveLength(3));
    mocks.restoreDocumentFn.mockRejectedValueOnce(
      notFound("TRASH_ITEM_NOT_FOUND"),
    );
    confirm(sheet, "ここに復元");
    expect(await screen.findByText(VANISHED)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rows()).toHaveLength(3);
  });

  it("reads the topics again on 再試行 when they did not load", async () => {
    mocks.loadRestoreDestinationsFn
      .mockReset()
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ topics: TOPICS });
    const { sheet } = await open();
    const alert = await within(sheet).findByRole("alert");
    expect(
      within(alert).getByText("トピックを読み込めませんでした。"),
    ).toBeTruthy();
    expect(
      within(sheet).getByRole<HTMLButtonElement>("button", {
        name: "ここに復元",
      }).disabled,
    ).toBe(true);
    confirm(alert, "再試行");
    await waitFor(() => expect(options(sheet)).toHaveLength(3));
    expect(within(sheet).queryByRole("alert")).toBeNull();
  });
});

describe("完全に削除", () => {
  it.each([
    [
      "a memo",
      MEMO,
      "このメモを履歴も含めて完全に削除します。元に戻せません。",
    ],
    [
      "a document",
      HOMELESS,
      "「印刷の見積もり」を、履歴も含めて完全に削除します。元に戻せません。",
    ],
    [
      "a topic and its set",
      TOPIC,
      "「春の展示」と、その中のドキュメント1件を、履歴も含めて完全に削除します。元に戻せません。",
    ],
    [
      "a topic without documents",
      { ...TOPIC, setDocumentIds: [], firstSetDocumentTitle: null },
      "「春の展示」を、履歴も含めて完全に削除します。元に戻せません。",
    ],
  ] as const)("names what goes for %s", async (_, item, sentence) => {
    await draw(list([item]));
    fireEvent.click(screen.getByRole("button", { name: /を完全に削除$/ }));
    const dialog = await dialogOf("完全に削除しますか？");
    expect(within(dialog).getByText(sentence)).toBeTruthy();
    confirm(dialog, "キャンセル");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.hardDeleteTrashItemFn).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
  });

  it("erases a topic with its set, saying so on the row meanwhile", async () => {
    const answer = deferred();
    mocks.hardDeleteTrashItemFn.mockReturnValueOnce(answer.promise);
    const { invalidate } = await draw(list(ALL));
    press("春の展示 を完全に削除");
    confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(rowOf(TOPIC)).getByText("削除中…")).toBeTruthy();
    answer.resolve({ deleted: true });
    await toasted("完全に削除しました");
    expect(rows()).toEqual([rowOf(MEMO), rowOf(HOMELESS)]);
    expect(mocks.hardDeleteTrashItemFn).toHaveBeenCalledWith({
      data: { kind: "topic", id: "t1" },
    });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("tells a failure under its row, and does not ask again on 再試行", async () => {
    mocks.hardDeleteTrashItemFn
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ deleted: true });
    await draw(list([MEMO]));
    fireEvent.click(screen.getByRole("button", { name: /を完全に削除$/ }));
    confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
    const alert = await screen.findByRole("alert");
    expect(rowOf(MEMO).contains(alert)).toBe(true);
    expect(
      within(alert).getByText("完全に削除できませんでした。"),
    ).toBeTruthy();
    confirm(alert, "再試行");
    await toasted("完全に削除しました");
    expect(screen.getByText("ゴミ箱は空です")).toBeTruthy();
  });

  it("says above the list that an item had gone elsewhere, and 再試行 reads it again", async () => {
    mocks.hardDeleteTrashItemFn.mockRejectedValueOnce(
      notFound("TRASH_ITEM_NOT_FOUND"),
    );
    const { invalidate } = await draw(list(ALL));
    press("印刷の見積もり を完全に削除");
    confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(VANISHED)).toBeTruthy();
    expect(alert.closest("li")).toBeNull();
    expect(rows()).toHaveLength(3);
    expect(toastRegion().textContent).toBe("");
    expect(invalidate).toHaveBeenCalledTimes(1);
    confirm(alert, "再試行");
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("空にする", () => {
  const start = async () => {
    press("空にする");
    const dialog = await dialogOf("ゴミ箱の12件を完全に削除しますか？");
    confirm(dialog, "完全に削除");
  };

  it("asks with the whole count, and does nothing when declined", async () => {
    await draw(list(ALL, { totalCount: 12 }));
    press("空にする");
    const dialog = await dialogOf("ゴミ箱の12件を完全に削除しますか？");
    expect(
      within(dialog).getByText("履歴も削除され、元に戻せません。"),
    ).toBeTruthy();
    confirm(dialog, "キャンセル");
    expect(mocks.emptyTrashFn).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(4);
  });

  it("holds every row while it runs, then says the trash is empty", async () => {
    const answer = deferred();
    mocks.emptyTrashFn.mockReturnValueOnce(answer.promise);
    await draw(list(ALL, { totalCount: 12, limit: 4 }));
    await start();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("削除中…").disabled).toBe(true);
    for (const row of rows()) {
      expect(within(row).getByText("削除中…")).toBeTruthy();
      expect(within(row).queryByRole("button")).toBeNull();
    }
    const section = screen.getByRole("region", { name: "削除した項目" });
    expect(document.activeElement).toBe(section);
    // What is nearly gone stays urgent while it goes.
    expect(
      within(rowOf(HOMELESS))
        .getByText("削除中…")
        .classList.contains("text-urgent"),
    ).toBe(true);
    expect(button("さらに表示").disabled).toBe(true);
    answer.resolve({ deletedCount: 12, failedCount: 0 });
    await toasted("ゴミ箱を空にしました");
    expect(await screen.findByText("ゴミ箱は空です")).toBeTruthy();
    expect(button("空にする").disabled).toBe(true);
  });

  it("keeps the count of what went and what stayed above the rest, and 再試行 goes on", async () => {
    mocks.emptyTrashFn
      .mockResolvedValueOnce({ deletedCount: 11, failedCount: 1 })
      .mockResolvedValueOnce({ deletedCount: 1, failedCount: 0 });
    await draw(list([MEMO], { totalCount: 12 }));
    await start();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "12件中11件を削除しました。残り1件は削除できませんでした。再試行",
    );
    await toasted("11件を完全に削除しました");
    expect(heading().textContent).toBe("残り 1件");
    await waitFor(() => expect(button("空にする").disabled).toBe(false));
    expect(rows()).toHaveLength(1);
    confirm(alert, "再試行");
    expect(await screen.findByText("ゴミ箱は空です")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.emptyTrashFn).toHaveBeenCalledTimes(2);
  });

  it("raises no toast when nothing could be erased, and drops the count once a row leaves", async () => {
    mocks.emptyTrashFn.mockResolvedValueOnce({
      deletedCount: 0,
      failedCount: 12,
    });
    mocks.restoreMemoFn.mockResolvedValueOnce({ memoId: "m1" });
    await draw(list(ALL, { totalCount: 12 }));
    await start();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "12件中0件を削除しました。残り12件は削除できませんでした。再試行",
    );
    expect(toastRegion().textContent).toBe("");
    await waitFor(() => expect(button("空にする").disabled).toBe(false));
    press("三条の川辺で夕方の光を撮る。 を復元");
    await toasted("元の位置に復元しました");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(heading().textContent).toBe("削除した項目");
  });

  it("keeps the list when the whole of it fails, with 再試行 above", async () => {
    mocks.emptyTrashFn
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ deletedCount: 12, failedCount: 0 });
    await draw(list(ALL, { totalCount: 12 }));
    await start();
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("ゴミ箱を空にできませんでした。"),
    ).toBeTruthy();
    expect(rows()).toHaveLength(4);
    expect(button("空にする").disabled).toBe(false);
    within(alert).getByRole("button", { name: "再試行" }).focus();
    confirm(alert, "再試行");
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "削除した項目" }),
    );
    await toasted("ゴミ箱を空にしました");
  });
});

describe("a fresh list from the server", () => {
  it("replaces what this screen had worked out, but not the count of an emptying", async () => {
    mocks.listTrashFn.mockResolvedValueOnce(
      list([IN_SET, HOMELESS], { page: 2, totalCount: 4, limit: 2 }),
    );
    mocks.emptyTrashFn.mockResolvedValueOnce({
      deletedCount: 3,
      failedCount: 1,
    });
    const { element, arrive } = arriving(
      list([MEMO, TOPIC], { totalCount: 4, limit: 2 }),
      drawBoard,
    );
    const { router } = await renderWithRouter(withShell(element), {
      path: "/trash",
    });
    vi.spyOn(router, "invalidate").mockImplementation(async () =>
      arrive(list([HOMELESS], { limit: 2, retentionDays: 7 }), Date.now()),
    );
    press("さらに表示");
    await waitFor(() => expect(rows()).toHaveLength(4));
    press("空にする");
    confirm(await dialogOf("ゴミ箱の4件を完全に削除しますか？"), "完全に削除");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowOf(HOMELESS)).toBeTruthy();
    expect(heading().textContent).toBe("残り 1件");
    expect(screen.getByRole("alert").textContent).toBe(
      "4件中3件を削除しました。残り1件は削除できませんでした。再試行",
    );
    expect(screen.getByRole("link", { name: "7日間" })).toBeTruthy();
  });

  // Reloads can meet: one that began before the change may be the last to come.
  describe("that was read before what was done here", () => {
    const drawLoaded = async (initial: TrashListView) => {
      const { element, arrive } = arriving(initial, drawBoard);
      const { router } = await renderWithRouter(withShell(element), {
        path: "/trash",
      });
      vi.spyOn(router, "invalidate").mockResolvedValue();
      return arrive;
    };

    const emptyAll = async (count: number) => {
      press("空にする");
      confirm(
        await dialogOf(`ゴミ箱の${count}件を完全に削除しますか？`),
        "完全に削除",
      );
      await screen.findByText("ゴミ箱は空です");
    };

    it("does not bring back what was erased or restored, nor count it", async () => {
      mocks.hardDeleteTrashItemFn.mockResolvedValueOnce({ deleted: true });
      mocks.restoreMemoFn.mockResolvedValueOnce({ memoId: "m1" });
      const arrive = await drawLoaded(list(ALL));
      press("春の展示 を完全に削除");
      confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
      await waitFor(() => expect(rows()).toHaveLength(2));
      press("三条の川辺で夕方の光を撮る。 を復元");
      await waitFor(() => expect(rows()).toHaveLength(1));
      arrive(list(ALL));
      expect(rows()).toHaveLength(1);
      expect(rowOf(HOMELESS)).toBeTruthy();
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    it("keeps the trash empty once it was emptied", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 4,
        failedCount: 0,
      });
      const arrive = await drawLoaded(list([TOPIC, IN_SET, HOMELESS]));
      await emptyAll(3);
      // The memo went into the trash too late for this screen to have shown it.
      arrive(list(ALL));
      expect(rows()).toHaveLength(0);
      expect(screen.getByText("ゴミ箱は空です")).toBeTruthy();
    });

    it("counts nothing of a trash of several pages once it was emptied", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 6,
        failedCount: 0,
      });
      const pages = () => list(ALL, { totalCount: 6, limit: 4 });
      const arrive = await drawLoaded(pages());
      await emptyAll(6);
      arrive(pages());
      expect(rows()).toHaveLength(0);
      expect(screen.getByText("ゴミ箱は空です")).toBeTruthy();
      expect(button("空にする").disabled).toBe(true);
      expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    });

    it("leaves out a next page that was asked for before the emptying", async () => {
      const next = deferred();
      mocks.listTrashFn.mockReturnValueOnce(next.promise);
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 4,
        failedCount: 0,
      });
      await drawLoaded(list([MEMO, TOPIC], { totalCount: 4, limit: 2 }));
      press("さらに表示");
      // The clock has to move for the emptying to be the later of the two.
      await new Promise((done) => setTimeout(done, 5));
      await emptyAll(4);
      await act(async () =>
        next.resolve(
          list([IN_SET, HOMELESS], { page: 2, totalCount: 4, limit: 2 }),
        ),
      );
      expect(rows()).toHaveLength(0);
      expect(screen.getByText("ゴミ箱は空です")).toBeTruthy();
    });

    it("lets in what a load that began after the emptying brings", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 3,
        failedCount: 0,
      });
      const arrive = await drawLoaded(list([TOPIC, IN_SET, HOMELESS]));
      await emptyAll(3);
      arrive(list([{ ...MEMO, trashedAt: NOW }]), Date.now());
      expect(rows()).toHaveLength(1);
      expect(rowOf(MEMO)).toBeTruthy();
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    it("keeps the count of what an emptying left", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 3,
        failedCount: 1,
      });
      const arrive = await drawLoaded(list(ALL));
      press("空にする");
      confirm(
        await dialogOf("ゴミ箱の4件を完全に削除しますか？"),
        "完全に削除",
      );
      await waitFor(() => expect(heading().textContent).toBe("残り 1件"));
      arrive(list(ALL));
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    it("keeps that count when a row it had taken turns out to be gone", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 3,
        failedCount: 1,
      });
      mocks.restoreMemoFn.mockRejectedValueOnce(notFound("MEMO_NOT_FOUND"));
      await drawLoaded(list(ALL));
      press("空にする");
      confirm(
        await dialogOf("ゴミ箱の4件を完全に削除しますか？"),
        "完全に削除",
      );
      await waitFor(() => expect(heading().textContent).toBe("残り 1件"));
      press("三条の川辺で夕方の光を撮る。 を復元");
      await waitFor(() => expect(rows()).toHaveLength(3));
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    /** Empties the trash as it was drawn, of `count`, for `answer`. */
    const emptyPartly = async (
      count: number,
      answer: { deletedCount: number; failedCount: number },
    ) => {
      mocks.emptyTrashFn.mockResolvedValueOnce(answer);
      press("空にする");
      confirm(
        await dialogOf(`ゴミ箱の${count}件を完全に削除しますか？`),
        "完全に削除",
      );
      await waitFor(() =>
        expect(heading().textContent).toBe(`残り ${answer.failedCount}件`),
      );
    };

    it("is empty once the last row turns out to be gone, after an emptying that took nothing", async () => {
      mocks.restoreMemoFn.mockRejectedValueOnce(notFound("MEMO_NOT_FOUND"));
      await drawLoaded(list([MEMO]));
      await emptyPartly(1, { deletedCount: 0, failedCount: 1 });
      press("三条の川辺で夕方の光を撮る。 を復元");
      expect(await screen.findByText("ゴミ箱は空です")).toBeTruthy();
      expect(button("空にする").disabled).toBe(true);
    });

    // What is left may be one this list never had.
    it("does not say it is empty when an emptying may have taken the last row, and reads on", async () => {
      mocks.restoreMemoFn.mockRejectedValueOnce(notFound("MEMO_NOT_FOUND"));
      await drawLoaded(list([MEMO]));
      await emptyPartly(1, { deletedCount: 1, failedCount: 1 });
      press("三条の川辺で夕方の光を撮る。 を復元");
      await waitFor(() => expect(rows()).toHaveLength(0));
      expect(screen.queryByText("ゴミ箱は空です")).toBeNull();
      press("空にする");
      confirm(
        await dialogOf("ゴミ箱の1件を完全に削除しますか？"),
        "キャンセル",
      );
      mocks.listTrashFn.mockImplementation(async () => list([HOMELESS]));
      press("さらに表示");
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(rowOf(HOMELESS)).toBeTruthy();
    });

    it("counts out the topic that came back with a document", async () => {
      mocks.restoreDocumentFn.mockResolvedValueOnce({
        result: "restored",
        documentId: "d1",
        restoredTopicId: "t1",
      });
      await drawLoaded(list(ALL));
      await emptyPartly(4, { deletedCount: 1, failedCount: 3 });
      press("展示の記録 を復元");
      await waitFor(() => expect(rows()).toHaveLength(2));
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    it("offers no more of a trash that is all listed, before the reload has come", async () => {
      mocks.restoreMemoFn.mockResolvedValueOnce({ memoId: "m1" });
      await drawLoaded(list(ALL));
      press("三条の川辺で夕方の光を撮る。 を復元");
      await waitFor(() => expect(rows()).toHaveLength(3));
      expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    });

    it("asks with as many as it says are left, though it lists fewer", async () => {
      await drawLoaded(list([MEMO]));
      await emptyPartly(1, { deletedCount: 1, failedCount: 2 });
      press("空にする");
      expect(await dialogOf("ゴミ箱の2件を完全に削除しますか？")).toBeTruthy();
    });

    it("does not say there is none while rows are left", async () => {
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 3,
        failedCount: 1,
      });
      mocks.hardDeleteTrashItemFn.mockResolvedValueOnce({ deleted: true });
      await drawLoaded(list(ALL));
      press("空にする");
      confirm(
        await dialogOf("ゴミ箱の4件を完全に削除しますか？"),
        "完全に削除",
      );
      await waitFor(() => expect(heading().textContent).toBe("残り 1件"));
      press("春の展示 を完全に削除");
      confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
      await waitFor(() => expect(rows()).toHaveLength(2));
      press("空にする");
      expect(await dialogOf("ゴミ箱の1件を完全に削除しますか？")).toBeTruthy();
    });

    it("keeps the server's count where the pages have moved and one is missing", async () => {
      mocks.listTrashFn.mockResolvedValueOnce(
        list([TOPIC, HOMELESS], { page: 2, totalCount: 4, limit: 2 }),
      );
      await drawLoaded(list([MEMO, TOPIC], { totalCount: 4, limit: 2 }));
      press("さらに表示");
      await waitFor(() => expect(rows()).toHaveLength(3));
      press("空にする");
      expect(await dialogOf("ゴミ箱の4件を完全に削除しますか？")).toBeTruthy();
    });

    it("does not add a next page of the list before to one read since", async () => {
      const next = deferred();
      mocks.listTrashFn.mockReturnValueOnce(next.promise);
      mocks.emptyTrashFn.mockResolvedValueOnce({
        deletedCount: 3,
        failedCount: 1,
      });
      const arrive = await drawLoaded(
        list([MEMO, TOPIC], { totalCount: 4, limit: 2 }),
      );
      press("さらに表示");
      press("空にする");
      confirm(
        await dialogOf("ゴミ箱の4件を完全に削除しますか？"),
        "完全に削除",
      );
      await waitFor(() => expect(heading().textContent).toBe("残り 1件"));
      arrive(list([MEMO], { limit: 2 }), Date.now());
      await act(async () =>
        next.resolve(
          list([IN_SET, HOMELESS], { page: 2, totalCount: 4, limit: 2 }),
        ),
      );
      expect(rows()).toHaveLength(1);
      expect(screen.queryByText("読み込み中…")).toBeNull();
    });

    it("does not count what was erased on a page it does not bring", async () => {
      mocks.listTrashFn.mockResolvedValueOnce(
        list([IN_SET, HOMELESS], { page: 2, totalCount: 4, limit: 2 }),
      );
      mocks.hardDeleteTrashItemFn.mockResolvedValueOnce({ deleted: true });
      const page = () => list([MEMO, TOPIC], { totalCount: 4, limit: 2 });
      const arrive = await drawLoaded(page());
      press("さらに表示");
      await waitFor(() => expect(rows()).toHaveLength(4));
      press("印刷の見積もり を完全に削除");
      confirm(await dialogOf("完全に削除しますか？"), "完全に削除");
      await waitFor(() => expect(rows()).toHaveLength(3));
      arrive(page());
      expect(rows()).toHaveLength(2);
      press("空にする");
      const dialog = await dialogOf("ゴミ箱の3件を完全に削除しますか？");
      confirm(dialog, "キャンセル");
      // One that began after it has not counted it either.
      arrive(list([MEMO, TOPIC], { totalCount: 3, limit: 2 }), Date.now());
      press("空にする");
      expect(await dialogOf("ゴミ箱の3件を完全に削除しますか？")).toBeTruthy();
    });

    it("lets in what was deleted again after it was restored here", async () => {
      mocks.restoreMemoFn.mockResolvedValueOnce({ memoId: "m1" });
      const arrive = await drawLoaded(list(ALL));
      press("三条の川辺で夕方の光を撮る。 を復元");
      await waitFor(() => expect(rows()).toHaveLength(3));
      arrive(list([{ ...MEMO, trashedAt: NOW }, TOPIC, IN_SET, HOMELESS]));
      expect(rows()).toHaveLength(4);
      expect(rowOf(MEMO)).toBeTruthy();
    });
  });
});

describe("さらに表示", () => {
  const first = () => list([MEMO, TOPIC], { totalCount: 4, limit: 2 });

  it("adds the next page once each, and goes once everything is read", async () => {
    const next = deferred();
    mocks.listTrashFn.mockReturnValueOnce(next.promise);
    await draw(first());
    press("さらに表示");
    expect(await screen.findByText("読み込み中…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    expect(mocks.listTrashFn).toHaveBeenCalledWith({
      data: { page: 2, limit: 2 },
    });
    // The first page moved on by one meanwhile: its last row comes again.
    next.resolve(list([TOPIC, HOMELESS], { page: 2, totalCount: 4, limit: 2 }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByText("読み込み中…")).toBeNull();
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
  });

  /** A server that pages through `trash` as it is when it is asked. */
  const paging = (trash: () => TrashItemView[]) =>
    mocks.listTrashFn.mockImplementation(async ({ data }) => {
      const { page, limit } = data as { page: number; limit: number };
      return list(trash().slice((page - 1) * limit, page * limit), {
        page,
        limit,
        totalCount: trash().length,
      });
    });

  // The reload after the change has not come: the rows are from before it.
  it("leaves out none when rows of the first page have gone since", async () => {
    let trash = ALL;
    paging(() => trash);
    mocks.restoreMemoFn.mockImplementationOnce(async () => {
      trash = [TOPIC, IN_SET, HOMELESS];
      return { memoId: "m1" };
    });
    await draw(first());
    press("三条の川辺で夕方の光を撮る。 を復元");
    await waitFor(() => expect(rows()).toHaveLength(1));
    press("さらに表示");
    await waitFor(() => expect(rows()).toHaveLength(3));
    for (const item of trash) expect(rowOf(item)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    press("空にする");
    expect(await dialogOf("ゴミ箱の3件を完全に削除しますか？")).toBeTruthy();
  });

  it("leaves out none when a row goes while the next page is on its way", async () => {
    let trash = ALL;
    paging(() => trash);
    const slow = deferred();
    mocks.listTrashFn.mockReturnValueOnce(slow.promise);
    mocks.restoreMemoFn.mockImplementationOnce(async () => {
      trash = [TOPIC, IN_SET, HOMELESS];
      return { memoId: "m1" };
    });
    await draw(first());
    press("さらに表示");
    await new Promise((done) => setTimeout(done, 5));
    press("三条の川辺で夕方の光を撮る。 を復元");
    await waitFor(() => expect(rows()).toHaveLength(1));
    // Counted from after the memo had gone: the third of four is not in it.
    slow.resolve(list([HOMELESS], { page: 2, totalCount: 3, limit: 2 }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    for (const item of trash) expect(rowOf(item)).toBeTruthy();
  });

  it("still offers the rest once as many have gone as did not fit", async () => {
    mocks.restoreMemoFn.mockResolvedValueOnce({ memoId: "m1" });
    await draw(list([MEMO, TOPIC], { totalCount: 3, limit: 2 }));
    press("三条の川辺で夕方の光を撮る。 を復元");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(button("さらに表示")).toBeTruthy();
  });

  it("offers 再試行 in the button's place, with the rows kept", async () => {
    mocks.listTrashFn
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce(
        list([IN_SET, HOMELESS], { page: 2, totalCount: 5, limit: 2 }),
      );
    await draw(first());
    press("さらに表示");
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("続きを読み込めませんでした。"),
    ).toBeTruthy();
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
    confirm(alert, "再試行");
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(button("さらに表示").disabled).toBe(false);
  });
});
