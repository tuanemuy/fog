"use client";

import { useState } from "react";
import { opensDialogOn } from "@/components/ui/Dialog/autofocus";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { TopicForm, type TopicFormProps } from "../TopicForm";

export type TopicSheetProps = Omit<
  TopicFormProps,
  "label" | "onCancel" | "nameRef" | "inSheet"
> &
  Readonly<{ title: string; onClose: () => void }>;

/** `TopicForm` in a sheet, which does not close while the form is saving. */
export function TopicSheet({
  title,
  onSubmit,
  onClose,
  ...form
}: TopicSheetProps) {
  const [saving, setSaving] = useState(false);
  return (
    <SheetDialog title={title} locked={saving} onClose={onClose}>
      <TopicForm
        {...form}
        inSheet
        label={title}
        nameRef={opensDialogOn}
        onSubmit={async (draft) => {
          setSaving(true);
          try {
            await onSubmit(draft);
          } finally {
            setSaving(false);
          }
        }}
      />
    </SheetDialog>
  );
}
