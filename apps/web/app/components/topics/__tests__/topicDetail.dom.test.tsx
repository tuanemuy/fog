import type { TopicDetailView } from "@repo/core/application/knowledge/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cacheDrops,
  renderWithReloadingRoutes,
  renderWithRouter,
} from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { TopicDetail } from "@/components/topics/TopicDetail";
import {
  deferred,
  documentRow,
  LOCK_FAILURE,
  relatedMemo,
  SYSTEM_ERROR,
  topicDetail,
  topicView,
} from "./fixtures";

const mocks = vi.hoisted(() => ({
  createTopicFn: vi.fn(),
  updateTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  trashTopicFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@/components/topics/actions", () => mocks);

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
});

async function draw(detail: TopicDetailView = topicDetail()) {
  const rendered = await renderWithRouter(
    withShell(<TopicDetail detail={detail} />),
    { path: "/topics/$topicId" },
  );
  return {
    ...rendered,
    invalidate: vi.spyOn(rendered.router, "invalidate"),
    navigate: vi.spyOn(rendered.router, "navigate"),
  };
}

function choose(action: string, name = "読書メモ") {
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(
    within(screen.getByRole("dialog", { name })).getByRole("button", {
      name: action,
    }),
  );
}

function editForm() {
  const form = screen.getByRole("form", { name: "名前と説明を編集" });
  return {
    form,
    name: within(form).getByLabelText("トピック名") as HTMLInputElement,
    description: within(form).getByLabelText(
      "説明（任意）",
    ) as HTMLTextAreaElement,
  };
}

const editButton = () => screen.getByRole("button", { name: "編集" });
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("TopicDetail: the page", () => {
  it("heads the page with the topic, its way back and its description, over its documents and memos", async () => {
    const { expectInternalHrefsToResolve } = await draw(
      topicDetail({
        topic: topicView("t1", "読書メモ", { description: "本の\n要約" }),
        relatedMemos: [relatedMemo("m1", "気になる一節")],
      }),
    );
    expect(title()).toBe("読書メモ");
    expect(
      screen.getByRole("link", { name: "戻る" }).getAttribute("href"),
    ).toBe("/topics");
    expect(screen.getByText(/本の\s要約/)).toBeTruthy();
    const main = screen.getByRole("main");
    expect(
      within(main)
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["ドキュメント", "関連メモ"]);
    expectInternalHrefsToResolve();
  });

  it("puts the topic into the rail, and takes the rail away when there is no document", async () => {
    await draw();
    const rail = screen.getByRole("complementary");
    expect(
      within(rail).getByRole("navigation", { name: "トピック" }),
    ).toBeTruthy();
    expect(screen.getByRole("main").dataset.railHidden).toBe("false");
  });

  it("leaves the rail out without a document", async () => {
    await draw(topicDetail({ documents: [], lastUpdate: null }));
    expect(screen.getByRole("complementary").textContent).toBe("");
    expect(screen.getByRole("main").dataset.railHidden).toBe("true");
  });

  it("keeps 完了 on the page and out of the menu that deletes", async () => {
    await draw();
    expect(screen.getByRole("button", { name: "完了にする" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "読書メモ" }));
    const menu = screen.getByRole("dialog", { name: "読書メモ" });
    expect(
      within(menu)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["名前と説明を編集", "トピックを削除"]);
  });
});

describe("TopicDetail: 完了", () => {
  it("shows the change at once and keeps the answer, both ways", async () => {
    const update = deferred<unknown>();
    mocks.updateTopicFn.mockReturnValueOnce(update.promise);
    const { invalidate } = await draw();
    const toggle = screen.getByRole("button", { name: "完了にする" });
    toggle.focus();
    fireEvent.click(toggle);
    const undo = (await screen.findByRole("button", {
      name: "進行中に戻す",
    })) as HTMLButtonElement;
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(undo);
    fireEvent.click(undo);
    expect(mocks.updateTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "t1", archived: true },
    });
    expect(invalidate).not.toHaveBeenCalled();
    update.resolve(
      topicView("t1", "読書メモ", { status: "archived", version: 1 }),
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(undo.getAttribute("aria-disabled")).toBe("false"),
    );
    expect(undo.textContent).toBe("進行中に戻す");

    mocks.updateTopicFn.mockResolvedValueOnce(
      topicView("t1", "読書メモ", { version: 2 }),
    );
    fireEvent.click(undo);
    await waitFor(() =>
      expect(mocks.updateTopicFn).toHaveBeenLastCalledWith({
        data: { topicId: "t1", archived: false },
      }),
    );
    await waitFor(() => expect(undo.textContent).toBe("完了にする"));
  });

  it("goes back with the failure told, and 再試行 asks for the same change", async () => {
    mocks.updateTopicFn.mockRejectedValueOnce(LOCK_FAILURE);
    mocks.updateTopicFn.mockResolvedValueOnce(
      topicView("t1", "読書メモ", { status: "archived", version: 1 }),
    );
    await draw();
    fireEvent.click(screen.getByRole("button", { name: "完了にする" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("完了にできませんでした。再試行");
    expect(
      await screen.findByRole("button", { name: "完了にする" }),
    ).toBeTruthy();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(
      await screen.findByRole("button", { name: "進行中に戻す" }),
    ).toBeTruthy();
    expect(mocks.updateTopicFn).toHaveBeenLastCalledWith({
      data: { topicId: "t1", archived: true },
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("goes to the login when the session has ended", async () => {
    mocks.updateTopicFn.mockRejectedValue(sessionEnded());
    const { router } = await draw();
    fireEvent.click(screen.getByRole("button", { name: "完了にする" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  it("names the other failure when reopening is what failed", async () => {
    mocks.updateTopicFn.mockRejectedValue(SYSTEM_ERROR);
    await draw(
      topicDetail({ topic: topicView("t1", "x", { status: "archived" }) }),
    );
    fireEvent.click(screen.getByRole("button", { name: "進行中に戻す" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "進行中に戻せませんでした。",
    );
  });
});

describe("TopicDetail: edit", () => {
  it.each([
    ["編集", () => fireEvent.click(editButton())],
    ["the menu", () => choose("名前と説明を編集")],
  ])("turns the page into the form from %s, on the name", async (_, open) => {
    await draw(
      topicDetail({
        topic: topicView("t1", "読書メモ", { description: "説明" }),
      }),
    );
    open();
    const { name, description } = editForm();
    expect(name.value).toBe("読書メモ");
    expect(description.value).toBe("説明");
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(title()).toBe("読書メモ");
    expect(screen.queryByRole("region", { name: "ドキュメント" })).toBeNull();
    expect(screen.queryByRole("button", { name: "編集" })).toBeNull();
  });

  it("refuses a blank name with its message until it is filled", async () => {
    await draw();
    fireEvent.click(editButton());
    const { form, name } = editForm();
    fireEvent.change(name, { target: { value: "   " } });
    const alert = within(form).getByRole("alert");
    expect(alert.textContent).toBe("名前を入力してください");
    expect(name.getAttribute("aria-describedby")).toBe(alert.id);
    fireEvent.submit(form);
    expect(mocks.updateTopicFn).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: "後" } });
    expect(within(form).queryByRole("alert")).toBeNull();
  });

  it("saves once, shows the saved words and gives the focus back to 編集", async () => {
    const update = deferred<unknown>();
    mocks.updateTopicFn.mockReturnValue(update.promise);
    const { invalidate } = await draw();
    fireEvent.click(editButton());
    const { form, name, description } = editForm();
    fireEvent.change(name, { target: { value: "後" } });
    fireEvent.change(description, { target: { value: "" } });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.updateTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "t1", name: "後", description: null },
    });
    expect(
      (
        (await screen.findByRole("button", {
          name: "保存中…",
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    update.resolve(topicView("t1", "後", { version: 1 }));
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
    expect(title()).toBe("後");
    await waitFor(() => expect(document.activeElement).toBe(editButton()));
    expect(toastsShown()).toEqual(["変更を保存しました"]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("keeps the form and the draft with the failure at its head", async () => {
    mocks.updateTopicFn.mockRejectedValue(LOCK_FAILURE);
    await draw();
    fireEvent.click(editButton());
    const { form, name } = editForm();
    fireEvent.change(name, { target: { value: "後" } });
    name.focus();
    fireEvent.submit(form);
    // What a browser does to the focus of a button once it is disabled.
    name.blur();
    const alert = await within(form).findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expect(form.firstElementChild).toBe(alert);
    await waitFor(() => expect(document.activeElement).toBe(form));
    expect(name.value).toBe("後");
    expect(title()).toBe("読書メモ");
  });

  it("keeps the form and the draft when the session has ended", async () => {
    mocks.updateTopicFn.mockRejectedValue(sessionEnded());
    await draw();
    fireEvent.click(editButton());
    const { form, name } = editForm();
    fireEvent.change(name, { target: { value: "後" } });
    fireEvent.submit(form);
    expectSessionEnded(await within(form).findByRole("alert"));
    expect(name.value).toBe("後");
  });

  it("drops the draft on キャンセル", async () => {
    await draw();
    fireEvent.click(editButton());
    fireEvent.change(editForm().name, { target: { value: "破棄" } });
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("form")).toBeNull();
    expect(title()).toBe("読書メモ");
    fireEvent.click(editButton());
    expect(editForm().name.value).toBe("読書メモ");
    expect(mocks.updateTopicFn).not.toHaveBeenCalled();
  });
});

describe("TopicDetail: delete", () => {
  const QUESTION = "トピックをゴミ箱に移動しますか？";
  const question = () => screen.getByRole("dialog", { name: QUESTION });
  const confirm = () =>
    fireEvent.click(
      within(question()).getByRole("button", { name: "ゴミ箱に移動" }),
    );

  it("asks first, and キャンセル calls nothing", async () => {
    await draw(
      topicDetail({
        documents: [documentRow("d1", "a"), documentRow("d2", "b")],
      }),
    );
    choose("トピックを削除");
    expect(question().textContent).toContain(
      "「読書メモ」と、その中のドキュメント2件をゴミ箱に移動します。",
    );
    fireEvent.click(
      within(question()).getByRole("button", { name: "キャンセル" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.trashTopicFn).not.toHaveBeenCalled();
  });

  it("leaves for the list with a toast, dropping the cache around the move", async () => {
    mocks.trashTopicFn.mockResolvedValue({
      topicId: "t1",
      trashedDocumentIds: ["d1"],
    });
    const { router, navigate, invalidate } = await draw();
    const clearCache = vi.spyOn(router, "clearCache");
    choose("トピックを削除");
    confirm();
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/topics" }),
    );
    expect(mocks.trashTopicFn).toHaveBeenCalledExactlyOnceWith({
      data: { topicId: "t1" },
    });
    expect(toastsShown()).toEqual(["トピックをゴミ箱に移動しました"]);
    // The topic list is cached with this topic still on it, so the whole cache
    // goes before the navigation reads it, and again after it, because the
    // screen being left lands in that same cache holding the topic that is no
    // longer there.
    await waitFor(() => expect(cacheDrops(clearCache)).toHaveLength(2));
    const [before, after] = cacheDrops(clearCache);
    const moved = navigate.mock.invocationCallOrder[0] ?? 0;
    expect(before).toBeLessThan(moved);
    expect(after).toBeGreaterThan(moved);
    // `invalidate` is the reconciliation this must not use: it ends in
    // `load()`, which re-reads this very screen. `keeps the screen it is
    // deleting out of the re-read` is the same statement drawn.
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("keeps the screen it is deleting out of the re-read", async () => {
    let trashed = false;
    mocks.trashTopicFn.mockImplementation(async () => {
      trashed = true;
      return { topicId: "t1", trashedDocumentIds: [] };
    });
    const { runs, missing } = await renderWithReloadingRoutes(
      [
        {
          path: "/topics/$topicId",
          missing: "トピックが見つかりません",
          gone: () => trashed,
          element: withShell(<TopicDetail detail={topicDetail()} />),
        },
        {
          path: "/topics",
          missing: "トピック一覧が見つかりません",
          element: <p>トピック一覧</p>,
        },
      ],
      "/topics/t1",
    );
    const readsBefore = runs.get("/topics/$topicId") ?? 0;
    choose("トピックを削除");
    confirm();
    await screen.findByText("トピック一覧");
    // The topic is in the trash, so this screen's loader answers `notFound()`
    // from here on. Running it at all — which `router.invalidate()` does at
    // `staleTime: 0`, the setting this screen carries under `pnpm dev` —
    // draws 「トピックが見つかりません」 over the page on the way out.
    expect(runs.get("/topics/$topicId")).toBe(readsBefore);
    expect([...missing]).toEqual([]);
    // The list ahead is read on the way in, not drawn from what the router
    // held before the delete.
    expect(runs.get("/topics") ?? 0).toBeGreaterThan(0);
  });

  it("keeps a confirmed delete from being told as failed, and unrepeatable, when the move fails", async () => {
    const trash = deferred<unknown>();
    mocks.trashTopicFn.mockReturnValue(trash.promise);
    const { navigate } = await draw();
    navigate.mockRejectedValue(SYSTEM_ERROR);
    choose("トピックを削除");
    confirm();
    await screen.findByRole("button", { name: "移動中" });
    trash.resolve({ topicId: "t1", trashedDocumentIds: [] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastsShown()).toEqual(["トピックをゴミ箱に移動しました"]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(mocks.trashTopicFn).toHaveBeenCalledTimes(1);
  });

  it("stays with a refused delete, told on the page with its retry", async () => {
    mocks.trashTopicFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.trashTopicFn.mockResolvedValueOnce({
      topicId: "t1",
      trashedDocumentIds: [],
    });
    const { navigate } = await draw();
    choose("トピックを削除");
    confirm();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("削除できませんでした。再試行");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(navigate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/topics" }),
    );
    expect(mocks.trashTopicFn).toHaveBeenCalledTimes(2);
  });
});
