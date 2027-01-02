"use client";

import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import { Button } from "@/components/ui/Button";
import { FormGroup } from "@/components/ui/FormGroup";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useLoadedAt } from "@/components/ui/Loaded";
import { TEXT_INPUT_CLASS } from "@/components/ui/TextField/styles";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { toDisplayError } from "@/presentation/errorDisplay";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { changeTrashRetentionDaysFn } from "../actions";
import {
  isRetentionSavedResult,
  RETENTION_DAYS_TRANSPORT_MAX,
} from "../schema";

export const RULE_MESSAGE = "1以上の日数を入力してください";
export const CEILING_MESSAGE = `${RETENTION_DAYS_TRANSPORT_MAX.toLocaleString("ja-JP")}日以下で入力してください`;
export const RETENTION_SAVED_MESSAGE = "保持期間を変更しました";

/** Why a typed value cannot be saved; `null` when it can. */
export function refusalOf(raw: string): string | null {
  const value = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(value) || value < 1) {
    return RULE_MESSAGE;
  }
  return value > RETENTION_DAYS_TRANSPORT_MAX ? CEILING_MESSAGE : null;
}

/** The server's refusal of the value itself, as opposed to a failed save. */
function refusesValue(failure: unknown): boolean {
  const serialized = toDisplayError(failure);
  return (
    (serialized.kind === "business" &&
      serialized.code === "INVALID_TRASH_RETENTION_DAYS") ||
    (serialized.kind === "validation" &&
      serialized.fieldErrors?.retentionDays !== undefined)
  );
}

/** The last value saved here, for the lists of settings read before it. */
const SAVED: MadeHere<Readonly<{ retentionDays: number; at: number }>> = {
  initial: { retentionDays: 0, at: Number.NEGATIVE_INFINITY },
};

/**
 * P-13's retention setting (S-ST-01). A value out of range says so under the
 * field and cannot be saved; a failed save keeps what was typed. The domain
 * has no upper bound; the transport's DoS ceiling is checked here too, so a
 * value past it gets words instead of the schema's English.
 */
export function RetentionForm({ retentionDays }: { retentionDays: number }) {
  const router = useRouter();
  const toast = useToast();
  const loadedAt = useLoadedAt();
  const [saved, setSaved] = useMadeHere(SAVED);
  const current = saved.at > loadedAt ? saved.retentionDays : retentionDays;
  const [typed, setTyped] = useState<string | null>(null);
  const draft = typed ?? String(current);
  const [refused, setRefused] = useState<string | null>(null);
  const [error, setError] = useState<FormFailure | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const form = useFocusKept<HTMLFormElement>(pending);
  const refusal = refused ?? refusalOf(draft);

  const save = async () => {
    if (inFlight.current || refusal !== null) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      readServerFnResult(
        await stayingHere(
          changeTrashRetentionDaysFn({
            data: { retentionDays: Number(draft) },
          }),
        ),
        isRetentionSavedResult,
        "changeTrashRetentionDaysFn",
      );
      const answer = { retentionDays: Number(draft), at: Date.now() };
      setSaved(() => answer);
      toast(RETENTION_SAVED_MESSAGE);
      await router.invalidate();
    } catch (failure) {
      if (refusesValue(failure)) setRefused(RULE_MESSAGE);
      else setError(formFailure(failure, "保存できませんでした。"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <form
      ref={form}
      tabIndex={-1}
      noValidate
      aria-label="ゴミ箱の保持期間"
      aria-busy={pending}
      className="flex flex-col gap-lg font-base outline-none"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="text-meta font-regular text-muted">
        変更後の保持期間は、すでにゴミ箱にある項目にも適用されます。
      </p>
      <div className="w-full pb-xs lg:max-w-auth">
        <FormGroup label="ゴミ箱の保持期間（日）" error={refusal}>
          {(control) => (
            <input
              {...control}
              name="retentionDays"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={draft}
              onChange={(event) => {
                setTyped(event.target.value);
                setRefused(null);
              }}
              readOnly={pending}
              className={TEXT_INPUT_CLASS}
            />
          )}
        </FormGroup>
      </div>
      {error === null ? null : (
        <InlineAlert
          retry={
            error.retryable
              ? { label: "再試行", onRetry: () => void save() }
              : undefined
          }
        >
          {error.message}
        </InlineAlert>
      )}
      <Button
        variant="primary"
        type="submit"
        disabled={pending || refusal !== null}
        busy={pending}
      >
        {pending ? "保存中…" : "保存"}
      </Button>
    </form>
  );
}
