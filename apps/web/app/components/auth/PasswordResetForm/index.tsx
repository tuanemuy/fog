"use client";

import { useServerFn } from "@tanstack/react-start";
import { startTransition, useActionState, useId, useState } from "react";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PasswordField } from "@/components/ui/PasswordField";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { toDisplayError } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { executePasswordResetFn } from "../actions";
import { type FormFailure, formFailure } from "../failure";
import { PASSWORD_TOO_SHORT_MESSAGE, passwordRefusal } from "../fieldRules";
import { isSessionStartedResult } from "../schema";
import { useLeaving } from "../useLeaving";

/**
 * Where a failed reset is drawn: under the password field, over the button,
 * or — for a link that is spent or expired — in place of the form, with the
 * way to a new request.
 */
export type PasswordResetFailure =
  | Readonly<{ kind: "field"; message: string }>
  | (Readonly<{ kind: "form" }> & FormFailure)
  | Readonly<{ kind: "invalid-token" }>;

export function classifyResetError(failure: unknown): PasswordResetFailure {
  const serialized = toDisplayError(failure);
  if (
    serialized.kind === "business" &&
    serialized.code === "PASSWORD_TOO_WEAK"
  ) {
    return { kind: "field", message: PASSWORD_TOO_SHORT_MESSAGE };
  }
  if (
    serialized.kind === "validation" &&
    serialized.code === "RESET_TOKEN_INVALID"
  ) {
    return { kind: "invalid-token" };
  }
  return { kind: "form", ...formFailure(serialized, "保存できませんでした。") };
}

/**
 * P-03, the completion half. The token never leaves the URL except in the
 * request body; on success the new session exists and a full navigation
 * rebuilds every route context from it.
 */
export function PasswordResetForm({ token }: { token: string }) {
  const execute = useServerFn(executePasswordResetFn);
  const id = useId();
  const [newPassword, setNewPassword] = useState("");
  const [leaving, leave] = useLeaving();
  const [failure, action, sending] = useActionState<
    PasswordResetFailure | null,
    FormData
  >(async () => {
    const refusal = passwordRefusal(newPassword);
    if (refusal !== null) return { kind: "field", message: refusal };
    try {
      readServerFnResult(
        await execute({ data: { token, newPassword } }),
        isSessionStartedResult,
        "executePasswordResetFn",
      );
    } catch (thrown) {
      return classifyResetError(thrown);
    }
    leave("/password-reset/done");
    return null;
  }, null);
  const pending = sending || leaving;
  const form = useFocusKept<HTMLFormElement>(pending);
  if (failure?.kind === "invalid-token") {
    // A spent link and an expired one read the same (S-AC-07).
    return (
      <section
        aria-labelledby={`${id}-title`}
        role="alert"
        data-auth-low=""
        className="lg:h-auth-password"
      >
        <h1 id={`${id}-title`} className="text-headline font-medium">
          リンクの期限が切れました
        </h1>
        <p className="mt-xl text-body font-medium text-muted">
          メールアドレスを入力して、新しいリンクを受け取ってください。
        </p>
        <div className="mt-xl flex flex-col pt-2xl lg:pt-lg">
          <div className="flex flex-col pt-2xl">
            <ButtonLink variant="primary" to="/password-reset" search={{}}>
              メールアドレスを入力
            </ButtonLink>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-auth-low=""
      className="lg:h-auth-password"
    >
      <AuthTitle id={`${id}-title`} lead="8文字以上で入力してください。">
        新しいパスワード
      </AuthTitle>
      <form
        ref={form}
        tabIndex={-1}
        className="mt-xl flex flex-col gap-xl pt-2xl outline-none lg:pt-lg"
        action={action}
        aria-busy={pending}
        aria-label="新しいパスワードの設定"
        noValidate
      >
        <div className="pb-xs">
          <PasswordField
            label="新しいパスワード"
            name="newPassword"
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            readOnly={pending}
            error={failure?.kind === "field" ? failure.message : undefined}
          />
        </div>
        {failure?.kind === "form" && !pending ? (
          <InlineAlert
            retry={
              failure.retryable
                ? {
                    label: "再試行",
                    onRetry: () =>
                      startTransition(() => action(new FormData())),
                  }
                : undefined
            }
          >
            {failure.message}
          </InlineAlert>
        ) : null}
        <div className="flex flex-col pt-2xl">
          <Button
            variant="primary"
            type="submit"
            disabled={pending}
            busy={pending}
          >
            {pending ? "保存中…" : "パスワードを再設定"}
          </Button>
        </div>
      </form>
    </section>
  );
}
