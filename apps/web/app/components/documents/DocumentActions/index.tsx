"use client";

import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useTransition } from "react";
import { useLeaveTrashed } from "@/components/knowledge/useLeaveTrashed";
import { HeaderActions } from "@/components/layout/ShellSlots";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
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
  const leave = useLeaveTrashed();
  const [confirming, setConfirming] = useState(false);
  const [deleting, startDelete] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const notice = useFocusKept<HTMLDivElement>(deleting, error);

  const runDelete = () => {
    setError(null);
    startDelete(async () => {
      try {
        readServerFnResult(
          await trash({ data: { documentId } }),
          isTrashDocumentResult,
          "trashDocumentFn",
        );
      } catch (failure) {
        setConfirming(false);
        setError(displayFailure(failure, "削除できませんでした。"));
        return;
      }
      toast("ドキュメントを削除しました");
      leave(
        () => setConfirming(false),
        () => router.navigate({ to: "/topics/$topicId", params: { topicId } }),
      );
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
