import {
  NotFoundError,
  SystemError,
  SystemErrorCode,
} from "@repo/core/application/errors";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { MemoHistoryFeed } from "@/components/memoHistory/MemoHistoryFeed";

const mocks = vi.hoisted(() => ({
  requireUserId: vi.fn<() => Promise<string>>(),
  loadRevisions: vi.fn<(userId: string, memoId: string) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/memoHistory/actions", () => ({
  diffMemoRevisionsFn: vi.fn(),
  rollbackMemoFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: mocks.requireUserId,
}));

// The guard's redaction and logging are the middleware's tests; here it
// only has to let the failure through as the leaf sees it.
vi.mock("@/presentation/errorResponseMiddleware", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/presentation/errorResponseMiddleware")
  >()),
  guardStreamedRender: (load: () => Promise<unknown>) => load(),
}));

vi.mock("@/presentation/serverAction", () => ({
  serverData: () => mocks.loadRevisions,
}));

afterEach(() => {
  vi.clearAllMocks();
});

const USER_ID = "01950000-0000-7000-8000-000000000001";

const HISTORY = {
  memoId: "m1",
  memo: {
    body: "いまの本文",
    postedAt: new Date("2026-06-18T01:24:00Z"),
    isTrashed: false,
  },
  latestRevisionNumber: 1,
  revisions: [
    {
      revisionNumber: 1,
      actor: { kind: "user" },
      createdAt: new Date("2026-06-18T01:24:00Z"),
    },
  ],
};

const draw = async (memoId: string) =>
  renderWithRouter(withShell(await MemoHistoryFeed({ memoId })), {
    path: "/memos/$memoId/history",
  });

describe("MemoHistoryFeed", () => {
  it("draws the history of a memo that exists", async () => {
    mocks.requireUserId.mockResolvedValue(USER_ID);
    mocks.loadRevisions.mockResolvedValue(HISTORY);
    await draw("m1");
    expect(screen.getByRole("list", { name: "作成時の内容" })).toBeTruthy();
    expect(screen.getByText("いまの本文")).toBeTruthy();
    expect(screen.queryByText("メモが見つかりません")).toBeNull();
    expect(mocks.loadRevisions).toHaveBeenCalledWith(USER_ID, "m1");
  });

  it.each([
    [
      "an unknown memo",
      () =>
        mocks.loadRevisions.mockRejectedValue(
          new NotFoundError("MEMO_NOT_FOUND", "The memo was not found"),
        ),
    ],
    [
      "a memo in the trash",
      () =>
        mocks.loadRevisions.mockResolvedValue({
          ...HISTORY,
          memo: { ...HISTORY.memo, isTrashed: true },
        }),
    ],
  ])(
    "draws 「メモが見つかりません」 and the way to the timeline for %s",
    async (_, arrange) => {
      mocks.requireUserId.mockResolvedValue(USER_ID);
      arrange();
      const { expectInternalHrefsToResolve } = await draw("m1");
      expect(screen.getByText("メモが見つかりません")).toBeTruthy();
      expect(
        screen.getByText("すでに削除されたか、URLが間違っています。"),
      ).toBeTruthy();
      expect(
        screen
          .getByRole("link", { name: "タイムラインへ →" })
          .getAttribute("href"),
      ).toBe("/");
      expect(expectInternalHrefsToResolve()).toEqual(["/"]);
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.queryByText("いまの本文")).toBeNull();
    },
  );

  it("lets any other failure through to the route's error boundary", async () => {
    mocks.requireUserId.mockResolvedValue(USER_ID);
    mocks.loadRevisions.mockRejectedValue(
      new SystemError(SystemErrorCode.DatabaseError, "down"),
    );
    await expect(MemoHistoryFeed({ memoId: "any" })).rejects.toThrow("down");
  });
});
