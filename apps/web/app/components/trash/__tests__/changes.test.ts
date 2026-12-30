import type {
  TrashItemView,
  TrashListView,
} from "@repo/core/application/trash/view";
import { describe, expect, it } from "vitest";
import {
  currentTrash,
  keyOf,
  type TrashChange,
} from "@/components/trash/changes";

const DELETED = new Date("2026-06-18T00:00:00.000Z");
const memo = (id: string): TrashItemView => ({
  kind: "memo",
  id,
  excerpt: id,
  trashedAt: DELETED,
  expiresAt: DELETED,
});
const page = (ids: string[], totalCount = ids.length) => ({
  items: ids.map(memo),
  totalCount,
  retentionDays: 30,
  page: 1,
  limit: 2,
});
const erased = (at: number, id: string): TrashChange => ({
  kind: "removed",
  at,
  trashedAt: new Map([[keyOf(memo(id)), DELETED.getTime()]]),
  confirmed: new Set([keyOf(memo(id))]),
});
const foundGone = (at: number, id: string): TrashChange => ({
  ...(erased(at, id) as Extract<TrashChange, { kind: "removed" }>),
  confirmed: new Set(),
});
const emptied = (at: number, deleted: number, left: number): TrashChange => ({
  kind: "emptied",
  at,
  deleted,
  left,
});
const after = (
  list: TrashListView,
  loadedAt: number,
  changes: readonly TrashChange[],
) => {
  const { items, totalCount } = currentTrash([{ list, loadedAt }], changes);
  return [items.map(({ id }) => id), totalCount];
};

describe("a page of the trash with what was done since", () => {
  // Two erased at once: the load after the first began before the answer to the
  // second, but was read after it.
  it("does not count one out that a list of the whole trash is already without", () => {
    expect(after(page(["m1"]), 1, [erased(2, "m2")])).toEqual([["m1"], 1]);
    expect(after(page(["m1", "m3"], 4), 1, [erased(2, "m2")])).toEqual([
      ["m1", "m3"],
      3,
    ]);
  });

  it("does not count out what a partial emptying may have taken", () => {
    const all = page(["m1", "m2", "m3"]);
    const partly = emptied(2, 1, 2);
    expect(after(all, 1, [partly, foundGone(3, "m2")])).toEqual([
      ["m1", "m3"],
      2,
    ]);
    // One that was still there is one of those that were left.
    expect(after(all, 1, [partly, erased(3, "m2")])).toEqual([["m1", "m3"], 1]);
    expect(after(all, 1, [foundGone(3, "m2")])).toEqual([["m1", "m3"], 2]);
  });

  it("counts out one found gone after an emptying that took nothing", () => {
    const all = page(["m1", "m2"]);
    expect(after(all, 1, [emptied(2, 0, 2), foundGone(3, "m2")])).toEqual([
      ["m1"],
      1,
    ]);
    // An earlier one may still have.
    expect(
      after(page(["m2"]), 1, [
        emptied(2, 1, 1),
        emptied(3, 0, 1),
        foundGone(4, "m2"),
      ]),
    ).toEqual([[], 1]);
  });

  it("is never none while there are rows, nor more for them", () => {
    const all = page(["m1", "m2", "m3"]);
    const taken = [emptied(2, 2, 1), erased(3, "m2")];
    expect(after(all, 1, taken)).toEqual([["m1", "m3"], 1]);
    // What an emptying left may be more than what is listed.
    expect(after(page(["m1"]), 1, [emptied(2, 1, 3)])).toEqual([["m1"], 3]);
  });

  it("counts one out once, however often it was found to be gone", () => {
    expect(
      after(page(["m1", "m2"], 4), 1, [erased(2, "m2"), erased(3, "m2")]),
    ).toEqual([["m1"], 3]);
  });
});
