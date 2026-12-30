"use client";

import type {
  ActorView,
  ConflictView,
  MemoView,
  TimelineItemView,
} from "@repo/core/application/memo/view";
import { isBotClientName } from "@repo/core/domain/identity/valueObject";
import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type MouseEvent, useRef, useState } from "react";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuLink,
} from "@/components/ui/ActionMenu";
import { Icon } from "@/components/ui/Icon";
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

/** Who the notice of a conflicting edit names: the bot is 「bot」 whatever model it ran. */
export function conflictActorLabel(actor: ActorView): string {
  return actor.kind === "aiClient" && isBotClientName(actor.clientName)
    ? "bot"
    : actorLabel(actor);
}

export type MemoEntryProps = Readonly<{
  memo: TimelineItemView;
  /** The memo a position-specified visit asked for (P-04). */
  highlighted?: boolean;
  /** Leads on to the bot from the memo that was just written. */
  justPosted?: boolean;
  /** Asks the list owner to run the delete; the leaf never runs it itself. */
  onDelete: (memo: TimelineItemView) => void;
  /** The saved memo, for the owner to re-base its list onto. */
  onSaved: (memo: MemoView) => void;
}>;

/**
 * One memo on the timeline: its time and its `…` over the body and the
 * documents made from it. A press on the body opens the edit, as 「編集」 does.
 * Editing is an in-item change, so the leaf owns it;
 * deleting changes the list's membership, so it is handed up to the owner
 * (AGENTS.md, Frontend).
 */
export function MemoEntry({
  memo,
  highlighted = false,
  justPosted = false,
  onDelete,
  onSaved,
}: MemoEntryProps) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-2xs">
      <article
        id={`memo-${memo.id}`}
        className={`flex flex-col gap-sm border-b pt-xs pb-lg font-base ${highlighted ? "border-b-(length:--border-mark) border-ink" : "border-line"}`}
        aria-current={highlighted ? "true" : undefined}
      >
        <div className="flex min-h-line-sm items-center justify-between gap-md">
          <p className="text-meta font-regular text-muted">
            <time dateTime={memo.postedAt.toISOString()}>
              {formatTime(memo.postedAt)}
            </time>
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
            <ActionMenuLink
              icon="chat"
              to="/bot/new"
              search={{ memo: memo.id }}
            >
              この投稿について相談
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
        <MemoBody body={memo.body} onEdit={() => setEditing(true)} />
        <SourceDocumentLinks documents={memo.sourceDocuments} />
        {editing ? (
          <MemoEditDialog
            memo={memo}
            onSaved={onSaved}
            onClose={() => setEditing(false)}
          />
        ) : null}
      </article>
      {justPosted ? (
        <Link
          to="/bot/new"
          search={{ memo: memo.id }}
          className="inline-flex min-h-action items-center gap-sm self-start rounded-md font-base text-control font-medium text-ink transition-colors hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Icon name="chat" size="lg" />
          このメモをbotと整理する
          <span className="flex text-muted">
            <Icon name="chevron-right" size="lg" />
          </span>
        </Link>
      ) : null}
    </div>
  );
}

type MemoBodyProps = Readonly<{ body: string; onEdit: () => void }>;

// A press's click comes with its release, or a few hundred milliseconds after
// it where the browser waits for a double tap.
const CLICK_AFTER_RELEASE_MS = 500;

/**
 * Whether any of the text inside `element` is selected. A selection that only
 * reaches its edge does not count: a triple click on the line before it ends
 * at its first character.
 */
function hasSelectionIn(element: Element): boolean {
  const selection = window.getSelection();
  if (selection === null || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0).cloneRange();
  if (element.contains(range.commonAncestorContainer)) return true;
  const inside = document.createRange();
  inside.selectNodeContents(element);
  if (range.compareBoundaryPoints(Range.START_TO_START, inside) < 0) {
    range.setStart(inside.startContainer, inside.startOffset);
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, inside) > 0) {
    range.setEnd(inside.endContainer, inside.endOffset);
  }
  // The line breaks between the elements of a list are text too.
  return range.toString().trim() !== "";
}

/**
 * The body, which opens the edit where it is pressed. A press that belongs to
 * something else does not: one on a link, one that selects text or lets a
 * selection go, one with a modifier key, the rest of a double click that began
 * over it. The first press of a double click opens it, so a word is selected by
 * a drag or a long press.
 */
function MemoBody({ body, onEdit }: MemoBodyProps) {
  // The browser drops the selection between the press and its click, so the
  // press is what remembers it. Not every press has a click (a drag, a long
  // press), and a screen reader's click has no press: the two are matched by
  // time, so that what a press leaves behind is not taken for a later click's.
  const pressedSelection = useRef(false);
  const selectionReleasedAt = useRef<number | null>(null);
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const letsSelectionGo =
      selectionReleasedAt.current !== null &&
      event.timeStamp - selectionReleasedAt.current < CLICK_AFTER_RELEASE_MS;
    if (letsSelectionGo || hasSelectionIn(event.currentTarget)) return;
    // The rest of a double click whose first closed a menu or a dialog over
    // the body.
    if (event.detail > 1) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (event.target instanceof Element && event.target.closest("a")) return;
    onEdit();
  };
  return (
    // As a button it would hide the links and headings inside it from a screen
    // reader. The keyboard's way to the edit is 「編集」 in the memo's menu.
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    // biome-ignore lint/a11y/noStaticElementInteractions: see above
    <div
      data-pressable=""
      className="cursor-pointer"
      onPointerDown={(event) => {
        pressedSelection.current = hasSelectionIn(event.currentTarget);
      }}
      onPointerUp={(event) => {
        selectionReleasedAt.current = pressedSelection.current
          ? event.timeStamp
          : null;
      }}
      onClick={onClick}
    >
      <Markdown body={body} variant="memo" />
    </div>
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

  // The press that opens the editor may be the first of a double click, whose
  // second lands on whatever the editor draws there: キャンセル, or 保存.
  const opening = useRef(true);
  const dropRestOfOpeningPress = (event: MouseEvent<HTMLElement>) => {
    if (event.detail <= 1) opening.current = false;
    if (!opening.current) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const latest = conflict?.latestRevision;
  return (
    <div
      className="contents"
      onMouseDownCapture={dropRestOfOpeningPress}
      onClickCapture={dropRestOfOpeningPress}
    >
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
              編集中に{conflictActorLabel(latest.actor)}がメモを更新しました（
              {formatDateTime(latest.createdAt, today)}
              ）。上書きすると、あなたの編集内容が保存されます。
            </p>
          )
        }
        onSubmit={() => void save()}
        onClose={onClose}
      />
    </div>
  );
}
