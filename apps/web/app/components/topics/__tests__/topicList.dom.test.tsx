import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { TopicList } from "@/components/topics/TopicList";
import { TopicsBoard } from "@/components/topics/TopicsBoard";
import { LoadProvider } from "@/components/ui/Loaded";
import { AppServerError } from "@/presentation/errorResponse";
import { deferred, SYSTEM_ERROR, topic, topicView } from "./fixtures";

const mocks = vi.hoisted(() => ({
  createTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  updateTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  trashTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/topics/actions", () => mocks);

afterEach(() => {
  vi.resetAllMocks();
});

/** When a load began that was on its way before anything was done here. */
const LONG_AGO = 1;

async function draw(topics: readonly TopicWithDocumentsView[]) {
  type Load = { topics: readonly TopicWithDocumentsView[]; loadId: number };
  let handOver: (next: Load) => void = () => {};
  function Loaded() {
    const [load, setLoad] = useState<Load>({ topics, loadId: 0 });
    handOver = setLoad;
    return (
      <TopicsBoard>
        <LoadProvider value={load.loadId}>
          <TopicList initial={{ topics: load.topics }} />
        </LoadProvider>
      </TopicsBoard>
    );
  }
  const rendered = await renderWithRouter(withShell(<Loaded />), {
    path: "/topics",
  });
  return {
    ...rendered,
    invalidate: vi.spyOn(rendered.router, "invalidate"),
    /** What a refetch hands the list: one that began now, unless told. */
    refetch: (
      next: readonly TopicWithDocumentsView[],
      loadId: number = Date.now(),
    ) => act(() => handOver({ topics: next, loadId })),
  };
}

/** The topics on the page, in order, by their cards' names. */
const cardNames = () =>
  within(screen.getByRole("main"))
    .queryAllByRole("link")
    .map((link) => link.querySelector("span span")?.textContent);

const createButtons = () =>
  screen.queryAllByRole("button", { name: "新規トピック" });

function sheet(name: string) {
  const dialog = screen.getByRole("dialog", { name });
  const form = within(dialog).getByRole("form", { name });
  return {
    dialog,
    form,
    name: within(form).getByLabelText("トピック名") as HTMLInputElement,
    description: within(form).getByLabelText(
      "説明（任意）",
    ) as HTMLTextAreaElement,
    submit: within(form).getAllByRole("button").at(-1) as HTMLButtonElement,
  };
}

function openCreate() {
  fireEvent.click(createButtons()[0] as HTMLElement);
  return sheet("トピックを作成");
}

function choose(topicName: string, action: string) {
  fireEvent.contextMenu(
    screen.getByRole("link", { name: new RegExp(`^${topicName}`) }),
  );
  fireEvent.click(screen.getByRole("button", { name: action }));
}

describe("TopicList: sections", () => {
  it("shows the topics in progress and keeps the finished ones, counted, behind 開く", async () => {
    const { expectInternalHrefsToResolve } = await draw([
      topic("a", "進行中 1"),
      topic("b", "済み 1", { status: "archived" }),
      topic("c", "進行中 2"),
      topic("d", "済み 2", { status: "archived" }),
    ]);
    const active = screen.getByRole("region", { name: "進行中" });
    expect(within(active).getAllByRole("listitem")).toHaveLength(2);
    expect(cardNames()).toEqual(["進行中 1", "進行中 2"]);
    const done = screen.getByRole("region", { name: /^完了済み\s2$/ });
    const toggle = within(done).getByRole("button", {
      name: "完了済みのトピックを開く",
    });
    expect(toggle.textContent).toBe("開く");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.hasAttribute("aria-controls")).toBe(false);

    fireEvent.click(toggle);
    expect(cardNames()).toEqual(["進行中 1", "進行中 2", "済み 1", "済み 2"]);
    expect(toggle.textContent).toBe("閉じる");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(done).getByRole("list").id).toBe(
      toggle.getAttribute("aria-controls"),
    );
    expectInternalHrefsToResolve();

    fireEvent.click(toggle);
    expect(within(done).queryByRole("list")).toBeNull();
  });

  it("leaves a section out when it would be empty", async () => {
    await draw([topic("a", "進行中 1")]);
    expect(screen.queryByRole("region", { name: /完了済み/ })).toBeNull();
    await renderWithRouter(
      withShell(
        <TopicsBoard>
          <LoadProvider value={0}>
            <TopicList
              initial={{ topics: [topic("b", "済み", { status: "archived" })] }}
            />
          </LoadProvider>
        </TopicsBoard>,
      ),
      { path: "/topics" },
    );
    expect(screen.getAllByRole("region", { name: "進行中" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: /^完了済み\s1$/ })).toBeTruthy();
  });

  it("starts from one invitation when there is no topic, and only from it", async () => {
    await draw([]);
    expect(screen.getByText("トピックはまだありません")).toBeTruthy();
    expect(screen.getByText("ドキュメントをまとめる場所です。")).toBeTruthy();
    expect(createButtons()).toHaveLength(0);
    expect(screen.queryByRole("heading")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "トピックを作成" }));
    expect(sheet("トピックを作成").name.value).toBe("");
  });

  it("puts the search and 新規トピック into the header once there is a topic", async () => {
    await draw([topic("a", "x")]);
    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("link", { name: "検索" }).getAttribute("href"),
    ).toBe("/search");
    // One per breakpoint; CSS draws one of them.
    expect(
      within(header).getAllByRole("button", { name: "新規トピック" }),
    ).toHaveLength(2);
    expect(screen.queryByText("トピックはまだありません")).toBeNull();
  });
});

