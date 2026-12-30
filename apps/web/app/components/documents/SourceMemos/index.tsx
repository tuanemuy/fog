"use client";

import type { SourceMemoView } from "@repo/core/application/knowledge/view";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { CARD_META_CLASS, CardButton } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToday } from "@/components/ui/Today";
import { formatPostedAt } from "@/presentation/time";

const HEADING_ID = "source-memos";

/**
 * The memos a document came from (P-08), each opening its edit. One in the
 * trash is told as such and opens nothing; without any, the section is not
 * there.
 */
export function SourceMemos({
  memos,
}: Readonly<{ memos: readonly SourceMemoView[] }>) {
  const today = useToday();
  const openMemo = useOpenMemo();
  if (memos.length === 0) return null;
  return (
    <section
      aria-labelledby={HEADING_ID}
      // Where the focus goes when the memo that held it leaves (`useOpenMemo`).
      tabIndex={-1}
      className="outline-none"
    >
      <SectionHeading id={HEADING_ID}>元になったメモ</SectionHeading>
      <ul className="mt-lg flex flex-col gap-lg">
        {memos.map((memo) =>
          memo.deleted ? (
            <li
              key={memo.memoId}
              aria-disabled="true"
              className="text-meta font-regular text-muted"
            >
              削除済みのメモ
            </li>
          ) : (
            <li key={memo.memoId}>
              <CardButton
                aria-haspopup="dialog"
                onClick={(event) => openMemo(memo.memoId, event.currentTarget)}
              >
                <time
                  dateTime={memo.postedAt.toISOString()}
                  className="block text-label font-medium"
                >
                  {formatPostedAt(memo.postedAt, today)}
                </time>
                <span className={CARD_META_CLASS}>{memo.snippet}</span>
              </CardButton>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
