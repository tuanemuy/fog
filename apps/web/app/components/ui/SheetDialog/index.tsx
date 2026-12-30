"use client";

import { type ReactNode, useId } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";

export type SheetDialogProps = Readonly<{
  title: string;
  onClose: () => void;
  locked?: boolean;
  children: ReactNode;
}>;

/**
 * A pale card with its title and a × at the head: a `…` menu, a short form, a
 * picker. Mount it only while it is open.
 */
export function SheetDialog({
  title,
  onClose,
  locked = false,
  children,
}: SheetDialogProps) {
  const titleId = useId();
  return (
    <Dialog
      layout="sheet"
      labelledBy={titleId}
      locked={locked}
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-md">
        <h2
          id={titleId}
          className="min-w-[0] text-section font-medium wrap-anywhere"
        >
          {title}
        </h2>
        <IconButton
          icon="close"
          label="閉じる"
          placement="round"
          disabled={locked}
          onClick={onClose}
        />
      </div>
      <div className="mt-md">{children}</div>
    </Dialog>
  );
}
