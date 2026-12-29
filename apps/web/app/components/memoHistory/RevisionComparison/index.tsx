"use client";

import type { ActorView } from "@repo/core/application/memo/view";
import { type Ref, useId, useRef, useState, useTransition } from "react";
import { actorLabel } from "@/components/timeline/MemoEntry";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { displayFailure } from "@/presentation/errorDisplay";
import {
  calendarDateOf,
  formatDateTime,
  formatTime,
} from "@/presentation/time";
import { DiffView, type RevisionContent } from "../DiffView";

/** One version of the history: who wrote it and when, and why for a document. */
export type RevisionEntry = Readonly<{
  revisionNumber: number;
  actor: ActorView;
  createdAt: Date;
  changeReason?: string;
}>;

/**
 * - `rolledBack` — a new version with the old content was stacked, and the
 *   screen has already left for where the result shows
 * - `unchanged` — the current content already is that one; nothing moved
 */
export type RollbackOutcome = "rolledBack" | "unchanged";

export type RevisionComparisonProps = Readonly<{
  /** Ascending by `revisionNumber`; never empty. */
  revisions: readonly RevisionEntry[];
  loadDiff: (
    base: number,
    target: number,
  ) => Promise<Readonly<{ base: RevisionContent; target: RevisionContent }>>;
  rollback: (revisionNumber: number) => Promise<RollbackOutcome>;
}>;

type Diff =
  | Readonly<{ status: "loading" }>
  | Readonly<{ status: "failed"; message: string }>
  | Readonly<{
      status: "ready";
      base: RevisionContent;
      target: RevisionContent;
    }>;

/** The picked versions, first pick first. */
type Selection = readonly RevisionEntry[];

const ROW_CLASS = "flex w-full items-center gap-md text-left";

function RevisionRow({
  revision,
  selected,
}: Readonly<{ revision: RevisionEntry; selected: boolean }>) {
  const today = useToday();
  return (
    <>
      <span
        className={`flex size-step shrink-0 items-center justify-center rounded-full text-body font-semibold ${selected ? "bg-dock text-surface" : "bg-canvas text-muted"}`}
      >
        {String(revision.revisionNumber).padStart(2, "0")}
      </span>
      <span className="flex min-w-[0] flex-1 flex-col gap-xs">
        <span className="text-body font-medium wrap-anywhere">
          {actorLabel(revision.actor)}
        </span>
        <span className="text-meta text-muted">
          {formatDateTime(revision.createdAt, today)}
        </span>
        {revision.changeReason === undefined ? null : (
          <span className="text-control font-medium text-muted wrap-anywhere">
            {revision.changeReason}
          </span>
        )}
      </span>
      <span className="flex w-(--size-item) shrink-0">
        {selected ? <Icon name="check" size="sm" /> : null}
      </span>
    </>
  );
}

/**
 * The history of a memo or a document, oldest first: pick two versions to see
 * what changed between them, in the order they were picked, and put back the
 * one picked **first**, whichever is the older. Where the content comes from
 * and where a rollback leads is the caller's. A single version has nothing to
 * compare or to go back to, so it is only shown.
 */
