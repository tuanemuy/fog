"use client";

import {
  type FormEvent,
  type ReactNode,
  type Ref,
  useRef,
  useState,
} from "react";
import { writingFailure } from "@/components/auth/failure";
import { useRequiredText } from "@/components/knowledge/useRequiredText";
import { Button } from "@/components/ui/Button";
import { FormGroup } from "@/components/ui/FormGroup";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TextField } from "@/components/ui/TextField";
import {
  SHEET_TEXT_INPUT_CLASS,
  TEXT_INPUT_CLASS,
} from "@/components/ui/TextField/styles";
import { useFocusKept } from "@/components/ui/useFocusKept";

export type TopicDraft = Readonly<{
  name: string;
  /** `null` for none; never blank. */
  description: string | null;
}>;

export type TopicFormProps = Readonly<{
  /** The form's accessible name. */
  label: string;
  initial?: TopicDraft;
  submitLabel: string;
  pendingLabel: string;
  /** What did not happen, for the head of the form (「保存できませんでした。」). */
  whatFailed: string;
  /** Rejects when the draft was not saved; the form then keeps it. */
  onSubmit: (draft: TopicDraft) => Promise<void>;
  /** Draws キャンセル beside the confirmation. */
  onCancel?: () => void;
  nameRef?: Ref<HTMLInputElement>;
  inSheet?: boolean;
}>;

export const BLANK_TOPIC_NAME_MESSAGE = "名前を入力してください";

/** A topic's two fields, in the sheets of P-06 and in place on P-07. */
export function TopicForm({
  label,
  initial,
  submitLabel,
  pendingLabel,
  whatFailed,
  onSubmit,
  onCancel,
  nameRef,
  inSheet = false,
}: TopicFormProps) {
  const name = useRequiredText(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<ReactNode>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const form = useFocusKept<HTMLFormElement>(pending);

  const submit = async () => {
    if (inFlight.current || name.missing) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    const note = description.trim();
    try {
      await onSubmit({
        name: name.value.trim(),
        description: note === "" ? null : note,
      });
    } catch (failure) {
      setError(writingFailure(failure, whatFailed));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  const gap = inSheet ? "gap-md" : "gap-lg";
  const confirm = (
    <Button
      variant="primary"
      type="submit"
      disabled={pending || name.missing}
      busy={pending}
    >
      {pending ? pendingLabel : submitLabel}
    </Button>
  );
  return (
    <form
      ref={form}
      tabIndex={-1}
      noValidate
      aria-label={label}
      aria-busy={pending}
      className={`flex flex-col outline-none ${gap}`}
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void submit();
      }}
    >
      {error === null ? null : (
        <InlineAlert retry={{ label: "再試行", onRetry: () => void submit() }}>
          {error}
        </InlineAlert>
      )}
      <div
        className={`flex w-full flex-col lg:max-w-auth ${gap} ${inSheet ? "" : "pb-2xs"}`}
      >
        <TextField
          ref={nameRef}
          label="トピック名"
          inSheet={inSheet}
          name="name"
          placeholder="名前を入力"
          autoComplete="off"
          value={name.value}
          onChange={(event) => name.change(event.target.value)}
          onKeyDown={name.onKeyDown}
          readOnly={pending}
          error={name.refused ? BLANK_TOPIC_NAME_MESSAGE : null}
        />
        <div className={inSheet ? "" : "pt-2xs"}>
          <FormGroup label="説明（任意）" inSheet={inSheet}>
            {(control) => (
              <textarea
                {...control}
                name="description"
                rows={1}
                placeholder="傘をさして歩きたい場所。"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  name.ask();
                }}
                readOnly={pending}
                className={`${inSheet ? SHEET_TEXT_INPUT_CLASS : TEXT_INPUT_CLASS} block resize-none field-sizing-content`}
              />
            )}
          </FormGroup>
        </div>
      </div>
      {onCancel === undefined ? (
        confirm
      ) : (
        <div className="grid grid-cols-2 gap-md">
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            キャンセル
          </Button>
          {confirm}
        </div>
      )}
    </form>
  );
}
