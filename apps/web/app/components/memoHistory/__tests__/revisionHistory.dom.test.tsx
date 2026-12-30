import type { RevisionSummaryView } from "@repo/core/application/memo/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastRegion, toastsShown } from "@/components/__tests__/toastFrame";
import { RevisionHistory } from "@/components/memoHistory/RevisionHistory";
import { AppServerError } from "@/presentation/errorResponse";

type DiffInput = {
  data: {
    memoId: string;
    baseRevisionNumber: number;
    targetRevisionNumber: number;
  };
};
type RollbackInput = {
  data: { memoId: string; targetRevisionNumber: number };
};

const mocks = vi.hoisted(() => ({
  diffMemoRevisionsFn: vi.fn<(input: DiffInput) => Promise<unknown>>(),
  rollbackMemoFn: vi.fn<(input: RollbackInput) => Promise<unknown>>(),
  loadMemoToEditFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/memoHistory/actions", () => ({
  diffMemoRevisionsFn: mocks.diffMemoRevisionsFn,
  rollbackMemoFn: mocks.rollbackMemoFn,
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: mocks.loadMemoToEditFn,
  editMemoFn: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
});

const revision = (
  revisionNumber: number,
  createdAt: string,
  clientName?: string,
): RevisionSummaryView => ({
  revisionNumber,
  createdAt: new Date(createdAt),
  actor:
    clientName === undefined
      ? { kind: "user" }
      : { kind: "aiClient", clientName },
});

// 6月18日 10:24, 10:29, 10:32 as the display time zone sees them.
const THREE = [
  revision(1, "2026-06-18T01:24:00Z"),
  revision(2, "2026-06-18T01:29:00Z", "Claude Desktop"),
  revision(3, "2026-06-18T01:32:00Z"),
];

const GUIDE = "履歴を2件選ぶと、変更点を確認できます。";
const RESTORE = "10:24の内容に戻す";

const side = (revisionNumber: number, body: string) => ({
  revisionNumber,
  body,
  actor: { kind: "user" },
  createdAt: new Date("2026-06-18T01:24:00Z"),
});

const diffOf = (base: string, target: string) => ({
  base: side(1, base),
  target: side(3, target),
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function draw(revisions: readonly RevisionSummaryView[] = THREE) {
  return renderWithRouter(
    withShell(
      <RevisionHistory
        memoId="m1"
        memo={{
          body: "鴨川を歩くなら、朝のうちに。",
          postedAt: new Date("2026-06-18T01:24:00Z"),
          isTrashed: false,
        }}
        revisions={revisions}
      />,
    ),
    { path: "/memos/$memoId/history" },
  );
}

const list = (name = "変更履歴") => screen.getByRole("list", { name });
const row = (n: number) =>
  within(list()).getAllByRole("button")[n - 1] as HTMLElement;
const pick = (...rows: number[]) => {
  for (const n of rows) fireEvent.click(row(n));
};
const pressed = () =>
  within(list())
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-pressed"));
const changes = () => screen.getByRole("region", { name: /^変更点/ });
const textsOf = (role: "deletion" | "insertion") =>
  within(changes())
    .queryAllByRole(role)
    .map((element) => element.textContent);

describe("the memo above its history", () => {
  it("shows the memo's day and its current body, with the way to open it and the timeline", async () => {
    await draw();
    expect(
      screen.getByRole("heading", { level: 2, name: "6月18日のメモ" }),
    ).toBeTruthy();
    expect(screen.getByText("鴨川を歩くなら、朝のうちに。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "メモを開く" })).toBeTruthy();
    const rail = within(
      screen.getByRole("complementary", { name: "補足" }),
    ).getByRole("navigation", { name: "元のメモ" });
    expect(
      within(rail).getByRole("button", { name: "6月18日 10:24のメモを開く" })
        .textContent,
    ).toBe("6月18日 10:24");
    expect(
      within(rail)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([["タイムラインへ", "/"]]);
  });

  it.each(["メモを開く", "6月18日 10:24のメモを開く"])(
    "opens the memo's edit over the history from %s",
    async (name) => {
      mocks.loadMemoToEditFn.mockReturnValue(new Promise(() => {}));
      const { router } = await draw();
      const before = router.state.location.href;
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      expect(mocks.loadMemoToEditFn).toHaveBeenCalledWith({
        data: { memoId: "m1" },
      });
      const dialog = screen.getByRole("dialog", { name: "メモを編集" });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "キャンセル" }),
      );
      expect(document.activeElement).toBe(button);
      expect(router.state.location.href).toBe(before);
    },
  );
});

describe("one version", () => {
  it("shows it as what was first written, with nothing to compare or restore", async () => {
    await draw([THREE[0] as RevisionSummaryView]);
    expect(list("作成時の内容").textContent).toBe("01あなた6月18日 10:24");
    expect(screen.queryByRole("heading", { name: "変更履歴" })).toBeNull();
    expect(screen.queryByText(GUIDE)).toBeNull();
    expect(within(list("作成時の内容")).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /の内容に戻す$/ })).toBeNull();
  });
});

describe("picking two versions", () => {
  it("lists them oldest first with number, writer and time", async () => {
    await draw();
    expect(
      within(list())
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "01あなた6月18日 10:24",
      "02Claude Desktop6月18日 10:29",
      "03あなた6月18日 10:32",
    ]);
    expect(pressed()).toEqual(["false", "false", "false"]);
    expect(screen.getByText(GUIDE)).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^変更点/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /の内容に戻す$/ })).toBeNull();
  });

  it("asks for the second after the first, then compares in the order picked", async () => {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("a\nold", "a\nnew"));
    await draw();
    pick(1);
    expect(pressed()).toEqual(["true", "false", "false"]);
    expect(
      screen.getByText("10:24の内容と比べる履歴をもう1件選んでください。"),
    ).toBeTruthy();
    expect(screen.queryByText(GUIDE)).toBeNull();
    expect(mocks.diffMemoRevisionsFn).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: RESTORE })).toBeNull();

    pick(3);
    expect(pressed()).toEqual(["true", "false", "true"]);
    expect(screen.queryByText(/もう1件選んでください/)).toBeNull();
    expect(mocks.diffMemoRevisionsFn).toHaveBeenCalledWith({
      data: { memoId: "m1", baseRevisionNumber: 1, targetRevisionNumber: 3 },
    });
    expect(
      screen.getByRole("heading", { name: "変更点　10:24 → 10:32" }),
    ).toBeTruthy();
    await waitFor(() => expect(textsOf("deletion")).toEqual(["old"]));
    expect(textsOf("insertion")).toEqual(["new"]);
    expect(within(changes()).getByText("a").closest("del, ins")).toBeNull();
    expect(screen.getByRole("button", { name: RESTORE })).toBeTruthy();
  });

  it("keeps the first pick as what a rollback restores, even when it is the later one", async () => {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("new", "old"));
    await draw();
    pick(3, 1);
    expect(mocks.diffMemoRevisionsFn).toHaveBeenCalledWith({
      data: { memoId: "m1", baseRevisionNumber: 3, targetRevisionNumber: 1 },
    });
    expect(
      screen.getByRole("heading", { name: "変更点　10:32 → 10:24" }),
    ).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: "10:32の内容に戻す" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: RESTORE })).toBeNull();
  });

  it("puts the dates on both sides when the two are of different days", async () => {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("a", "b"));
    await draw([
      revision(1, "2026-06-17T01:24:00Z"),
      revision(2, "2026-06-18T01:32:00Z"),
    ]);
    pick(1, 2);
    expect(
      await screen.findByRole("heading", {
        name: "変更点　6月17日 10:24 → 6月18日 10:32",
      }),
    ).toBeTruthy();
  });

  it("replaces the second with a third, and lets go of a row pressed again", async () => {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("a", "b"));
    await draw();
    pick(1, 2, 3);
    expect(pressed()).toEqual(["true", "false", "true"]);
    expect(mocks.diffMemoRevisionsFn).toHaveBeenLastCalledWith({
      data: { memoId: "m1", baseRevisionNumber: 1, targetRevisionNumber: 3 },
    });
    // The first let go: the one left becomes the first.
    pick(1);
    expect(pressed()).toEqual(["false", "false", "true"]);
    expect(
      screen.getByText("10:32の内容と比べる履歴をもう1件選んでください。"),
    ).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^変更点/ })).toBeNull();
    pick(3);
    expect(screen.getByText(GUIDE)).toBeTruthy();
  });

  it("says so when the two are the same", async () => {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("same", "same"));
    await draw();
    pick(1, 3);
    expect(await screen.findByText("選んだ2件の内容は同じです。")).toBeTruthy();
    expect(within(changes()).queryByText("same")).toBeNull();
    expect(screen.getByRole("button", { name: RESTORE })).toBeTruthy();
  });

  it("says the changes are loading, and does not draw a slower answer for an earlier pair", async () => {
    const early = deferred<unknown>();
    const late = deferred<unknown>();
    mocks.diffMemoRevisionsFn
      .mockReturnValueOnce(early.promise)
      .mockReturnValueOnce(late.promise);
    await draw();
    pick(1, 2);
    expect(within(changes()).getByRole("status").textContent).toBe(
      "変更点を読み込んでいます…",
    );
    // Nothing to put back before it was seen what that would change.
    expect(screen.queryByRole("button", { name: RESTORE })).toBeNull();
    pick(3);
    late.resolve(diffOf("one", "three"));
    await waitFor(() => expect(textsOf("insertion")).toEqual(["three"]));
    expect(within(changes()).queryByRole("status")).toBeNull();
    early.resolve(diffOf("one", "two"));
    await early.promise;
    await new Promise((r) => setTimeout(r));
    expect(textsOf("insertion")).toEqual(["three"]);
  });

  it("offers 再試行 where the changes would stand when they cannot be read", async () => {
    // An answer of the wrong shape is a system error, not a diff.
    mocks.diffMemoRevisionsFn.mockResolvedValueOnce({ status: 500 });
    await draw();
    pick(1, 3);
    const alert = await within(changes()).findByRole("alert");
    expect(
      within(alert).getByText("変更点を読み込めませんでした。"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: RESTORE })).toBeNull();

    mocks.diffMemoRevisionsFn.mockResolvedValueOnce(diffOf("old", "new"));
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(mocks.diffMemoRevisionsFn).toHaveBeenLastCalledWith({
      data: { memoId: "m1", baseRevisionNumber: 1, targetRevisionNumber: 3 },
    });
    expect(document.activeElement).toBe(changes());
    await waitFor(() => expect(textsOf("deletion")).toEqual(["old"]));
    expect(within(changes()).queryByRole("alert")).toBeNull();
  });
});

