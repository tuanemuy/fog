import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { RailCard, RailLink } from "@/components/layout/RailCard";

describe("RailCard", () => {
  it("is a navigation named by its title, one line per link", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <RailCard title="最近のドキュメント">
        <RailLink to="/documents/$documentId" params={{ documentId: "d1" }}>
          京都の週末
        </RailLink>
        <RailLink to="/trash">ゴミ箱</RailLink>
      </RailCard>,
    );
    const card = screen.getByRole("navigation", { name: "最近のドキュメント" });
    expect(
      within(card).getByRole("heading", {
        level: 2,
        name: "最近のドキュメント",
      }),
    ).toBeTruthy();
    expect(
      within(card)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["京都の週末", "/documents/d1"],
      ["ゴミ箱", "/trash"],
    ]);
    expectInternalHrefsToResolve();
  });
});
