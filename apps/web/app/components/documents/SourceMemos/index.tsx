"use client";

import type { SourceMemoView } from "@repo/core/application/knowledge/view";
import { CARD_META_CLASS, CardLink } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToday } from "@/components/ui/Today";
import { formatDateTime } from "@/presentation/time";

const HEADING_ID = "source-memos";

/**
 * The memos a document came from (P-08), each leading to its place on the
 * timeline. One in the trash is told as such and leads nowhere; without any,
 * the section is not there.
 */
export function SourceMemos({
  memos,
}: Readonly<{ memos: readonly SourceMemoView[] }>) {
  const today = useToday();
  if (memos.length === 0) return null;
  return (
    <section aria-labelledby={HEADING_ID}>
      <SectionHeading id={HEADING_ID}>元になったメモ</SectionHeading>
      <ul className="mt-lg flex flex-col gap-lg">
        {memos.map((memo) =>
          memo.deleted ? (
            <li
              key={memo.memoId}
              aria-disabled="true"
              className="text-control font-medium text-muted"
            >
              削除済みのメモ
            </li>
          ) : (
            <li key={memo.memoId}>
              <CardLink to="/" search={{ memo: memo.memoId }}>
                <time
                  dateTime={memo.postedAt.toISOString()}
                  className="block text-label font-medium"
                >
                  {formatDateTime(memo.postedAt, today)}
                </time>
                <span className={CARD_META_CLASS}>{memo.snippet}</span>
              </CardLink>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
