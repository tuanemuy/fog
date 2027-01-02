"use client";

import { snippetOf } from "@repo/core/lib/text";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { writingFailure } from "@/components/auth/failure";
import { loadTimelinePageFn } from "@/components/timeline/actions";
import { isTimelinePageResult } from "@/components/timeline/schema";
import { Button } from "@/components/ui/Button";
import { opensDialogOn } from "@/components/ui/Dialog/autofocus";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SearchField } from "@/components/ui/SearchField";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { SkeletonCards } from "@/components/ui/SkeletonCards";
import { useToday } from "@/components/ui/Today";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { formatDateTime } from "@/presentation/time";

/** A memo chosen as a source, as the form keeps it until the save. */
export type PickedMemo = Readonly<{
  memoId: string;
  snippet: string;
  postedAt: Date;
}>;

/** How many candidates one search shows. */
export const PICKER_PAGE_LIMIT = 20;

type Search =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "failed"; message: ReactNode }>
  | Readonly<{ kind: "found"; memos: readonly PickedMemo[] }>;

/**
 * P-09's 「メモを選ぶ」: the latest memos at once, a keyword's on Enter — a
 * read of the timeline, so only memos outside the trash come back. What is
 * chosen is kept across searches and joins the form with the confirmation;
 * memos the form already has are marked and cannot be chosen twice.
 */
export function SourceMemoPicker({
  picked,
  onAdd,
  onClose,
}: Readonly<{
  picked: readonly PickedMemo[];
  onAdd: (memos: readonly PickedMemo[]) => void;
  onClose: () => void;
}>) {
  const today = useToday();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Search>({ kind: "loading" });
  const [chosen, setChosen] = useState<readonly PickedMemo[]>([]);
  const input = useRef<HTMLInputElement | null>(null);
  // Only the latest search may answer: a slow one must not replace what a
  // later one found.
  const latest = useRef(0);

  const run = useCallback(async (keyword: string) => {
    latest.current += 1;
    const current = latest.current;
    const answer = (next: Search) => {
      if (latest.current === current) setSearch(next);
    };
    setSearch({ kind: "loading" });
    try {
      const page = readServerFnResult(
        // The document is being written under the sheet.
        await stayingHere(
          loadTimelinePageFn({
            data: {
              cursor: null,
              direction: "older",
              limit: PICKER_PAGE_LIMIT,
              keyword: keyword === "" ? null : keyword,
            },
          }),
        ),
        isTimelinePageResult,
        "loadTimelinePageFn",
      );
      answer({
        kind: "found",
        memos: page.items.map((memo) => ({
          memoId: memo.id,
          snippet: snippetOf(memo.body),
          postedAt: memo.postedAt,
        })),
      });
    } catch (failure) {
      answer({
        kind: "failed",
        message: writingFailure(failure, "メモを読み込めませんでした。"),
      });
    }
  }, []);
  useEffect(() => {
    void run("");
  }, [run]);

  const area = useFocusKept<HTMLDivElement>(search.kind === "loading");

  const has = (memos: readonly PickedMemo[], memoId: string) =>
    memos.some((memo) => memo.memoId === memoId);
  const toggle = (memo: PickedMemo) =>
    setChosen((current) =>
      has(current, memo.memoId)
        ? current.filter(({ memoId }) => memoId !== memo.memoId)
        : [...current, memo],
    );

  const found = search.kind === "found" ? search.memos : [];
  return (
    <SheetDialog title="メモを選ぶ" onClose={onClose}>
      <div
        ref={area}
        tabIndex={-1}
        className="flex flex-col gap-md font-base outline-none"
      >
        <SearchField
          ref={(node) => {
            input.current = node;
            opensDialogOn(node);
          }}
          label="メモを検索"
          placeholder="言葉で検索"
          value={query}
          onChange={setQuery}
          onClear={() => {
            setQuery("");
            input.current?.focus();
            void run("");
          }}
          onSubmit={() => void run(query.trim())}
        />
        {search.kind === "loading" ? <SkeletonCards count={1} /> : null}
        {search.kind === "failed" ? (
          <InlineAlert
            retry={{ label: "再試行", onRetry: () => void run(query.trim()) }}
          >
            {search.message}
          </InlineAlert>
        ) : null}
        {search.kind === "found" && found.length === 0 ? (
          <EmptyState
            title="見つかりません"
            description="別の言葉で検索してください。"
          />
        ) : null}
        {found.length === 0 ? null : (
          <ul aria-label="候補のメモ" className="flex flex-col gap-md">
            {found.map((memo) => {
              const added = has(picked, memo.memoId);
              const on = added || has(chosen, memo.memoId);
              return (
                <li key={memo.memoId}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={added}
                    onClick={() => toggle(memo)}
                    className="block w-full cursor-pointer rounded-lg bg-surface p-xl text-left transition-colors not-disabled:hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default"
                  >
                    <span className="flex items-center gap-md text-label font-medium">
                      <span>
                        {on ? <span aria-hidden="true">{"✓　"}</span> : null}
                        <time dateTime={memo.postedAt.toISOString()}>
                          {formatDateTime(memo.postedAt, today)}
                        </time>
                      </span>
                      {added ? (
                        <span className="text-control text-muted">
                          追加済み
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-md block text-body font-medium text-muted wrap-anywhere">
                      {memo.snippet}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {found.length === 0 && chosen.length === 0 ? null : (
          <div className="sticky -bottom-xl -mb-xl flex flex-col bg-sheet pb-xl">
            <Button
              variant="primary"
              disabled={chosen.length === 0}
              onClick={() => onAdd(chosen)}
            >
              {chosen.length === 0 ? "追加" : `${chosen.length}件を追加`}
            </Button>
          </div>
        )}
      </div>
    </SheetDialog>
  );
}
