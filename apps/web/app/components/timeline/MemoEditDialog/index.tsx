"use client";

import type { ConflictView, MemoView } from "@repo/core/application/memo/view";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { writingFailure } from "@/components/auth/failure";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { isOptimisticLockFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { formatDateTime, formatPostedAt } from "@/presentation/time";
import { editMemoFn } from "../actions";
import { actorLabel } from "../actorLabel";
import { MemoEditor } from "../MemoEditor";
import { isEditMemoResult } from "../schema";

export type MemoEditDialogProps = Readonly<{
  /**
   * May be refetched while the editor is open: the body and the version the
   * editor starts from are read once, when it opens.
   */
  memo: MemoView;
  /** The saved memo, for an owner that holds a list of its own. */
  onSaved?: (memo: MemoView) => void;
  /** Told when a save starts, and again once its answer has been dealt with. */
  onSavingChange?: (saving: boolean) => void;
  onClose: () => void;
}>;

/**
 * 「メモを編集」, from the body it opens on to the save. A failure and another
 * writer's change leave what is written where it is; a save closes the editor,
 * says so and refetches the screen under it.
 */
export function MemoEditDialog({
  memo,
  onSaved,
  onSavingChange,
  onClose,
}: MemoEditDialogProps) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const [body, setBody] = useState(memo.body);
  // The OCC token the editor started from. Held apart from `memo.version`
  // so a refetch while the editor is open cannot hide another writer.
  const [startedVersion] = useState(memo.version);
  const [conflict, setConflict] = useState<ConflictView | null>(null);
  const [error, setError] = useState<ReactNode>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const save = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    onSavingChange?.(true);
    setPending(true);
    setError(null);
    try {
      const result = readServerFnResult(
        await stayingHere(
          editMemoFn({
            data: {
              memoId: memo.id,
              body,
              // 「上書き保存」 goes on top of the version the notice showed.
              expectedVersion: conflict?.currentVersion ?? startedVersion,
            },
          }),
        ),
        isEditMemoResult,
        "editMemoFn",
      );
      if (result.result === "conflict") {
        setConflict(result.conflict);
        return;
      }
      onClose();
      if (result.result === "saved") {
        onSaved?.(result.memo);
        toast("メモを保存しました");
        await router.invalidate();
      }
    } catch (failure) {
      setError(
        writingFailure(
          failure,
          "保存できませんでした。変更内容は残っています。",
        ),
      );
      // The rare OCC race past the conflict check: refetch so the list shows
      // what the other writer left.
      if (isOptimisticLockFailure(failure)) await router.invalidate();
    } finally {
      inFlight.current = false;
      onSavingChange?.(false);
      setPending(false);
    }
  };

  const latest = conflict?.latestRevision;
  return (
    <MemoEditor
      title="メモを編集"
      submitLabel={conflict === null ? "保存" : "上書き保存"}
      pendingLabel="保存中"
      meta={formatPostedAt(memo.postedAt, today)}
      body={body}
      onBodyChange={setBody}
      pending={pending}
      error={error}
      notice={
        latest === undefined ? null : (
          <p
            role="alert"
            className="text-control font-medium text-urgent wrap-anywhere"
          >
            編集中に{actorLabel(latest.actor)}がメモを更新しました（
            {formatDateTime(latest.createdAt, today)}
            ）。上書きすると、あなたの編集内容が保存されます。
          </p>
        )
      }
      onSubmit={() => void save()}
      onClose={onClose}
    />
  );
}
