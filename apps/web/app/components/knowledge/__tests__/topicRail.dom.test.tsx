import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import {
  TopicRail,
  type TopicRailProps,
} from "@/components/knowledge/TopicRail";
import {
  documentRow,
  relatedMemo,
  revisionMeta,
  topicDetail,
} from "@/components/topics/__tests__/fixtures";

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

const draw = (props: TopicRailProps) =>
  renderWithRouter(withShell(<TopicRail {...props} />), {
    path: "/documents/$documentId",
  });

describe("TopicRail", () => {
  it("leads to the topic, its documents and its memos", async () => {
    const { expectInternalHrefsToResolve } = await draw({
      detail: topicDetail({
        documents: [documentRow("d1", "要約"), documentRow("d2", "引用")],
        relatedMemos: [relatedMemo("m1", "x")],
      }),
      lastUpdate: null,
    });
    const card = within(screen.getByRole("complementary")).getByRole(
      "navigation",
      { name: "トピック" },
    );
    expect(
      within(card)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["読書メモ", "/topics/t1"],
      ["要約", "/documents/d1"],
      ["引用", "/documents/d2"],
      ["関連メモ", "/topics/t1#related-memos"],
    ]);
    expect(screen.queryByText("最近の更新")).toBeNull();
    expectInternalHrefsToResolve();
  });

  it("offers no 関連メモ without one", async () => {
    await draw({ detail: topicDetail(), lastUpdate: null });
    expect(screen.queryByRole("link", { name: "関連メモ" })).toBeNull();
  });

  it("names the last change, who made it, and the way to that document's history", async () => {
    await draw({
      detail: topicDetail(),
      lastUpdate: {
        documentId: "d9",
        revision: revisionMeta({
          actor: { kind: "aiClient", clientName: "Claude Desktop" },
        }),
      },
    });
    expect(screen.getByText(/23:00 · Claude Desktop/).textContent).toBe(
      "1月1日　23:00 · Claude Desktop",
    );
    expect(
      screen.getByRole("link", { name: "変更履歴を見る" }).getAttribute("href"),
    ).toBe("/documents/d9/history");
  });
});
