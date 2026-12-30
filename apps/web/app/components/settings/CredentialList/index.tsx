"use client";

import type { CredentialView } from "@repo/core/application/identity/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  type MouseEvent,
  type ReactNode,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import { providerName } from "@/components/auth/SsoButtons";
import { useLeaving } from "@/components/auth/useLeaving";
import { Button } from "@/components/ui/Button";
import { ButtonAnchor } from "@/components/ui/ButtonAnchor";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { unlinkSsoCredentialFn } from "../actions";
import { useSsoLinkFailure } from "../SsoNotice";
import { isCredentialUnlinkedResult } from "../schema";

const UNLINKED: MadeHere<ReadonlySet<string>> = { initial: new Set() };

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

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

export type CredentialListProps = Readonly<{
  credentials: readonly CredentialView[];
  /** The account's address, drawn with the email method. */
  email: string;
  /** What P-13 adds to the list; `null` on P-03, which only takes away. */
  settings: Readonly<{
    /** The providers to offer a link for (`AppConfig.ssoProviders`). */
    linkProviders: readonly string[];
    /** Offers 「パスワードを変更」. */
    passwordEntry: boolean;
  }> | null;
}>;

/**
 * The login methods (P-13 / P-03), owned as a list because unlinking is a
 * membership change: once confirmed the row leaves optimistically, the server
 * function runs here, and a rejection puts the row back with the reason under
 * the list; a failed reload does not. A uniqueness hold (an email credential nobody can log in with) is
 * not a login method and is not listed. The last login method offers no
 * unlink. Never shows a verifier or a provider subject: the view has none.
 */
export function CredentialList({
  credentials,
  email,
  settings,
}: CredentialListProps) {
  const router = useRouter();
  const toast = useToast();
  const unlink = useServerFn(unlinkSsoCredentialFn);
  const linkFailure = useSsoLinkFailure();
  const [leaving, leave] = useLeaving();
  const [linkingTo, setLinkingTo] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<CredentialView | null>(null);
  const [failure, setFailure] = useState<
    (FormFailure & Readonly<{ credential: CredentialView }>) | null
  >(null);
  const [unlinked, setUnlinked] = useMadeHere(UNLINKED);
  const [shown, remove] = useOptimistic<readonly CredentialView[], string>(
    credentials.filter((c) => !unlinked.has(c.credentialId)),
    (current, credentialId) =>
      current.filter((c) => c.credentialId !== credentialId),
  );
  // Unlinking takes away the row it was asked from.
  const list = useFocusKept<HTMLDivElement>(confirming !== null, failure);
  const methods = shown.filter((c) => c.kind !== "email" || c.usableForLogin);
  const usable = shown.filter((c) => c.usableForLogin);
  const only = usable.length === 1 ? usable[0] : undefined;
  const linked = new Set(shown.map((c) => c.label));
  const addable = (settings?.linkProviders ?? []).filter(
    (provider) => !linked.has(provider),
  );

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
        setUnlinked((current) => new Set(current).add(credential.credentialId));
        toast("連携を解除しました");
        await router.invalidate();
      } catch (error) {
        setFailure({
          credential,
          ...formFailure(error, "解除できませんでした。"),
        });
      }
    });
  };

  const link = (provider: string) => {
    if (leaving) return;
    setLinkingTo(provider);
    leave(linkStartHref(provider));
  };

  const retryLink = linkFailure?.retryWith;
  const trailing = (credential: CredentialView, name: string): ReactNode => {
    if (credential.kind === "email") {
      return (
        <span className="min-w-[0] text-control font-medium text-muted wrap-anywhere">
          {settings === null ? email : "解除不可"}
        </span>
      );
    }
    if (credential === only) {
      return (
        <span className="shrink-0 text-control font-medium text-muted">
          最後のログイン方法
        </span>
      );
    }
    return (
      <span className="-my-xs flex shrink-0">
        <Button
          variant={settings === null ? "text-sm" : "text-sm-muted"}
          aria-label={`${name} の連携を解除`}
          onClick={() => setConfirming(credential)}
        >
          {settings === null ? "連携を解除" : "解除する"}
        </Button>
      </span>
    );
  };

  return (
    <div
      ref={list}
      tabIndex={-1}
      className="flex flex-1 flex-col gap-lg font-base outline-none"
    >
      <Card>
        <ul aria-label="ログイン方法" className="flex flex-col gap-md">
          {methods.map((credential) => {
            const isEmail = credential.kind === "email";
            const name = isEmail
              ? "メールアドレス"
              : providerName(credential.label);
            return (
              <li key={credential.credentialId}>
                <div className="flex items-center justify-between gap-sm">
                  <span className="shrink-0 text-body font-medium">{name}</span>
                  {trailing(credential, name)}
                </div>
                {isEmail && settings !== null ? (
                  <p className="mt-md text-meta font-regular text-muted wrap-anywhere">
                    {email}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      {only === undefined || only.kind === "email" ? null : (
        <p className="text-meta font-regular text-muted">{LAST_METHOD_NOTE}</p>
      )}
      {settings?.passwordEntry === true ? (
        <ButtonLink variant="secondary" to="/settings/password">
          パスワードを変更
        </ButtonLink>
      ) : null}
      {failure === null ? null : (
        <InlineAlert
          retry={
            failure.retryable
              ? { label: "再試行", onRetry: () => run(failure.credential) }
              : undefined
          }
        >
          {failure.message}
        </InlineAlert>
      )}
      {settings === null ||
      (addable.length === 0 && linkFailure === null) ? null : (
        <div
          className={`flex flex-col gap-lg ${settings.passwordEntry ? "" : "mt-auto lg:pb-sm"}`}
        >
          {linkFailure === null || leaving ? null : (
            <InlineAlert
              retry={
                retryLink !== undefined && addable.includes(retryLink)
                  ? { label: "再試行", onRetry: () => link(retryLink) }
                  : undefined
              }
            >
              {linkFailure.message}
            </InlineAlert>
          )}
          {addable.map((provider) => {
            const linking = leaving && linkingTo === provider;
            return (
              <ButtonAnchor
                key={provider}
                variant="primary"
                href={linkStartHref(provider)}
                aria-disabled={leaving ? true : undefined}
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  link(provider);
                }}
              >
                {linking ? <Icon name="spinner" size="sm" /> : null}
                {linking ? "連携中…" : `${providerName(provider)} と連携`}
              </ButtonAnchor>
            );
          })}
        </div>
      )}
      <UnlinkQuestion
        credential={confirming}
        settings={settings !== null}
        passwordLeft={usable.some((c) => c.kind === "email")}
        onConfirm={run}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}

function UnlinkQuestion({
  credential,
  settings,
  passwordLeft,
  onConfirm,
  onCancel,
}: Readonly<{
  credential: CredentialView | null;
  settings: boolean;
  passwordLeft: boolean;
  onConfirm: (credential: CredentialView) => void;
  onCancel: () => void;
}>) {
  if (credential === null) return null;
  const name = providerName(credential.label);
  return (
    <ConfirmDialog
      open
      title={settings ? `${name} 連携を解除しますか？` : "連携を解除しますか？"}
      description={
        !settings
          ? `${name} でのログインができなくなります。`
          : passwordLeft
            ? "解除後はメールアドレスとパスワードでログインしてください。"
            : "解除後は、ほかのログイン方法でログインしてください。"
      }
      confirmLabel="解除する"
      pendingLabel="解除中…"
      onConfirm={() => onConfirm(credential)}
      onCancel={onCancel}
    />
  );
}
