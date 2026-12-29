"use client";

import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useTransition } from "react";
import { useFocusKept } from "@/components/auth/useFocusKept";
import { HeaderActions } from "@/components/layout/ShellSlots";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { trashDocumentFn } from "../actions";
import { isTrashDocumentResult } from "../schema";

/**
 * P-08's menu in the header, and the delete it asks for: confirmed, it leaves
 * the screen for the topic with a toast. A refused delete stays here, at the
 * head of the page, with a retry of what was already confirmed.
 */
export function DocumentActions({
  documentId,
  title,
  topicId,
}: Readonly<{ documentId: string; title: string; topicId: string }>) {
  const router = useRouter();
  const toast = useToast();
  const trash = useServerFn(trashDocumentFn);
  const [confirming, setConfirming] = useState(false);
  const [deleting, startDelete] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const notice = useFocusKept<HTMLDivElement>(deleting, error);

  const runDelete = () => {
    setError(null);
    startDelete(async () => {
      let trashed = false;
      try {
        readServerFnResult(
          await trash({ data: { documentId } }),
          isTrashDocumentResult,
          "trashDocumentFn",
        );
        trashed = true;
        toast("ドキュメントを削除しました");
        // Everything the router holds was read before this delete, the topic
        // screen ahead included. Dropping the cache is what makes that screen
        // load fresh, and it is the only reconciliation that leaves this
        // screen's own loader alone: `router.invalidate()` ends in `load()`,
        // which re-runs the loaders of the matches still mounted whenever
        // they are stale (`staleTime: 0` under `pnpm dev`) — this one would
        // answer not found and draw it over the page before the navigation
        // lands.
        router.clearCache();
        await router.navigate({ to: "/topics/$topicId", params: { topicId } });
        // The page just left is in the cache now, holding the document that
        // is no longer there.
        router.clearCache();
      } catch (failure) {
        // Either way the dialog has had its answer; leaving it open would let
        // a second confirm send an id that is already in the trash.
        setConfirming(false);
        // Past the server's confirmation a failure is the navigation's:
        // reporting it here would offer a retry of a finished delete.
        if (trashed) return;
        setError(displayFailure(failure, "削除できませんでした。"));
      }
    });
  };

  return (
    <>
      <HeaderActions>
        <ActionMenu label="ドキュメントの操作" placement="round">
          <ActionMenuLink
            icon="edit"
            to="/documents/$documentId/edit"
            params={{ documentId }}
          >
            編集
          </ActionMenuLink>
          <ActionMenuLink
            icon="history"
            to="/documents/$documentId/history"
            params={{ documentId }}
          >
            履歴
          </ActionMenuLink>
          <ActionMenuItem
            icon="delete"
            tone="danger"
            onSelect={() => setConfirming(true)}
          >
            削除
          </ActionMenuItem>
        </ActionMenu>
      </HeaderActions>
      <div ref={notice} tabIndex={-1} className="outline-none">
        {error === null ? null : (
          <div className="-mt-sm pb-2xl">
            <InlineAlert retry={{ label: "再試行", onRetry: runDelete }}>
              {error}
            </InlineAlert>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        title={`「${title}」をゴミ箱に移動しますか？`}
        description="元になったメモは残ります。"
        confirmLabel="ゴミ箱に移動"
        pendingLabel="移動中"
        pending={deleting}
        onConfirm={runDelete}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
