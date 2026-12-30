"use client";

import type { AiClientConnectionView } from "@repo/core/application/identity/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useLoadedAt } from "@/components/ui/Loaded";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDateTime } from "@/presentation/time";
import { revokeAllAiClientConnectionsFn } from "../actions";
import { CONNECTION_KIND_LABELS } from "../connectionKind";
import { isConnectionsRevokedResult } from "../schema";

const ALL_REVOKED_AT: MadeHere<number> = {
  initial: Number.NEGATIVE_INFINITY,
};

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

export const REVOKE_ALL_TITLE = "AIとの接続をすべて解除しますか？";

/** 「5/10 09:30」: the two dates of a connection share one line here. */
function shortDateTime(date: Date, today: string): string {
  return formatDateTime(date, today)
    .replace(/[年月]/g, "/")
    .replace("日", "");
}

/**
 * The AI connections of P-03 (S-AC-06): the active ones in one card, then
 * 「すべての接続を解除」, confirmed before it runs and left out while there is
 * none. The action is idempotent and an OCC conflict on one connection does
 * not stop the rest, so an answer can be a success and a partial failure at
 * once: what was revoked is a toast; what could not be stays over the list
 * with the retry. A run that revoked nothing and failed at nothing says so
 * instead of claiming a success. The list empties once nothing is left to
 * revoke, whether or not the reload after it goes through; which ones a partial
 * failure left only the reload can tell.
 */
export function AiConnectionsPanel({
  connections,
}: Readonly<{ connections: readonly AiClientConnectionView[] }>) {
  const revokeAll = useServerFn(revokeAllAiClientConnectionsFn);
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const [confirming, setConfirming] = useState(false);
  const loadedAt = useLoadedAt();
  // When the last run that left none of them ended. A list asked for before
  // that has none to show, not even one this screen never listed.
  const [allRevokedAt, setAllRevokedAt] = useMadeHere(ALL_REVOKED_AT);
  const active =
    loadedAt < allRevokedAt
      ? []
      : connections.filter((c) => c.status === "active");
  const [failure, run, pending] = useActionState<string | null, void>(
    async () => {
      try {
        const result = readServerFnResult(
          await revokeAll({}),
          isConnectionsRevokedResult,
          "revokeAllAiClientConnectionsFn",
        );
        if (result.failedCount === 0) setAllRevokedAt(() => Date.now());
        if (result.revokedCount > 0) {
          toast(revokedMessage(result.revokedCount));
        } else if (result.failedCount === 0) {
          toast(NOTHING_REVOKED_MESSAGE);
        }
        await router.invalidate();
        return result.failedCount > 0
          ? notRevokedMessage(result.failedCount)
          : null;
      } catch (error) {
        return displayFailure(error, "接続を解除できませんでした。");
      }
    },
    null,
  );
  const panel = useFocusKept<HTMLDivElement>(confirming || pending);
  const start = () => startTransition(() => run());

  return (
    <div
      ref={panel}
      tabIndex={-1}
      className="flex flex-col gap-lg font-base outline-none lg:gap-xl"
    >
      {failure === null || pending ? null : (
        <InlineAlert retry={{ label: "再試行", onRetry: start }}>
          {failure}
        </InlineAlert>
      )}
      {active.length === 0 ? (
        <p className="text-meta font-regular text-muted">
          有効な接続はありません。
        </p>
      ) : (
        <>
          <Card>
            <ul aria-label="AI クライアント" className="flex flex-col gap-md">
              {active.map((connection) => (
                <li key={connection.connectionId}>
                  <div className="flex items-center justify-between gap-sm">
                    <span className="min-w-[0] text-body font-medium wrap-anywhere">
                      {connection.clientName}
                    </span>
                    <span className="shrink-0 text-control font-medium text-muted">
                      {CONNECTION_KIND_LABELS[connection.kind]}
                    </span>
                  </div>
                  <p className="mt-md text-meta font-regular text-muted">
                    {`接続 ${shortDateTime(connection.connectedAt, today)}　·　最終利用 ${
                      connection.lastUsedAt === null
                        ? "未使用"
                        : shortDateTime(connection.lastUsedAt, today)
                    }`}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
          <Button
            variant="secondary"
            onClick={() => setConfirming(true)}
            disabled={pending}
            busy={pending}
          >
            {pending ? "解除中…" : "すべての接続を解除"}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirming}
        title={REVOKE_ALL_TITLE}
        description="外部のAIアプリとfogのbotからのアクセスを停止します。"
        confirmLabel="すべての接続を解除"
        pendingLabel="解除中…"
        onConfirm={() => {
          setConfirming(false);
          start();
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
