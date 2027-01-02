"use client";

import type {
  MemoTargetState,
  MemoView,
  TimelineItemView,
  TimelineWindowView,
} from "@repo/core/application/memo/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Fragment,
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useScreenScrollContainer } from "@/components/layout/ShellSlots";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useLoadedAt } from "@/components/ui/Loaded";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure, toDisplayError } from "@/presentation/errorDisplay";
import { type MadeHere, useMadeHere } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import {
  calendarDateOf,
  formatCalendarDate,
  formatDayHeading,
  shiftDate,
} from "@/presentation/time";
import { loadTimelinePageFn, softDeleteMemoFn } from "../actions";
import {
  type HeldMemo,
  hold,
  NO_CHANGES,
  readTogether,
  type TimelineChanges,
  withChanges,
} from "../changes";
import { DraftCard } from "../DraftCard";
import { useMemoComposer } from "../MemoComposer";
import { MemoEntry } from "../MemoEntry";
import { MISSING_MEMO_TOAST } from "../missingMemo";
import { PageEdge } from "../PageEdge";
import {
  isSoftDeleteMemoResult,
  isTimelinePageResult,
  TIMELINE_PAGE_LIMIT,
} from "../schema";
import { type TimelineSearch, timelineModeOf } from "../search";
import { useRepeatedJumps } from "../TimelineJump";

export type TimelineTarget = Readonly<{
  memoId: string;
  state: MemoTargetState;
}>;

/** What the loader seeds the board with: a window plus, for `?memo=`, where the target stands. */
export type TimelineBoardInitial = TimelineWindowView &
  Readonly<{ target: TimelineTarget | null }>;

type Direction = "older" | "newer";

/** What was deleted and edited on the timeline, at any of its addresses. */
const MADE: MadeHere<TimelineChanges> = { initial: NO_CHANGES };

/** The rhythm of the column: the same between headings, memos and notices. */
const STACK_CLASS = "flex flex-col gap-md lg:gap-xl";

/** Newest first, ties broken by id — the order the repository promises. */
function byTimeline(a: TimelineItemView, b: TimelineItemView): number {
  return (
    b.postedAt.getTime() - a.postedAt.getTime() || b.id.localeCompare(a.id)
  );
}

/**
 * Both lists as one. For a memo in both the higher `version` wins — `version`
 * only ever grows, so that is the re-base rule for both a refetched window and
 * an edit that landed before the refetch — and `first` wins a tie.
 */
export function mergeTimeline(
  first: readonly TimelineItemView[],
  second: readonly TimelineItemView[],
): TimelineItemView[] {
  const byId = new Map<string, TimelineItemView>();
  for (const memo of [...second, ...first]) {
    const known = byId.get(memo.id);
    if (known === undefined || known.version <= memo.version) {
      byId.set(memo.id, memo);
    }
  }
  return [...byId.values()].sort(byTimeline);
}

/**
 * Whether `window` answers for the place `memo` has on the timeline: from its
 * first memo to its last, and on past an end that has no cursor.
 */
export function windowCovers(
  { items, newerCursor, olderCursor }: TimelineWindowView,
  memo: TimelineItemView,
): boolean {
  const newest = items.at(0);
  const oldest = items.at(-1);
  return (
    (newerCursor === null ||
      (newest !== undefined && byTimeline(newest, memo) <= 0)) &&
    (olderCursor === null ||
      (oldest !== undefined && byTimeline(memo, oldest) <= 0))
  );
}

/**
 * What `window` leaves of the memos held beside it. A memo it covers and does
 * not carry is gone from the timeline: deleted elsewhere. About the memos beyond
 * it, it says nothing.
 */
export function pruneToWindow(
  window: TimelineWindowView,
  held: readonly TimelineItemView[],
): TimelineItemView[] {
  const carried = new Set(window.items.map((memo) => memo.id));
  return held.filter(
    (memo) => carried.has(memo.id) || !windowCovers(window, memo),
  );
}

function pruneHeld(
  window: TimelineWindowView,
  held: readonly HeldMemo[],
): HeldMemo[] {
  const kept = new Set(
    pruneToWindow(
      window,
      held.map(({ memo }) => memo),
    ),
  );
  return held.filter(({ memo }) => kept.has(memo));
}

