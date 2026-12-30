import {
  createTestContainer,
  registerTestUser,
} from "@repo/core/adapters/cloudflare/__tests__/testContainer";
import type { RequestContainer } from "@repo/core/application/di/types";
import { isValidationError } from "@repo/core/application/errors";
import { getTimeline } from "@repo/core/application/memo/getTimeline";
import { jumpToDate } from "@repo/core/application/memo/jumpToDate";
import { showMemoInTimeline } from "@repo/core/application/memo/showMemoInTimeline";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import type {
  TimelineItemView,
  TimelineWindowView,
} from "@repo/core/application/memo/view";
import { describe, expect, it } from "vitest";
import {
  expectCode,
  expectNewestFirst,
  jst,
  post,
  postAt,
} from "./memoFixtures";

const EMPTY_WINDOW = {
  items: [],
  pivotId: null,
  olderCursor: null,
  newerCursor: null,
};

function ids(items: readonly TimelineItemView[]): string[] {
  return items.map((item) => item.id);
}

/**
 * Walks both continuations of a window with `getTimeline` and answers every
 * id seen, so the suites can assert "no duplicates, no gaps" against the
 * whole account.
 */
async function walkBothWays(
  container: RequestContainer,
  userId: string,
  window: TimelineWindowView,
): Promise<string[]> {
  const seen = ids(window.items);
  let older = window.olderCursor;
  while (older !== null) {
    const page = await getTimeline({
      container,
      input: { userId, cursor: older, direction: "older", limit: 2 },
    });
    seen.push(...ids(page.items));
    older = page.nextCursor;
  }
  let newer = window.newerCursor;
  while (newer !== null) {
    const page = await getTimeline({
      container,
      input: { userId, cursor: newer, direction: "newer", limit: 2 },
    });
    seen.unshift(...ids(page.items));
    newer = page.nextCursor;
  }
  return seen;
}

function day(container: RequestContainer, userId: string, ymd: string) {
  return (extra: { limit?: number } = {}) =>
    jumpToDate({
      container,
      input: {
        userId,
        date: jst(`${ymd}T00:00:00`),
        dayEnd: new Date(jst(`${ymd}T00:00:00`).getTime() + 86_400_000),
        ...extra,
      },
    });
}

describe("getTimeline keyword: a LIKE substring with the wildcards escaped", () => {
  it("(a) takes %, _ and \\ literally, folds ASCII case only, applies no NFKC", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const percent = await post(container, userId, "100% done");
    await post(container, userId, "100 percent");
    const underscore = await post(container, userId, "snake_case");
    await post(container, userId, "snakeXcase");
    const backslash = await post(container, userId, "a\\b path");
    const upper = await post(container, userId, "Hello World");
    const lower = await post(container, userId, "say hello");
    await post(container, userId, "ｶﾀｶﾅ half width");

    const filtered = async (keyword: string) =>
      ids(
        (await getTimeline({ container, input: { userId, keyword } })).items,
      ).sort();

    expect(await filtered("100%")).toEqual([percent.id]);
    expect(await filtered("e_c")).toEqual([underscore.id]);
    expect(await filtered("\\")).toEqual([backslash.id]);
    expect(await filtered("hello")).toEqual([upper.id, lower.id].sort());
    expect(await filtered("カタカナ")).toEqual([]);
  });

  it("keeps to the matches across pages, both ways", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const at = (body: string, hour: string) =>
      postAt(container, userId, body, jst(`2026-07-22T${hour}:00:00`));
    const first = await at("買い物 1", "09");
    await at("散歩", "10");
    const second = await at("買い物 2", "11");
    await at("喫茶", "12");
    const third = await at("買い物 3", "13");

    const page = (cursor: string | null, direction: "older" | "newer") =>
      getTimeline({
        container,
        input: { userId, keyword: "買い物", cursor, direction, limit: 1 },
      });
    const newest = await page(null, "older");
    const middle = await page(newest.nextCursor, "older");
    const oldest = await page(middle.nextCursor, "older");
    expect([newest, middle, oldest].flatMap(({ items }) => ids(items))).toEqual(
      [third.id, second.id, first.id],
    );
    expect(oldest.nextCursor).toBeNull();
    // `middle.nextCursor` is the middle match: what is newer than it is the
    // newest one, past the memo in between that does not match.
    const back = await page(middle.nextCursor, "newer");
    expect(ids(back.items)).toEqual([third.id]);
    expect(back.nextCursor).toBeNull();
  });
});

