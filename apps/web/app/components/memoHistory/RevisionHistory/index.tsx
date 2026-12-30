"use client";

import type { MemoRevisionsView } from "@repo/core/application/memo/view";
import { useServerFn } from "@tanstack/react-start";
import { RailButton, RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { Button } from "@/components/ui/Button";
import { useToday } from "@/components/ui/Today";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDate, formatDateTime } from "@/presentation/time";
import { useOpenChanged } from "@/presentation/useOpenChanged";
import { diffMemoRevisionsFn, rollbackMemoFn } from "../actions";
import { HistorySubject } from "../HistorySubject";
import { RevisionComparison } from "../RevisionComparison";
import { isRevisionDiffResult, isRollbackMemoResult } from "../schema";

export type RevisionHistoryProps = Readonly<{
  memoId: string;
  memo: MemoRevisionsView["memo"];
  /** Ascending by `revisionNumber`; never empty. */
  revisions: MemoRevisionsView["revisions"];
}>;

/** P-05: the memo as it stands now, then its history (`RevisionComparison`). */
export function RevisionHistory({
  memoId,
  memo,
  revisions,
}: RevisionHistoryProps) {
  const open = useOpenChanged();
  const today = useToday();
  const openMemo = useOpenMemo();
  const postedAt = formatDateTime(memo.postedAt, today);
  const fetchDiff = useServerFn(diffMemoRevisionsFn);
  const rollback = useServerFn(rollbackMemoFn);
  return (
    <div className="flex flex-1 flex-col gap-lg">
      <HistorySubject title={`${formatDate(memo.postedAt, today)}のメモ`}>
        <p className="text-meta text-muted whitespace-pre-wrap wrap-anywhere">
          {memo.body}
        </p>
        <span className="-my-xs flex">
          <Button
            variant="text-sm"
            aria-haspopup="dialog"
            onClick={(event) => openMemo(memoId, event.currentTarget)}
          >
            メモを開く
          </Button>
        </span>
      </HistorySubject>
      <RevisionComparison
        revisions={revisions}
        loadDiff={async (base, target) =>
          readServerFnResult(
            await fetchDiff({
              data: {
                memoId,
                baseRevisionNumber: base,
                targetRevisionNumber: target,
              },
            }),
            isRevisionDiffResult,
            "diffMemoRevisionsFn",
          )
        }
        rollback={async (revisionNumber) => {
          const { result } = readServerFnResult(
            await rollback({
              data: { memoId, targetRevisionNumber: revisionNumber },
            }),
            isRollbackMemoResult,
            "rollbackMemoFn",
          );
          if (result === "unchanged") return "unchanged";
          await open({ to: "/", search: { memo: memoId } });
          return "rolledBack";
        }}
      />
      <Rail>
        <RailCard title="元のメモ">
          <RailButton
            aria-label={`${postedAt}のメモを開く`}
            aria-haspopup="dialog"
            onClick={(event) => openMemo(memoId, event.currentTarget)}
          >
            {postedAt}
          </RailButton>
          <RailLink to="/">タイムラインへ</RailLink>
        </RailCard>
      </Rail>
    </div>
  );
}