describe("restoring the first pick", () => {
  async function ask() {
    mocks.diffMemoRevisionsFn.mockResolvedValue(diffOf("old", "new"));
    pick(1, 3);
    const restore = await screen.findByRole("button", { name: RESTORE });
    restore.focus();
    fireEvent.click(restore);
    return screen.findByRole("dialog", {
      name: "6月18日 10:24の内容に戻しますか？",
    });
  }
  const confirm = (dialog: HTMLElement) =>
    fireEvent.click(
      within(dialog).getByRole("button", { name: "この内容に戻す" }),
    );
  /**
   * The failure is drawn inside the action, which ends in a later render: until
   * then the rows are disabled and the button still says 「復元中…」.
   */
  const failed = async () => {
    const alert = await screen.findByRole("alert");
    await screen.findByRole("button", { name: RESTORE });
    return alert;
  };

  it("restores it, goes back to the memo's place and says so", async () => {
    const answer = deferred<unknown>();
    mocks.rollbackMemoFn.mockReturnValue(answer.promise);
    const { router } = await draw();
    const navigate = vi.spyOn(router, "navigate");
    const invalidate = vi.spyOn(router, "invalidate");
    const dialog = await ask();
    expect(
      within(dialog).getByText("現在の内容も履歴に残ります。"),
    ).toBeTruthy();
    confirm(dialog);
    expect(mocks.rollbackMemoFn).toHaveBeenCalledWith({
      data: { memoId: "m1", targetRevisionNumber: 1 },
    });
    // Running: the dialog is gone, and neither the button nor a row reacts.
    const running = await screen.findByRole("button", { name: "復元中…" });
    expect(running.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(running);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(row(2)).toHaveProperty("disabled", true);
    expect(toastsShown()).toEqual([]);

    answer.resolve({ result: "rolledBack", memo: { id: "m1" } });
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(router.state.location.search).toMatchObject({ memo: "m1" });
    expect(
      await within(toastRegion()).findByText("10:24の内容に戻しました"),
    ).toBeTruthy();
    // The window at `?memo=m1` is cached with the body from before.
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("stays, and says nothing changed, when the content is already that one", async () => {
    mocks.rollbackMemoFn.mockResolvedValue({
      result: "unchanged",
      memo: { id: "m1" },
    });
    const { router } = await draw();
    const before = router.state.location.href;
    confirm(await ask());
    expect(
      await within(toastRegion()).findByText(
        "現在の内容と同じなので、変更はありません。",
      ),
    ).toBeTruthy();
    expect(router.state.location.href).toBe(before);
    expect(toastsShown()).toHaveLength(1);
    expect(
      (await screen.findByRole("button", { name: RESTORE })).getAttribute(
        "aria-disabled",
      ),
    ).toBe("false");
  });

  it("reports a failure under the button, and 再試行 runs the same rollback", async () => {
    mocks.rollbackMemoFn.mockRejectedValueOnce(
      new AppServerError({ kind: "system", code: null, message: "x" }),
    );
    const { router } = await draw();
    confirm(await ask());
    const alert = await failed();
    expect(
      within(alert).getByText("10:24の内容に戻せませんでした。"),
    ).toBeTruthy();
    expect(toastsShown()).toEqual([]);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: RESTORE }),
    );
    expect(
      screen
        .getByRole("button", { name: RESTORE })
        .compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    mocks.rollbackMemoFn.mockResolvedValueOnce({
      result: "rolledBack",
      memo: { id: "m1" },
    });
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(mocks.rollbackMemoFn).toHaveBeenLastCalledWith({
      data: { memoId: "m1", targetRevisionNumber: 1 },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("drops the failure once another pair is picked", async () => {
    mocks.rollbackMemoFn.mockRejectedValue(new Error("offline"));
    await draw();
    confirm(await ask());
    await failed();
    pick(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("restores nothing when the question is cancelled", async () => {
    await draw();
    const dialog = await ask();
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.rollbackMemoFn).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: RESTORE })).toBeTruthy();
  });
});
