export type BodyFormat = "h1" | "h2" | "bold" | "italic" | "list";

/** A textarea's text and what is selected in it. */
export type TextSelection = Readonly<{
  text: string;
  start: number;
  end: number;
}>;

const LINE_PREFIX = { h1: "# ", h2: "## ", list: "- " } as const;
const MARKER = { bold: "**", italic: "*" } as const;

// Any heading or bullet already there: choosing another replaces it.
const EXISTING_PREFIX = /^(?:#{1,6} |[-*+] )/;

function formatLines(
  { text, start, end }: TextSelection,
  prefix: string,
): TextSelection {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", end);
  const to = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(from, to).split("\n");
  const allSet = lines.every((line) => line.startsWith(prefix));
  const next = lines
    .map((line) => {
      const bare = line.replace(EXISTING_PREFIX, "");
      return allSet ? bare : `${prefix}${bare}`;
    })
    .join("\n");
  const formatted = text.slice(0, from) + next + text.slice(to);
  // A caret stays a caret, at the end of its line, ready to type on.
  return start === end
    ? { text: formatted, start: from + next.length, end: from + next.length }
    : { text: formatted, start: from, end: from + next.length };
}

/** The marker's length, when it stands on both sides of the selection. */
function isWrapped(
  { text, start, end }: TextSelection,
  marker: string,
): boolean {
  if (
    text.slice(start - marker.length, start) !== marker ||
    text.slice(end, end + marker.length) !== marker
  ) {
    return false;
  }
  // `**` around a word is bold, not an italic `*` with another outside it.
  return (
    marker !== MARKER.italic ||
    text.slice(start - 2, start) !== MARKER.bold ||
    text.slice(start - 3, start) === "***"
  );
}

function formatInline(selection: TextSelection, marker: string): TextSelection {
  const { text, start, end } = selection;
  const size = marker.length;
  if (start >= size && isWrapped(selection, marker)) {
    return {
      text:
        text.slice(0, start - size) +
        text.slice(start, end) +
        text.slice(end + size),
      start: start - size,
      end: end - size,
    };
  }
  return {
    text:
      text.slice(0, start) +
      marker +
      text.slice(start, end) +
      marker +
      text.slice(end),
    start: start + size,
    end: end + size,
  };
}

/**
 * The body with a format put on what is selected, or taken off when it is
 * already on: Markdown is what is stored, so the buttons write its marks.
 */
export function applyBodyFormat(
  selection: TextSelection,
  format: BodyFormat,
): TextSelection {
  switch (format) {
    case "h1":
    case "h2":
    case "list":
      return formatLines(selection, LINE_PREFIX[format]);
    case "bold":
    case "italic":
      return formatInline(selection, MARKER[format]);
  }
}
