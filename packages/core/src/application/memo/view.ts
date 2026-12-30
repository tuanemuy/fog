import type { ActiveMemo, MemoRevision } from "@repo/core/domain/memo/entity";
import type { MemoRevisionSummary } from "@repo/core/domain/memo/ports/memoRepository";
import { type ActorView, toActorView } from "../identity/view";

export type MemoView = Readonly<{
  id: string;
  body: string;
  postedAt: Date;
  updatedAt: Date;
  latestRevisionNumber: number;
  /** The OCC token the editor carries into `editMemo`. */
  version: number;
}>;

export type SourceDocumentView = Readonly<{
  documentId: string;
  title: string;
  isTrashed: boolean;
}>;

export type TimelineItemView = MemoView &
  Readonly<{ sourceDocuments: readonly SourceDocumentView[] }>;

export type TimelinePageView = Readonly<{
  items: readonly TimelineItemView[];
  nextCursor: string | null;
}>;

export type { ActorView };

export function toMemoView(memo: ActiveMemo): MemoView {
  return {
    id: memo.id,
    body: memo.body,
    postedAt: memo.postedAt,
    updatedAt: memo.updatedAt,
    latestRevisionNumber: memo.latestRevisionNumber,
    version: memo.version,
  };
}

/** A window around an anchor: the continuation in both directions. */
export type TimelineWindowView = Readonly<{
  items: readonly TimelineItemView[];
  /** The memo the anchor resolved to (one of `items`); the screen scrolls to it. */
  pivotId: string | null;
  olderCursor: string | null;
  newerCursor: string | null;
}>;

export type MemoTargetState = "found" | "trashed" | "notFound";

/** `showMemoInTimeline`: the window plus where the target stands. */
export type MemoWindowView = TimelineWindowView &
  Readonly<{ targetState: MemoTargetState; targetMemoId: string }>;

export type RevisionSummaryView = Readonly<{
  revisionNumber: number;
  actor: ActorView;
  createdAt: Date;
}>;

export type RevisionView = RevisionSummaryView & Readonly<{ body: string }>;

/** What the AI faces see of a memo: no OCC token, no `updatedAt`. */
export type AiMemoView = Readonly<{ id: string; body: string; postedAt: Date }>;

export type UpdateMemoByAiView = Readonly<{
  result: "saved" | "unchanged";
  memo: Readonly<{
    id: string;
    body: string;
    postedAt: Date;
    latestRevisionNumber: number;
  }>;
}>;

export type RecentMemosView = Readonly<{ items: readonly AiMemoView[] }>;

export function toAiMemoView(memo: ActiveMemo): AiMemoView {
  return { id: memo.id, body: memo.body, postedAt: memo.postedAt };
}

export type MemoRevisionsView = Readonly<{
  memoId: string;
  /** The memo as it stands; the history screen reads a trashed one as absent. */
  memo: Readonly<{ body: string; postedAt: Date; isTrashed: boolean }>;
  latestRevisionNumber: number;
  /** Ascending by `revisionNumber`; never empty for an existing memo. */
  revisions: readonly RevisionSummaryView[];
}>;

export type RevisionDiffView = Readonly<{
  base: RevisionView;
  target: RevisionView;
}>;

/** What the warning shows when somebody else edited first (`editMemo`). */
export type ConflictView = Readonly<{
  currentBody: string;
  /** Passed back as `expectedVersion` by "save anyway". */
  currentVersion: number;
  latestRevision: RevisionSummaryView;
}>;

export type EditMemoView = Readonly<{
  result: "saved" | "unchanged" | "conflict";
  memo: MemoView;
  conflict: ConflictView | null;
}>;

export type RollbackMemoView = Readonly<{
  result: "rolledBack" | "unchanged";
  memo: MemoView;
}>;

export function toRevisionSummaryView(
  summary: MemoRevisionSummary,
): RevisionSummaryView {
  return {
    revisionNumber: summary.revisionNumber,
    actor: toActorView(summary.actor),
    createdAt: summary.createdAt,
  };
}

export function toRevisionView(revision: MemoRevision): RevisionView {
  return { ...toRevisionSummaryView(revision), body: revision.body };
}
