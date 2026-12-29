"use client";

import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { revokeAllAiClientConnectionsFn } from "../actions";
import { isConnectionsRevokedResult } from "../schema";

/** What stays under the list after a run: nothing, or the part that failed. */
type Outcome = Readonly<{ failure: string | null }>;

export function revokedMessage(revokedCount: number): string {
  return `${revokedCount}件の接続を解除しました`;
}

export function notRevokedMessage(failedCount: number): string {
  return `${failedCount}件の接続を解除できませんでした。`;
}

/**
 * The run that found nothing to revoke — every connection was already gone
 * (revoked in another tab, expired). Nothing failed, so there is no item to
 * hang a message on, and the screen is already what it should be: a one-off
 * notice, which is a toast.
 */
export const NOTHING_REVOKED_MESSAGE = "解除する接続はありませんでした";

/**
 * P-03's 「すべての接続を解除」 (S-AC-06), under the connection list and
 * confirmed before it runs. The action is idempotent and an OCC conflict on
 * one connection does not stop the rest, so an answer can be a success and a
 * partial failure at once: what was revoked is a toast; what could not be
 * stays on the screen with the retry. A run that revoked nothing and failed at
 * nothing says so instead of claiming a success.
 */
export function AiConnectionsPanel() {
  const revokeAll = useServerFn(revokeAllAiClientConnectionsFn);
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [outcome, run, pending] = useActionState<Outcome, void>(
    async () => {
      try {
        const result = readServerFnResult(
          await revokeAll({}),
          isConnectionsRevokedResult,
          "revokeAllAiClientConnectionsFn",
        );
        await router.invalidate();
        if (result.revokedCount > 0) {
          toast(revokedMessage(result.revokedCount));
        } else if (result.failedCount === 0) {
          toast(NOTHING_REVOKED_MESSAGE);
        }
        return {
          failure:
            result.failedCount > 0
              ? notRevokedMessage(result.failedCount)
              : null,
        };
      } catch (error) {
        return { failure: displayFailure(error, "接続を解除できませんでした。") };
      }
    },
    { failure: null },
  );

  const start = () => startTransition(() => run());

  return (
    <div className="flex flex-col gap-md">
      {outcome.failure !== null && !pending ? (
        <InlineAlert retry={{ label: "再試行", onRetry: start }}>
          {outcome.failure}
        </InlineAlert>
      ) : null}
      <Button
        variant="secondary"
        onClick={() => setConfirming(true)}
        disabled={pending}
        busy={pending}
      >
        {pending ? "解除中…" : "すべての接続を解除"}
      </Button>
      <ConfirmDialog
        open={confirming}
        title="AIとの接続をすべて解除しますか？"
        description="外部のAIアプリからのアクセスを停止します。"
        confirmLabel="すべて解除"
        pendingLabel="解除中"
        onConfirm={() => {
          setConfirming(false);
          start();
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
