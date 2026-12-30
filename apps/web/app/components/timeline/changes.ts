import type {
  MemoView,
  TimelineItemView,
} from "@repo/core/application/memo/view";

/** What the server has confirmed on the timeline since the page was loaded. */
export type TimelineChanges = Readonly<{
  /** `at` is when the answer arrived, by the browser's clock. */
  removed: readonly Readonly<{ memoId: string; at: number }>[];
  edited: ReadonlyMap<string, MemoView>;
}>;

export const NO_CHANGES: TimelineChanges = { removed: [], edited: new Map() };

/** A memo as a read had it; `readAt` is when that read was asked for. */
export type HeldMemo = Readonly<{ memo: TimelineItemView; readAt: number }>;

export const readTogether = (
  items: readonly TimelineItemView[],
  readAt: number,
): HeldMemo[] => items.map((memo) => ({ memo, readAt }));

/** `held` with a later find of the same memo in the place of the earlier one. */
export function hold(
  held: readonly HeldMemo[],
  more: readonly HeldMemo[],
): HeldMemo[] {
  const found = new Map(more.map((one) => [one.memo.id, one]));
  const isOutdone = ({ memo, readAt }: HeldMemo) => {
    const other = found.get(memo.id);
    return (
      other !== undefined &&
      other.readAt >= readAt &&
      other.memo.version >= memo.version
    );
  };
  return [...held.filter((one) => !isOutdone(one)), ...more];
}

/**
 * The memos as they stand with the changes their own read cannot have in it. A
 * list is made of reads of different ages, so the changes are laid over each
 * memo by the age of its read, before the reads are put together: one that was
 * read before its delete stays out for good, whatever is read later beside it,
 * and one read after it is there because it was restored.
 */
export function withChanges(
  held: readonly HeldMemo[],
  { removed, edited }: TimelineChanges,
): TimelineItemView[] {
  const removedAt = new Map(removed.map(({ memoId, at }) => [memoId, at]));
  return held.flatMap(({ memo, readAt }) => {
    if ((removedAt.get(memo.id) ?? Number.NEGATIVE_INFINITY) > readAt) {
      return [];
    }
    const later = edited.get(memo.id);
    return later === undefined || later.version <= memo.version
      ? [memo]
      : [{ ...later, sourceDocuments: memo.sourceDocuments }];
  });
}
