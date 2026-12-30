"use client";

import type {
  ActorView,
  ConflictView,
  MemoView,
  TimelineItemView,
} from "@repo/core/application/memo/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";
import { Markdown } from "@/components/ui/Markdown";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import {
  displayFailure,
  isOptimisticLockFailure,
} from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import {
  formatDateTime,
  formatPostedAt,
  formatTime,
} from "@/presentation/time";
import { editMemoFn } from "../actions";
import { MemoEditor } from "../MemoEditor";
import { SourceDocumentLinks } from "../SourceDocumentLinks";
import { isEditMemoResult } from "../schema";

/** The user reads as 「あなた」; an AI client by its name. */
export function actorLabel(actor: ActorView): string {
  return actor.kind === "user" ? "あなた" : actor.clientName;
}

export type MemoEntryProps = Readonly<{
  memo: TimelineItemView;
  /** The memo a position-specified visit asked for (P-04). */
  highlighted?: boolean;
  /** Asks the list owner to run the delete; the leaf never runs it itself. */
  onDelete: (memo: TimelineItemView) => void;
  /** The saved memo, for the owner to re-base its list onto. */
  onSaved: (memo: MemoView) => void;
}>;

/**
 * One memo on the timeline: its time and its `…` over the body and the
 * documents made from it. Editing is an in-item change, so the leaf owns it;
 * deleting changes the list's membership, so it is handed up to the owner
 * (AGENTS.md, Frontend).
 */
export function MemoEntry({
  memo,
  highlighted = false,
  onDelete,
  onSaved,
}: MemoEntryProps) {
  const [editing, setEditing] = useState(false);
  return (
    <article
      id={`memo-${memo.id}`}
      className={`flex flex-col gap-sm border-b pt-xs pb-lg font-base ${highlighted ? "border-b-(length:--border-mark) border-ink" : "border-line"}`}
      aria-current={highlighted ? "true" : undefined}
    >
      <div className="flex min-h-line-sm items-center justify-between gap-md">
        <p className="whitespace-pre text-label font-semibold tracking-latin">
          <time dateTime={memo.postedAt.toISOString()}>
            {formatTime(memo.postedAt)}
          </time>
          {memo.latestRevisionNumber > 1 ? "   ·   編集済み" : null}
        </p>
        <ActionMenu label="メモの操作" placement="bare">
          <ActionMenuItem icon="edit" onSelect={() => setEditing(true)}>
            編集
          </ActionMenuItem>
          <ActionMenuLink
            icon="history"
            to="/memos/$memoId/history"
            params={{ memoId: memo.id }}
          >
            履歴
          </ActionMenuLink>
          <ActionMenuItem
            icon="delete"
            tone="danger"
            onSelect={() => onDelete(memo)}
          >
            削除
          </ActionMenuItem>
        </ActionMenu>
      </div>
      <Markdown body={memo.body} variant="memo" />
      <SourceDocumentLinks documents={memo.sourceDocuments} />
      {editing ? (
        <MemoEditDialog
          memo={memo}
          onSaved={onSaved}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </article>
  );
}

type MemoEditDialogProps = Readonly<{
  memo: TimelineItemView;
  onSaved: (memo: MemoView) => void;
  onClose: () => void;
}>;

function MemoEditDialog({ memo, onSaved, onClose }: MemoEditDialogProps) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const edit = useServerFn(editMemoFn);
  const [body, setBody] = useState(memo.body);
  // The OCC token the editor started from. Held apart from `memo.version`
  // so a refetch while the editor is open cannot hide another writer.
  const [startedVersion] = useState(memo.version);
  const [conflict, setConflict] = useState<ConflictView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const save = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = readServerFnResult(
        await edit({
          data: {
            memoId: memo.id,
            body,
            // 「上書き保存」 goes on top of the version the notice showed.
            expectedVersion: conflict?.currentVersion ?? startedVersion,
          },
        }),
        isEditMemoResult,
        "editMemoFn",
      );
      if (result.result === "conflict") {
        setConflict(result.conflict);
        return;
      }
      onClose();
      if (result.result === "saved") {
        onSaved(result.memo);
        toast("メモを保存しました");
        await router.invalidate();
      }
    } catch (failure) {
      setError(
        displayFailure(
          failure,
          "保存できませんでした。変更内容は残っています。",
        ),
      );
      // The rare OCC race past the conflict check: refetch so the list shows
      // what the other writer left.
      if (isOptimisticLockFailure(failure)) await router.invalidate();
    } finally {
      inFlight.current = false;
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
