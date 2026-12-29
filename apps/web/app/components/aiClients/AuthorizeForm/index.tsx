"use client";

import { useServerFn } from "@tanstack/react-start";
import { startTransition, useActionState, useId } from "react";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import { useFocusKept } from "@/components/auth/useFocusKept";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { toDisplayError } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import {
  approveAiClientAuthorizationFn,
  denyAiClientAuthorizationFn,
} from "../actions";
import {
  type AuthorizationRequestView,
  isAuthorizationOutcome,
} from "../schema";

export const ALLOWED_OPERATIONS = [
  {
    name: "読み取り",
    detail: "メモ、ドキュメント、トピックの閲覧と検索",
  },
  { name: "書き込み", detail: "作成・編集・ゴミ箱への移動" },
] as const;

export const DENIED_NOTE =
  "完全削除、ゴミ箱内の操作、履歴の閲覧や復元は許可されません。";

export const INVALID_REQUEST_MESSAGE =
  "リンクが正しくないか、期限が切れています。接続元からやり直してください。";

type Decision = "approve" | "deny";

/** How the last decision ended; `null` before one is made. */
type Outcome =
  | Readonly<{ kind: "settled"; decision: Decision }>
  | Readonly<{ kind: "failed"; decision: Decision; failure: FormFailure }>
  | Readonly<{ kind: "invalid" }>
  | null;

/** The request itself is refused: no decision on it can ever go through. */
function refusesRequest(error: unknown): boolean {
  const serialized = toDisplayError(error);
  return (
    serialized.kind === "validation" &&
    serialized.code === "AUTHORIZATION_REQUEST_INVALID"
  );
}

/**
 * P-14. The two decisions run as actions; either ends in a full navigation to
 * the client's own redirect URI, so no route context survives, and the screen
 * says so while the browser leaves. A request that is invalid or expired —
 * when the screen opens or by the time it is decided — draws what to do
 * instead, and no 「許可する」 at all.
 */
export function AuthorizeForm({
  request,
  view,
}: {
  request: string | undefined;
  view: AuthorizationRequestView;
}) {
  const approve = useServerFn(approveAiClientAuthorizationFn);
  const deny = useServerFn(denyAiClientAuthorizationFn);
  const id = useId();
  const [outcome, act, pending] = useActionState<Outcome, FormData>(
    async (_previous, formData) => {
      if (request === undefined) return { kind: "invalid" };
      const decision: Decision =
        formData.get("decision") === "approve" ? "approve" : "deny";
      try {
        const answer = readServerFnResult(
          await (decision === "approve" ? approve : deny)({
            data: { request },
          }),
          isAuthorizationOutcome,
          decision === "approve"
            ? "approveAiClientAuthorizationFn"
            : "denyAiClientAuthorizationFn",
        );
        window.location.assign(answer.redirectTo);
        return { kind: "settled", decision };
      } catch (error) {
        if (refusesRequest(error)) return { kind: "invalid" };
        return {
          kind: "failed",
          decision,
          failure: formFailure(error, "接続を完了できませんでした。"),
        };
      }
    },
    null,
  );
  const form = useFocusKept<HTMLFormElement>(pending);
  const decideAgain = (decision: Decision) => {
    const formData = new FormData();
    formData.set("decision", decision);
    startTransition(() => act(formData));
  };

  if (!view.ok || outcome?.kind === "invalid") {
    return (
      <section aria-labelledby={`${id}-title`} className="lg:h-auth-refused">
        <AuthTitle id={`${id}-title`} lead={INVALID_REQUEST_MESSAGE}>
          接続を開始できません
        </AuthTitle>
        <div className="mt-xl flex flex-col pt-2xl lg:pt-lg">
          <ButtonLink variant="secondary" to="/">
            タイムラインへ
          </ButtonLink>
        </div>
      </section>
    );
  }
  if (outcome?.kind === "settled") {
    return (
      <section aria-labelledby={`${id}-title`} className="lg:h-auth-settled">
        <AuthTitle id={`${id}-title`} lead={`${view.clientName} に戻ります。`}>
          {outcome.decision === "approve"
            ? "接続を許可しました"
            : "接続を拒否しました"}
        </AuthTitle>
        <div className="mt-xl pt-2xl lg:pt-lg">
          <p
            role="status"
            className="flex items-center justify-center gap-sm py-md text-meta font-regular text-muted"
          >
            <span className="flex text-ink">
              <Icon name="spinner" size="sm" />
            </span>
            移動中…
          </p>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby={`${id}-title`} className="lg:h-auth-authorize">
      <h1
        id={`${id}-title`}
        className="text-headline font-medium wrap-anywhere"
      >
        {view.clientName}
      </h1>
      <p className="mt-xl text-body font-medium text-muted">
        このアプリが fog へのアクセスを求めています。
      </p>
      <div className="mt-xl flex flex-col gap-xl pt-2xl lg:pt-lg">
        <SectionHeading>許可する操作</SectionHeading>
        <ul className="flex flex-col gap-xl">
          {ALLOWED_OPERATIONS.map(({ name, detail }) => (
            <li key={name}>
              <Card>
                <p className="text-label font-medium">{name}</p>
                <p className="mt-md text-body font-medium text-muted">
                  {detail}
                </p>
              </Card>
            </li>
          ))}
        </ul>
        <p className="text-meta font-regular text-muted">{DENIED_NOTE}</p>
        <form
          ref={form}
          tabIndex={-1}
          className="flex flex-col gap-xl outline-none"
          action={act}
          aria-busy={pending}
          aria-label="アクセス許可の決定"
        >
          {pending ? (
            <>
              <Button variant="primary" disabled busy>
                処理中…
              </Button>
              <Button variant="primary" disabled>
                拒否する
              </Button>
            </>
          ) : (
            <>
              {outcome === null ? null : (
                <InlineAlert
                  retry={
                    outcome.failure.retryable
                      ? {
                          label: "再試行",
                          onRetry: () => decideAgain(outcome.decision),
                        }
                      : undefined
                  }
                >
                  {outcome.failure.message}
                </InlineAlert>
              )}
              <div className="grid grid-cols-2 gap-md">
                <Button
                  variant="secondary"
                  type="submit"
                  name="decision"
                  value="deny"
                >
                  拒否する
                </Button>
                <Button
                  variant="primary"
                  type="submit"
                  name="decision"
                  value="approve"
                >
                  許可する
                </Button>
              </div>
            </>
          )}
        </form>
        <p className="text-center text-control font-medium wrap-anywhere">
          {view.email}
        </p>
      </div>
    </section>
  );
}
