"use client";

import { useId, useRef } from "react";
import { flushSync } from "react-dom";
import { applyBodyFormat, type BodyFormat } from "../format";

const FORMATS: ReadonlyArray<
  Readonly<{ format: BodyFormat; label: string; name: string }>
> = [
  { format: "h1", label: "H1", name: "H1 大見出し" },
  { format: "h2", label: "H2", name: "H2 見出し" },
  { format: "bold", label: "B", name: "B 太字" },
  { format: "italic", label: "I", name: "I 斜体" },
  { format: "list", label: "• List", name: "• List リスト" },
];

/** The document's body: a white sheet of Markdown under its formats. */
export function BodyField({
  value,
  onChange,
  readOnly,
}: Readonly<{
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
}>) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);

  const format = (kind: BodyFormat) => {
    const element = field.current;
    if (element === null) return;
    const next = applyBodyFormat(
      { text: value, start: element.selectionStart, end: element.selectionEnd },
      kind,
    );
    // The new text has to be in the field before its selection can be set.
    flushSync(() => onChange(next.text));
    element.focus();
    element.setSelectionRange(next.start, next.end);
  };

  return (
    <div className="rounded-lg bg-surface p-xl has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-focus">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-line pb-lg">
        <label htmlFor={id} className="text-label font-medium">
          本文
        </label>
        <fieldset aria-label="本文の書式" className="flex gap-lg">
          {FORMATS.map(({ format: kind, label, name }) => (
            <button
              key={kind}
              type="button"
              aria-label={name}
              disabled={readOnly}
              onClick={() => format(kind)}
              className="-my-xs cursor-pointer rounded-sm py-xs text-body font-semibold text-muted transition-colors select-none not-disabled:hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default"
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
      <textarea
        ref={field}
        id={id}
        name="body"
        rows={10}
        placeholder="ここから書き始める…"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        readOnly={readOnly}
        className="mt-lg block min-h-document-body w-full resize-none bg-transparent text-body font-medium text-ink outline-none placeholder:text-muted read-only:text-muted field-sizing-content"
      />
    </div>
  );
}
