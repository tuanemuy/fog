import type { TimelineItemView } from "@repo/core/application/memo/view";
import { describe, expect, it } from "vitest";
import {
  hold,
  readTogether,
  type TimelineChanges,
  withChanges,
} from "@/components/timeline/changes";

const AT = new Date("2026-01-01T00:00:00.000Z");
const memo = (id: string, version = 1): TimelineItemView => ({
  id,
  body: `${id}${version}`,
  postedAt: AT,
  updatedAt: AT,
  latestRevisionNumber: version,
  version,
  sourceDocuments: [],
});
const gone = (memoId: string, at: number): TimelineChanges => ({
  removed: [{ memoId, at }],
  edited: new Map(),
});
const bodies = (...args: Parameters<typeof withChanges>) =>
  withChanges(...args).map(({ body }) => body);

describe("memos of reads of different ages, with what was done since", () => {
  it("leaves a deleted one out of every read from before, and in one from after", () => {
    const before = readTogether([memo("a"), memo("b")], 1);
    const after = readTogether([memo("a")], 3);
    expect(bodies(before, gone("a", 2))).toEqual(["b1"]);
    expect(bodies([...before, ...after], gone("a", 2))).toEqual(["b1", "a1"]);
    const twice = {
      removed: [
        { memoId: "a", at: 2 },
        { memoId: "a", at: 4 },
      ],
      edited: new Map(),
    };
    expect(bodies([...before, ...after], twice)).toEqual(["b1"]);
  });

  it("shows the later version, whichever side it is on", () => {
    const edited = { removed: [], edited: new Map([["a", memo("a", 2)]]) };
    expect(bodies(readTogether([memo("a")], 1), edited)).toEqual(["a2"]);
    expect(bodies(readTogether([memo("a", 3)], 1), edited)).toEqual(["a3"]);
  });

  it("holds on to a find that is later in time or in version", () => {
    const first = readTogether([memo("a")], 1);
    expect(hold(first, readTogether([memo("a")], 2))).toEqual([
      { memo: memo("a"), readAt: 2 },
    ]);
    const after = readTogether([memo("a")], 3);
    expect(
      withChanges(hold(after, first), gone("a", 2)).map(({ id }) => id),
    ).toEqual(["a"]);
    expect(
      hold(readTogether([memo("a", 2)], 1), readTogether([memo("a")], 3)),
    ).toHaveLength(2);
  });
});
