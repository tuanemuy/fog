import { describe, expect, it } from "vitest";
import {
  applyBodyFormat,
  type BodyFormat,
} from "@/components/documents/format";

/** `|` marks the caret, or both ends of the selection. */
function parse(marked: string) {
  const start = marked.indexOf("|");
  const end = marked.lastIndexOf("|");
  const text = marked.replaceAll("|", "");
  return { text, start, end: start === end ? start : end - 1 };
}

function show({
  text,
  start,
  end,
}: Readonly<{ text: string; start: number; end: number }>) {
  return start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}|${text.slice(start, end)}|${text.slice(end)}`;
}

const apply = (marked: string, format: BodyFormat) =>
  show(applyBodyFormat(parse(marked), format));

describe("applyBodyFormat: lines", () => {
  it.each([
    ["h1", "|", "# |"],
    ["h2", "見|出し", "## 見出し|"],
    ["list", "前\n項|目\n後", "前\n- 項目|\n後"],
    // The end of the line above is not the line the caret is on.
    ["h1", "前\n|後", "前\n# 後|"],
  ] as const)("puts %s on the caret's line", (format, before, after) => {
    expect(apply(before, format)).toBe(after);
  });

  it("puts the mark on every selected line", () => {
    expect(apply("一|つ\n二|つ\n三つ", "list")).toBe("|- 一つ\n- 二つ|\n三つ");
  });

  it("takes the mark off when every line has it, and adds it when one lacks it", () => {
    expect(apply("|- 一つ\n- 二つ|", "list")).toBe("|一つ\n二つ|");
    expect(apply("|- 一つ\n二つ|", "list")).toBe("|- 一つ\n- 二つ|");
    expect(apply("# 題|", "h1")).toBe("題|");
  });

  it("replaces another heading or bullet instead of stacking on it", () => {
    expect(apply("# 題|", "h2")).toBe("## 題|");
    expect(apply("### 題|", "h1")).toBe("# 題|");
    expect(apply("* 項目|", "h1")).toBe("# 項目|");
    // No space, no heading: the text is the writer's.
    expect(apply("#題|", "h1")).toBe("# #題|");
  });
});

describe("applyBodyFormat: inline", () => {
  it("wraps the selection and keeps it selected", () => {
    expect(apply("これは|重要|です", "bold")).toBe("これは**|重要|**です");
    expect(apply("これは|重要|です", "italic")).toBe("これは*|重要|*です");
  });

  it("puts a caret between the marks", () => {
    expect(apply("|", "bold")).toBe("**|**");
    expect(apply("あ|", "italic")).toBe("あ*|*");
  });

  it("takes the marks off a selection that stands between them", () => {
    expect(apply("**|重要|**", "bold")).toBe("|重要|");
    expect(apply("*|重要|*", "italic")).toBe("|重要|");
    expect(apply("**|**", "bold")).toBe("|");
  });

  it("does not take a bold word for an italic one, nor either half for the whole", () => {
    expect(apply("**|重要|**", "italic")).toBe("***|重要|***");
    expect(apply("***|重要|***", "italic")).toBe("**|重要|**");
    expect(apply("***|重要|***", "bold")).toBe("*|重要|*");
    expect(apply("*|重要|*", "bold")).toBe("***|重要|***");
    expect(apply("**|重要|", "bold")).toBe("****|重要|**");
  });
});
