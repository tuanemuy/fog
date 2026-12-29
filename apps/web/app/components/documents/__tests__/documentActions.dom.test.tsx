import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cacheDrops,
  renderWithReloadingRoutes,
  renderWithRouter,
} from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { DocumentActions } from "@/components/documents/DocumentActions";
import { deferred, SYSTEM_ERROR } from "@/components/topics/__tests__/fixtures";

const mocks = vi.hoisted(() => ({
  trashDocumentFn:
    vi.fn<(input: { data: { documentId: string } }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/documents/actions", () => ({
  createDocumentFn: vi.fn(),
  editDocumentFn: vi.fn(),
  trashDocumentFn: mocks.trashDocumentFn,
  rollbackDocumentFn: vi.fn(),
  diffDocumentRevisionsFn: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
});

const SCREEN = withShell(
  <>
    <DocumentActions documentId="d1" title="方針" topicId="t1" />
    <p>本文</p>
  </>,
);

async function draw() {
  const rendered = await renderWithRouter(SCREEN, {
    path: "/documents/$documentId",
  });
  return {
    ...rendered,
    navigate: vi.spyOn(rendered.router, "navigate"),
    invalidate: vi.spyOn(rendered.router, "invalidate"),
  };
}

const MENU = "ドキュメントの操作";
const QUESTION = "「方針」をゴミ箱に移動しますか？";

function openMenu() {
  fireEvent.click(
    within(screen.getByRole("banner")).getByRole("button", { name: MENU }),
  );
  return screen.getByRole("dialog", { name: MENU });
}

function ask() {
  fireEvent.click(within(openMenu()).getByRole("button", { name: "削除" }));
  return screen.getByRole("dialog", { name: QUESTION });
}

const confirmDelete = () =>
  fireEvent.click(within(ask()).getByRole("button", { name: "ゴミ箱に移動" }));

describe("DocumentActions", () => {
  it("offers edit, history and delete from the header's menu", async () => {
    const { expectInternalHrefsToResolve } = await draw();
    const menu = openMenu();
    expect(
      within(menu)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["編集", "履歴", "削除"]);
    expect(
      within(menu)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/documents/d1/edit", "/documents/d1/history"]);
    expectInternalHrefsToResolve();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks before deleting and does nothing on cancel", async () => {
    await draw();
    const dialog = ask();
    expect(dialog.textContent).toContain("元になったメモは残ります。");
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.trashDocumentFn).not.toHaveBeenCalled();
  });

  it("trashes on confirm, drops the cache around the move to the topic and says so in a toast", async () => {
    const trash = deferred<unknown>();
    mocks.trashDocumentFn.mockReturnValue(trash.promise);
    const { router, navigate, invalidate } = await draw();
    const clearCache = vi.spyOn(router, "clearCache");
    confirmDelete();
    expect(mocks.trashDocumentFn).toHaveBeenCalledExactlyOnceWith({
      data: { documentId: "d1" },
    });
    expect(
      (
        (await screen.findByRole("button", {
          name: "移動中",
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(toastsShown()).toEqual([]);
    trash.resolve({ deleted: true });
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/topics/$topicId",
        params: { topicId: "t1" },
      }),
    );
    expect(toastsShown()).toEqual(["ドキュメントを削除しました"]);
    // The topic screen is cached with this document still on it, so the whole
    // cache goes before the navigation reads it, and again after it, because
    // the page being left lands in that same cache holding the document that
    // is no longer there.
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
    mocks.trashDocumentFn.mockImplementation(async () => {
      trashed = true;
      return { deleted: true };
    });
    const { runs, missing } = await renderWithReloadingRoutes(
      [
        {
          path: "/documents/$documentId",
          missing: "ドキュメントが見つかりません",
          gone: () => trashed,
          element: SCREEN,
        },
        {
          path: "/topics/$topicId",
          missing: "トピックが見つかりません",
          element: <p>トピックの画面</p>,
        },
      ],
      "/documents/d1",
    );
    const readsBefore = runs.get("/documents/$documentId") ?? 0;
    confirmDelete();
    await screen.findByText("トピックの画面");
    // The document is in the trash, so this screen's loader answers
    // `notFound()` from here on. Running it at all — which
    // `router.invalidate()` does at `staleTime: 0`, the setting this screen
    // carries under `pnpm dev` — draws 「ドキュメントが見つかりません」 over
    // the page on the way out.
    expect(runs.get("/documents/$documentId")).toBe(readsBefore);
    expect([...missing]).toEqual([]);
    // The topic ahead is read on the way in, not drawn from what the router
    // held before the delete.
    expect(runs.get("/topics/$topicId") ?? 0).toBeGreaterThan(0);
  });

  it("keeps a confirmed delete told as done, and unrepeatable, when the move fails", async () => {
    mocks.trashDocumentFn.mockResolvedValue({ deleted: true });
    const { navigate } = await draw();
    navigate.mockRejectedValue(SYSTEM_ERROR);
    confirmDelete();
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    // The document is in the trash: neither a 再試行 here nor a second press
    // in the dialog has anything left to do.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastsShown()).toEqual(["ドキュメントを削除しました"]);
    expect(mocks.trashDocumentFn).toHaveBeenCalledTimes(1);
  });

  it("shows the failure at the head of the page, stays, and retries the confirmed delete", async () => {
    mocks.trashDocumentFn.mockRejectedValueOnce(SYSTEM_ERROR);
    mocks.trashDocumentFn.mockResolvedValueOnce({ deleted: true });
    const { navigate } = await draw();
    confirmDelete();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("削除できませんでした。再試行");
    expect(
      alert.compareDocumentPosition(screen.getByText("本文")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(navigate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);

    const retry = within(alert).getByRole("button", { name: "再試行" });
    retry.focus();
    fireEvent.click(retry);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(mocks.trashDocumentFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });

  it("treats a resolved value of the wrong shape as a failure", async () => {
    mocks.trashDocumentFn.mockResolvedValue({ status: 500, unhandled: true });
    const { navigate } = await draw();
    confirmDelete();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "削除できませんでした。",
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(toastsShown()).toEqual([]);
  });
});
