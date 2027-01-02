"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import {
  PASSWORD_TOO_SHORT_MESSAGE,
  passwordRefusal,
} from "@/components/auth/fieldRules";
import { Button } from "@/components/ui/Button";
import { FormLink } from "@/components/ui/FormLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PasswordField } from "@/components/ui/PasswordField";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure, toDisplayError } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { changePasswordFn } from "../actions";
import { isPasswordChangedResult } from "../schema";

export const PASSWORD_CHANGED_MESSAGE = "パスワードを変更しました";
export const CURRENT_REQUIRED_MESSAGE = "現在のパスワードを入力してください";

const WHAT_FAILED = "保存できませんでした。";

/** The first step of the attempt limit; asking sooner is refused again. */
export const LIMIT_WAIT_MS = 30_000;

export type PasswordChangeFailure = Readonly<{
  currentError?: string | undefined;
  newError?: string | undefined;
  form?: FormFailure | undefined;
  /**
   * Sending the same values again cannot go through: for good when they break
   * the rule, for a while when it was the attempt limit.
   */
  holds: "values" | "limit" | null;
}>;

function refusedValues(
  currentPassword: string,
  newPassword: string,
): PasswordChangeFailure | null {
  const currentError =
    currentPassword === "" ? CURRENT_REQUIRED_MESSAGE : undefined;
  const newError = passwordRefusal(newPassword) ?? undefined;
  return currentError === undefined && newError === undefined
    ? null
    : { currentError, newError, holds: "values" };
}

export function classifyPasswordChangeError(
  failure: unknown,
): PasswordChangeFailure {
  const serialized = toDisplayError(failure);
  if (
    serialized.kind === "business" &&
    serialized.code === "PASSWORD_TOO_WEAK"
  ) {
    return { newError: PASSWORD_TOO_SHORT_MESSAGE, holds: "values" };
  }
  const form = formFailure(serialized, WHAT_FAILED);
  if (serialized.kind === "validation") {
    if (serialized.code === "CURRENT_PASSWORD_MISMATCH") {
      return {
        currentError: displayFailure(serialized, WHAT_FAILED),
        holds: null,
      };
    }
    if (serialized.code === "TOO_MANY_ATTEMPTS")
      return { form, holds: "limit" };
  }
  return { form, holds: null };
}

/**
 * P-13's password change (S-AC-07, logged in). Shown only for an account
 * whose email credential is usable for login, together with the way to a
 * reset. A failure goes where it belongs — a field's under the field, the
 * rest (the attempt limit, shown here rather than hidden as on the login)
 * over the button — and the success is a toast. The button rests while the
 * values it would send are known to be refused. The session is re-issued by
 * the server function, so the user continues without logging in again.
 */
export function PasswordChangeForm() {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [held, setHeld] = useState(false);
  const [failure, action, pending] = useActionState<
    PasswordChangeFailure | null,
    FormData
  >(async () => {
    const refused = refusedValues(currentPassword, newPassword);
    if (refused !== null) {
      setHeld(true);
      return refused;
    }
    try {
      readServerFnResult(
        await stayingHere(
          changePasswordFn({ data: { currentPassword, newPassword } }),
        ),
        isPasswordChangedResult,
        "changePasswordFn",
      );
    } catch (error) {
      const classified = classifyPasswordChangeError(error);
      setHeld(classified.holds !== null);
      return classified;
    }
    setCurrentPassword("");
    setNewPassword("");
    toast(PASSWORD_CHANGED_MESSAGE);
    return null;
  }, null);

  const form = useFocusKept<HTMLFormElement>(pending);

  useEffect(() => {
    if (failure?.holds !== "limit") return;
    const timer = setTimeout(() => setHeld(false), LIMIT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [failure]);

  return (
    <form
      ref={form}
      tabIndex={-1}
      action={action}
      noValidate
      className="flex flex-col gap-lg font-base outline-none"
      aria-label="パスワード変更"
      aria-busy={pending}
    >
      <div className="flex w-full flex-col gap-xl pb-xs lg:max-w-auth">
        <PasswordField
          label="現在のパスワード"
          name="currentPassword"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => {
            setCurrentPassword(event.target.value);
            setHeld(false);
          }}
          readOnly={pending}
          error={failure?.currentError}
        />
        <PasswordField
          label="新しいパスワード（8文字以上）"
          name="newPassword"
          autoComplete="new-password"
          required
          value={newPassword}
          onChange={(event) => {
            setNewPassword(event.target.value);
            setHeld(false);
          }}
          readOnly={pending}
          error={failure?.newError}
        />
      </div>
      {failure?.form === undefined || pending ? null : (
        <InlineAlert
          retry={
            failure.form.retryable
              ? {
                  label: "再試行",
                  onRetry: () => startTransition(() => action(new FormData())),
                }
              : undefined
          }
        >
          {failure.form.message}
        </InlineAlert>
      )}
      <Button
        variant="primary"
        type="submit"
        disabled={pending || held}
        busy={pending}
      >
        {pending ? "保存中…" : "変更を保存"}
      </Button>
      <p className="text-center text-control">
        <FormLink to="/password-reset">パスワードを再設定</FormLink>
      </p>
    </form>
  );
}