/** Display-only grouping by calendar date (`spec/pages/index.md`, P-04). */
export function groupByDay(
  memos: readonly TimelineItemView[],
): ReadonlyArray<readonly [string, readonly TimelineItemView[]]> {
  const groups = new Map<string, TimelineItemView[]>();
  for (const memo of memos) {
    const day = calendarDateOf(memo.postedAt);
    groups.set(day, [...(groups.get(day) ?? []), memo]);
  }
  return [...groups.entries()];
}

/** Two items of the heading's row, which its gap sets apart. */
function DayHeading({ day, today }: Readonly<{ day: string; today: string }>) {
  const { near, label } = formatDayHeading(day, today);
  return (
    <>
      {near === null ? null : <span className="shrink-0">{near}</span>}
      <span>{label}</span>
    </>
  );
}

/** Which day stands in for the one that has no memo. */
function nearestDayLabel(asked: string, shown: string): string {
  if (shown === shiftDate(asked, -1)) return "前日";
  return shown === shiftDate(asked, 1) ? "翌日" : "最も近い日";
}

/**
 * The list owner: the client island seeded by the loader that runs the
 * membership-changing delete with an optimistic removal, pulls pages in from
 * both sentinels, and shows the position the URL asks for. A new memo comes
 * in with the refetched window: the shell's editor posts it
 * (`MemoComposerProvider`).
 */
