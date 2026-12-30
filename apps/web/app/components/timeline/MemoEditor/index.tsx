"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { EditorDialog } from "@/components/ui/EditorDialog";

export type MemoEditorProps = Readonly<{
  title: string;
  /** The confirmation at rest (「投稿する」), and while it runs. */
  submitLabel: string;
  pendingLabel: string;
  body: string;
  onBodyChange: (body: string) => void;
  pending: boolean;
  /** The last save's failure: shown under the body, and it asks for a retry. */
  error: string | null;
  /** A line above the body (when the memo was posted). */
  meta?: string;
  /** Something to weigh before saving, under the body. */
  notice?: ReactNode;
  onSubmit: () => void;
  onClose: () => void;
}>;

/**
 * The memo's writing surface, for a new memo and for an edit: one body and
 * nothing else. A blank body cannot be submitted. The body takes the height
 * that is left, unless something stands under it.
 */
export function MemoEditor({
  title,
  submitLabel,
  pendingLabel,
  body,
  onBodyChange,
  pending,
  error,
  meta,
  notice,
  onSubmit,
  onClose,
}: MemoEditorProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = input.current;
    if (element === null) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);
  // The fields are disabled during a save, which takes their focus away; a
  // save that did not close the editor gives it back to the body.
  const saving = useRef(false);
  useEffect(() => {
    if (saving.current && !pending) input.current?.focus();
    saving.current = pending;
  }, [pending]);
  return (
    <EditorDialog
      title={title}
      submitLabel={
        pending ? pendingLabel : error === null ? submitLabel : "再試行"
      }
      submitDisabled={body.trim().length === 0}
      pending={pending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <div
        className={`flex min-h-editor-body flex-col gap-md ${error === null && !notice ? "flex-1" : ""}`}
      >
        {meta === undefined ? null : (
          <p className="text-meta font-regular text-muted">{meta}</p>
        )}
        <textarea
          ref={input}
          aria-label="メモの本文"
          value={body}
          onChange={(event) => onBodyChange(event.target.value)}
          disabled={pending}
          maxLength={10_000}
          placeholder="メモを入力"
          className="w-full flex-1 resize-none bg-transparent font-base text-lead font-medium text-ink outline-none placeholder:text-muted field-sizing-content"
        />
      </div>
      {notice}
      {error === null ? null : (
        <p
          role="alert"
          className="text-meta font-regular text-urgent wrap-anywhere"
        >
          {error}
        </p>
      )}
    </EditorDialog>
  );
}