describe("jumpToDate: the window around a day", () => {
  // A at 07-20 10:00, B at 07-22 23:00, C at 07-26 01:00 (JST). The past
  // candidate is measured from the day's end and the future one from its
  // start, so for a jump to 07-24 both B and C sit exactly 49 h away.
  async function seed(container: RequestContainer, userId: string) {
    const a = await postAt(container, userId, "A", jst("2026-07-20T10:00:00"));
    const b = await postAt(container, userId, "B", jst("2026-07-22T23:00:00"));
    const c = await postAt(container, userId, "C", jst("2026-07-26T01:00:00"));
    return { a, b, c };
  }

  it("(b) pivots on the day's newest memo and continues both ways without gaps", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const { a, b, c } = await seed(container, userId);
    const jump = day(container, userId, "2026-07-22");

    const window = await jump({ limit: 1 });
    expect(ids(window.items)).toEqual([b.id]);
    expect(window.pivotId).toBe(b.id);
    expect(window.olderCursor).not.toBeNull();
    expect(window.newerCursor).not.toBeNull();
    expect(await walkBothWays(container, userId, window)).toEqual([
      c.id,
      b.id,
      a.id,
    ]);

    const two = await jump({ limit: 2 });
    expect(ids(two.items)).toEqual([c.id, b.id]);
    // The pivot is the day's memo, not the window's newest row.
    expect(two.pivotId).toBe(b.id);
    expectNewestFirst(two.items);
    expect(two.newerCursor).toBeNull();
    expect(two.olderCursor).not.toBeNull();

    const all = await jump({ limit: 100 });
    expect(ids(all.items)).toEqual([c.id, b.id, a.id]);
    expect(all).toMatchObject({ olderCursor: null, newerCursor: null });
    for (const item of all.items) expect(item.sourceDocuments).toEqual([]);
  });

  it("(c) picks the nearer neighbour of an empty day, the past on a tie", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const { b, c } = await seed(container, userId);

    // 07-23: B is 25 h before the day's end, C is 73 h after its start.
    expect(
      ids((await day(container, userId, "2026-07-23")({ limit: 1 })).items),
    ).toEqual([b.id]);
    // 07-24: 49 h to B from the day's end, 49 h to C from its start — a tie.
    const tie = await day(container, userId, "2026-07-24")({ limit: 1 });
    expect(ids(tie.items)).toEqual([b.id]);
    expect(tie.pivotId).toBe(b.id);
    expect(await walkBothWays(container, userId, tie)).toContain(c.id);
  });

  it("(d) takes the future side when it is strictly closer", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const { b, c } = await seed(container, userId);
    const near = await postAt(
      container,
      userId,
      "C2",
      jst("2026-07-26T00:30:00"),
    );
    // 07-24: 49 h to B, 48.5 h to C2 — the future wins.
    const window = await day(container, userId, "2026-07-24")({ limit: 1 });
    expect(ids(window.items)).toEqual([near.id]);
    expect(window.pivotId).toBe(near.id);
    expect(await walkBothWays(container, userId, window)).toContain(b.id);
    expect(await walkBothWays(container, userId, window)).toContain(c.id);
  });

  it("(e) lands on the oldest / newest memo outside the whole range", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const { a, c } = await seed(container, userId);

    const past = await day(container, userId, "2020-01-01")({ limit: 1 });
    expect(ids(past.items)).toEqual([a.id]);
    expect(past.olderCursor).toBeNull();
    expect(past.newerCursor).not.toBeNull();

    const future = await day(container, userId, "2030-01-01")({ limit: 1 });
    expect(ids(future.items)).toEqual([c.id]);
    expect(future.newerCursor).toBeNull();
    expect(future.olderCursor).not.toBeNull();
  });

  it("(f) answers an empty window for an empty account", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    expect(await day(container, userId, "2026-07-22")()).toEqual(EMPTY_WINDOW);
  });

  it("(h) validates the day and the limit before reaching the Durable Object", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const date = jst("2026-07-22T00:00:00");
    await expectCode(
      jumpToDate({ container, input: { userId, date, dayEnd: date } }),
      isValidationError,
      "INVALID_DATE",
    );
    await expectCode(
      jumpToDate({
        container,
        input: { userId, date: new Date("x"), dayEnd: date },
      }),
      isValidationError,
      "INVALID_DATE",
    );
    for (const limit of [0, 101]) {
      await expectCode(
        day(container, userId, "2026-07-22")({ limit }),
        isValidationError,
        "INVALID_LIMIT",
      );
    }
  });
});