describe("TopicList: create", () => {
  it("opens on the name, and holds 作成する until there is one", async () => {
    await draw([topic("a", "x")]);
    const { name, submit, description } = openCreate();
    expect(name.hasAttribute("autofocus")).toBe(true);
    expect(submit.textContent).toBe("作成する");
    expect(submit.disabled).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();

    // Filling the next field first is what makes the blank name a mistake.
    fireEvent.change(description, { target: { value: "説明のみ" } });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("名前を入力してください");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")).toBe(alert.id);

    fireEvent.change(name, { target: { value: "読書" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(name.hasAttribute("aria-invalid")).toBe(false);
    expect(submit.disabled).toBe(false);
    expect(description.value).toBe("説明のみ");
  });

  it("says what is missing on Enter, but not while an IME is composing", async () => {
    await draw([]);
    fireEvent.click(screen.getByRole("button", { name: "トピックを作成" }));
    const { name, form } = sheet("トピックを作成");
    fireEvent.keyDown(name, { key: "Enter", isComposing: true });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(name, { key: "Enter" });
    expect(screen.getByRole("alert").textContent).toBe(
      "名前を入力してください",
    );
    fireEvent.submit(form);
    expect(mocks.createTopicFn).not.toHaveBeenCalled();
  });

  it("refuses a name deleted down to spaces", async () => {
    await draw([topic("a", "x")]);
    const { name, submit } = openCreate();
    fireEvent.change(name, { target: { value: "あ" } });
    fireEvent.change(name, { target: { value: "  " } });
    expect(screen.getByRole("alert").textContent).toBe(
      "名前を入力してください",
    );
    expect(submit.disabled).toBe(true);
  });

  it("posts the trimmed draft once, locks the sheet meanwhile, then puts the topic at the top with a toast", async () => {
    const post = deferred<unknown>();
    mocks.createTopicFn.mockReturnValue(post.promise);
    const { invalidate } = await draw([topic("a", "既存")]);
    const { form, name, description } = openCreate();
    fireEvent.change(name, { target: { value: " 旅 " } });
    fireEvent.change(description, { target: { value: " 計画 " } });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.createTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { name: "旅", description: "計画" },
    });
    const busy = await screen.findByRole("button", { name: "作成中…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    const close = screen.getByRole("button", { name: "閉じる" });
    expect((close as HTMLButtonElement).disabled).toBe(true);
    expect(cardNames()).toEqual(["既存"]);
    expect(toastsShown()).toEqual([]);

    post.resolve(topicView("n", "旅", { description: "計画" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(cardNames()).toEqual(["旅", "既存"]);
    expect(toastsShown()).toEqual(["トピックを作成しました"]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("sends null for a description left blank", async () => {
    mocks.createTopicFn.mockResolvedValue(topicView("n", "旅"));
    await draw([topic("a", "既存")]);
    const { form, name, description } = openCreate();
    fireEvent.change(name, { target: { value: "旅" } });
    fireEvent.change(description, { target: { value: "  " } });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(mocks.createTopicFn).toHaveBeenCalledWith({
        data: { name: "旅", description: null },
      }),
    );
  });

  it("does not list the created topic twice once the refetch carries it", async () => {
    mocks.createTopicFn.mockResolvedValue(topicView("n", "旅"));
    const { refetch } = await draw([topic("a", "既存")]);
    const { form, name } = openCreate();
    fireEvent.change(name, { target: { value: "旅" } });
    fireEvent.submit(form);
    await waitFor(() => expect(cardNames()).toEqual(["旅", "既存"]));
    refetch([topic("a", "既存 改", { version: 1 }), topic("n", "旅")]);
    expect(cardNames()).toEqual(["旅", "既存 改"]);
    // Deleted on another screen, it is not held here by having been made here.
    refetch([topic("a", "既存 改", { version: 1 })]);
    expect(cardNames()).toEqual(["既存 改"]);
  });

  it("keeps the sheet and the draft with the failure at its head, and 再試行 posts it again", async () => {
    mocks.createTopicFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.createTopicFn.mockResolvedValueOnce(topicView("n", "旅"));
    const { invalidate } = await draw([topic("a", "既存")]);
    const { form, name } = openCreate();
    fireEvent.change(name, { target: { value: "旅" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("作成できませんでした。再試行");
    expect(form.firstElementChild).toBe(alert);
    expect(name.value).toBe("旅");
    expect(invalidate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.createTopicFn).toHaveBeenCalledTimes(2);
    expect(cardNames()).toEqual(["旅", "既存"]);
  });

  it("keeps the sheet and the draft when the session has ended", async () => {
    mocks.createTopicFn.mockRejectedValue(sessionEnded());
    await draw([topic("a", "既存")]);
    const { form, name } = openCreate();
    fireEvent.change(name, { target: { value: "旅" } });
    fireEvent.submit(form);
    expectSessionEnded(await screen.findByRole("alert"));
    expect(name.value).toBe("旅");
  });

  it("gives the rule's own words when the name is refused for one", async () => {
    mocks.createTopicFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "TOPIC_NAME_TOO_LONG",
        message: "x",
      }),
    );
    await draw([topic("a", "既存")]);
    const { form, name } = openCreate();
    fireEvent.change(name, { target: { value: "長い" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "トピック名は100文字以内で入力してください",
    );
  });

  it("treats an answer of the wrong shape as a failure", async () => {
    mocks.createTopicFn.mockResolvedValue({ status: 500, unhandled: true });
    await draw([topic("a", "既存")]);
    const { form, name } = openCreate();
    fireEvent.change(name, { target: { value: "旅" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "作成できませんでした。",
    );
    expect(cardNames()).toEqual(["既存"]);
  });

  it("forgets the draft when the sheet is closed", async () => {
    await draw([topic("a", "既存")]);
    fireEvent.change(openCreate().name, { target: { value: "書きかけ" } });
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openCreate().name.value).toBe("");
  });
});

describe("TopicList: edit", () => {
  it("opens with the topic, saves, and shows the saved words before the refetch", async () => {
    mocks.updateTopicFn.mockResolvedValue(
      topicView("a", "後", { description: "新しい説明", version: 1 }),
    );
    const { invalidate } = await draw([
      topic("a", "前", { description: "説明" }),
      topic("b", "隣"),
    ]);
    choose("前", "トピックを編集");
    const { form, name, description, submit } = sheet("トピックを編集");
    expect(name.value).toBe("前");
    expect(description.value).toBe("説明");
    expect(submit.textContent).toBe("保存");
    expect(submit.disabled).toBe(false);
    fireEvent.change(name, { target: { value: "後" } });
    fireEvent.change(description, { target: { value: "新しい説明" } });
    fireEvent.submit(form);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.updateTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "a", name: "後", description: "新しい説明" },
    });
    // In its own place: a save does not reorder the list.
    expect(cardNames()).toEqual(["後", "隣"]);
    expect(screen.getByText("新しい説明")).toBeTruthy();
    expect(toastsShown()).toEqual(["変更を保存しました"]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("holds the save against a refetch from before it, and yields to a later version", async () => {
    mocks.updateTopicFn.mockResolvedValue(topicView("a", "後", { version: 1 }));
    const { refetch } = await draw([topic("a", "前")]);
    choose("前", "トピックを編集");
    fireEvent.submit(sheet("トピックを編集").form);
    await waitFor(() => expect(cardNames()).toEqual(["後"]));
    refetch([topic("a", "前")], LONG_AGO);
    expect(cardNames()).toEqual(["後"]);
    refetch([topic("a", "さらに後", { version: 2 })], LONG_AGO + 1);
    expect(cardNames()).toEqual(["さらに後"]);
    // Gone from the list, it is gone here too: a save does not hold a topic.
    refetch([]);
    expect(cardNames()).toEqual([]);
  });

  it("keeps the sheet with the failure when the save is refused", async () => {
    mocks.updateTopicFn.mockRejectedValue(SYSTEM_ERROR);
    await draw([topic("a", "前")]);
    choose("前", "トピックを編集");
    const { form, name } = sheet("トピックを編集");
    fireEvent.change(name, { target: { value: "後" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expect(name.value).toBe("後");
    expect(cardNames()).toEqual(["前"]);
  });

  it("keeps the sheet and the draft when the session has ended", async () => {
    mocks.updateTopicFn.mockRejectedValue(sessionEnded());
    await draw([topic("a", "前")]);
    choose("前", "トピックを編集");
    const { form, name } = sheet("トピックを編集");
    fireEvent.change(name, { target: { value: "後" } });
    fireEvent.submit(form);
    expectSessionEnded(await screen.findByRole("alert"));
    expect(name.value).toBe("後");
  });
});

describe("TopicList: delete", () => {
  const QUESTION = "トピックをゴミ箱に移動しますか？";
  const confirm = () =>
    fireEvent.click(
      within(screen.getByRole("dialog", { name: QUESTION })).getByRole(
        "button",
        { name: "ゴミ箱に移動" },
      ),
    );

  it("names the topic and counts what goes with it; キャンセル changes nothing", async () => {
    await draw([
      topic("a", "二つ", {
        documents: [
          { id: "d1", title: "x", updatedAt: new Date(0) },
          { id: "d2", title: "y", updatedAt: new Date(0) },
        ],
      }),
      topic("b", "空"),
    ]);
    choose("二つ", "トピックを削除");
    const dialog = screen.getByRole("dialog", { name: QUESTION });
    expect(dialog.textContent).toContain(
      "「二つ」と、その中のドキュメント2件をゴミ箱に移動します。",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    choose("空", "トピックを削除");
    expect(screen.getByText("「空」をゴミ箱に移動します。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(cardNames()).toEqual(["二つ", "空"]);
    expect(mocks.trashTopicFn).not.toHaveBeenCalled();
  });

  it("takes the card away at once, and says so once the server has confirmed", async () => {
    const trash = deferred<unknown>();
    mocks.trashTopicFn.mockReturnValue(trash.promise);
    const { invalidate, refetch } = await draw([
      topic("a", "消える"),
      topic("b", "残る"),
    ]);
    choose("消える", "トピックを削除");
    confirm();
    await waitFor(() => expect(cardNames()).toEqual(["残る"]));
    expect(mocks.trashTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "a" },
    });
    expect(invalidate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
    trash.resolve({ topicId: "a", trashedDocumentIds: [] });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(toastsShown()).toEqual(["トピックをゴミ箱に移動しました"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // A refetch from before the delete must not bring it back.
    refetch([topic("a", "消える"), topic("b", "残る")], LONG_AGO);
    expect(cardNames()).toEqual(["残る"]);
    // One from after it knows better: it was restored on another screen.
    refetch([topic("a", "消える"), topic("b", "残る")]);
    expect(cardNames()).toEqual(["消える", "残る"]);
  });

  it("deletes the next one while the reload after the last has not settled", async () => {
    mocks.trashTopicFn.mockResolvedValue({
      topicId: "a",
      trashedDocumentIds: [],
    });
    const { invalidate } = await draw([topic("a", "先"), topic("b", "次")]);
    invalidate.mockReturnValue(new Promise(() => {}));
    choose("先", "トピックを削除");
    fireEvent.click(screen.getByRole("button", { name: "ゴミ箱に移動" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(cardNames()).toEqual(["次"]);
    choose("次", "トピックを削除");
    const confirm = await screen.findByRole<HTMLButtonElement>("button", {
      name: "ゴミ箱に移動",
    });
    expect(confirm.disabled).toBe(false);
  });

  it("puts the card back with the failure under it, and 再試行 deletes without asking again", async () => {
    mocks.trashTopicFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.trashTopicFn.mockResolvedValueOnce({
      topicId: "a",
      trashedDocumentIds: [],
    });
    await draw([topic("a", "戻る"), topic("b", "隣")]);
    choose("戻る", "トピックを削除");
    confirm();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("トピックを削除できませんでした。再試行");
    await waitFor(() => expect(cardNames()).toEqual(["戻る", "隣"]));
    expect(screen.queryByRole("dialog")).toBeNull();
    const [failed, other] = screen.getAllByRole("listitem");
    expect(failed?.contains(alert)).toBe(true);
    expect(other?.contains(alert)).toBe(false);
    expect(toastsShown()).toEqual([]);

    const retry = within(alert).getByRole("button", { name: "再試行" });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(mocks.trashTopicFn).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(cardNames()).toEqual(["隣"]));
    expect(screen.queryByRole("alert")).toBeNull();
    // Both the retry and its card are gone: the keyboard goes on from the list.
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement?.contains(other ?? null)).toBe(true);
    });
  });
});
