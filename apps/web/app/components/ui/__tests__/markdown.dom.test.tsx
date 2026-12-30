import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/ui/Markdown";

const BULLET = "before:content-['・']";

const draw = (body: string, variant: "memo" | "document" = "memo") =>
  render(<Markdown body={body} variant={variant} />);

describe("Markdown", () => {
  it("marks unordered items with the bullet and leaves ordered items numbered", () => {
    draw("- 論点\n- 範囲\n\n1. 一つ目\n   - 補足\n2. 二つ目");
    const marked = screen.getByText("論点");
    expect(marked.tagName).toBe("LI");
    expect(marked.classList.contains(BULLET)).toBe(true);
    const numbered = screen.getByText("一つ目");
    expect(numbered.tagName).toBe("LI");
    expect(numbered.classList.contains(BULLET)).toBe(false);
    expect(numbered.parentElement?.classList.contains("list-decimal")).toBe(
      true,
    );
    expect(screen.getByText("補足").classList.contains(BULLET)).toBe(true);
  });

  it("draws no bullet in front of a task list checkbox", () => {
    draw("- [ ] 見積もり\n- 通常の項目");
    const task = screen.getByRole("checkbox").closest("li");
    expect(screen.getByText("通常の項目").classList.contains(BULLET)).toBe(
      true,
    );
    expect(task?.classList.contains(BULLET)).toBe(false);
  });

  it("puts one step above every block of a document, whatever its size", () => {
    draw("段落\n\n# 大\n\n### 小\n\n次の段落", "document");
    for (const text of ["段落", "大", "小", "次の段落"]) {
      expect(
        screen.getByText(text).classList.contains("not-first:mt-lg"),
        text,
      ).toBe(true);
    }
  });

  it("gives a document's headings steps of their own and keeps a memo's at the text's", () => {
    draw("## 構成\n\n### 詳細\n\n本文", "memo");
    draw("# 週末の予定\n\n## 決めたこと\n\n### 理由", "document");
    const sized = (name: string) =>
      [...screen.getByRole("heading", { name }).classList].filter((utility) =>
        ["text-section", "text-label"].includes(utility),
      );
    expect(sized("週末の予定")).toEqual(["text-section"]);
    expect(sized("決めたこと")).toEqual(["text-label"]);
    expect(sized("理由")).toEqual(["text-label"]);
    expect(sized("構成")).toEqual([]);
    expect(sized("詳細")).toEqual([]);
  });

  it("keeps the inline code background off a code block", () => {
    const { container } = draw("`inline`\n\n```\nconst a = 1;\n```");
    const inline = screen.getByText("inline");
    expect(inline.tagName).toBe("CODE");
    expect(inline.classList.contains("bg-hover")).toBe(true);
    const block = container.querySelector("pre > code");
    expect(block?.textContent).toBe("const a = 1;\n");
    expect(block?.classList.contains("bg-hover")).toBe(false);
  });

  it("leaves raw HTML as visible text and never inserts it", () => {
    const { container } = draw(
      'before <script>alert(1)</script> <b onclick="x()">bold</b>',
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toBe(
      'before <script>alert(1)</script> <b onclick="x()">bold</b>',
    );
  });

  it("draws links and puts a wide table in its own scroll box", () => {
    draw("[fog](https://example.com)\n\n| a | b |\n| - | - |\n| 1 | 2 |");
    expect(screen.getByRole("link", { name: "fog" }).getAttribute("href")).toBe(
      "https://example.com",
    );
    const table = screen.getByRole("table");
    expect(table.parentElement?.classList.contains("overflow-x-auto")).toBe(
      true,
    );
  });
});
