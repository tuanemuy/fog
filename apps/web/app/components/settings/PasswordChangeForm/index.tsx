"use client";

import { useServerFn } from "@tanstack/react-start";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormLink } from "@/components/ui/FormLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PasswordField } from "@/components/ui/PasswordField";
import { useToast } from "@/components/ui/Toast";
import { displayFailure, toDisplayError } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { changePasswordFn } from "../actions";
import { isPasswordChangedResult } from "../schema";

export type PasswordChangeState = Readonly<{
  currentError: string | null;
  newError: string | null;
  formError: string | null;
}>;

const INITIAL: PasswordChangeState = {
  currentError: null,
  newError: null,
  formError: null,
};

export const PASSWORD_CHANGED_MESSAGE = "パスワードを変更しました";

export function classifyPasswordChangeError(
  failure: unknown,
): PasswordChangeState {
  const serialized = toDisplayError(failure);
  const message = displayFailure(serialized, "保存できませんでした。");
  if (
    serialized.kind === "validation" &&
    serialized.code === "CURRENT_PASSWORD_MISMATCH"
  ) {
    return { ...INITIAL, currentError: message };
  }
  if (
    serialized.kind === "business" &&
    serialized.code === "PASSWORD_TOO_WEAK"
  ) {
    return { ...INITIAL, newError: message };
  }
  return { ...INITIAL, formError: message };
}

/**
 * P-13's password change (S-AC-07, logged in). Shown only for an account
 * whose email credential is usable for login, together with the way to a
 * reset. A failure goes where it belongs — a field's under the field, the
 * rest (the attempt limit, shown here rather than hidden as on the login)
 * over the button — and the success is a toast. The session is re-issued
 * by the server function, so the user continues without logging in again.
 */
export function PasswordChangeForm() {
  const change = useServerFn(changePasswordFn);
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [state, action, pending] = useActionState<
    PasswordChangeState,
    FormData
  >(async () => {
    try {
      readServerFnResult(
        await change({ data: { currentPassword, newPassword } }),
        isPasswordChangedResult,
        "changePasswordFn",
      );
    } catch (failure) {
      return classifyPasswordChangeError(failure);
    }
    setCurrentPassword("");
    setNewPassword("");
    toast(PASSWORD_CHANGED_MESSAGE);
    return INITIAL;
  }, INITIAL);
  return (
    <form
      action={action}
      className="flex flex-col gap-xl font-base"
      aria-label="パスワード変更"
      aria-busy={pending}
    >
      <div className="flex w-full flex-col gap-xl lg:max-w-auth">
        <PasswordField
          label="現在のパスワード"
          name="currentPassword"
          autoComplete="current-password"
          maxLength={128}
          required
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          readOnly={pending}
          error={state.currentError}
        />
        <PasswordField
          label="新しいパスワード（8文字以上）"
          name="newPassword"
          autoComplete="new-password"
          maxLength={128}
          required
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          readOnly={pending}
          error={state.newError}
        />
      </div>
      {state.formError === null ? null : (
        <InlineAlert>{state.formError}</InlineAlert>
      )}
      <Button variant="primary" type="submit" disabled={pending} busy={pending}>
        {pending ? "保存中…" : "変更を保存"}
      </Button>
      <p className="text-center text-control">
        <FormLink to="/password-reset">パスワードを再設定</FormLink>
      </p>
    </form>
  );
}
