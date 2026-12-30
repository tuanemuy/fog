import { describe, expect, it } from "vitest";
import {
  compactSearch,
  timelineModeOf,
  timelineSearchSchema,
} from "@/components/timeline/search";

function parse(input: Record<string, unknown>) {
  return timelineSearchSchema.parse(input);
}

describe("timelineSearchSchema", () => {
  it("keeps only a real calendar date", () => {
    expect(parse({ date: "2026-07-22" })).toEqual({ date: "2026-07-22" });
    expect(parse({ date: "2026-02-30" })).toEqual({});
    expect(parse({ date: "yesterday" })).toEqual({});
  });

  it("never fails: a wrong type falls back to absent", () => {
    expect(parse({ date: ["x"], memo: {} })).toEqual({});
    expect(parse({ memo: "x".repeat(201) })).toEqual({});
  });

  it("keeps date and memo together", () => {
    expect(parse({ date: "2026-07-22", memo: "m1" })).toEqual({
      date: "2026-07-22",
      memo: "m1",
    });
  });

  it("reads the keyword an old URL carries as the plain timeline", () => {
    expect(parse({ q: "買い物" })).toEqual({});
  });
});

describe("timelineModeOf", () => {
  it("lets memo win", () => {
    expect(timelineModeOf({ memo: "m1", date: "2026-07-22" })).toEqual({
      kind: "memo",
      memoId: "m1",
    });
  });

  it("stands on the day asked for", () => {
    expect(timelineModeOf({ date: "2026-07-22" })).toEqual({
      kind: "date",
      date: "2026-07-22",
    });
  });

  it("is the plain list otherwise", () => {
    expect(timelineModeOf({})).toEqual({ kind: "list" });
  });
});

describe("compactSearch", () => {
  it("omits absent keys", () => {
    expect(
      Object.keys(compactSearch({ memo: undefined, date: "2026-07-22" })),
    ).toEqual(["date"]);
  });

  it("omits what is not the timeline's own", () => {
    const search = { date: "2026-07-22", q: "買い物", account: "created" };
    expect(compactSearch(search)).toEqual({ date: "2026-07-22" });
  });
});
