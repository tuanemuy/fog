"use client";

import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

export type EditorDialogProps = Readonly<{
  title: string;
  submitLabel: string;
  submitDisabled: boolean;
  /** The save is in flight: the editor neither closes nor submits again. */
  pending: boolean;
  /** Runs on the submit button and on the form's own submit. */
  onSubmit: () => void;
  /** Runs on キャンセル and on Escape. */
  onClose: () => void;
  children: ReactNode;
}>;

/**
 * The writing surface: キャンセル, the title and the confirmation in one row
 * that stays in view, and the fields under it. It fills a narrow screen and
 * is a card on a wide one.
 */
export function EditorDialog({
  title,
  submitLabel,
  submitDisabled,
  pending,
  onSubmit,
  onClose,
  children,
}: EditorDialogProps) {
  const titleId = useId();
  return (
    <Dialog
      layout="editor"
      labelledBy={titleId}
      locked={pending}
      onClose={onClose}
    >
      <form
        className="flex min-h-[0] flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && !submitDisabled) onSubmit();
        }}
      >
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-sm">
          <div className="flex">
            <Button variant="text" disabled={pending} onClick={onClose}>
              キャンセル
            </Button>
          </div>
          <h2 id={titleId} className="text-body font-medium">
            {title}
          </h2>
          <div className="flex justify-end">
            <Button
              variant="primary-sm"
              type="submit"
              disabled={pending || submitDisabled}
              busy={pending}
            >
              {submitLabel}
            </Button>
          </div>
        </div>
        <div className="mt-xl flex min-h-[0] flex-1 flex-col gap-md overflow-y-auto p-sm lg:mt-2xl lg:px-[0]">
          {children}
        </div>
      </form>
    </Dialog>
  );
}
