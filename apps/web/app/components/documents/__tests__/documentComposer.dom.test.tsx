import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { DocumentComposer } from "@/components/documents/DocumentComposer";
import {
  deferred,
  NOW,
  SYSTEM_ERROR,
} from "@/components/topics/__tests__/fixtures";
import { AppServerError } from "@/presentation/errorResponse";
import { DOCUMENT } from "./fixtures";

const mocks = vi.hoisted(() => ({
  createDocumentFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  loadTimelinePageFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/documents/actions", () => ({
  createDocumentFn: mocks.createDocumentFn,
  editDocumentFn: vi.fn(),
  trashDocumentFn: vi.fn(),
  rollbackDocumentFn: vi.fn(),
  diffDocumentRevisionsFn: vi.fn(),
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: mocks.loadTimelinePageFn,
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
});

const memo = (id: string, body: string) => ({
  id,
  body,
  postedAt: NOW,
  updatedAt: NOW,
  latestRevisionNumber: 1,
  version: 0,
  sourceDocuments: [],
});

const page = (...items: ReturnType<typeof memo>[]) => ({
  items,
  nextCursor: null,
});

const query = (keyword: string | null) => ({
  data: { cursor: null, direction: "older", limit: 20, keyword },
});

async function draw() {
  const rendered = await renderWithRouter(
    withShell(<DocumentComposer topicId="t1" topicName="読書メモ" />),
    { path: "/topics/$topicId/documents/new" },
  );
  const form = screen.getByRole("form", { name: "ドキュメントを作成" });
  return {
    ...rendered,
    navigate: vi.spyOn(rendered.router, "navigate"),
    invalidate: vi.spyOn(rendered.router, "invalidate"),
    form,
    title: within(form).getByLabelText("タイトル") as HTMLInputElement,
    body: within(form).getByLabelText("本文") as HTMLTextAreaElement,
    /** The header's and the foot's; CSS draws one of them at each width. */
    submits: () =>
      within(form).getAllByRole("button", {
        name: /^作成/,
      }) as HTMLButtonElement[],
  };
}

async function openPicker() {
  fireEvent.click(screen.getByRole("button", { name: "＋ メモを選ぶ" }));
  const sheet = screen.getByRole("dialog", { name: "メモを選ぶ" });
  return {
    sheet,
    field: within(sheet).getByLabelText("メモを検索") as HTMLInputElement,
  };
}

const option = (text: string) =>
  screen.getByRole("button", { name: new RegExp(text) }) as HTMLButtonElement;

describe("DocumentComposer: the form", () => {
  it("heads the page itself, names the topic, and confirms from both ends", async () => {
    const { form, submits } = await draw();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "新しいドキュメント",
    );
    expect(form.textContent).toContain("保存先　読書メモ");
    expect(submits().map((button) => button.type)).toEqual([
      "submit",
      "submit",
    ]);
    expect(submits().every((button) => button.disabled)).toBe(true);
    expect(
      within(form).getAllByRole("button", { name: "キャンセル" }),
    ).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByLabelText(/変更理由/)).toBeNull();
  });

  it("draws the body's focus at the edge of its white sheet, as a field's", async () => {
    const { body } = await draw();
    expect(body.parentElement?.className).toContain("inset-ring-dock");
    expect(body.parentElement?.className).not.toContain("outline-focus");
    expect(body.classList.contains("outline-none")).toBe(true);
  });

  it("says that the title is missing once the body is being written, and posts nothing until it is there", async () => {
    const { form, title, body, submits } = await draw();
    fireEvent.change(body, { target: { value: "本文のみ" } });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("タイトルを入力してください");
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect(title.getAttribute("aria-describedby")).toBe(alert.id);
    fireEvent.submit(form);
    expect(mocks.createDocumentFn).not.toHaveBeenCalled();
    fireEvent.change(title, { target: { value: "新規" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submits().some((button) => button.disabled)).toBe(false);
    expect(body.value).toBe("本文のみ");
  });

  it("posts once, says so, and takes the form's place in the history with the new document", async () => {
    const create = deferred<unknown>();
    mocks.createDocumentFn.mockReturnValue(create.promise);
    const { form, title, body, submits, navigate, invalidate } = await draw();
    fireEvent.change(title, { target: { value: "新規" } });
    fireEvent.change(body, { target: { value: "本文" } });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.createDocumentFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "t1", title: "新規", body: "本文", sourceMemoIds: [] },
    });
    await waitFor(() =>
      expect(submits().map((button) => button.textContent)).toEqual([
        "作成中…",
        "作成中…",
      ]),
    );
    expect(submits().every((button) => button.disabled)).toBe(true);
    expect(toastsShown()).toEqual([]);
    create.resolve({ ...DOCUMENT, id: "d-new", sourceMemoIds: [] });
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/documents/$documentId",
        params: { documentId: "d-new" },
        replace: true,
      }),
    );
    expect(toastsShown()).toEqual(["ドキュメントを作成しました"]);
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("keeps the draft with the failure at the head of the page, and 再試行 posts it again", async () => {
    mocks.createDocumentFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.createDocumentFn.mockResolvedValueOnce({
      ...DOCUMENT,
      id: "d-new",
      sourceMemoIds: [],
    });
    const { form, title, body, navigate } = await draw();
    fireEvent.change(title, { target: { value: "残る" } });
    fireEvent.change(body, { target: { value: "残る本文" } });
    title.focus();
    fireEvent.submit(form);
    // What a browser does to the focus of a button once it is disabled.
    title.blur();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("作成できませんでした。再試行");
    await waitFor(() => expect(document.activeElement).toBe(form));
    expect(
      alert.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(title.value).toBe("残る");
    expect(body.value).toBe("残る本文");
    expect(navigate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.createDocumentFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the draft when the session has ended, and 再試行 posts it after a login in another tab", async () => {
    mocks.createDocumentFn.mockRejectedValueOnce(sessionEnded());
    mocks.createDocumentFn.mockResolvedValueOnce({
      ...DOCUMENT,
      id: "d-new",
      sourceMemoIds: [],
    });
    const { form, title, body, navigate } = await draw();
    fireEvent.change(title, { target: { value: "残る" } });
    fireEvent.change(body, { target: { value: "残る本文" } });
    fireEvent.submit(form);
    const alert = await screen.findByRole("alert");
    expectSessionEnded(alert);
    expect(title.value).toBe("残る");
    expect(body.value).toBe("残る本文");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  });

  it("gives the rule's own words when a value is refused for one", async () => {
    mocks.createDocumentFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "DOCUMENT_TITLE_TOO_LONG",
        message: "x",
      }),
    );
    const { form, title } = await draw();
    fireEvent.change(title, { target: { value: "長い" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "タイトルは200文字以内で入力してください",
    );
  });

  it("does not tell a failed move as a failed save, nor let the document be created twice", async () => {
    mocks.createDocumentFn.mockResolvedValue({
      ...DOCUMENT,
      id: "d-new",
      sourceMemoIds: [],
    });
    const { form, title, submits, navigate } = await draw();
    navigate.mockRejectedValue(SYSTEM_ERROR);
    fireEvent.change(title, { target: { value: "新規" } });
    fireEvent.submit(form);
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(form.getAttribute("aria-busy")).toBe("false"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submits().every((button) => button.disabled)).toBe(true);
    fireEvent.submit(form);
    expect(mocks.createDocumentFn).toHaveBeenCalledTimes(1);
  });

  it("leaves for the topic on キャンセル when there is nothing to go back to", async () => {
    const { navigate } = await draw();
    fireEvent.click(
      screen.getAllByRole("button", { name: "キャンセル" })[0] as HTMLElement,
    );
    expect(navigate).toHaveBeenCalledExactlyOnceWith({
      to: "/topics/$topicId",
      params: { topicId: "t1" },
    });
  });

  it("goes back on キャンセル to where it was opened from", async () => {
    const { router, navigate } = await draw();
    vi.spyOn(router.history, "canGoBack").mockReturnValue(true);
    const back = vi.spyOn(router.history, "back").mockReturnValue();
    fireEvent.click(
      screen.getAllByRole("button", { name: "キャンセル" })[1] as HTMLElement,
    );
    expect(back).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("writes Markdown from the formats, with the selection kept", async () => {
    const { body } = await draw();
    fireEvent.change(body, { target: { value: "重要な点" } });
    body.setSelectionRange(0, 2);
    const formats = screen.getByRole("group", { name: "本文の書式" });
    expect(
      within(formats)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["H1", "H2", "B", "I", "• List"]);
    fireEvent.click(within(formats).getByRole("button", { name: "B 太字" }));
    expect(body.value).toBe("**重要**な点");
    expect(document.activeElement).toBe(body);
    expect([body.selectionStart, body.selectionEnd]).toEqual([2, 4]);
    fireEvent.click(within(formats).getByRole("button", { name: "H2 見出し" }));
    expect(body.value).toBe("## **重要**な点");
  });
});

describe("DocumentComposer: the memo picker", () => {
  it("opens on the search with the latest memos, and searches a keyword without submitting the form", async () => {
    mocks.loadTimelinePageFn.mockResolvedValue(
      page(memo("m1", "打ち\n合わせ")),
    );
    const { title } = await draw();
    fireEvent.change(title, { target: { value: "新規" } });
    const { sheet, field } = await openPicker();
    expect(field.hasAttribute("autofocus")).toBe(true);
    expect(within(sheet).getByRole("status").textContent).toBe("読み込み中");
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledExactlyOnceWith(
      query(null),
    );
    const list = await within(sheet).findByRole("list", {
      name: "候補のメモ",
    });
    expect(list.textContent).toBe("1月1日 23:00打ち 合わせ");

    fireEvent.change(field, { target: { value: " 打ち " } });
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledTimes(1);
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(mocks.loadTimelinePageFn).toHaveBeenLastCalledWith(query("打ち"));
    await within(sheet).findByRole("list", { name: "候補のメモ" });

    fireEvent.click(
      within(sheet).getByRole("button", { name: "検索語を消す" }),
    );
    expect(field.value).toBe("");
    expect(mocks.loadTimelinePageFn).toHaveBeenLastCalledWith(query(null));
    await within(sheet).findByRole("list", { name: "候補のメモ" });
    expect(mocks.createDocumentFn).not.toHaveBeenCalled();
  });

  it("keeps what was chosen across searches, adds it to the form and sends it", async () => {
    mocks.loadTimelinePageFn.mockResolvedValueOnce(
      page(memo("m1", "一つ目"), memo("m2", "二つ目")),
    );
    mocks.loadTimelinePageFn.mockResolvedValueOnce(page(memo("m3", "三つ目")));
    mocks.createDocumentFn.mockResolvedValue({
      ...DOCUMENT,
      id: "d-new",
      sourceMemoIds: ["m1", "m3"],
    });
    const { form, title } = await draw();
    fireEvent.change(title, { target: { value: "新規" } });
    const { sheet, field } = await openPicker();
    await within(sheet).findByRole("list", { name: "候補のメモ" });
    const add = within(sheet).getByRole("button", {
      name: "追加",
    }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(option("一つ目"));
    fireEvent.click(option("二つ目"));
    expect(option("二つ目").getAttribute("aria-pressed")).toBe("true");
    expect(add.textContent).toBe("2件を追加");
    fireEvent.click(option("二つ目"));
    expect(option("二つ目").getAttribute("aria-pressed")).toBe("false");
    fireEvent.change(field, { target: { value: "三" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    fireEvent.click(await screen.findByRole("button", { name: /三つ目/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "2件を追加" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    const sources = within(form).getByRole("region", {
      name: "元になるメモ（任意）",
    });
    expect(
      within(sources)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "選択中　·　1月1日 23:00一つ目",
      "選択中　·　1月1日 23:00三つ目",
    ]);
    fireEvent.submit(form);
    await waitFor(() =>
      expect(mocks.createDocumentFn).toHaveBeenCalledExactlyOnceWith({
        data: {
          topicId: "t1",
          title: "新規",
          body: "",
          sourceMemoIds: ["m1", "m3"],
        },
      }),
    );
  });

  it("marks a memo the form already has, and lets it go again from the form", async () => {
    mocks.loadTimelinePageFn.mockResolvedValue(page(memo("m1", "一つ目")));
    await draw();
    await openPicker();
    fireEvent.click(await screen.findByRole("button", { name: /一つ目/ }));
    fireEvent.click(screen.getByRole("button", { name: "1件を追加" }));
    await openPicker();
    const added = (await screen.findByRole("button", {
      name: /追加済み/,
    })) as HTMLButtonElement;
    expect(added.disabled).toBe(true);
    expect(added.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    const letGo = screen.getByRole("button", {
      name: "1月1日 23:00のメモを外す",
    });
    letGo.focus();
    fireEvent.click(letGo);
    expect(screen.queryByText("一つ目")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "元になるメモ（任意）" }),
      ),
    );
  });

  it("forgets what was chosen when it is closed without adding", async () => {
    mocks.loadTimelinePageFn.mockResolvedValue(page(memo("m1", "一つ目")));
    await draw();
    await openPicker();
    fireEvent.click(await screen.findByRole("button", { name: /一つ目/ }));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByText("一つ目")).toBeNull();
    await openPicker();
    expect(
      (await screen.findByRole("button", { name: /一つ目/ })).getAttribute(
        "aria-pressed",
      ),
    ).toBe("false");
  });

  it("says so when nothing matches, and offers the same search again when it failed", async () => {
    mocks.loadTimelinePageFn.mockResolvedValueOnce(page());
    mocks.loadTimelinePageFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.loadTimelinePageFn.mockResolvedValueOnce(
      page(memo("m9", "見つかった")),
    );
    await draw();
    const { sheet, field } = await openPicker();
    expect(await within(sheet).findByText("見つかりません")).toBeTruthy();
    expect(
      within(sheet).getByText("別の言葉で検索してください。"),
    ).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: "追加" })).toBeNull();
    fireEvent.change(field, { target: { value: "設計" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    const alert = await within(sheet).findByRole("alert");
    expect(alert.textContent).toBe("メモを読み込めませんでした。再試行");
    expect(within(sheet).queryByText("見つかりません")).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(mocks.loadTimelinePageFn).toHaveBeenLastCalledWith(query("設計"));
    expect(
      await within(sheet).findByRole("button", { name: /見つかった/ }),
    ).toBeTruthy();
    expect(within(sheet).queryByRole("alert")).toBeNull();
  });

  it("keeps the document under it when the session ended before a search", async () => {
    mocks.loadTimelinePageFn.mockRejectedValueOnce(sessionEnded());
    mocks.loadTimelinePageFn.mockResolvedValueOnce(page(memo("m9", "候補")));
    const { body, navigate } = await draw();
    fireEvent.change(body, { target: { value: "残る本文" } });
    const { sheet } = await openPicker();
    const alert = await within(sheet).findByRole("alert");
    expectSessionEnded(alert);
    expect(body.value).toBe("残る本文");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(
      await within(sheet).findByRole("button", { name: /候補/ }),
    ).toBeTruthy();
  });

  it("shows the last search's answer when an earlier one comes in after it", async () => {
    const recent = deferred<unknown>();
    mocks.loadTimelinePageFn.mockReturnValueOnce(recent.promise);
    mocks.loadTimelinePageFn.mockResolvedValueOnce(page(memo("m2", "後の答")));
    await draw();
    const { field } = await openPicker();
    fireEvent.change(field, { target: { value: "後" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    await screen.findByRole("button", { name: /後の答/ });
    recent.resolve(page(memo("m1", "前の答")));
    await recent.promise;
    await new Promise((settled) => setTimeout(settled, 0));
    expect(screen.queryByRole("button", { name: /前の答/ })).toBeNull();
    expect(screen.getByRole("button", { name: /後の答/ })).toBeTruthy();
  });
});
