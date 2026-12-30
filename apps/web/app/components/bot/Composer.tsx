"use client";

import { USER_MESSAGE_MAX_CODE_POINTS } from "@repo/core/domain/bot/valueObject";
import { codePointLength } from "@repo/core/domain/common/text";
import { type FormEvent, type ReactNode, type Ref, useId } from "react";
import { FieldError } from "@/components/ui/FieldError";
import { Icon } from "@/components/ui/Icon";

export const isTooLong = (text: string) =>
  codePointLength(text) > USER_MESSAGE_MAX_CODE_POINTS;

export const isSendable = (text: string) =>
  text.trim() !== "" && !isTooLong(text);

/** Where a message is written: at the foot of a conversation, old or new. */
export function Composer({
  text,
  onChange,
  onSend,
  sendLabel,
  disabled,
  pending = false,
  model,
  above,
  error = null,
  inputRef,
}: Readonly<{
  text: string;
  onChange: (text: string) => void;
  onSend: () => void;
  sendLabel: string;
  /** Text can still be written; it cannot be sent yet. */
  disabled: boolean;
  /** Being sent: the text is held as it is. */
  pending?: boolean;
  /** The model in use, and the way to another. */
  model?: ReactNode;
  above?: ReactNode;
  /** Why the text cannot be sent, besides its length. */
  error?: string | null;
  inputRef?: Ref<HTMLTextAreaElement>;
}>) {
  const errorId = useId();
  const refusal = isTooLong(text)
    ? `${USER_MESSAGE_MAX_CODE_POINTS.toLocaleString("ja-JP")}文字以内に短くしてください。`
    : error;
  const sendable =
    !disabled && !pending && refusal === null && isSendable(text);
  const send = () => {
    if (sendable) onSend();
  };
  return (
    <form
      className="sticky bottom-[0] z-10 mt-auto -mb-screen-end flex flex-col gap-sm bg-canvas pt-sm pb-safe-bottom font-base"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send();
      }}
    >
      {above}
      <div className="flex flex-col gap-sm lg:flex-row lg:items-end lg:justify-between lg:gap-lg">
        {model}
        <div className="flex min-w-[0] flex-1 items-end gap-sm rounded-composer bg-surface p-xs pl-xl has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-focus">
          <textarea
            ref={inputRef}
            rows={1}
            aria-label="メッセージ"
            placeholder="メッセージを入力…"
            value={text}
            readOnly={pending}
            aria-invalid={refusal !== null || undefined}
            aria-describedby={refusal === null ? undefined : errorId}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                (event.metaKey || event.ctrlKey) &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                send();
              }
            }}
            className="max-h-composer min-w-[0] flex-1 resize-none bg-transparent py-sm text-body font-medium text-ink outline-none field-sizing-content placeholder:text-muted"
          />
          <button
            type="submit"
            aria-label={sendLabel}
            disabled={!sendable}
            className="flex size-action shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-surface transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default disabled:bg-canvas disabled:text-muted"
          >
            <Icon name="send" size="lg" />
          </button>
        </div>
      </div>
      {refusal === null ? null : (
        <FieldError id={errorId}>{refusal}</FieldError>
      )}
    </form>
  );
}
