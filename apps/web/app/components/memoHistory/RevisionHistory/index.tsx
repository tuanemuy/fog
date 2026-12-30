"use client";

import type { MemoRevisionsView } from "@repo/core/application/memo/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { useToday } from "@/components/ui/Today";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDate, formatDateTime } from "@/presentation/time";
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
  const router = useRouter();
  const today = useToday();
  const fetchDiff = useServerFn(diffMemoRevisionsFn);
  const rollback = useServerFn(rollbackMemoFn);
  return (
    <div className="flex flex-1 flex-col gap-lg">
      <HistorySubject title={`${formatDate(memo.postedAt, today)}のメモ`}>
        <p className="text-meta text-muted whitespace-pre-wrap wrap-anywhere">
          {memo.body}
        </p>
        <span className="-my-xs flex">
          <ButtonLink variant="text-sm" to="/" search={{ memo: memoId }}>
            タイムラインで見る
          </ButtonLink>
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
          // The timeline's cached window still holds the body from before.
          await router.invalidate();
          await router.navigate({ to: "/", search: { memo: memoId } });
          return "rolledBack";
        }}
      />
      <Rail>
        <RailCard title="元のメモ">
          <RailLink to="/" search={{ memo: memoId }}>
            {formatDateTime(memo.postedAt, today)}
          </RailLink>
          <RailLink to="/">タイムラインへ</RailLink>
        </RailCard>
      </Rail>
    </div>
  );
}
