import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { SourceDocumentLinks } from "@/components/timeline/SourceDocumentLinks";

describe("SourceDocumentLinks", () => {
  it("renders nothing for an empty trail", async () => {
    const { container } = await renderWithRouter(
      <SourceDocumentLinks documents={[]} />,
    );
    expect(container.querySelector("nav")).toBeNull();
  });

  it("links a live document, and names a trashed one without linking to it", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <SourceDocumentLinks
        documents={[
          { documentId: "d1", title: "京都、朝の散歩道", isTrashed: false },
          { documentId: "d2", title: "川沿いの撮影スポット", isTrashed: true },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", {
      name: "このメモを元にしたドキュメント",
    });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["京都、朝の散歩道"]);
    expect(links[0]?.getAttribute("href")).toBe("/documents/d1");
    expect(nav.textContent).toBe(
      "京都、朝の散歩道川沿いの撮影スポット削除済みのドキュメント",
    );
    expectInternalHrefsToResolve();
  });
});
