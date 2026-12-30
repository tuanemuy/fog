import type {
  TrashItemView,
  TrashListView,
} from "@repo/core/application/trash/view";

export const keyOf = (item: Readonly<{ kind: string; id: string }>) =>
  `${item.kind}:${item.id}`;

/**
 * Something the server has confirmed on this visit to P-12. `at` is when the
 * answer arrived, by the browser's clock.
 */
export type TrashChange =
  | Readonly<{
      kind: "removed";
      at: number;
      /** Row key → when the deletion that was undone or made final was made. */
      trashedAt: ReadonlyMap<string, number>;
      /** The server no longer had it: something else had taken it out. */
      foundGone?: boolean;
    }>
  /** `left` could not be erased; the answer does not say which they are. */
  | Readonly<{ kind: "emptied"; at: number; left: number }>;

/**
 * A page of the list with the changes it may not carry yet. A load that began
 * after a change has read it, so from then on the list alone says what there
 * is. An older one can still be the last to come, and what it lists may be more
 * than this screen ever showed: an emptying took all of it.
 *
 * Limit: a load that began before the answer to a change may have been read
 * after it. What entered the trash in between then waits for the next load, and
 * the count of a trash of several pages may be short until it comes.
 */
export function withChanges(
  page: TrashListView,
  loadedAt: number,
  changes: readonly TrashChange[],
): Pick<TrashListView, "items" | "totalCount"> {
  const whole = page.page === 1 && page.totalCount <= page.items.length;
  const counted = new Set<string>();
  let items: readonly TrashItemView[] = page.items;
  let totalCount = page.totalCount;
  let partlyEmptied = false;
  for (const change of changes) {
    if (change.at <= loadedAt) continue;
    if (change.kind === "emptied") {
      totalCount = change.left;
      if (change.left === 0) items = [];
      partlyEmptied = change.left > 0;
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
    // The emptying may have been what took it out, and `left` is without it.
    const uncounted = partlyEmptied && change.foundGone === true;
    for (const [key] of left) {
      if (!uncounted && !counted.has(key)) totalCount -= 1;
      counted.add(key);
    }
    items = items.filter((item) => !left.some(([key]) => key === keyOf(item)));
  }
  return { items, totalCount: Math.max(0, totalCount) };
}
