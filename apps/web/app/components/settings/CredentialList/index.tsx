"use client";

import type { CredentialView } from "@repo/core/application/identity/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useOptimistic, useState, useTransition } from "react";
import { providerName } from "@/components/auth/SsoButtons";
import { Button } from "@/components/ui/Button";
import { ButtonAnchor } from "@/components/ui/ButtonAnchor";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { unlinkSsoCredentialFn } from "../actions";
import { useSsoLinkError } from "../SsoNotice";
import { isCredentialUnlinkedResult } from "../schema";

export const LINK_INTENT = "link";

/**
 * `/auth/sso/:provider/start` with `intent=link` — the only entry that
 * creates something P-03 can unlink. A bare handler of the request Worker,
 * not a route, so the row links to it with `ButtonAnchor`.
 */
export function linkStartHref(provider: string): string {
  return `/auth/sso/${provider}/start?intent=${LINK_INTENT}`;
}

export const LAST_METHOD_NOTE =
  "ほかにログイン方法がないため、連携を解除できません。";

/**
 * The login methods (P-13 / P-03), owned as a list because unlinking is a
 * membership change: once confirmed the row leaves optimistically, the server
 * function runs here, and a rejection puts the row back with the reason under
 * the list. A uniqueness hold (an email credential nobody can log in with) is
 * not a login method and is not listed. The last login method offers no
 * unlink. Never shows a verifier or a provider subject: the view has none.
 */
export function CredentialList({
  credentials,
  linkProviders,
  email,
  passwordEntry,
}: Readonly<{
  credentials: readonly CredentialView[];
  /** The providers to offer a link for (P-13: `AppConfig.ssoProviders`; P-03: none). */
  linkProviders: readonly string[];
  /** The account's address, shown under the email method. */
  email: string;
  /** Offers 「パスワードを変更」. */
  passwordEntry: boolean;
}>) {
  const router = useRouter();
  const toast = useToast();
  const unlink = useServerFn(unlinkSsoCredentialFn);
  const linkError = useSsoLinkError();
  const [, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<CredentialView | null>(null);
  const [failure, setFailure] = useState<{
    credential: CredentialView;
    message: string;
  } | null>(null);
  const [shown, remove] = useOptimistic<readonly CredentialView[], string>(
    credentials,
    (current, credentialId) =>
      current.filter((c) => c.credentialId !== credentialId),
  );
  const methods = shown.filter((c) => c.kind !== "email" || c.usableForLogin);
  const lastMethod = shown.filter((c) => c.usableForLogin).length === 1;
  const lastIsSso =
    lastMethod && methods.some((c) => c.kind !== "email" && c.usableForLogin);
  const linked = new Set(shown.map((c) => c.label));
  const addable = linkProviders.filter((provider) => !linked.has(provider));

  const run = (credential: CredentialView) => {
    setConfirming(null);
    setFailure(null);
    startTransition(async () => {
      remove(credential.credentialId);
      try {
        readServerFnResult(
          await unlink({ data: { credentialId: credential.credentialId } }),
          isCredentialUnlinkedResult,
          "unlinkSsoCredentialFn",
        );
        toast("連携を解除しました");
        await router.invalidate();
      } catch (error) {
        setFailure({
          credential,
          message: displayFailure(error, "解除できませんでした。"),
        });
      }
    });
  };

  return (
    <div className="flex flex-col gap-md font-base">
      <Card>
        <ul aria-label="ログイン方法" className="flex flex-col gap-lg">
          {methods.map((credential) => {
            const isEmail = credential.kind === "email";
            const name = isEmail
              ? "メールアドレス"
              : providerName(credential.label);
            return (
              <li
                key={credential.credentialId}
                className="flex items-start justify-between gap-md"
              >
                <div className="min-w-[0] flex-1">
                  <p className="text-body font-semibold">{name}</p>
                  {isEmail ? (
                    <p className="mt-xs text-control text-muted wrap-anywhere">
                      {email}
                    </p>
                  ) : null}
                </div>
                {isEmail || (lastMethod && credential.usableForLogin) ? (
                  <span className="text-control text-muted">
                    {isEmail ? "解除不可" : "最後のログイン方法"}
                  </span>
                ) : (
                  <div className="-my-xs flex">
                    <Button
                      variant="text-sm"
                      aria-label={`${name} の連携を解除`}
                      onClick={() => setConfirming(credential)}
                    >
                      解除する
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {lastIsSso ? (
        <p className="text-control font-medium text-muted">
          {LAST_METHOD_NOTE}
        </p>
      ) : null}
      {failure === null ? null : (
        <InlineAlert
          retry={{
            label: "再試行",
            onRetry: () => run(failure.credential),
          }}
        >
          {failure.message}
        </InlineAlert>
      )}
      {passwordEntry ? (
        <ButtonLink variant="secondary" to="/settings/password">
          パスワードを変更
        </ButtonLink>
      ) : null}
      {linkError === null ? null : <InlineAlert>{linkError}</InlineAlert>}
      {addable.map((provider) => (
        <ButtonAnchor
          key={provider}
          variant="primary"
          href={linkStartHref(provider)}
        >
          {providerName(provider)} と連携
        </ButtonAnchor>
      ))}
      <ConfirmDialog
        open={confirming !== null}
        title={
          confirming === null
            ? ""
            : `${providerName(confirming.label)} 連携を解除しますか？`
        }
        description="解除後は、ほかのログイン方法でログインしてください。"
        confirmLabel="解除する"
        pendingLabel="解除中"
        onConfirm={() => {
          if (confirming !== null) run(confirming);
        }}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
