"use client";

import type { RelatedMemoView } from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToday } from "@/components/ui/Today";
import { formatDateTime } from "@/presentation/time";

/** The hash that leads to the section, from the rail of any screen of the topic. */
export const RELATED_MEMOS_ID = "related-memos";

const HEADING_ID = `${RELATED_MEMOS_ID}-heading`;

/**
 * The memos the topic's documents came from (P-07), each opening its
 * edit. One in the trash keeps its line and opens nothing.
 */
export function RelatedMemos({
  memos,
}: Readonly<{ memos: readonly RelatedMemoView[] }>) {
  const today = useToday();
  const router = useRouter();
  const openMemo = useOpenMemo();
  const section = useRef<HTMLElement>(null);
  // The section streams in after the navigation that asked for it, too late
  // for the browser or the router to scroll to the hash.
  useEffect(() => {
    if (router.latestLocation.hash === RELATED_MEMOS_ID) {
      section.current?.scrollIntoView?.({ block: "start" });
    }
  }, [router]);
  if (memos.length === 0) return null;
  return (
    <section
      ref={section}
      id={RELATED_MEMOS_ID}
      aria-labelledby={HEADING_ID}
      // Where the focus goes when the memo that held it leaves (`useOpenMemo`).
      tabIndex={-1}
      className="pt-xs outline-none"
    >
      <SectionHeading id={HEADING_ID}>関連メモ</SectionHeading>
      <ul className="mt-lg flex flex-col gap-lg font-base">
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
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(event) => openMemo(memo.memoId, event.currentTarget)}
                className="block w-full cursor-pointer text-left border-b border-line pt-xs pb-lg text-ink transition-colors hover:text-muted focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
              >
                <time
                  dateTime={memo.postedAt.toISOString()}
                  className="flex min-h-line-sm items-center text-label font-semibold tracking-latin"
                >
                  {formatDateTime(memo.postedAt, today)}
                </time>
                <span className="mt-sm block text-body font-medium wrap-anywhere">
                  {memo.snippet}
                </span>
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
