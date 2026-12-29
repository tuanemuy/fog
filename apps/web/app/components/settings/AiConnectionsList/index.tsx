"use client";

import type { AiClientConnectionView } from "@repo/core/application/identity/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import {
  displayFailure,
  isOptimisticLockFailure,
} from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDateTime } from "@/presentation/time";
import { revokeAiClientConnectionFn } from "../actions";
import { isConnectionRevokedResult } from "../schema";

type RowFailure = Readonly<{ connectionId: string; message: string }>;

/**
 * The connected AI clients (S-AC-06, P-13 / P-03), owned as a list:
 * revocation removes the card optimistically, the server function runs here,
 * and a rejection puts the card back with its reason under it. Only active
 * connections are drawn; a revoked one is a fact the screens do not show.
 */
export function AiConnectionsList({
  connections,
  mcpUrl,
}: {
  connections: readonly AiClientConnectionView[];
  /**
   * What a client is told to add as its connector when there is none yet:
   * nowhere else in the app says it. `null` on the screen that only removes.
   */
  mcpUrl: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const revoke = useServerFn(revokeAiClientConnectionFn);
  const [, startTransition] = useTransition();
  const [failure, setFailure] = useState<RowFailure | null>(null);
  const [confirming, setConfirming] = useState<AiClientConnectionView | null>(
    null,
  );
  const [shown, remove] = useOptimistic<
    readonly AiClientConnectionView[],
    string
  >(
    connections.filter((c) => c.status === "active"),
    (current, connectionId) =>
      current.filter((c) => c.connectionId !== connectionId),
  );

  const run = (connectionId: string) => {
    setConfirming(null);
    setFailure(null);
    startTransition(async () => {
      remove(connectionId);
      try {
        readServerFnResult(
          await revoke({ data: { connectionId } }),
          isConnectionRevokedResult,
          "revokeAiClientConnectionFn",
        );
        toast("接続を解除しました");
        await router.invalidate();
      } catch (error) {
        // A concurrent revocation already did the work: the refetch shows it.
        if (isOptimisticLockFailure(error)) {
          await router.invalidate();
          return;
        }
        setFailure({
          connectionId,
          message: displayFailure(error, "接続を解除できませんでした。"),
        });
      }
    });
  };

  return (
    <div className="font-base">
      {shown.length > 0 ? (
        <ul aria-label="AI クライアント" className="flex flex-col gap-md">
          {shown.map((connection) => (
            <li key={connection.connectionId} className="flex flex-col gap-md">
              <Card>
                <div className="flex items-start justify-between gap-md">
                  <p className="min-w-[0] text-label font-semibold wrap-anywhere">
                    {connection.clientName}
                  </p>
                  <span className="shrink-0 text-control text-muted">
                    外部クライアント
                  </span>
                </div>
                <dl className="mt-md grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs text-control text-muted">
                  <dt>接続日時</dt>
                  <dd>{formatDateTime(connection.connectedAt, today)}</dd>
                  <dt>最終利用日時</dt>
                  <dd>
                    {connection.lastUsedAt === null
                      ? "未使用"
                      : formatDateTime(connection.lastUsedAt, today)}
                  </dd>
                </dl>
                <div className="mt-md flex flex-col">
                  <Button
                    variant="secondary"
                    onClick={() => setConfirming(connection)}
                    aria-label={`${connection.clientName} の接続を解除`}
                  >
                    接続を解除
                  </Button>
                </div>
              </Card>
              {failure?.connectionId === connection.connectionId ? (
                <InlineAlert
                  retry={{
                    label: "再試行",
                    onRetry: () => run(connection.connectionId),
                  }}
                >
                  {failure.message}
                </InlineAlert>
              ) : null}
            </li>
          ))}
        </ul>
      ) : mcpUrl === null ? (
        <p className="text-control font-medium text-muted">
          有効な接続はありません。
        </p>
      ) : (
        <EmptyState
          title="接続中のAIアプリはありません"
          description={`AIアプリの設定で fog（${mcpUrl}）を追加し、アクセスを許可してください。`}
        />
      )}
      <ConfirmDialog
        open={confirming !== null}
        title="接続を解除しますか？"
        description={`${confirming?.clientName ?? ""} から fog を操作できなくなります。`}
        confirmLabel="解除する"
        pendingLabel="解除中"
        onConfirm={() => {
          if (confirming !== null) run(confirming.connectionId);
        }}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
