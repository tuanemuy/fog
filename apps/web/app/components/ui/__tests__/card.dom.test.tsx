import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { Avatar } from "@/components/ui/Avatar";
import {
  CARD_META_CLASS,
  CARD_TITLE_CLASS,
  Card,
  CardButton,
  CardLink,
} from "@/components/ui/Card";
import {
  SectionHeading,
  type SectionMark,
} from "@/components/ui/SectionHeading";

const glyphOf = (element: Element) =>
  element.querySelector("svg")?.getAttribute("data-icon") ?? null;

describe("CardLink", () => {
  it("is one link as a whole, named by its text and ending in the arrow", async () => {
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <CardLink to="/topics/$topicId" params={{ topicId: "t1" }}>
        <span className={CARD_TITLE_CLASS}>京都の週末</span>
        <span className={CARD_META_CLASS}>朝の散歩と喫茶店</span>
      </CardLink>,
    );
    const link = screen.getByRole("link", {
      name: /^京都の週末\s*朝の散歩と喫茶店$/,
    });
    expect(link.getAttribute("href")).toBe("/topics/t1");
    expect(glyphOf(link)).toBe("arrow");
    expect(expectInternalHrefsToResolve()).toEqual(["/topics/t1"]);
  });

  it("drops a className the router would merge in", async () => {
    await renderWithRouter(
      // @ts-expect-error — no className on a primitive
      <CardLink to="/topics" className="p-md">
        一覧
      </CardLink>,
    );
    const link = screen.getByRole("link", { name: "一覧" });
    expect(link.classList.contains("p-md")).toBe(false);
    expect(link.classList.contains("bg-surface")).toBe(true);
  });
});

describe("CardButton", () => {
  it("is one button as a whole, named by its text and ending in the arrow", () => {
    const onClick = vi.fn();
    render(
      <CardButton onClick={onClick}>
        <span className={CARD_META_CLASS}>朝の散歩と喫茶店</span>
      </CardButton>,
    );
    const button = screen.getByRole("button", { name: "朝の散歩と喫茶店" });
    expect(button.getAttribute("type")).toBe("button");
    expect(glyphOf(button)).toBe("arrow");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("Card", () => {
  it("is a surface around its content, with nothing to press", () => {
    const { container } = render(<Card>中身</Card>);
    expect(container.textContent).toBe("中身");
    expect(container.firstElementChild?.classList.contains("bg-surface")).toBe(
      true,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("SectionHeading", () => {
  it("opens a block as a heading at the level asked, with its control beside it", () => {
    render(
      <>
        <SectionHeading
          id="documents"
          action={<button type="button">作成</button>}
        >
          ドキュメント
        </SectionHeading>
        <ul aria-labelledby="documents" />
        <SectionHeading level={3}>元になったメモ</SectionHeading>
      </>,
    );
    const heading = screen.getByRole("heading", {
      level: 2,
      name: "ドキュメント",
    });
    expect(screen.getByRole("list", { name: "ドキュメント" })).toBeTruthy();
    // The control is not part of the heading's name.
    expect(heading.contains(screen.getByRole("button", { name: "作成" }))).toBe(
      false,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "元になったメモ" }),
    ).toBeTruthy();
  });

  const MARKS: ReadonlyArray<readonly [SectionMark, string | null, string]> = [
    ["new", "star", ".text-new"],
    ["done", "check", ".bg-done"],
    ["live", null, ".bg-done"],
  ];
  it.each(MARKS)("marks %s by its drawing", (mark, glyph, colour) => {
    render(<SectionHeading mark={mark}>見出し</SectionHeading>);
    const heading = screen.getByRole("heading", { name: "見出し" });
    expect(glyphOf(heading)).toBe(glyph);
    expect(heading.querySelector(colour)).not.toBeNull();
  });

  it("draws no mark unless asked", () => {
    render(<SectionHeading>見出し</SectionHeading>);
    expect(screen.getByRole("heading").children).toHaveLength(0);
  });
});

describe("Avatar", () => {
  it("is the address's first letter, for the eye only", () => {
    const { container } = render(
      <Avatar email="writer@example.com" size="sm" />,
    );
    expect(container.textContent).toBe("w");
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
