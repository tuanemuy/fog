import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { KnowledgeNotFound } from "@/components/knowledge/KnowledgeNotFound";

describe("KnowledgeNotFound", () => {
  it.each(["トピック", "ドキュメント", "作成先トピック"] as const)(
    "names the missing %s, why it may be, and the way back to the topics",
    async (subject) => {
      const { expectInternalHrefsToResolve } = await renderWithRouter(
        <KnowledgeNotFound subject={subject} />,
        { path: "/topics/$topicId" },
      );
      expect(screen.getByText(`${subject}が見つかりません`)).toBeTruthy();
      expect(
        screen.getByText("すでに削除されたか、URLが間違っています。"),
      ).toBeTruthy();
      const back = screen.getByRole("link", { name: "トピック一覧へ" });
      expect(back.getAttribute("href")).toBe("/topics");
      expect(screen.queryByRole("heading")).toBeNull();
      expectInternalHrefsToResolve();
    },
  );

  it("is the page's heading where it is asked to be", async () => {
    await renderWithRouter(
      <KnowledgeNotFound subject="ドキュメント" asPageHeading />,
      { path: "/documents/$documentId" },
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ドキュメントが見つかりません",
    );
  });
});
