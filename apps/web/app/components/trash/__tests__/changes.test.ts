import type { TrashItemView } from "@repo/core/application/trash/view";
import { describe, expect, it } from "vitest";
import {
  keyOf,
  type TrashChange,
  withChanges,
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
});
const after = (...args: Parameters<typeof withChanges>) => {
  const { items, totalCount } = withChanges(...args);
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

  it("does not count out what a partial emptying had already taken", () => {
    const emptied: TrashChange = { kind: "emptied", at: 2, left: 1 };
    const all = page(["m1", "m2", "m3"]);
    const gone = { ...erased(3, "m2"), foundGone: true };
    expect(after(all, 1, [emptied, gone])).toEqual([["m1", "m3"], 1]);
    // One that was still there is the one that was left.
    expect(after(all, 1, [emptied, erased(3, "m2")])).toEqual([
      ["m1", "m3"],
      0,
    ]);
    expect(after(all, 1, [gone])).toEqual([["m1", "m3"], 2]);
  });

  it("counts one out once, however often it was found to be gone", () => {
    expect(
      after(page(["m1", "m2"], 4), 1, [erased(2, "m2"), erased(3, "m2")]),
    ).toEqual([["m1"], 3]);
  });
});
