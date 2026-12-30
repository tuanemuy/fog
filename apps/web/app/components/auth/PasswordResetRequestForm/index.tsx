"use client";

import { useServerFn } from "@tanstack/react-start";
import { startTransition, useActionState, useId, useState } from "react";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Button } from "@/components/ui/Button";
import { FormLink } from "@/components/ui/FormLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { requestPasswordResetFn } from "../actions";
import { type FormFailure, formFailure } from "../failure";
import { isResetRequestedResult } from "../schema";

export const RESET_REQUESTED_MESSAGE = "再設定の依頼を受け付けました";

/**
 * P-03, the request half. Every outcome ends in the same toast on the same
 * form: the server answers the same for a registered address, an unknown one and an SSO-only account
 * (S-AC-07), and the sentence above the form already says the mail goes
 * only to an address that has an account.
 */
export function PasswordResetRequestForm() {
  const request = useServerFn(requestPasswordResetFn);
  const toast = useToast();
  const id = useId();
  const [email, setEmail] = useState("");
  const [failure, action, pending] = useActionState<
    FormFailure | null,
    FormData
  >(async () => {
    try {
      readServerFnResult(
        await request({ data: { email } }),
        isResetRequestedResult,
        "requestPasswordResetFn",
      );
    } catch (error) {
      return formFailure(error, "送信できませんでした。");
    }
    toast(RESET_REQUESTED_MESSAGE);
    return null;
  }, null);
  const form = useFocusKept<HTMLFormElement>(pending);
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-auth-low=""
      className="lg:h-auth-reset"
    >
      <AuthTitle
        id={`${id}-title`}
        lead="入力したメールアドレスが登録されている場合、再設定用のリンクを送ります。"
      >
        パスワードを再設定
      </AuthTitle>
      <form
        ref={form}
        tabIndex={-1}
        className="mt-xl flex flex-col gap-xl pt-2xl outline-none lg:pt-lg"
        action={action}
        aria-busy={pending}
        aria-label="パスワードの再設定の依頼"
      >
        <div className="pb-xs">
          <TextField
            label="メールアドレス"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={320}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={pending}
          />
        </div>
        {failure === null || pending ? null : (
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
        )}
        <div className="flex flex-col pt-2xl">
          <Button
            variant="primary"
            type="submit"
            disabled={pending}
            busy={pending}
          >
            {pending ? "送信中…" : "再設定メールを送信"}
          </Button>
        </div>
      </form>
      <p className="mt-xl text-center text-control">
        <FormLink to="/login">ログインに戻る</FormLink>
      </p>
    </section>
  );
}
