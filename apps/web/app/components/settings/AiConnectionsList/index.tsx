"use client";

import type { AiClientConnectionView } from "@repo/core/application/identity/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { isOptimisticLockFailure } from "@/presentation/errorDisplay";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDateTime } from "@/presentation/time";
import { revokeAiClientConnectionFn } from "../actions";
import { isConnectionRevokedResult } from "../schema";

const REVOKED: MadeHere<ReadonlySet<string>> = { initial: new Set() };

/** A connection on its way out, or one whose revocation did not go through. */
type RowState = "revoking" | FormFailure;

/**
 * The connected AI clients of P-13 (S-AC-06). A card stays while its
 * revocation runs, saying so on its own button, and leaves once that is
 * confirmed, whether or not the reload after it goes through; a rejection draws
 * the reason under it. Only active connections are drawn: a
 * revoked one is a fact the screens do not show.
 */
export function AiConnectionsList({
  connections,
  mcpUrl,
}: Readonly<{
  connections: readonly AiClientConnectionView[];
  /** What a client is told to add as its connector: nowhere else says it. */
  mcpUrl: string;
}>) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const revoke = useServerFn(revokeAiClientConnectionFn);
  const [rows, setRows] = useState<ReadonlyMap<string, RowState>>(new Map());
  const [revoked, setRevoked] = useMadeHere(REVOKED);
  const [confirming, setConfirming] = useState<AiClientConnectionView | null>(
    null,
  );
  const list = useFocusKept<HTMLDivElement>(confirming !== null, rows);
  const active = connections.filter(
    (c) => c.status === "active" && !revoked.has(c.connectionId),
  );

  const setRow = (connectionId: string, state: RowState | null) =>
    setRows((current) => {
      const next = new Map(current);
      if (state === null) next.delete(connectionId);
      else next.set(connectionId, state);
      return next;
    });

  const run = async (connectionId: string) => {
    setConfirming(null);
    setRow(connectionId, "revoking");
    try {
      readServerFnResult(
        await revoke({ data: { connectionId } }),
        isConnectionRevokedResult,
        "revokeAiClientConnectionFn",
      );
    } catch (error) {
      // A concurrent revocation may have done the work: the reload tells.
      if (isOptimisticLockFailure(error)) {
        await router.invalidate();
        setRow(connectionId, null);
        return;
      }
      setRow(connectionId, formFailure(error, "接続を解除できませんでした。"));
      return;
    }
    setRevoked((current) => new Set(current).add(connectionId));
    setRow(connectionId, null);
    toast("接続を解除しました");
    await router.invalidate();
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(mcpUrl);
    } catch {
      toast("コピーできませんでした");
      return;
    }
    toast("URLをコピーしました");
  };

  return (
    <div ref={list} tabIndex={-1} className="font-base outline-none">
      {active.length > 0 ? (
        <ul aria-label="AI クライアント" className="flex flex-col gap-lg">
          {active.map((connection) => {
            const { connectionId, clientName } = connection;
            const state = rows.get(connectionId);
            return (
              <li key={connectionId} className="flex flex-col gap-lg">
                <Card>
                  <div className="flex items-center justify-between gap-sm">
                    <p className="min-w-[0] text-label font-medium wrap-anywhere">
                      {clientName}
                    </p>
                    <span className="shrink-0 text-control font-medium text-muted">
                      外部クライアント
                    </span>
                  </div>
                  <dl className="mt-md grid grid-cols-[auto_1fr] gap-x-md text-meta font-regular text-muted">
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
                    {state === "revoking" ? (
                      <Button
                        variant="primary"
                        disabled
                        busy
                        aria-label={`${clientName} の接続を解除中…`}
                      >
                        解除中…
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        onClick={() => setConfirming(connection)}
                        aria-label={`${clientName} の接続を解除`}
                      >
                        接続を解除
                      </Button>
                    )}
                  </div>
                </Card>
                {state === undefined || state === "revoking" ? null : (
                  <InlineAlert
                    retry={
                      state.retryable
                        ? {
                            label: "再試行",
                            onRetry: () => void run(connectionId),
                          }
                        : undefined
                    }
                  >
                    {state.message}
                  </InlineAlert>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col gap-lg">
          <p className="text-body font-medium text-muted">
            まだ接続がありません
          </p>
          <Card>
            <div className="flex items-center justify-between gap-md">
              <div className="min-w-[0]">
                <p className="text-control font-medium text-muted">
                  AIアプリに登録するURL
                </p>
                <p className="mt-xs text-body font-medium wrap-anywhere">
                  {mcpUrl}
                </p>
              </div>
              <span className="flex shrink-0">
                <Button variant="text-sm" onClick={() => void copyUrl()}>
                  コピー
                </Button>
              </span>
            </div>
          </Card>
        </div>
      )}
      <ConfirmDialog
        open={confirming !== null}
        title="接続を解除しますか？"
        description={`${confirming?.clientName ?? ""} から fog を操作できなくなります。`}
        confirmLabel="解除する"
        pendingLabel="解除中…"
        onConfirm={() => {
          if (confirming !== null) void run(confirming.connectionId);
        }}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
