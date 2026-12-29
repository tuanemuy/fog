"use client";

import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

export type ConfirmDialogProps = Readonly<{
  open: boolean;
  /** The question, naming what it is about when there is a name. */
  title: string;
  /** What happens on the answer, in a sentence or two. */
  description: string;
  confirmLabel: string;
  /** What the confirmation reads while it runs (「移動しています…」). */
  pendingLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** What the cancel button does, where it is not the same as closing. */
  onDecline?: () => void;
  /** Something between the sentence and the buttons (a failure). */
  children?: ReactNode;
}>;

/**
 * One question with two answers side by side: cancel, then the confirmation.
 * Mounted only while open so that the dialog opens once per opening.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pendingLabel,
  cancelLabel = "キャンセル",
  pending = false,
  onConfirm,
  onCancel,
  onDecline = onCancel,
  children,
}: ConfirmDialogProps) {
  const titleId = useId();
  if (!open) return null;
  return (
    <Dialog
      layout="card"
      labelledBy={titleId}
      locked={pending}
      onClose={onCancel}
    >
      <h2
        id={titleId}
        className="text-headline font-semibold tracking-title text-balance break-keep supports-[word-break:auto-phrase]:[word-break:auto-phrase] wrap-anywhere"
      >
        {title}
      </h2>
      <p className="mt-sm text-body font-medium text-muted wrap-anywhere">
        {description}
      </p>
      {children === undefined ? null : <div className="mt-lg">{children}</div>}
      <div className="mt-2xl grid grid-cols-2 gap-sm">
        <Button variant="quiet" onClick={onDecline} disabled={pending}>
          {cancelLabel}
        </Button>
        <Button
          variant="primary"
          onClick={onConfirm}
          disabled={pending}
          busy={pending}
        >
          {pending ? pendingLabel : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
