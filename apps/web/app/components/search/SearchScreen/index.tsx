"use client";

import { CatchBoundary, useNavigate, useRouter } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  type RefObject,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { BackButton } from "@/components/layout/PageHeader";
import { HeaderTakeover } from "@/components/layout/ShellSlots";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { ResultCard } from "@/components/ui/ResultCard";
import { SearchField } from "@/components/ui/SearchField";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ResultsSkeleton } from "../ResultsSkeleton";
import {
  compactSearch,
  type SearchPageSearch,
  type SearchTopic,
} from "../search";
import { TopicFilterSheet } from "../TopicFilterSheet";

type OfferTopics = (topics: readonly SearchTopic[]) => void;

const OfferTopicsContext = createContext<OfferTopics | null>(null);

const ResultsPlaceContext =
  createContext<RefObject<HTMLDivElement | null> | null>(null);

/**
 * Hands the topics that came with the results to the filter above them, which
 * stays on the screen — with the names it already knows — from one search to
 * the next.
 */
export function useOfferedTopics(topics: readonly SearchTopic[]): void {
  const offer = useContext(OfferTopicsContext);
  useEffect(() => offer?.(topics), [offer, topics]);
}

export type SearchScreenProps = Readonly<{
  search: SearchPageSearch;
  /** Where the results stand: `SearchLoad`, or `SearchWaiting` before it. */
  children: ReactNode;
}>;

/**
 * P-11: the keyword field in the header's place, the filter under it, and the
 * results. A search is a navigation — the URL carries `q` / `topic` — while
 * the field and the filter stay as they are; only the results wait, fail and
 * change. A blank keyword never searches (S-SE-01).
 */
export function SearchScreen({ search, children }: SearchScreenProps) {
  const navigate = useNavigate();
  const [topics, setTopics] = useState<readonly SearchTopic[]>([]);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [choosing, setChoosing] = useState(false);
  const results = useRef<HTMLDivElement>(null);
  // Stable, because the results call it from an effect.
  const offerTopics = useCallback<OfferTopics>((offered) => {
    setTopics(offered);
    // A topic deleted meanwhile leaves the offer, not the chip it is chosen on.
    setNames(
      (known) =>
        new Map([...known, ...offered.map((t) => [t.id, t.name] as const)]),
    );
  }, []);

  const router = useRouter();
  /**
   * Asks the server also for a search made before: something may have been
   * written since, here or on another device. The browser's back is what
   * returns to the results as they were.
   */
  const goto = (next: SearchPageSearch) => {
    const isAskedFor = ({ q, topic }: SearchPageSearch) =>
      q === next.q && topic === next.topic;
    if (isAskedFor(router.latestLocation.search)) {
      void router.invalidate({
        filter: ({ routeId }) => routeId === "/_app/search/",
      });
      return;
    }
    router.clearCache({
      filter: ({ routeId, search }) =>
        routeId === "/_app/search/" && isAskedFor(search),
    });
    void navigate({ to: "/search", search: compactSearch(next) });
  };

  return (
    <div className="flex flex-col gap-md font-base lg:-mt-sm">
      <HeaderTakeover>
        <span className="flex lg:hidden">
          <BackButton to="/" />
        </span>
        <KeywordField
          keyword={search.q ?? ""}
          onSearch={(q) => goto({ q, topic: search.topic })}
          onClear={() => {
            if (search.q !== undefined) goto({ topic: search.topic });
          }}
        />
        <IconButton
          icon="settings"
          label="トピックで絞り込む"
          placement="round"
          aria-haspopup="dialog"
          onClick={() => setChoosing(true)}
        />
      </HeaderTakeover>
      <FilterChips
        search={search}
        topics={topics}
        chosenName={
          search.topic === undefined ? undefined : names.get(search.topic)
        }
        onChoose={() => setChoosing(true)}
      />
      <OfferTopicsContext.Provider value={offerTopics}>
        <ResultsPlaceContext.Provider value={results}>
          <div ref={results} tabIndex={-1} className="outline-none">
            {children}
          </div>
        </ResultsPlaceContext.Provider>
      </OfferTopicsContext.Provider>
      {choosing ? (
        <TopicFilterSheet
          topics={topics}
          topicId={search.topic}
          onClose={() => setChoosing(false)}
          onApply={(topic) => {
            setChoosing(false);
            goto({ q: search.q, topic });
          }}
        />
      ) : null}
    </div>
  );
}

export type SearchLoadProps = Readonly<{
  keyword: string | undefined;
  /** Tells one load from the next, so that every load starts from its skeleton. */
  loadId: string;
  /** The same search is being made again: these results may come back. */
  reloading?: boolean;
  onFail?: () => void;
  /** What the load streams in: `SearchFeed`. */
  children: ReactNode;
}>;

/**
 * One load of the results: waiting, failed, or there. While the same search is
 * made again they are only hidden, and are shown again if it fails.
 */
