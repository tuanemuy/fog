"use client";

import { useServerFn } from "@tanstack/react-start";
import { useActionState, useId } from "react";
import { useFormStatus } from "react-dom";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { displayFailure } from "@/presentation/errorDisplay";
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

type State = Readonly<{ error: string | null; settled: Decision | null }>;

/** The one in flight says so; both stay disabled while the request runs. */
function DecisionButtons() {
  const { pending, data } = useFormStatus();
  const running = pending ? data?.get("decision") : null;
  return (
    <div className="grid grid-cols-2 gap-md">
      <Button
        variant="secondary"
        type="submit"
        name="decision"
        value="deny"
        disabled={pending}
        busy={running === "deny"}
      >
        {running === "deny" ? "処理中…" : "拒否する"}
      </Button>
      <Button
        variant="primary"
        type="submit"
        name="decision"
        value="approve"
        disabled={pending}
        busy={running === "approve"}
      >
        {running === "approve" ? "処理中…" : "許可する"}
      </Button>
    </div>
  );
}

/**
 * P-14. The two decisions run as actions; either ends in a full navigation to
 * the client's own redirect URI, so no route context survives, and the screen
 * says so while the browser leaves. An invalid or expired request draws what
 * to do instead, and no 「許可する」 at all.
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
  const [state, act, pending] = useActionState<State, FormData>(
    async (_previous, formData) => {
      if (request === undefined) {
        return { error: INVALID_REQUEST_MESSAGE, settled: null };
      }
      const decision: Decision =
        formData.get("decision") === "approve" ? "approve" : "deny";
      try {
        const outcome = readServerFnResult(
          await (decision === "approve" ? approve : deny)({
            data: { request },
          }),
          isAuthorizationOutcome,
          decision === "approve"
            ? "approveAiClientAuthorizationFn"
            : "denyAiClientAuthorizationFn",
        );
        window.location.assign(outcome.redirectTo);
        return { error: null, settled: decision };
      } catch (failure) {
        return {
          error: displayFailure(failure, "接続を完了できませんでした。"),
          settled: null,
        };
      }
    },
    { error: null, settled: null },
  );

  if (!view.ok) {
    return (
      <section aria-labelledby={`${id}-title`}>
        <AuthTitle id={`${id}-title`} lead={INVALID_REQUEST_MESSAGE}>
          接続を開始できません
        </AuthTitle>
        <div className="mt-2xl flex flex-col">
          <ButtonLink variant="secondary" to="/">
            タイムラインへ
          </ButtonLink>
        </div>
      </section>
    );
  }
  if (state.settled !== null) {
    return (
      <section aria-labelledby={`${id}-title`}>
        <AuthTitle
          id={`${id}-title`}
          lead={`${view.clientName} に戻ります。`}
        >
          {state.settled === "approve"
            ? "接続を許可しました"
            : "接続を拒否しました"}
        </AuthTitle>
        <LoadingRow label="移動中…" />
      </section>
    );
  }
  return (
    <section aria-labelledby={`${id}-title`}>
      <h1
        id={`${id}-title`}
        className="text-headline font-medium wrap-anywhere"
      >
        {view.clientName}
      </h1>
      <p className="mt-sm text-body font-medium text-muted">
        このアプリが fog へのアクセスを求めています。
      </p>
      <div className="mt-2xl flex flex-col gap-lg">
        <SectionHeading>許可する操作</SectionHeading>
        <ul className="flex flex-col gap-lg">
          {ALLOWED_OPERATIONS.map(({ name, detail }) => (
            <li key={name}>
              <Card>
                <p className="text-body font-semibold">{name}</p>
                <p className="mt-sm text-control font-medium text-muted">
                  {detail}
                </p>
              </Card>
            </li>
          ))}
        </ul>
        <p className="text-control font-medium text-muted">{DENIED_NOTE}</p>
        <form
          className="flex flex-col gap-lg"
          action={act}
          aria-busy={pending}
          aria-label="アクセス許可の決定"
        >
          {state.error === null ? null : (
            <InlineAlert>{state.error}</InlineAlert>
          )}
          <DecisionButtons />
        </form>
        <p className="text-center text-control font-medium wrap-anywhere">
          {view.email}
        </p>
      </div>
    </section>
  );
}
