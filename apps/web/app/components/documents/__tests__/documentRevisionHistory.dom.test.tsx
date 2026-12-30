import type { DocumentRevisionMetaView } from "@repo/core/application/knowledge/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastRegion, toastsShown } from "@/components/__tests__/toastFrame";
import {
  DocumentRevisionHistory,
  type DocumentRevisionHistoryProps,
} from "@/components/documents/DocumentRevisionHistory";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  diffDocumentRevisionsFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  rollbackDocumentFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

// The rail's `actorLabel` is the timeline's, whose module builds the real server functions.
vi.mock("@/components/timeline/actions", () => ({
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

vi.mock("@/components/documents/actions", () => ({
  rollbackDocumentFn: mocks.rollbackDocumentFn,
  diffDocumentRevisionsFn: mocks.diffDocumentRevisionsFn,
}));

afterEach(() => {
  vi.resetAllMocks();
});

const AT = [
  new Date("2026-06-18T01:24:00Z"),
  new Date("2026-06-18T01:29:00Z"),
  new Date("2026-06-18T01:32:00Z"),
] as const;

const revision = (
  n: number,
  actor: DocumentRevisionMetaView["actor"],
  changeReason: string,
): DocumentRevisionMetaView => ({
  revisionNumber: n,
  actor,
  changeReason,
  createdAt: AT[n - 1] as Date,
});

const THREE = [
  revision(1, { kind: "user" }, "初稿"),
  revision(
    2,
    { kind: "aiClient", clientName: "Claude Desktop" },
    "寄り道を追記",
  ),
  revision(3, { kind: "user" }, "出発時刻を修正"),
];

const side = (revisionNumber: number, title: string, body: string) => ({
  revisionNumber,
  title,
  body,
  actor: { kind: "user" },
  changeReason: "x",
  createdAt: AT[0],
});

const TOPIC: DocumentRevisionHistoryProps["topic"] = {
  topic: {
    id: "t1",
    name: "京都の週末",
    description: null,
    status: "active",
    version: 0,
    createdAt: AT[0],
    updatedAt: AT[0],
  },
  documents: ["d1", "d2", "d3", "d4", "d5", "d6"].map((id) => ({
    id,
    title: `文書 ${id}`,
    updatedAt: AT[0],
    sourceMemoCount: 0,
  })),
  relatedMemos: [
    { memoId: "m1", snippet: "s", postedAt: AT[0], deleted: false },
  ],
};

const draw = (
  revisions: readonly DocumentRevisionMetaView[] = THREE,
  topic = TOPIC,
) =>
  renderWithRouter(
    withShell(
      <DocumentRevisionHistory
        documentId="d1"
        title="京都、朝の散歩道"
        topic={topic}
        revisions={revisions}
      />,
    ),
    { path: "/documents/$documentId/history" },
  );

const rows = (name = "変更履歴") =>
  within(screen.getByRole("list", { name })).getAllByRole("listitem");
const pick = (...picked: number[]) => {
  for (const n of picked) {
    fireEvent.click(within(rows()[n - 1] as HTMLElement).getByRole("button"));
  }
};
const changes = () => screen.getByRole("region", { name: /^変更点/ });
const textsOf = (role: "deletion" | "insertion") =>
  within(changes())
    .queryAllByRole(role)
    .map((element) => element.textContent);

describe("the document above its history", () => {
  it("shows the title, the topic and the way back to the text", async () => {
    await draw();
    expect(
      screen.getByRole("heading", { level: 2, name: "京都、朝の散歩道" }),
    ).toBeTruthy();
    const back = screen.getByRole("link", { name: "ドキュメントへ →" });
    expect(back.getAttribute("href")).toBe("/documents/d1");
    expect(back.parentElement?.textContent).toBe(
      "京都の週末　·　ドキュメントへ →",
    );
  });

  const railLinks = () =>
    within(
      within(screen.getByRole("complementary", { name: "補足" })).getByRole(
        "navigation",
        { name: "トピック" },
      ),
    )
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);

  it("offers the topic, every document of it and its memos in the rail", async () => {
    await draw();
    expect(railLinks()).toEqual([
      ["京都の週末", "/topics/t1"],
      ["文書 d1", "/documents/d1"],
      ["文書 d2", "/documents/d2"],
      ["文書 d3", "/documents/d3"],
      ["文書 d4", "/documents/d4"],
      ["文書 d5", "/documents/d5"],
      ["文書 d6", "/documents/d6"],
      ["関連メモ", "/topics/t1#related-memos"],
    ]);
  });

  it("names the newest version in the rail, under the topic", async () => {
    await draw(THREE.slice(0, 2));
    const rail = within(screen.getByRole("complementary", { name: "補足" }));
    const title = rail.getByRole("heading", { name: "最近の更新" });
    expect(title.nextElementSibling?.textContent).toMatch(
      /10:29 · Claude Desktop$/,
    );
    expect(
      rail.getByRole("link", { name: "変更履歴を見る" }).getAttribute("href"),
    ).toBe("/documents/d1/history");
  });

  it("offers no related memos when the topic has none", async () => {
    await draw(THREE, { ...TOPIC, documents: [], relatedMemos: [] });
    expect(railLinks()).toEqual([["京都の週末", "/topics/t1"]]);
  });
});

describe("the document's history", () => {
  it("shows who, when and why for every version", async () => {
    await draw();
    expect(rows().map((item) => item.textContent)).toEqual([
      "01あなた6月18日 10:24初稿",
      "02Claude Desktop6月18日 10:29寄り道を追記",
      "03あなた6月18日 10:32出発時刻を修正",
    ]);
  });

  it("shows a single version with its reason and nothing to do", async () => {
    await draw(THREE.slice(0, 1));
    expect(rows("作成時の内容").map((item) => item.textContent)).toEqual([
      "01あなた6月18日 10:24初稿",
    ]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("fetches nothing until two are picked, then compares them in that order", async () => {
    mocks.diffDocumentRevisionsFn.mockResolvedValue({
      base: side(2, "同じ題", "a\nold"),
      target: side(1, "同じ題", "a\nnew"),
    });
    await draw();
    pick(2);
    expect(mocks.diffDocumentRevisionsFn).not.toHaveBeenCalled();
    expect(
      screen.getByText("10:29の内容と比べる履歴をもう1件選んでください。"),
    ).toBeTruthy();
    pick(1);
    expect(mocks.diffDocumentRevisionsFn).toHaveBeenCalledWith({
      data: {
        documentId: "d1",
        baseRevisionNumber: 2,
        targetRevisionNumber: 1,
      },
    });
    await waitFor(() => expect(textsOf("deletion")).toEqual(["old"]));
    expect(textsOf("insertion")).toEqual(["new"]);
    expect(
      screen.getByRole("button", { name: "10:29の内容に戻す" }),
    ).toBeTruthy();
  });

  it("shows a changed title before the body, and does not call a title-only change the same", async () => {
    mocks.diffDocumentRevisionsFn.mockResolvedValue({
      base: side(1, "旧題", "body"),
      target: side(3, "新題", "body"),
    });
    await draw();
    pick(1, 3);
    await waitFor(() => expect(textsOf("deletion")).toEqual(["旧題"]));
    expect(textsOf("insertion")).toEqual(["新題"]);
    expect(screen.queryByText("選んだ2件の内容は同じです。")).toBeNull();
    expect(within(changes()).queryByText("body")).toBeNull();
  });

  it("treats an answer of the wrong shape as a failure, and 再試行 reads again", async () => {
    mocks.diffDocumentRevisionsFn
      .mockResolvedValueOnce({ status: 500 })
      .mockResolvedValueOnce({
        base: side(1, "題", "same"),
        target: side(3, "題", "same"),
      });
    await draw();
    pick(1, 3);
    const alert = await within(changes()).findByRole("alert");
    expect(
      within(alert).getByText("変更点を読み込めませんでした。"),
    ).toBeTruthy();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(await screen.findByText("選んだ2件の内容は同じです。")).toBeTruthy();
    expect(within(changes()).queryByRole("alert")).toBeNull();
  });
});

describe("restoring a version of the document", () => {
  async function restore() {
    mocks.diffDocumentRevisionsFn.mockResolvedValue({
      base: side(1, "題", "old"),
      target: side(3, "題", "new"),
    });
    pick(1, 3);
    fireEvent.click(
      await screen.findByRole("button", { name: "10:24の内容に戻す" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "6月18日 10:24の内容に戻しますか？",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "この内容に戻す" }),
    );
  }

  it("leaves for the document, re-read, and says so", async () => {
    mocks.rollbackDocumentFn.mockResolvedValue({
      changed: true,
      latestRevision: 4,
      version: 3,
      updatedAt: AT[2],
    });
    const { router } = await draw();
    const navigate = vi.spyOn(router, "navigate");
    const invalidate = vi.spyOn(router, "invalidate");
    await restore();
    expect(mocks.rollbackDocumentFn).toHaveBeenCalledWith({
      data: { documentId: "d1", revisionNumber: 1 },
    });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/documents/d1"),
    );
    expect(
      await within(toastRegion()).findByText("10:24の内容に戻しました"),
    ).toBeTruthy();
    // The document screen is cached with the text from before the rollback.
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("stays when nothing changed", async () => {
    mocks.rollbackDocumentFn.mockResolvedValue({
      changed: false,
      latestRevision: 3,
      version: 2,
      updatedAt: AT[2],
    });
    const { router } = await draw();
    const before = router.state.location.href;
    await restore();
    expect(
      await within(toastRegion()).findByText(
        "現在の内容と同じなので、変更はありません。",
      ),
    ).toBeTruthy();
    expect(router.state.location.href).toBe(before);
  });

  it("reports a failure under the button, not in a toast", async () => {
    mocks.rollbackDocumentFn.mockRejectedValue(
      new AppServerError({ kind: "system", code: null, message: "x" }),
    );
    await draw();
    await restore();
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("10:24の内容に戻せませんでした。"),
    ).toBeTruthy();
    expect(within(alert).getByRole("button", { name: "再試行" })).toBeTruthy();
    expect(toastsShown()).toEqual([]);
  });
});
