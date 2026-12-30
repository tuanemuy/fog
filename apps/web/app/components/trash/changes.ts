import type {
  TrashItemView,
  TrashListView,
} from "@repo/core/application/trash/view";

export const keyOf = (item: Readonly<{ kind: string; id: string }>) =>
  `${item.kind}:${item.id}`;

/**
 * Something the server has confirmed on P-12 since the page was loaded. `at` is
 * when the answer arrived, by the browser's clock.
 */
export type TrashChange =
  | Readonly<{
      kind: "removed";
      at: number;
      /** Row key → when the deletion that was undone or made final was made. */
      trashedAt: ReadonlyMap<string, number>;
      /**
       * The ones of them that the answer says were in the trash until then. The
       * others are only known to be out of it now: found gone, or of the set
       * that left with a topic.
       */
      confirmed: ReadonlySet<string>;
    }>
  /** The answer does not say which are the `left` that could not be erased. */
  | Readonly<{ kind: "emptied"; at: number; deleted: number; left: number }>;

/** A page of the list, and when it was asked for. */
export type TrashPage = Readonly<{ list: TrashListView; loadedAt: number }>;

/** Whether a change was made that `page` was asked for too early to have. */
export const isBehind = (
  { loadedAt }: TrashPage,
  changes: readonly TrashChange[],
): boolean => changes.some(({ at }) => at > loadedAt);

/**
 * A page of the list with the changes it may not carry yet. A load that began
 * after a change has read it, so from then on the list alone says what there
 * is. An older one can still be the last to come, and what it lists may be more
 * than this screen ever showed: an emptying took all of it.
 *
 * The count is the last one the server gave, a load's or what an emptying left,
 * less what is known to have left since. An emptying that took only a part may
 * have taken anything, so after it only what an answer confirms counts.
 *
 * Limit: the count is then too high rather than too low, and the trash may be
 * offered for emptying when nothing is left in it, until a load comes. A load
 * that began before the answer to a change may have been read after it: what
 * entered the trash in between waits for the next load, and the count of a trash
 * of several pages may be short until it comes.
 */
function withChanges(
  { list, loadedAt }: TrashPage,
  changes: readonly TrashChange[],
): Pick<TrashListView, "items" | "totalCount"> {
  const whole = list.page === 1 && list.totalCount <= list.items.length;
  const counted = new Set<string>();
  let items: readonly TrashItemView[] = list.items;
  let totalCount = list.totalCount;
  let partlyEmptied = false;
  for (const change of changes) {
    if (change.at <= loadedAt) continue;
    if (change.kind === "emptied") {
      totalCount = change.left;
      if (change.left === 0) items = [];
      partlyEmptied = change.left > 0 && (partlyEmptied || change.deleted > 0);
      continue;
    }
    const listed = new Map(items.map((item) => [keyOf(item), item] as const));
    // One that was deleted again since is another entry of the trash.
    const left = [...change.trashedAt].filter(([key, trashedAt]) => {
      const item = listed.get(key);
      return item === undefined
        ? !whole
        : item.trashedAt.getTime() <= trashedAt;
    });
    for (const [key] of left) {
      if (partlyEmptied && !change.confirmed.has(key)) continue;
      if (!counted.has(key)) totalCount -= 1;
      counted.add(key);
    }
    items = items.filter((item) => !left.some(([key]) => key === keyOf(item)));
  }
  return { items, totalCount };
}

/**
 * The pages as one list, each with the changes by its own age, and the count of
 * the last one. It is never none while there are rows.
 */
export function currentTrash(
  pages: readonly [TrashPage, ...TrashPage[]],
  changes: readonly TrashChange[],
): Pick<TrashListView, "items" | "totalCount"> {
  const drawn = pages.map((page) => withChanges(page, changes));
  const items = [
    ...new Map(
      drawn
        .flatMap((page) => page.items)
        .map((item) => [keyOf(item), item] as const),
    ).values(),
  ];
  const { totalCount } = withChanges(pages.at(-1) ?? pages[0], changes);
  return { items, totalCount: Math.max(items.length > 0 ? 1 : 0, totalCount) };
}
