import {
  NotFoundError,
  SystemError,
  SystemErrorCode,
} from "@repo/core/application/errors";
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { DocumentHistoryFeed } from "@/components/documents/DocumentHistoryFeed";

type Loader = ReturnType<
  typeof vi.fn<(userId: string, id: string) => Promise<unknown>>
>;

const mocks = vi.hoisted(() => ({ loaders: [] as unknown[] }));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/documents/actions", () => ({
  rollbackDocumentFn: vi.fn(),
  diffDocumentRevisionsFn: vi.fn(),
}));

// `actorLabel` is the timeline's, and its module builds the real server functions.
vi.mock("@/components/timeline/actions", () => ({
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: async () => "u1",
}));

vi.mock("@/presentation/errorResponseMiddleware", () => ({
  guardStreamedRender: (load: () => Promise<unknown>) => load(),
}));

// `serverData` runs at module load, in the feed's own order.
vi.mock("@/presentation/serverAction", () => ({
  serverData: () => {
    const loader = vi.fn();
    mocks.loaders.push(loader);
    return loader;
  },
}));

const [loadRevisions, loadDocument, loadTopic, loadTrashed] = mocks.loaders as [
  Loader,
  Loader,
  Loader,
  Loader,
];

const AT = new Date("2026-06-18T01:24:00Z");
const gone = (code: string) => new NotFoundError(code, "gone");

beforeEach(() => {
  loadRevisions.mockResolvedValue({
    documentId: "d1",
    latestRevision: 1,
    revisions: [
      {
        revisionNumber: 1,
        actor: { kind: "user" },
        changeReason: "初稿",
        createdAt: AT,
      },
    ],
  });
  loadDocument.mockResolvedValue({
    id: "d1",
    topicId: "t1",
    title: "京都、朝の散歩道",
  });
  loadTopic.mockResolvedValue({
    topic: { id: "t1", name: "京都の週末" },
    documents: [],
    relatedMemos: [],
  });
});

afterEach(() => {
  vi.resetAllMocks();
});

const draw = async () =>
  renderWithRouter(withShell(await DocumentHistoryFeed({ documentId: "d1" })), {
    path: "/documents/$documentId/history",
  });

const trashed = (topic: unknown) => ({
  kind: "document",
  id: "d1",
  topicId: "t1",
  topic,
});

describe("DocumentHistoryFeed", () => {
  it("draws the history under the document's title and topic", async () => {
    await draw();
    expect(
      screen.getByRole("heading", { level: 2, name: "京都、朝の散歩道" }),
    ).toBeTruthy();
    expect(screen.getByText(/^京都の週末　·/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "作成時の内容" })).toBeTruthy();
    expect(screen.queryByText("ドキュメントが見つかりません")).toBeNull();
    expect(loadTopic).toHaveBeenCalledWith("u1", "t1");
    expect(loadTrashed).not.toHaveBeenCalled();
  });

  it("guides on to the topic of a deleted document while the topic can be opened", async () => {
    loadDocument.mockRejectedValue(gone("DOCUMENT_NOT_FOUND"));
    loadTrashed.mockResolvedValue(
      trashed({ state: "live", name: "京都の週末" }),
    );
    await draw();
    expect(screen.getByText("ドキュメントが見つかりません")).toBeTruthy();
    expect(
      screen.getByText("すでに削除されたか、URLが間違っています。"),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "「京都の週末」へ →" })
        .getAttribute("href"),
    ).toBe("/topics/t1");
    expect(loadTrashed).toHaveBeenCalledWith("u1", "d1");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it.each([
    [
      "its topic is in the trash",
      async () => trashed({ state: "trashed", name: "京都の週末" }),
    ],
    ["its topic is gone", async () => trashed({ state: "gone" })],
    [
      "nothing of it is left",
      async () => {
        throw gone("TRASH_ITEM_NOT_FOUND");
      },
    ],
  ])("guides on to the topic list when %s", async (_, answer) => {
    loadDocument.mockRejectedValue(gone("DOCUMENT_NOT_FOUND"));
    loadTrashed.mockImplementation(answer);
    await draw();
    expect(screen.getByText("ドキュメントが見つかりません")).toBeTruthy();
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual(["/topics"]);
    expect(screen.getByRole("link").textContent).toBe("トピック一覧へ →");
  });

  it("lets any other failure through to the route's error boundary", async () => {
    const down = new SystemError(SystemErrorCode.DatabaseError, "down");
    loadRevisions.mockRejectedValue(down);
    await expect(DocumentHistoryFeed({ documentId: "d1" })).rejects.toThrow(
      "down",
    );
    loadDocument.mockRejectedValue(gone("DOCUMENT_NOT_FOUND"));
    loadTrashed.mockRejectedValue(down);
    await expect(DocumentHistoryFeed({ documentId: "d1" })).rejects.toThrow(
      "down",
    );
  });
});