export function TimelineBoard({
  initial,
  search,
}: {
  initial: TimelineBoardInitial;
  search: TimelineSearch;
}) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const composer = useMemoComposer();
  const fetchPage = useServerFn(loadTimelinePageFn);
  const softDelete = useServerFn(softDeleteMemoFn);
  const mode = timelineModeOf(search);

  const [loaded, setLoaded] = useState<HeldMemo[]>([]);
  const loadedAt = useLoadedAt();
  const [made, setMade] = useMadeHere(MADE);
  const [cursors, setCursors] = useState<{
    older: string | null | undefined;
    newer: string | null | undefined;
  }>({ older: undefined, newer: undefined });
  // A failure belongs to the end it happened at. The two ends are both
  // reachable at once (a `?memo=` / `?date=` window has a cursor on each
  // side), and the failed end's sentinel is replaced by its retry — the only
  // way back to it — so one end's failure must not stop the other's watch.
  const [olderFailed, setOlderFailed] = useState(false);
  const [newerFailed, setNewerFailed] = useState(false);
  const [loadingOlder, startOlder] = useTransition();
  const [loadingNewer, startNewer] = useTransition();
  const busy = useRef<Record<Direction, boolean>>({
    older: false,
    newer: false,
  });
  const olderSentinel = useRef<HTMLDivElement>(null);
  const newerSentinel = useRef<HTMLDivElement>(null);
  const screen = useScreenScrollContainer();
  const [deleteTarget, setDeleteTarget] = useState<TimelineItemView | null>(
    null,
  );
  const [deleteFailure, setDeleteFailure] = useState<Readonly<{
    memoId: string;
    message: string;
  }> | null>(null);
  const [deleting, startDelete] = useTransition();
  // Focus returns to the memo's `…` when the confirmation closes, but a memo
  // that went away took it along, as a retry takes its own button: the list
  // takes the focus then.
  const list = useFocusKept<HTMLElement>(deleteTarget !== null, deleting);

  const olderCursor =
    cursors.older === undefined ? initial.olderCursor : cursors.older;
  const newerCursor =
    cursors.newer === undefined ? initial.newerCursor : cursors.newer;

  // A refetched window starts at the newest memo again, so a new memo pushes
  // its last one out — to before the first page already scrolled in, which
  // would leave a hole. Once a page is in or on its way, the window it replaces
  // joins them. What that window had dropped goes for good, or it would be back
  // with a window that ends short of it.
  const [last, setLast] = useState({ window: initial, readAt: loadedAt });
  if (last.window !== initial) {
    setLast({ window: initial, readAt: loadedAt });
    const paged =
      cursors.older !== undefined ||
      cursors.newer !== undefined ||
      loadingOlder ||
      loadingNewer;
    setLoaded((current) => {
      const held = pruneHeld(last.window, current);
      return paged
        ? hold(held, readTogether(last.window.items, last.readAt))
        : held;
    });
  }

  const base = mergeTimeline(
    withChanges(readTogether(initial.items, loadedAt), made),
    withChanges(pruneHeld(initial, loaded), made),
  );
  const [shown, removeShown] = useOptimistic(base, (current, id: string) =>
    current.filter((memo) => memo.id !== id),
  );

  const loadMore = useCallback(
    (direction: Direction) => {
      const cursor = direction === "older" ? olderCursor : newerCursor;
      if (!cursor || busy.current[direction]) return;
      busy.current[direction] = true;
      const setFailed = direction === "older" ? setOlderFailed : setNewerFailed;
      setFailed(false);
      const start = direction === "older" ? startOlder : startNewer;
      start(async () => {
        const readAt = Date.now();
        try {
          const result = readServerFnResult(
            await fetchPage({
              data: {
                cursor,
                direction,
                limit: TIMELINE_PAGE_LIMIT,
                keyword: null,
              },
            }),
            isTimelinePageResult,
            "loadTimelinePageFn",
          );
          setLoaded((current) =>
            hold(current, readTogether(result.items, readAt)),
          );
          setCursors((current) => ({
            ...current,
            [direction]: result.nextCursor,
          }));
        } catch {
          // The sentence is fixed, as for a failed route load: the error's
          // own words do not reach the page.
          setFailed(true);
        } finally {
          busy.current[direction] = false;
        }
      });
    },
    [olderCursor, newerCursor, fetchPage],
  );

  useEffect(() => {
    const watched: [Element, Direction][] = [];
    if (olderCursor && !loadingOlder && !olderFailed && olderSentinel.current) {
      watched.push([olderSentinel.current, "older"]);
    }
    if (newerCursor && !loadingNewer && !newerFailed && newerSentinel.current) {
      watched.push([newerSentinel.current, "newer"]);
    }
    if (watched.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const hit = watched.find(([element]) => element === entry.target);
          if (hit) loadMore(hit[1]);
        }
      },
      // The shell's frame is what scrolls, so the margin that starts the next
      // page before the sentinel shows has to extend its scrollport — on the
      // viewport it would be clipped away.
      { root: screen.current, rootMargin: "200px" },
    );
    for (const [element] of watched) observer.observe(element);
    return () => observer.disconnect();
  }, [
    olderCursor,
    newerCursor,
    olderFailed,
    newerFailed,
    loadingOlder,
    loadingNewer,
    loadMore,
    screen,
  ]);

  // A position-specified visit: bring the target into view once it is drawn.
  const target = initial.target;
  useEffect(() => {
    if (target?.state !== "found") return;
    const element = document.getElementById(`memo-${target.memoId}`);
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "center" });
    }
  }, [target]);

  // …and when the memo is not there, say so once and show the plain list
  // (P-04). Keyed on the state, not the object, so a refetch of the same URL
  // does not say it again.
  const missingTarget =
    mode.kind === "memo" && target !== null && target.state !== "found"
      ? target.state
      : null;
  useEffect(() => {
    if (missingTarget !== null) toast(MISSING_MEMO_TOAST[missingTarget]);
  }, [missingTarget, toast]);

  // A date jump: start the viewport at the memo the day resolved to. When
  // that memo heads its day group the group scrolls, so the day heading is
  // what the reader sees first; otherwise the memo row itself does.
  const pivotId = mode.kind === "date" ? initial.pivotId : null;
  const scrollToPivot = useCallback(
    (atHead: () => void) => {
      if (pivotId === null) return;
      const element = document.getElementById(`memo-${pivotId}`);
      if (!element || typeof element.scrollIntoView !== "function") return;
      if (list.current?.querySelector("article") === element) {
        atHead();
        return;
      }
      const group = element.closest("[data-day-group]");
      const headsGroup = group?.querySelector("article") === element;
      (headsGroup && group ? group : element).scrollIntoView({
        block: "start",
      });
    },
    [pivotId, list],
  );
  // A list that has just been drawn is at its head already.
  useEffect(() => scrollToPivot(() => {}), [scrollToPivot]);
  const repeatedJumps = useRepeatedJumps();
  const answered = useRef(repeatedJumps);
  useEffect(() => {
    if (answered.current === repeatedJumps) return;
    answered.current = repeatedJumps;
    scrollToPivot(() => screen.current?.scrollTo?.({ top: 0 }));
  }, [repeatedJumps, scrollToPivot, screen]);

  // A jump to a day without memos lands on the nearest one; the heading it
  // lands under says which day was asked for.
  const pivot =
    pivotId === null ? undefined : shown.find((memo) => memo.id === pivotId);
  const pivotDay = pivot && calendarDateOf(pivot.postedAt);
  const missingDayNote =
    mode.kind === "date" &&
    pivotDay !== undefined &&
    !initial.items.some((memo) => calendarDateOf(memo.postedAt) === mode.date)
      ? `${formatCalendarDate(mode.date, today)}にメモがないため、${nearestDayLabel(mode.date, pivotDay)}の投稿を表示中です。`
      : null;

  const runDelete = (memo: TimelineItemView) => {
    setDeleteFailure(null);
    startDelete(async () => {
      removeShown(memo.id);
      let said = "メモをゴミ箱に移動しました";
      try {
        readServerFnResult(
          await softDelete({ data: { memoId: memo.id } }),
          isSoftDeleteMemoResult,
          "softDeleteMemoFn",
        );
      } catch (error) {
        if (toDisplayError(error).kind !== "notFound") {
          setDeleteTarget(null);
          setDeleteFailure({
            memoId: memo.id,
            message: displayFailure(error, "削除できませんでした。"),
          });
          return;
        }
        // Another tab or an AI client was first: nothing is left to retry.
        said = "メモはすでに削除されています";
      }
      // Keep it out of the list across the optimistic revert, and out of
      // everything that was read before.
      const removal = { memoId: memo.id, at: Date.now() };
      setMade((known) => ({ ...known, removed: [...known.removed, removal] }));
      setDeleteTarget(null);
      toast(said);
      await router.invalidate();
    });
  };

  const onSaved = (memo: MemoView) =>
    setMade((known) => ({
      ...known,
      edited: new Map(known.edited).set(memo.id, memo),
    }));

  return (
    <section
      ref={list}
      aria-label="メモ一覧"
      tabIndex={-1}
      className={`${STACK_CLASS} outline-none`}
      aria-busy={loadingOlder || loadingNewer || deleting}
    >
      {mode.kind === "list" ? <DraftCard /> : null}
      {newerCursor && (
        <PageEdge
          sentinelRef={newerSentinel}
          loading={loadingNewer}
          failed={newerFailed}
          onRetry={() => loadMore("newer")}
        />
      )}
      {shown.length === 0 ? (
        <EmptyState
          title="メモはまだありません"
          description="書いたメモは、日付ごとにここへ並びます。"
          action={
            <Button variant="quiet" onClick={composer.open}>
              メモを書く
            </Button>
          }
        />
      ) : (
        groupByDay(shown).map(([day, entries], index) => (
          <section
            key={day}
            className={`${STACK_CLASS} ${index === 0 ? "" : "pt-sm"}`}
            data-day-group=""
          >
            <SectionHeading {...(day === today ? { mark: "new" } : {})}>
              <DayHeading day={day} today={today} />
            </SectionHeading>
            {missingDayNote !== null && day === pivotDay ? (
              <p className="text-meta font-regular text-muted">
                {missingDayNote}
              </p>
            ) : null}
            {entries.map((memo) => (
              <Fragment key={memo.id}>
                <MemoEntry
                  memo={memo}
                  onDelete={setDeleteTarget}
                  onSaved={onSaved}
                />
                {deleteFailure?.memoId === memo.id && (
                  <InlineAlert
                    retry={{
                      label: "再試行",
                      onRetry: () => runDelete(memo),
                    }}
                  >
                    {deleteFailure.message}
                  </InlineAlert>
                )}
              </Fragment>
            ))}
          </section>
        ))
      )}
      {olderCursor && (
        <PageEdge
          sentinelRef={olderSentinel}
          loading={loadingOlder}
          failed={olderFailed}
          onRetry={() => loadMore("older")}
        />
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="このメモをゴミ箱に移動しますか？"
        description="ゴミ箱にある間は、履歴ごと復元できます。"
        confirmLabel="ゴミ箱に移動"
        pendingLabel="移動中"
        pending={deleting}
        onConfirm={() => {
          if (deleteTarget) runDelete(deleteTarget);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