export function RevisionComparison({
  revisions,
  loadDiff,
  rollback,
}: RevisionComparisonProps) {
  const headingId = useId();
  const toast = useToast();
  const [selection, setSelection] = useState<Selection>([]);
  const [diff, setDiff] = useState<Diff>({ status: "loading" });
  const [confirming, setConfirming] = useState(false);
  const [rollbackError, setRollbackError] = useState<string | null>(null);
  const [rollingBack, startRollback] = useTransition();
  // The pair on the screen: a slower answer for an earlier pair is dropped.
  const wanted = useRef("");
  const restoreButton = useRef<HTMLButtonElement>(null);
  const changes = useRef<HTMLElement>(null);
  const [first, second] = selection;

  const compare = async (base: RevisionEntry, target: RevisionEntry) => {
    const pair = `${base.revisionNumber}:${target.revisionNumber}`;
    wanted.current = pair;
    setDiff({ status: "loading" });
    let next: Diff;
    try {
      const loaded = await loadDiff(base.revisionNumber, target.revisionNumber);
      next = { status: "ready", base: loaded.base, target: loaded.target };
    } catch (error) {
      next = {
        status: "failed",
        message: displayFailure(error, "変更点を読み込めませんでした。"),
      };
    }
    if (wanted.current === pair) setDiff(next);
  };

  const toggle = (revision: RevisionEntry) => {
    const picked = selection.some(
      (r) => r.revisionNumber === revision.revisionNumber,
    );
    const next = picked
      ? selection.filter((r) => r.revisionNumber !== revision.revisionNumber)
      : [...selection.slice(0, 1), revision];
    setSelection(next);
    setRollbackError(null);
    wanted.current = "";
    const [base, target] = next;
    if (base !== undefined && target !== undefined) void compare(base, target);
  };

  const restore = (revision: RevisionEntry) => {
    const time = formatTime(revision.createdAt);
    setConfirming(false);
    setRollbackError(null);
    startRollback(async () => {
      try {
        const outcome = await rollback(revision.revisionNumber);
        toast(
          outcome === "rolledBack"
            ? `${time}の内容に戻しました`
            : "現在の内容と同じなので、変更はありません。",
        );
      } catch (error) {
        setRollbackError(
          displayFailure(error, `${time}の内容に戻せませんでした。`),
        );
      }
    });
  };

  if (revisions.length === 1) {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-lg">
        <SectionHeading id={headingId}>作成時の内容</SectionHeading>
        <ol
          aria-labelledby={headingId}
          className="rounded-lg bg-surface p-xl font-base"
        >
          {revisions.map((revision) => (
            <li key={revision.revisionNumber} className={ROW_CLASS}>
              <RevisionRow revision={revision} selected={false} />
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-lg">
      <section aria-labelledby={headingId} className="flex flex-col gap-lg">
        <SectionHeading id={headingId}>変更履歴</SectionHeading>
        <Guidance first={first} complete={second !== undefined} />
        <ol
          aria-labelledby={headingId}
          className="flex flex-col gap-lg rounded-lg bg-surface p-xl font-base"
        >
          {revisions.map((revision) => {
            const selected = selection.some(
              (r) => r.revisionNumber === revision.revisionNumber,
            );
            return (
              <li key={revision.revisionNumber}>
                <button
                  type="button"
                  aria-pressed={selected}
                  disabled={rollingBack}
                  onClick={() => toggle(revision)}
                  className={`${ROW_CLASS} cursor-pointer rounded-sm transition-colors not-disabled:hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default`}
                >
                  <RevisionRow revision={revision} selected={selected} />
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      {first === undefined || second === undefined ? null : (
        <>
          <Changes
            ref={changes}
            first={first}
            second={second}
            diff={diff}
            onRetry={() => {
              // 「再試行」 goes away with the failure it stands on.
              changes.current?.focus({ preventScroll: true });
              void compare(first, second);
            }}
          />
          {diff.status === "ready" ? (
            <div
              className={`flex flex-col gap-lg lg:mt-auto ${rollbackError === null ? "lg:pb-toast-end" : "lg:-mb-lg"}`}
            >
              <Button
                ref={restoreButton}
                variant="primary"
                busy={rollingBack}
                // Not `disabled`, which would drop the focus of whoever
                // pressed it.
                aria-disabled={rollingBack}
                onClick={() => {
                  if (!rollingBack) setConfirming(true);
                }}
              >
                {rollingBack
                  ? "復元中…"
                  : `${formatTime(first.createdAt)}の内容に戻す`}
              </Button>
              {rollbackError === null ? null : (
                <InlineAlert
                  retry={{
                    label: "再試行",
                    onRetry: () => {
                      restoreButton.current?.focus({ preventScroll: true });
                      restore(first);
                    },
                  }}
                >
                  {rollbackError}
                </InlineAlert>
              )}
            </div>
          ) : null}
          <RollbackConfirm
            open={confirming}
            revision={first}
            onConfirm={() => restore(first)}
            onCancel={() => setConfirming(false)}
          />
        </>
      )}
    </div>
  );
}

function Guidance({
  first,
  complete,
}: Readonly<{ first: RevisionEntry | undefined; complete: boolean }>) {
  if (complete) return null;
  return (
    <p role="status" className="font-base text-meta text-muted">
      {first === undefined
        ? "履歴を2件選ぶと、変更点を確認できます。"
        : `${formatTime(first.createdAt)}の内容と比べる履歴をもう1件選んでください。`}
    </p>
  );
}

function Changes({
  ref,
  first,
  second,
  diff,
  onRetry,
}: Readonly<{
  ref: Ref<HTMLElement>;
  first: RevisionEntry;
  second: RevisionEntry;
  diff: Diff;
  onRetry: () => void;
}>) {
  const headingId = useId();
  const today = useToday();
  const sameDay =
    calendarDateOf(first.createdAt) === calendarDateOf(second.createdAt);
  const label = (at: Date) =>
    sameDay ? formatTime(at) : formatDateTime(at, today);
  return (
    <section
      ref={ref}
      aria-labelledby={headingId}
      tabIndex={-1}
      className="flex flex-col gap-lg outline-none"
    >
      <SectionHeading id={headingId}>
        {`変更点　${label(first.createdAt)} → ${label(second.createdAt)}`}
      </SectionHeading>
      {diff.status === "ready" ? (
        <DiffView base={diff.base} target={diff.target} />
      ) : diff.status === "failed" ? (
        <InlineAlert retry={{ label: "再試行", onRetry }}>
          {diff.message}
        </InlineAlert>
      ) : (
        <LoadingRow label="変更点を読み込んでいます…" />
      )}
    </section>
  );
}

function RollbackConfirm({
  open,
  revision,
  onConfirm,
  onCancel,
}: Readonly<{
  open: boolean;
  revision: RevisionEntry;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const today = useToday();
  return (
    <ConfirmDialog
      open={open}
      title={`${formatDateTime(revision.createdAt, today)}の内容に戻しますか？`}
      description="現在の内容も履歴に残ります。"
      confirmLabel="この内容に戻す"
      pendingLabel="復元中…"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
