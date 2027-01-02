"use client";

import { CONVERSATION_TITLE_MAX_CODE_POINTS } from "@repo/core/domain/bot/valueObject";
import { codePointLength } from "@repo/core/domain/common/text";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { opensDialogOn } from "@/components/ui/Dialog/autofocus";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { TextField } from "@/components/ui/TextField";
import { blankFieldMessage, displayFailure } from "@/presentation/errorDisplay";

/** The conversation's name. What was typed stays when saving it fails. */
export function RenameSheet({
  name,
  onRename,
  onClose,
}: Readonly<{
  name: string;
  /** Rejects when it was not saved. */
  onRename: (title: string) => Promise<void>;
  onClose: () => void;
}>) {
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (draft.trim() === "") {
      setError(blankFieldMessage("conversationTitle"));
      return;
    }
    if (codePointLength(draft.trim()) > CONVERSATION_TITLE_MAX_CODE_POINTS) {
      setError(
        `${CONVERSATION_TITLE_MAX_CODE_POINTS}文字以内に短くしてください。`,
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onRename(draft);
      onClose();
    } catch (failure) {
      setError(displayFailure(failure, "名前を変更できませんでした。"));
      setSaving(false);
    }
  };
  return (
    <SheetDialog title="会話の名前を変更" locked={saving} onClose={onClose}>
      <form
        className="flex flex-col gap-md"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void save();
        }}
      >
        <TextField
          ref={opensDialogOn}
          label="会話名"
          inSheet
          value={draft}
          readOnly={saving}
          error={error}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
        />
        <Button variant="primary" type="submit" busy={saving} disabled={saving}>
          {saving ? "保存しています…" : "保存"}
        </Button>
      </form>
    </SheetDialog>
  );
}
