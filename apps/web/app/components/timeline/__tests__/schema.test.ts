import type { MemoWindowView } from "@repo/core/application/memo/view";
import { describe, expect, it } from "vitest";
import {
  isMemoToEdit,
  memoToEditSchema,
  toMemoToEdit,
} from "@/components/timeline/schema";

const ID = "01950000-0000-7000-8000-000000000001";
const OTHER = "01950000-0000-7000-8000-000000000002";

const memo = (id: string) => ({
  id,
  body: `body of ${id}`,
  postedAt: new Date("2026-06-18T01:24:00Z"),
  updatedAt: new Date("2026-06-18T01:24:00Z"),
  latestRevisionNumber: 1,
  version: 1,
});

const windowOf = (
  over: Pick<MemoWindowView, "targetState"> & Partial<MemoWindowView>,
): MemoWindowView => ({
  items: [],
  pivotId: null,
  newerCursor: null,
  olderCursor: null,
  targetMemoId: ID,
  ...over,
});

describe("memoToEditSchema", () => {
  it("asks for one non-empty id of a bounded length", () => {
    expect(memoToEditSchema.safeParse({ memoId: ID }).success).toBe(true);
    for (const memoId of [undefined, "", "x".repeat(201)]) {
      expect(memoToEditSchema.safeParse({ memoId }).success).toBe(false);
    }
  });
});

describe("toMemoToEdit", () => {
  it("takes the memo that was asked for out of the window", () => {
    const items = [
      { ...memo(OTHER), sourceDocuments: [] },
      { ...memo(ID), sourceDocuments: [] },
    ];
    expect(
      toMemoToEdit(windowOf({ targetState: "found", items })),
    ).toMatchObject({ state: "found", memo: memo(ID) });
  });

  it.each(["trashed", "notFound"] as const)(
    "tells a %s memo by its state alone",
    (targetState) => {
      expect(
        toMemoToEdit(
          windowOf({
            targetState,
            items: [{ ...memo(OTHER), sourceDocuments: [] }],
          }),
        ),
      ).toEqual({ state: targetState });
    },
  );

  it("never opens another memo in its place", () => {
    expect(() =>
      toMemoToEdit(
        windowOf({
          targetState: "found",
          items: [{ ...memo(OTHER), sourceDocuments: [] }],
        }),
      ),
    ).toThrow();
  });
});

describe("isMemoToEdit", () => {
  it("accepts a memo, or where it went", () => {
    expect(isMemoToEdit({ state: "found", memo: memo(ID) })).toBe(true);
    expect(isMemoToEdit({ state: "trashed" })).toBe(true);
    expect(isMemoToEdit({ state: "notFound" })).toBe(true);
  });

  it.each([
    ["an error page's body", { status: 500 }],
    ["nothing", null],
    ["a found memo without the memo", { state: "found" }],
    [
      "a memo without its version",
      { state: "found", memo: { ...memo(ID), version: undefined } },
    ],
    ["a state it does not know", { state: "archived" }],
  ])("refuses %s", (_, value) => {
    expect(isMemoToEdit(value)).toBe(false);
  });
});
