"use client";

import type {
  MemoView,
  TimelineItemView,
} from "@repo/core/application/memo/view";
import { useState } from "react";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";
import { Markdown } from "@/components/ui/Markdown";
import { formatTime } from "@/presentation/time";
import { MemoEditDialog } from "../MemoEditDialog";
import { SourceDocumentLinks } from "../SourceDocumentLinks";

export type MemoEntryProps = Readonly<{
  memo: TimelineItemView;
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
export function MemoEntry({ memo, onDelete, onSaved }: MemoEntryProps) {
  const [editing, setEditing] = useState(false);
  return (
    <article
      id={`memo-${memo.id}`}
      className="flex flex-col gap-sm border-b border-line pt-xs pb-lg font-base"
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
