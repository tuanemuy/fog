import type { TimelineItemView } from "@repo/core/application/memo/view";
import { screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { AppShell } from "@/components/layout/AppShell";
import type { TimelineSearch } from "@/components/timeline/search";
import {
  loadTimelineWindow,
  TimelineFeed,
} from "@/components/timeline/TimelineFeed";

const mocks = vi.hoisted(() => ({
  getTimeline: vi.fn(),
  jumpToDate: vi.fn(),
  showMemoInTimeline: vi.fn(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: vi.fn(),
  loadTimelinePageFn: vi.fn(),
  editMemoFn: vi.fn(),
  softDeleteMemoFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: async () => "u1",
}));

vi.mock("@/presentation/errorResponseMiddleware", () => ({
  guardStreamedRender: (load: () => Promise<unknown>) => load(),
}));

vi.mock("@repo/core/application/di/containerStore", () => ({
  getContainer: async () => ({}),
}));

vi.mock("@repo/core/application/memo/getTimeline", () => ({
  getTimeline: mocks.getTimeline,
}));

vi.mock("@repo/core/application/memo/jumpToDate", () => ({
  jumpToDate: mocks.jumpToDate,
}));

vi.mock("@repo/core/application/memo/showMemoInTimeline", () => ({
  showMemoInTimeline: mocks.showMemoInTimeline,
}));

function memo(id: string, body: string): TimelineItemView {
  const postedAt = new Date("2026-06-12T03:00:00Z");
  return {
    id,
    body,
    postedAt,
    updatedAt: postedAt,
    latestRevisionNumber: 1,
    version: 1,
    sourceDocuments: [],
  };
}

const newest = memo("newest", "いちばん新しいメモ");
const ofTheDay = memo("day", "その日のメモ");
const asked = memo("asked", "指定したメモ");

beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

beforeEach(() => {
  mocks.getTimeline.mockReset().mockResolvedValue({
    items: [newest],
    nextCursor: "older-than-newest",
  });
  mocks.jumpToDate.mockReset().mockResolvedValue({
    items: [ofTheDay],
    pivotId: ofTheDay.id,
    olderCursor: "older-than-day",
    newerCursor: "newer-than-day",
  });
  mocks.showMemoInTimeline.mockReset().mockResolvedValue({
    items: [asked],
    pivotId: asked.id,
    olderCursor: "older-than-asked",
    newerCursor: "newer-than-asked",
    targetState: "found",
    targetMemoId: asked.id,
  });
});

/** What each read was asked for, by the reads that were made. */
const reads = () =>
  Object.fromEntries(
    Object.entries(mocks)
      .filter(([, read]) => read.mock.calls.length > 0)
      .map(([name, read]) => [
        name,
        read.mock.calls.map(([{ input }]) => input),
      ]),
  );

const HEAD = { userId: "u1", limit: 50 };
const plain = {
  items: [newest],
  pivotId: null,
  olderCursor: "older-than-newest",
  newerCursor: null,
  target: null,
};

describe("the window a URL of the timeline opens on", () => {
  it.each<[string, TimelineSearch, object, object]>([
    ["the newest memos without a day", {}, { getTimeline: [HEAD] }, plain],
    [
      "the day it names, open both ways",
      { date: "2026-06-12" },
      {
        jumpToDate: [
          {
            ...HEAD,
            date: new Date("2026-06-12T00:00:00+09:00"),
            dayEnd: new Date("2026-06-13T00:00:00+09:00"),
          },
        ],
      },
      {
        items: [ofTheDay],
        pivotId: "day",
        olderCursor: "older-than-day",
        newerCursor: "newer-than-day",
        target: null,
      },
    ],
    [
      "the memo it names, over a day",
      { date: "2026-06-12", memo: "asked" },
      { showMemoInTimeline: [{ ...HEAD, memoId: "asked" }] },
      {
        items: [asked],
        pivotId: "asked",
        olderCursor: "older-than-asked",
        newerCursor: "newer-than-asked",
        target: { memoId: "asked", state: "found" },
      },
    ],
  ])("is %s", async (_name, search, asks, window) => {
    expect(await loadTimelineWindow("u1", search)).toEqual(window);
    expect(reads()).toEqual(asks);
  });

  it.each(["trashed", "notFound"])(
    "is the newest memos when the memo it names is %s",
    async (state) => {
      mocks.showMemoInTimeline.mockResolvedValue({
        items: [],
        pivotId: null,
        olderCursor: null,
        newerCursor: null,
        targetState: state,
        targetMemoId: "gone",
      });
      expect(await loadTimelineWindow("u1", { memo: "gone" })).toEqual({
        ...plain,
        target: { memoId: "gone", state },
      });
      expect(reads()).toEqual({
        showMemoInTimeline: [{ ...HEAD, memoId: "gone" }],
        getTimeline: [HEAD],
      });
    },
  );
});

describe("TimelineFeed", () => {
  it.each<[string, TimelineSearch, string]>([
    ["the newest memos", {}, newest.body],
    ["a day's memos", { date: "2026-06-12" }, ofTheDay.body],
  ])("draws %s for the signed-in user", async (_name, search, body) => {
    await renderWithRouter(
      <AppShell account={null} today="2026-06-18">
        {await TimelineFeed({ search })}
      </AppShell>,
    );
    expect(
      screen.getAllByRole("article").map(({ textContent }) => textContent),
    ).toEqual([expect.stringContaining(body)]);
  });
});