export function SearchLoad({
  keyword,
  loadId,
  reloading = false,
  onFail,
  children,
}: SearchLoadProps) {
  const place = useContext(ResultsPlaceContext);
  // What asked for this load may have left with the results it stood in.
  const drawn = useRef(loadId);
  useEffect(() => {
    if (drawn.current === loadId) return;
    drawn.current = loadId;
    if (document.activeElement === document.body) {
      place?.current?.focus({ preventScroll: true });
    }
  }, [loadId, place]);
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (reloading && results.current?.contains(document.activeElement)) {
      place?.current?.focus({ preventScroll: true });
    }
  }, [reloading, place]);
  return (
    <>
      {reloading ? <SearchWaiting keyword={keyword} /> : null}
      <div ref={results} hidden={reloading}>
        <CatchBoundary
          key={loadId}
          getResetKey={() => loadId}
          errorComponent={SearchFailed}
          onCatch={() => onFail?.()}
        >
          <Suspense fallback={<SearchWaiting keyword={keyword} />}>
            {children}
          </Suspense>
        </CatchBoundary>
      </div>
    </>
  );
}

function KeywordField({
  keyword,
  onSearch,
  onClear,
}: Readonly<{
  /** The keyword the results are of; `""` before the first search. */
  keyword: string;
  onSearch: (keyword: string) => void;
  onClear: () => void;
}>) {
  const [value, setValue] = useState(keyword);
  const [searched, setSearched] = useState(keyword);
  const field = useRef<HTMLInputElement>(null);
  if (searched !== keyword) {
    setSearched(keyword);
    setValue(keyword);
  }
  return (
    <SearchField
      ref={field}
      label="メモとドキュメントを検索"
      placeholder="キーワードで検索"
      value={value}
      onChange={setValue}
      onClear={() => {
        // The × leaves with the keyword, and would take the focus with it.
        field.current?.focus();
        setValue("");
        onClear();
      }}
      onSubmit={() => {
        const next = value.trim();
        if (next !== "") onSearch(next);
      }}
    />
  );
}

function FilterChips({
  search: { q, topic },
  topics,
  chosenName,
  onChoose,
}: Readonly<{
  search: SearchPageSearch;
  topics: readonly SearchTopic[];
  chosenName: string | undefined;
  onChoose: () => void;
}>) {
  const everything = useRef<HTMLAnchorElement>(null);
  const suggested = topics.find((t) => !t.archived);
  return (
    <ul aria-label="絞り込み" className="flex flex-wrap items-center gap-sm">
      <li className="flex">
        <ButtonLink
          ref={everything}
          variant={topic === undefined ? "chip-current" : "chip"}
          to="/search"
          search={compactSearch({ q })}
          activeOptions={{ exact: true }}
        >
          すべて
        </ButtonLink>
      </li>
      {/* Keyed by topic, or the focus on one would pass to the next in its place. */}
      {topic !== undefined ? (
        <li key={topic} className="grid max-w-full grid-cols-1">
          <ButtonLink
            variant="chip-current"
            to="/search"
            search={compactSearch({ q })}
            activeOptions={{ exact: true }}
            aria-label={`${chosenName ?? "選んだトピック"} の絞り込みを解除`}
            // The chip leaves with the filter; すべて is what then applies.
            onClick={() => everything.current?.focus()}
          >
            <span className="truncate">{chosenName ?? "選んだトピック"}</span>
            <span aria-hidden="true">×</span>
          </ButtonLink>
        </li>
      ) : suggested !== undefined ? (
        <li key={suggested.id} className="grid max-w-full grid-cols-1">
          <ButtonLink
            variant="chip"
            to="/search"
            search={compactSearch({ q, topic: suggested.id })}
            activeOptions={{ exact: true }}
          >
            <span className="truncate">{suggested.name}</span>
          </ButtonLink>
        </li>
      ) : null}
      <li className="flex">
        <Button variant="chip" aria-haspopup="dialog" onClick={onChoose}>
          ＋ トピック
        </Button>
      </li>
    </ul>
  );
}

/** What can be searched, while there is nothing to search for yet. */
export function SearchGuide() {
  return (
    <EmptyState
      title="言葉から探す"
      description="メモとドキュメントをまとめて検索します。完了済みのトピックも含まれます。"
    />
  );
}

/** The heading the results stand under, where it also is while they load. */
export function ResultsSection({
  keyword,
  children,
}: Readonly<{ keyword: string; children: ReactNode }>) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-md pt-md font-base"
    >
      <SectionHeading id={headingId}>
        {`「${keyword}」の検索結果`}
      </SectionHeading>
      {children}
    </section>
  );
}

/** The results' place until there are any. */
export function SearchWaiting({
  keyword,
}: Readonly<{ keyword: string | undefined }>) {
  if (keyword === undefined) return <SearchGuide />;
  return (
    <ResultsSection keyword={keyword}>
      <ResultsSkeleton />
    </ResultsSection>
  );
}

/** The search itself failed; the field and the filter above keep what was asked. */
function SearchFailed() {
  const router = useRouter();
  return (
    <div role="alert" data-load-failed="">
      <ResultCard
        title="検索できませんでした"
        description="通信環境を確認してください。"
        action={
          <Button variant="primary-lg" onClick={() => void router.invalidate()}>
            再試行
          </Button>
        }
      />
    </div>
  );
}