describe("showMemoInTimeline: the window around a memo", () => {
  it("(i) finds a memo in the middle, at the head and at the tail, and alone", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const a = await postAt(container, userId, "A", jst("2026-07-20T10:00:00"));
    const b = await postAt(container, userId, "B", jst("2026-07-22T23:00:00"));
    const c = await postAt(container, userId, "C", jst("2026-07-25T01:00:00"));
    const show = (memoId: string, limit: number) =>
      showMemoInTimeline({ container, input: { userId, memoId, limit } });

    const middle = await show(b.id, 2);
    expect(middle.targetState).toBe("found");
    expect(middle.pivotId).toBe(b.id);
    expect(middle.targetMemoId).toBe(b.id);
    expect(ids(middle.items)).toEqual([c.id, b.id]);
    expect(middle.newerCursor).toBeNull();
    expect(middle.olderCursor).not.toBeNull();
    expect(await walkBothWays(container, userId, middle)).toEqual([
      c.id,
      b.id,
      a.id,
    ]);
    // With neighbours on both sides, one is the memo itself: what an editor reads.
    const [target, ...rest] = (await show(b.id, 1)).items;
    expect(rest).toEqual([]);
    expect(target).toMatchObject({ id: b.id, body: "B", version: b.version });

    const head = await show(c.id, 1);
    expect(ids(head.items)).toEqual([c.id]);
    expect(head.newerCursor).toBeNull();
    expect(head.olderCursor).not.toBeNull();

    const tail = await show(a.id, 1);
    expect(ids(tail.items)).toEqual([a.id]);
    expect(tail.olderCursor).toBeNull();
    expect(tail.newerCursor).not.toBeNull();
    expect(await walkBothWays(container, userId, tail)).toEqual([
      c.id,
      b.id,
      a.id,
    ]);

    const container2 = createTestContainer();
    const { userId: lonely } = await registerTestUser(container2);
    const only = await post(container2, lonely, "only");
    const alone = await showMemoInTimeline({
      container: container2,
      input: { userId: lonely, memoId: only.id },
    });
    expect(ids(alone.items)).toEqual([only.id]);
    expect(alone).toMatchObject({ olderCursor: null, newerCursor: null });
  });

  it("(j) reports the trash and absence as states, not errors", async () => {
    const container = createTestContainer();
    const { userId } = await registerTestUser(container);
    const memo = await post(container, userId, "gone soon");
    await softDeleteMemo({ container, input: { userId, memoId: memo.id } });

    expect(
      await showMemoInTimeline({
        container,
        input: { userId, memoId: memo.id },
      }),
    ).toEqual({
      ...EMPTY_WINDOW,
      targetState: "trashed",
      targetMemoId: memo.id,
    });
    expect(
      await showMemoInTimeline({
        container,
        input: { userId, memoId: "no-such-memo" },
      }),
    ).toEqual({
      ...EMPTY_WINDOW,
      targetState: "notFound",
      targetMemoId: "no-such-memo",
    });
    for (const limit of [0, 101]) {
      await expectCode(
        showMemoInTimeline({
          container,
          input: { userId, memoId: memo.id, limit },
        }),
        isValidationError,
        "INVALID_LIMIT",
      );
    }
  });
});
