"use client";

import type {
  SearchOutputView,
  SearchResultItemView,
} from "@repo/core/application/search/view";
import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, useTransition } from "react";
import { useOpenMemo } from "@/components/timeline/MemoOpener";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadMore } from "@/components/ui/LoadMore";
import { ResultCard } from "@/components/ui/ResultCard";
import { useToday } from "@/components/ui/Today";
import { toDisplayError } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { formatDateTime } from "@/presentation/time";
import { searchMoreFn } from "../actions";
import { ResultsSection, SearchGuide, useOfferedTopics } from "../SearchScreen";
import { isSearchOutput } from "../schema";
import {
  compactSearch,
  type SearchPageSearch,
  type SearchTopic,
} from "../search";
import { topicLabel } from "../TopicFilterSheet";

export type SearchOutcome =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "results"; keyword: string; page: SearchOutputView }>
  | Readonly<{ kind: "topicMissing" }>;

export type SearchResultsProps = Readonly<{
  /** Every topic there is, completed ones included. */
  topics: readonly SearchTopic[];
  search: SearchPageSearch;
  outcome: SearchOutcome;
}>;

/** What a search came to: the rows, or why there are none. */
export function SearchResults({ topics, search, outcome }: SearchResultsProps) {
  useOfferedTopics(topics);
  switch (outcome.kind) {
    case "idle":
      return <SearchGuide />;
    case "topicMissing":
      return (
        <div role="status">
          <ResultCard
            title="選んだトピックが見つかりません"
            description="絞り込みを解除して検索してください。"
            action={
              <ButtonLink
                variant="primary-lg"
                to="/search"
                search={compactSearch({ q: search.q })}
              >
                絞り込みを解除して再検索
              </ButtonLink>
            }
          />
        </div>
      );
    case "results":
      return outcome.page.count === 0 ? (
        <NothingFound
          keyword={outcome.keyword}
          scoped={search.topic !== undefined}
        />
      ) : (
        <Results
          keyword={outcome.keyword}
          topicId={search.topic}
          firstPage={outcome.page}
          completed={new Set(topics.filter((t) => t.archived).map((t) => t.id))}
        />
      );
  }
}

function NothingFound({
  keyword,
  scoped,
}: Readonly<{ keyword: string; scoped: boolean }>) {
  return (
    <div role="status" className="flex flex-col gap-sm px-sm py-2xl font-base">
      <p className="text-section font-medium wrap-anywhere">
        {`「${keyword}」は見つかりませんでした`}
      </p>
      <p className="text-body font-medium text-muted">
        {scoped
          ? "別の言葉を試すか、「すべて」を選んで検索範囲を広げてください。"
          : "別のキーワードで検索してみてください。"}
      </p>
    </div>
  );
}

type MoreFailure = "failed" | "expired";

function Results({
  keyword,
  topicId,
  firstPage,
  completed,
}: Readonly<{
  keyword: string;
  topicId: string | undefined;
  firstPage: SearchOutputView;
  /** The topics marked 完了済み. */
  completed: ReadonlySet<string>;
}>) {
  const router = useRouter();
  const more = useServerFn(searchMoreFn);
  const [items, setItems] = useState(firstPage.items);
  const [nextCursor, setNextCursor] = useState(firstPage.nextCursor);
  const [failure, setFailure] = useState<MoreFailure | null>(null);
  const [loading, startLoading] = useTransition();
  const list = useRef<HTMLOListElement>(null);

  // The failure is cleared outside the transition so that the retry gives way
  // to the spinner at once.
  const loadMore = (cursor: string) => {
    setFailure(null);
    startLoading(async () => {
      try {
        const page = readServerFnResult(
          await more({
            data: {
              q: keyword,
              ...(topicId === undefined ? {} : { topic: topicId }),
              cursor,
            },
          }),
          isSearchOutput,
          "searchMoreFn",
        );
        setItems((current) => [...current, ...page.items]);
        setNextCursor(page.nextCursor);
      } catch (error) {
        const serialized = toDisplayError(error);
        setFailure(
          serialized.kind === "business" && serialized.code === "INVALID_CURSOR"
            ? "expired"
            : "failed",
        );
      }
    });
  };

  return (
    <ResultsSection keyword={keyword}>
      <ol ref={list} className="flex flex-col gap-md">
        {items.map((item) => (
          <li
            key={`${item.type}:${item.id}`}
            className="border-b border-line pt-xs pb-lg"
          >
            <ResultRow
              item={item}
              completed={
                item.type === "document" && completed.has(item.topicId)
              }
            />
          </li>
        ))}
      </ol>
      <LoadMore
        list={list}
        status={
          loading
            ? "loading"
            : nextCursor === null
              ? "done"
              : failure === null
                ? "idle"
                : "failed"
        }
        onLoad={() => {
          if (nextCursor !== null) loadMore(nextCursor);
        }}
        instead={
          failure === "expired" ? (
            <InlineAlert
              retry={{
                label: "もう一度検索",
                onRetry: () => void router.invalidate(),
              }}
            >
              続きを表示するには、もう一度検索してください。
            </InlineAlert>
          ) : undefined
        }
      />
    </ResultsSection>
  );
}

const ROW_CLASS =
  "flex flex-col gap-sm rounded-sm text-ink transition-colors hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function RowHead({
  kind,
  timestamp,
}: Readonly<{ kind: string; timestamp: Date }>) {
  const today = useToday();
  return (
    <span className="flex items-baseline justify-between gap-sm text-control font-medium">
      <span>{kind}</span>
      <time dateTime={timestamp.toISOString()} className="text-muted">
        {formatDateTime(timestamp, today)}
      </time>
    </span>
  );
}

function ResultRow({
  item,
  completed,
}: Readonly<{ item: SearchResultItemView; completed: boolean }>) {
  const openMemo = useOpenMemo();
  if (item.type === "memo") {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        className={`w-full cursor-pointer text-left ${ROW_CLASS}`}
        onClick={(event) => openMemo(item.id, event.currentTarget)}
      >
        <RowHead kind="メモ" timestamp={item.timestamp} />
        <span className="text-body font-medium wrap-anywhere">
          {item.snippet}
        </span>
      </button>
    );
  }
  return (
    <Link
      to="/documents/$documentId"
      params={{ documentId: item.id }}
      className={ROW_CLASS}
    >
      <RowHead kind="ドキュメント" timestamp={item.timestamp} />
      <span className="text-label font-medium wrap-anywhere">{item.title}</span>
      {item.bodySnippet === "" ? null : (
        <span className="text-body font-medium wrap-anywhere">
          {item.bodySnippet}
        </span>
      )}
      <span className="text-meta text-muted wrap-anywhere">
        {topicLabel(item.topicName, completed)}
      </span>
    </Link>
  );
}
