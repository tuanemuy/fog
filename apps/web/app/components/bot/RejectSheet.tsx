"use client";

import { REJECTION_REASON_MAX_CODE_POINTS } from "@repo/core/domain/bot/valueObject";
import { codePointLength } from "@repo/core/domain/common/text";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormGroup } from "@/components/ui/FormGroup";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { SHEET_TEXT_INPUT_CLASS } from "@/components/ui/TextField/styles";

/** Refusing a write, with the words the bot reads about it if there are any. */
export function RejectSheet({
  onReject,
  onClose,
}: Readonly<{
  onReject: (reason: string | null) => void;
  onClose: () => void;
}>) {
  const [reason, setReason] = useState("");
  const tooLong = codePointLength(reason) > REJECTION_REASON_MAX_CODE_POINTS;
  return (
    <SheetDialog title="操作を拒否" onClose={onClose}>
      <form
        className="flex flex-col gap-md"
        onSubmit={(event) => {
          event.preventDefault();
          if (!tooLong) onReject(reason.trim() === "" ? null : reason);
        }}
      >
        <FormGroup
          label="理由（任意）"
          inSheet
          error={
            tooLong
              ? `${REJECTION_REASON_MAX_CODE_POINTS}文字以内に短くしてください。`
              : null
          }
        >
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={`${SHEET_TEXT_INPUT_CLASS} resize-none`}
            />
          )}
        </FormGroup>
        <div className="grid grid-cols-2 gap-sm">
          <Button type="button" variant="secondary" onClick={onClose}>
            戻る
          </Button>
          <Button variant="primary" type="submit" disabled={tooLong}>
            拒否する
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
