import type {
  EditMemoView,
  TimelineItemView,
  TimelinePageView,
} from "@repo/core/application/memo/view";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { arriving } from "@/components/__tests__/arriving";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastRegion } from "@/components/__tests__/toastFrame";
import { AppShell } from "@/components/layout/AppShell";
import { SCREEN_SCROLL_SELECTOR } from "@/components/layout/screen";
import { writeMemoDraft } from "@/components/timeline/MemoComposer/draftStore";
import type { TimelineSearch } from "@/components/timeline/search";
import type { TimelineBoardInitial } from "@/components/timeline/TimelineBoard";
import {
  groupByDay,
  mergeTimeline,
  pruneToWindow,
  TimelineBoard,
  windowCovers,
} from "@/components/timeline/TimelineBoard";
import { TimelineCalendar } from "@/components/timeline/TimelineCalendar";
import { TimelineJumpProvider } from "@/components/timeline/TimelineJump";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  postMemoFn: vi.fn<(input: object) => Promise<unknown>>(),
  loadTimelinePageFn:
    vi.fn<
      (input: {
        data: {
          cursor: string | null;
          direction: string;
          limit: number;
          keyword: string | null;
        };
      }) => Promise<TimelinePageView>
    >(),
  softDeleteMemoFn:
    vi.fn<(input: { data: { memoId: string } }) => Promise<unknown>>(),
  editMemoFn:
    vi.fn<
      (input: { data: { memoId: string; body: string } }) => Promise<unknown>
    >(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/timeline/actions", () => ({
  postMemoFn: mocks.postMemoFn,
  loadTimelinePageFn: mocks.loadTimelinePageFn,
  editMemoFn: mocks.editMemoFn,
  softDeleteMemoFn: mocks.softDeleteMemoFn,
}));

type ObserverRecord = {
  root: Element | Document | null | undefined;
  targets: Element[];
  callback: IntersectionObserverCallback;
  connected: boolean;
};

const observers: ObserverRecord[] = [];

class IntersectionObserverStub {
  private readonly record: ObserverRecord;
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.record = {
      root: options?.root,
      targets: [],
      callback,
      connected: true,
    };
    observers.push(this.record);
  }
  observe(target: Element): void {
    this.record.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.record.connected = false;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeAll(() => {
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
});

afterEach(() => {
  vi.clearAllMocks();
  observers.length = 0;
  window.localStorage.clear();
});

// 23:00 JST on Jan 1 and 00:30 JST on Jan 2: 90 minutes apart in UTC, on
// different Asia/Tokyo days.
const JAN_1_LATE = new Date("2026-01-01T14:00:00Z");
const JAN_2_EARLY = new Date("2026-01-01T15:30:00Z");
const JAN_1_EARLIER = new Date("2026-01-01T13:00:00Z");

function memo(id: string, body: string, postedAt: Date): TimelineItemView {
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

function page(
  items: readonly TimelineItemView[],
  olderCursor: string | null = null,
): TimelineBoardInitial {
  return { items, olderCursor, newerCursor: null, target: null, pivotId: null };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The day the board is drawn on: `JAN_2_EARLY`'s, in Tokyo. */
const TODAY = "2026-01-02";
const JAN_1_HEADING = "昨日　1月1日（木）";
const JAN_2_HEADING = "今日　1月2日（金）";

/** The board as production draws it: inside the shell that hosts its parts. */
function renderBoard(
  initial: TimelineBoardInitial,
  search: TimelineSearch = {},
  path?: `/?${string}`,
) {
  return renderWithRouter(
    <AppShell account={null} today={TODAY}>
      <TimelineBoard initial={initial} search={search} />
    </AppShell>,
    path === undefined ? {} : { path },
  );
}

/** The board over a loader whose window can be refetched in place. */
async function renderSwappable(
  first: TimelineBoardInitial,
  search: TimelineSearch = {},
  path?: `/?${string}`,
) {
  let set: (next: TimelineBoardInitial) => void = () => {};
  function Refetching() {
    const [initial, setInitial] = useState(first);
    set = setInitial;
    return <TimelineBoard initial={initial} search={search} />;
  }
  const result = await renderWithRouter(
    <AppShell account={null} today={TODAY}>
      <Refetching />
    </AppShell>,
    path === undefined ? {} : { path },
  );
  return {
    ...result,
    swap: (next: TimelineBoardInitial) => act(() => set(next)),
  };
}

const liveTargets = () =>
  observers.filter((record) => record.connected).flatMap((r) => r.targets);

/** The sentinel at the older (bottom) or newer (top) end of the list. */
function sentinel(direction: "older" | "newer"): Element | undefined {
  const articles = screen.queryAllByRole("article");
  const want =
    direction === "older"
      ? Node.DOCUMENT_POSITION_PRECEDING
      : Node.DOCUMENT_POSITION_FOLLOWING;
  return liveTargets().find((target) =>
    articles.every((article) => target.compareDocumentPosition(article) & want),
  );
}

function intersect(target: Element) {
  const record = [...observers]
    .reverse()
    .find((r) => r.connected && r.targets.includes(target));
  if (record === undefined) throw new Error("the target is not watched");
  act(() => {
    record.callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      record as unknown as IntersectionObserver,
    );
  });
}

describe("mergeTimeline", () => {
  it("dedupes by id, preferring the loader page", () => {
    const stale = memo("a", "stale", JAN_1_LATE);
    const fresh = memo("a", "fresh", JAN_1_LATE);
    const merged = mergeTimeline(
      [fresh],
      [stale, memo("b", "b", JAN_1_EARLIER)],
    );
    expect(merged.map((item) => [item.id, item.body])).toEqual([
      ["a", "fresh"],
      ["b", "b"],
    ]);
  });

  it("sorts newest first, ties broken by id descending", () => {
    const merged = mergeTimeline(
      [memo("a", "a", JAN_1_LATE), memo("old", "old", JAN_1_EARLIER)],
      [memo("b", "b", JAN_1_LATE), memo("new", "new", JAN_2_EARLY)],
    );
    expect(merged.map((item) => item.id)).toEqual(["new", "b", "a", "old"]);
  });
});

describe("mergeTimeline re-base", () => {
  it("lets the higher version win on either side and the loader page win a tie", () => {
    const v1 = { ...memo("a", "v1", JAN_1_LATE), version: 1 };
    const v2 = { ...memo("a", "v2", JAN_1_LATE), version: 2 };
    expect(mergeTimeline([v1], [v2])[0]?.body).toBe("v2");
    expect(mergeTimeline([v2], [v1])[0]?.body).toBe("v2");
    expect(
      mergeTimeline(
        [{ ...v1, body: "initial" }],
        [{ ...v1, body: "loaded" }],
      )[0]?.body,
    ).toBe("initial");
  });
});

describe("windowCovers", () => {
  const newest = memo("n", "n", JAN_2_EARLY);
  const middle = memo("m", "m", JAN_1_LATE);
  const oldest = memo("o", "o", JAN_1_EARLIER);
  const window = (
    items: readonly TimelineItemView[],
    olderCursor: string | null,
    newerCursor: string | null,
  ) => ({ items, olderCursor, newerCursor, pivotId: null });

  it("covers what lies between the first and the last memo, the two included", () => {
    const both = window([newest, oldest], "older", "newer");
    for (const each of [newest, middle, oldest]) {
      expect(windowCovers(both, each), each.id).toBe(true);
    }
  });

  it("stops at an end with a cursor and runs past one without", () => {
    const head = window([middle], "older", null);
    expect(windowCovers(head, newest)).toBe(true);
    expect(windowCovers(head, oldest)).toBe(false);
    const tail = window([middle], null, "newer");
    expect(windowCovers(tail, newest)).toBe(false);
    expect(windowCovers(tail, oldest)).toBe(true);
  });

  it("breaks a tie on the time by id, as the order does", () => {
    const sameTime = memo("l", "l", JAN_1_LATE);
    expect(windowCovers(window([middle], "older", null), sameTime)).toBe(false);
    expect(windowCovers(window([sameTime], "older", null), middle)).toBe(true);
  });

  it("covers everything when it is empty and leads nowhere", () => {
    expect(windowCovers(window([], null, null), middle)).toBe(true);
    expect(windowCovers(window([], "older", null), middle)).toBe(false);
  });
});

describe("pruneToWindow", () => {
  it("drops what the window covers and no longer carries, and keeps what is beyond it", () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
    const kept = pruneToWindow(
      {
        items: [memo("w3", "x", at(30)), memo("w1", "x", at(10))],
        pivotId: null,
        olderCursor: "older",
        newerCursor: "newer",
      },
      [
        memo("newer", "x", at(40)),
        memo("gone", "x", at(20)),
        memo("w1", "x", at(10)),
        memo("older", "x", at(0)),
      ],
    );
    expect(kept.map((item) => item.id)).toEqual(["newer", "w1", "older"]);
  });
});

describe("groupByDay", () => {
  it("answers no groups for no memos", () => {
    expect(groupByDay([])).toEqual([]);
  });

  it("keeps same-day memos under one heading, in input order", () => {
    const groups = groupByDay([
      memo("late", "x", JAN_1_LATE),
      memo("earlier", "y", JAN_1_EARLIER),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.[0]).toBe("2026-01-01");
    expect(groups[0]?.[1].map((item) => item.id)).toEqual(["late", "earlier"]);
  });

  it("splits Asia/Tokyo days even when the UTC date is the same", () => {
    const groups = groupByDay([
      memo("jan2", "x", JAN_2_EARLY),
      memo("jan1", "y", JAN_1_LATE),
    ]);
    expect(groups.map(([day]) => day)).toEqual(["2026-01-02", "2026-01-01"]);
  });
});

describe("TimelineBoard", () => {
  it("invites a first memo with an example that opens in the editor, unsent", async () => {
    await renderBoard(page([]));
    expect(screen.getByText("最初のメモを書いてみよう")).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
    expect(liveTargets()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "この例文で試す" }));
    const editor = screen.getByRole("dialog", { name: "メモを書く" });
    const body = within(editor).getByRole("textbox") as HTMLTextAreaElement;
    expect(body.value).toBe("朝8時に鴨川を散歩して、喫茶 水音で朝ごはん。");
    expect(screen.getByText(body.value, { selector: "p" })).toBeTruthy();
    expect(
      (
        within(editor).getByRole("button", {
          name: "投稿する",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("has the kept draft on top of the plain list, and not of a day or a memo's place", async () => {
    writeMemoDraft("u1", "書きかけ");
    const drawn = (search: TimelineSearch) =>
      renderWithRouter(
        <AppShell
          account={{ userId: "u1", email: "writer@example.com" }}
          today={TODAY}
        >
          <TimelineBoard
            initial={page([memo("m1", "existing", JAN_1_LATE)])}
            search={search}
          />
        </AppShell>,
      );
    const { unmount } = await drawn({});
    expect(await screen.findByText("書きかけ")).toBeTruthy();
    unmount();
    for (const search of [{ date: "2026-01-01" }, { memo: "m1" }]) {
      const { unmount } = await drawn(search);
      expect(screen.getByText("existing")).toBeTruthy();
      expect(screen.queryByText("書きかけ")).toBeNull();
      unmount();
    }
  });

  it("groups memos under newest-first day headings", async () => {
    await renderBoard(
      page([
        memo("m2", "second day", JAN_2_EARLY),
        memo("m1", "first day", JAN_1_LATE),
        memo("m0", "first day, earlier", JAN_1_EARLIER),
      ]),
    );
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      JAN_2_HEADING,
      JAN_1_HEADING,
    ]);
    // Only today carries the star.
    expect(
      headings.map((heading) =>
        heading.querySelector("svg")?.getAttribute("data-icon"),
      ),
    ).toEqual(["star", undefined]);
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m2",
      "memo-m1",
      "memo-m0",
    ]);
    expect(screen.queryByText("最初のメモを書いてみよう")).toBeNull();
  });

  it("takes a refetched window over the one it had", async () => {
    const { swap } = await renderSwappable(
      page([memo("m1", "existing", JAN_1_LATE)]),
    );
    swap(
      page([
        memo("m2", "posted since", JAN_2_EARLY),
        { ...memo("m1", "edited since", JAN_1_LATE), version: 2 },
      ]),
    );
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m2",
      "memo-m1",
    ]);
    expect(screen.getByText("edited since")).toBeTruthy();
    expect(screen.queryByText("existing")).toBeNull();

    // With no page scrolled in, the window is all there is.
    swap(page([memo("m3", "newest", JAN_2_EARLY)], "cursor-1"));
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m3",
    ]);
  });
});

describe("TimelineBoard infinite scroll", () => {
  const withOlderPage = () =>
    page([memo("m1", "existing", JAN_1_LATE)], "cursor-1");

  it("watches the older sentinel against the shell's frame, which is what scrolls", async () => {
    const { container } = await renderBoard(withOlderPage());
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    const frame = container.querySelector(SCREEN_SCROLL_SELECTOR);
    const record = observers.find((r) =>
      r.targets.includes(sentinel("older") as Element),
    );
    expect(frame?.contains(sentinel("older") as Element)).toBe(true);
    expect(record?.root).toBe(frame);
  });

  it("loads the older page when its sentinel comes into view and appends it", async () => {
    const older = deferred<TimelinePageView>();
    mocks.loadTimelinePageFn.mockReturnValue(older.promise);
    await renderBoard(withOlderPage());
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    expect(screen.queryByText("読み込み中…")).toBeNull();

    const target = sentinel("older") as Element;
    act(() => {
      intersect(target);
      intersect(target);
    });
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledTimes(1);
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledWith({
      data: {
        cursor: "cursor-1",
        direction: "older",
        limit: 50,
        keyword: null,
      },
    });
    const loading = await screen.findByText("読み込み中…");
    expect(loading.closest('[role="status"]')).not.toBeNull();

    older.resolve({
      items: [memo("older", "older memo", JAN_1_EARLIER)],
      nextCursor: null,
    });
    await screen.findByText("older memo");
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m1",
      "memo-older",
    ]);
    await waitFor(() => expect(screen.queryByText("読み込み中…")).toBeNull());
    expect(sentinel("older")).toBeUndefined();
  });

  it("puts the failure and 再試行 where the sentinel was when the older page fails", async () => {
    mocks.loadTimelinePageFn
      .mockResolvedValueOnce({
        status: 500,
        unhandled: true,
      } as unknown as TimelinePageView)
      .mockResolvedValueOnce({
        items: [memo("older", "older memo", JAN_1_EARLIER)],
        nextCursor: null,
      });
    await renderBoard(withOlderPage());
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    intersect(sentinel("older") as Element);

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("続きを読み込めませんでした。"),
    ).toBeTruthy();
    expect(alert.textContent).not.toContain("システムエラー");
    expect(screen.getByRole("main").contains(alert)).toBe(true);
    expect(
      screen.getByRole("article").compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(liveTargets()).toEqual([]);

    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await screen.findByText("older memo");
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // The window is a fixed number of memos from the newest one, so a new memo
  // pushes its last one out. That one is before the page scrolled in, too.
  it("leaves no hole between a refetched window and the pages already scrolled in", async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
    const m = (minute: number) =>
      memo(`m${minute}`, `memo ${minute}`, at(minute));
    mocks.loadTimelinePageFn.mockResolvedValue({
      items: [m(20), m(10)],
      nextCursor: null,
    });
    const { swap } = await renderSwappable(page([m(40), m(30)], "cursor-1"));
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    intersect(sentinel("older") as Element);
    await screen.findByText("memo 10");

    swap(page([m(50), m(40)], "cursor-2"));
    swap(page([m(60), m(50)], "cursor-3"));
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual(
      [60, 50, 40, 30, 20, 10].map((minute) => `memo-m${minute}`),
    );
    // The way on from here is still the scrolled-in pages', which ended.
    expect(sentinel("older")).toBeUndefined();

    // A memo deleted elsewhere goes with the window that no longer has it.
    swap(page([m(60), m(40)], "cursor-4"));
    expect(document.getElementById("memo-m50")).toBeNull();
  });

  it("leaves no hole when the window is refetched while the next page is on its way", async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
    const m = (minute: number) =>
      memo(`m${minute}`, `memo ${minute}`, at(minute));
    const older = deferred<TimelinePageView>();
    mocks.loadTimelinePageFn.mockReturnValue(older.promise);
    const { swap } = await renderSwappable(page([m(40), m(30)], "cursor-1"));
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    intersect(sentinel("older") as Element);
    swap(page([m(50), m(40)], "cursor-2"));
    await act(async () =>
      older.resolve({ items: [m(20), m(10)], nextCursor: null }),
    );
    await screen.findByText("memo 10");
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual(
      [50, 40, 30, 20, 10].map((minute) => `memo-m${minute}`),
    );
  });

  // A `?memo=` window has a cursor at both ends, and there are no
  // 「さらに表示」 buttons: the failed end's only way back is its own 再試行,
  // and the other end has nothing but its sentinel.
  it("stops only the end that failed, leaving the other end loading and the failed one its retry", async () => {
    mocks.loadTimelinePageFn
      .mockResolvedValueOnce({
        status: 500,
        unhandled: true,
      } as unknown as TimelinePageView)
      .mockResolvedValueOnce({
        items: [memo("newer", "newer memo", JAN_2_EARLY)],
        nextCursor: null,
      });
    await renderBoard(
      {
        items: [memo("m1", "pivot", JAN_1_LATE)],
        pivotId: null,
        olderCursor: "cursor-older",
        newerCursor: "cursor-newer",
        target: { memoId: "m1", state: "found" },
      },
      { memo: "m1" },
      "/?memo=m1",
    );
    await waitFor(() => expect(sentinel("older")).toBeDefined());
    expect(sentinel("newer")).toBeDefined();

    intersect(sentinel("older") as Element);
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("続きを読み込めませんでした。"),
    ).toBeTruthy();

    const newer = await waitFor(() => {
      const found = sentinel("newer");
      if (found === undefined) throw new Error("the newer sentinel is gone");
      return found;
    });
    intersect(newer);
    expect(mocks.loadTimelinePageFn).toHaveBeenLastCalledWith({
      data: {
        cursor: "cursor-newer",
        direction: "newer",
        limit: 50,
        keyword: null,
      },
    });
    await screen.findByText("newer memo");
    // The older end's retry is still the way back to it.
    expect(
      within(await screen.findByRole("alert")).getByRole("button", {
        name: "再試行",
      }),
    ).toBeTruthy();
  });

  it("loads the newer page from the top sentinel and prepends it", async () => {
    const newer = deferred<TimelinePageView>();
    mocks.loadTimelinePageFn.mockReturnValue(newer.promise);
    await renderBoard(
      {
        items: [memo("m1", "pivot", JAN_1_LATE)],
        pivotId: null,
        olderCursor: null,
        newerCursor: "cursor-newer",
        target: null,
      },
      { date: "2026-01-01" },
      "/?date=2026-01-01",
    );
    await waitFor(() => expect(sentinel("newer")).toBeDefined());
    expect(sentinel("older")).toBeUndefined();
    intersect(sentinel("newer") as Element);
    expect(mocks.loadTimelinePageFn).toHaveBeenCalledWith({
      data: {
        cursor: "cursor-newer",
        direction: "newer",
        limit: 50,
        keyword: null,
      },
    });
    await screen.findByText("読み込み中…");
    newer.resolve({
      items: [memo("newer", "newer memo", JAN_2_EARLY)],
      nextCursor: null,
    });
    await screen.findByText("newer memo");
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-newer",
      "memo-m1",
    ]);
    await waitFor(() => expect(sentinel("newer")).toBeUndefined());
  });
});

/** An edit that the server saves as it was typed. */
const savesEdits = (...items: TimelineItemView[]) =>
  mocks.editMemoFn.mockImplementation(async ({ data: { memoId, body } }) => {
    const known = items.find(({ id }) => id === memoId) as TimelineItemView;
    const { sourceDocuments: _, ...view } = known;
    return {
      result: "saved",
      memo: { ...view, body, version: known.version + 1 },
      conflict: null,
    } satisfies EditMemoView;
  });
const edited = (item: TimelineItemView, body: string): TimelineItemView => ({
  ...item,
  body,
  version: item.version + 1,
});

/** Edits a memo and waits until it is saved; its window has not come yet. */
async function editTo(id: string, body: string) {
  const row = document.getElementById(`memo-${id}`) as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: "メモの操作" }));
  fireEvent.click(within(row).getByRole("button", { name: "編集" }));
  const editor = await screen.findByRole("dialog", { name: "メモを編集" });
  fireEvent.change(within(editor).getByRole("textbox"), {
    target: { value: body },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "保存" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

const bodies = () =>
  screen
    .queryAllByRole("article")
    .map((article) => article.querySelector("p:not(:has(time))")?.textContent);

/** Loads the page after the window, and waits for the last memo of it. */
async function loadOlder(
  items: readonly TimelineItemView[],
  nextCursor: string | null = null,
) {
  mocks.loadTimelinePageFn.mockResolvedValueOnce({ items, nextCursor });
  await waitFor(() => expect(sentinel("older")).toBeDefined());
  intersect(sentinel("older") as Element);
  await screen.findByText(items.at(-1)?.body as string);
}

describe("TimelineBoard: a memo edited", () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour));
  const n = memo("n", "朝の新しいメモ", at(9));
  const a = memo("a", "朝の散歩", at(8));
  const b = memo("b", "朝の市場", at(7));
  const c = memo("c", "朝の喫茶", at(6));
  const d = memo("d", "朝の電車", at(5));

  it.each([
    ["first", a, [b, c]],
    ["middle", b, [a, c]],
    ["last", c, [a, b]],
  ])(
    "leaves, once deleted elsewhere, with the window that no longer carries it: the %s one",
    async (_which, target, rest) => {
      savesEdits(a, b, c);
      const { swap } = await renderSwappable(page([a, b, c]));
      await editTo(target.id, "夜の雨");
      // Until the window is there, what was saved is what is shown.
      expect(bodies()).toEqual(
        [a, b, c].map((each) => (each === target ? "夜の雨" : each.body)),
      );
      swap(page(rest));
      expect(bodies()).toEqual(rest.map(({ body }) => body));
    },
  );

  it("leaves the invitation of an empty timeline behind when it was the only one", async () => {
    savesEdits(a);
    const { swap } = await renderSwappable(page([a]));
    await editTo("a", "夜の雨");
    swap(page([]));
    expect(screen.getByText("最初のメモを書いてみよう")).toBeTruthy();
    expect(bodies()).toEqual([]);
  });

  it("stays, with what was saved, in a window that carries it", async () => {
    savesEdits(a, b, c);
    const { swap } = await renderSwappable(page([a, b, c]));
    await editTo("a", "朝の長い散歩");
    await editTo("c", "朝の静かな喫茶");
    const saved = ["朝の長い散歩", "朝の市場", "朝の静かな喫茶"];
    expect(bodies()).toEqual(saved);
    swap(page([edited(a, "朝の長い散歩"), b, edited(c, "朝の静かな喫茶")]));
    expect(bodies()).toEqual(saved);
  });

  it("leaves a page scrolled in as well, whose other memos stay", async () => {
    savesEdits(a, b, c);
    const { swap } = await renderSwappable(page([a, b], "cursor-1"));
    await loadOlder([c, d]);
    // The window reaches one further down each time, into the page.
    await editTo("b", "夜の雨");
    swap(page([a, c], "cursor-2"));
    expect(bodies()).toEqual([a.body, c.body, d.body]);
    await editTo("c", "夜の風");
    swap(page([a, d], "cursor-3"));
    expect(bodies()).toEqual([a.body, d.body]);
  });

  it("does not come back with a later window that ends short of it", async () => {
    savesEdits(b);
    const { swap } = await renderSwappable(page([a, b], "cursor-1"));
    await loadOlder([c, d]);
    await editTo("b", "夜の雨");
    swap(page([a, c], "cursor-2"));
    swap(page([n, a], "cursor-3"));
    expect(bodies()).toEqual([n.body, a.body, c.body, d.body]);
  });

  it("stays on a page scrolled in that the window does not reach", async () => {
    savesEdits(d);
    const { swap } = await renderSwappable(page([a, b], "cursor-1"));
    await loadOlder([c, d]);
    await editTo("d", "朝の遅い電車");
    swap(page([a, b], "cursor-1"));
    expect(bodies()).toEqual([a.body, b.body, c.body, "朝の遅い電車"]);
  });

  it("leaves the day a URL asks for too, which then says that it has none", async () => {
    const on = memo("on", "朝の一枚", JAN_2_EARLY);
    savesEdits(on);
    const day = (items: readonly TimelineItemView[], pivotId: string) => ({
      ...page(items, "cursor-1"),
      pivotId,
    });
    const { swap } = await renderSwappable(
      day([on, a], "on"),
      { date: "2026-01-02" },
      "/?date=2026-01-02",
    );
    expect(screen.queryByText(/にメモがないため/)).toBeNull();
    await editTo("on", "夜の一枚");
    swap(day([a], "a"));
    expect(bodies()).toEqual([a.body]);
    expect(
      screen.getByText("1月2日にメモがないため、前日の投稿を表示中です。"),
    ).toBeTruthy();
  });

  // The window then ends short of the memo and says nothing about it.
  it("stays when a memo posted meanwhile pushes it out of the window", async () => {
    savesEdits(b);
    const { swap } = await renderSwappable(page([a, b], "cursor-1"));
    await loadOlder([c]);
    await editTo("b", "朝の大きな市場");
    swap(page([n, a], "cursor-2"));
    expect(bodies()).toEqual([n.body, a.body, "朝の大きな市場", c.body]);
  });

  it("shows what was saved at once for every memo, whatever was edited before", async () => {
    savesEdits(a, b, c, d);
    await renderSwappable(page([a, b, c], "cursor-1"));
    await loadOlder([d]);
    await editTo("a", "一つめ");
    await editTo("b", "二つめ");
    expect(bodies()).toEqual(["一つめ", "二つめ", c.body, d.body]);
  });
});

describe("TimelineBoard: date jump", () => {
  const NOTE = /にメモがないため/;

  it.each([
    [
      "the day before",
      "2026-01-03",
      JAN_2_EARLY,
      "1月3日にメモがないため、前日の投稿を表示中です。",
    ],
    [
      "the day after",
      "2025-12-31",
      JAN_1_LATE,
      "2025年12月31日にメモがないため、翌日の投稿を表示中です。",
    ],
    [
      "a day further off",
      "2025-12-01",
      JAN_1_LATE,
      "2025年12月1日にメモがないため、最も近い日の投稿を表示中です。",
    ],
  ])(
    "says that it shows %s when the day asked for is empty",
    async (_, date, postedAt, note) => {
      await renderBoard(
        { ...page([memo("m1", "other day", postedAt)]), pivotId: "m1" },
        { date },
        `/?date=${date}`,
      );
      const shown = screen.getByText(NOTE);
      expect(shown.textContent).toBe(note);
      // Right under the heading of the day it landed on.
      expect(
        screen
          .getByRole("heading", { level: 2 })
          .compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        shown.compareDocumentPosition(screen.getByRole("article")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it("adds no note when the day holds memos", async () => {
    await renderBoard(
      { ...page([memo("m1", "on the day", JAN_1_LATE)]), pivotId: "m1" },
      { date: "2026-01-01" },
      "/?date=2026-01-01",
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      JAN_1_HEADING,
    );
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  // The viewport starts at the memo the day resolved to, not at the newest
  // row of the window.
  it("scrolls the pivot's day group into view when the pivot heads it", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderBoard(
      {
        ...page([
          memo("newer", "next day", JAN_2_EARLY),
          memo("pivot", "on the day", JAN_1_LATE),
          memo("older", "earlier that day", JAN_1_EARLIER),
        ]),
        pivotId: "pivot",
      },
      { date: "2026-01-01" },
      "/?date=2026-01-01",
    );
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    const scrolled = scrollIntoView.mock.instances[0] as HTMLElement;
    expect(scrolled.tagName).toBe("SECTION");
    expect(
      within(scrolled).getByRole("heading", { level: 2 }).textContent,
    ).toBe(JAN_1_HEADING);
    expect(scrolled.querySelector("article")?.id).toBe("memo-pivot");
    expect(
      document.querySelectorAll('article[aria-current="true"]'),
    ).toHaveLength(0);
  });

  it("scrolls the pivot row itself when it is not the first of its day", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderBoard(
      {
        ...page([
          memo("first", "later that day", JAN_1_LATE),
          memo("pivot", "the oldest after the day", JAN_1_EARLIER),
        ]),
        pivotId: "pivot",
      },
      { date: "2025-12-31" },
      "/?date=2025-12-31",
    );
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect((scrollIntoView.mock.instances[0] as Element).id).toBe("memo-pivot");
  });

  it("does not scroll when the pivot already heads the list", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderBoard(
      {
        ...page([
          memo("pivot", "newest", JAN_2_EARLY),
          memo("older", "older", JAN_1_LATE),
        ]),
        pivotId: "pivot",
      },
      { date: "2030-01-01" },
      "/?date=2030-01-01",
    );
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  /** The board beside the rail's calendar, over a day that has two around it. */
  const drawBesideCalendar = async (pivotId: string, date: string) => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    const result = await renderWithRouter(
      <AppShell account={null} today={TODAY}>
        <TimelineJumpProvider>
          <TimelineBoard
            initial={{
              ...page([
                memo("newest", "next day", JAN_2_EARLY),
                memo("onDay", "on the day", JAN_1_LATE),
              ]),
              pivotId,
            }}
            search={{ date }}
          />
          <TimelineCalendar search={{ date }} />
        </TimelineJumpProvider>
      </AppShell>,
      { path: `/?date=${date}` },
    );
    return { ...result, scrollIntoView, scrollTo };
  };
  const pick = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));

  it("scrolls back to the day when it is picked again", async () => {
    const { scrollIntoView, router } = await drawBesideCalendar(
      "onDay",
      "2026-01-01",
    );
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    const { href, state } = router.state.location;
    for (const times of [2, 3]) {
      pick("1月1日");
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(times));
      expect(scrollIntoView.mock.instances.at(-1)).toBe(
        document.getElementById("memo-onDay")?.closest("[data-day-group]"),
      );
    }
    // Nothing went through the router, which would skip the next restoration.
    expect(router.state.location).toMatchObject({ href, state });
    expect(router.resetNextScroll).toBe(true);
    // Not for another day: the list of that one scrolls itself.
    pick("1月2日");
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ date: "2026-01-02" }),
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(3);
  });

  it("scrolls back to the top when the day picked again heads the list", async () => {
    const { scrollIntoView, scrollTo } = await drawBesideCalendar(
      "newest",
      "2026-01-02",
    );
    expect(scrollTo).not.toHaveBeenCalled();
    pick("1月2日");
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0 }));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("does not scroll on the plain list", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderBoard({
      ...page([memo("m1", "x", JAN_1_LATE)]),
      pivotId: "m1",
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("TimelineBoard: position-specified visit", () => {
  it("scrolls the found target into view, drawn like any other memo", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderBoard(
      {
        ...page([
          memo("m2", "other", JAN_2_EARLY),
          memo("m1", "target", JAN_1_LATE),
        ]),
        target: { memoId: "m1", state: "found" },
      },
      { memo: "m1" },
      "/?memo=m1",
    );
    expect(scrollIntoView.mock.calls).toEqual([[{ block: "center" }]]);
    expect(scrollIntoView.mock.contexts).toEqual([
      document.getElementById("memo-m1"),
    ]);
    expect(document.querySelector("article[aria-current]")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toastRegion().textContent).toBe("");
  });

  it.each([
    ["notFound", "指定されたメモが見つかりません"],
    ["trashed", "指定されたメモはゴミ箱にあります"],
  ] as const)(
    "toasts a %s target once and shows the plain list",
    async (state, text) => {
      await renderBoard(
        {
          ...page([memo("m1", "plain", JAN_1_LATE)]),
          target: { memoId: "gone", state },
        },
        { memo: "gone" },
        "/?memo=gone",
      );
      await waitFor(() => expect(toastRegion().textContent).toBe(text));
      expect(within(toastRegion()).getAllByText(text)).toHaveLength(1);
      expect(screen.getAllByRole("article")).toHaveLength(1);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});

const QUESTION = "このメモをゴミ箱に移動しますか？";

async function openDeleteDialog() {
  fireEvent.click(screen.getByRole("button", { name: "メモの操作" }));
  fireEvent.click(screen.getByRole("button", { name: "削除" }));
  return screen.findByRole("dialog", { name: QUESTION });
}

describe("TimelineBoard: from the memo just posted to the bot", () => {
  const LEAD = "このメモをbotと整理する";

  it("leads on under that memo alone", async () => {
    mocks.postMemoFn.mockResolvedValue({ memo: { id: "m2" } });
    await renderBoard(
      page([memo("m2", "new", JAN_2_EARLY), memo("m1", "old", JAN_1_LATE)]),
    );
    expect(screen.queryByRole("link", { name: LEAD })).toBeNull();
    const [write] = screen.getAllByRole("button", { name: "メモを書く" });
    if (write === undefined) throw new Error("nowhere to write from");
    fireEvent.click(write);
    fireEvent.change(screen.getByRole("textbox", { name: "メモの本文" }), {
      target: { value: "new" },
    });
    fireEvent.click(screen.getByRole("button", { name: "投稿する" }));

    const lead = await screen.findByRole("link", { name: LEAD });
    expect(lead.getAttribute("href")).toBe("/bot/new?memo=m2");
    expect(document.getElementById("memo-m2")?.nextElementSibling).toBe(lead);
  });
});

describe("TimelineBoard: delete is owned by the board", () => {
  it("keeps the memo when the dialog is cancelled", async () => {
    await renderBoard(page([memo("m1", "keep", JAN_1_LATE)]));
    const dialog = await openDeleteDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "メモの操作" }),
    );
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(mocks.softDeleteMemoFn).not.toHaveBeenCalled();
  });

  it("removes the memo optimistically, keeps it gone once the server confirms and toasts", async () => {
    const del = deferred<unknown>();
    mocks.softDeleteMemoFn.mockReturnValue(del.promise);
    const { router } = await renderBoard(
      page([memo("m2", "stays", JAN_2_EARLY), memo("m1", "goes", JAN_1_LATE)]),
    );
    const invalidate = vi.spyOn(router, "invalidate");
    const m1 = document.getElementById("memo-m1") as HTMLElement;
    fireEvent.click(within(m1).getByRole("button", { name: "メモの操作" }));
    fireEvent.click(within(m1).getByRole("button", { name: "削除" }));
    const confirm = await screen.findByRole("dialog", {
      name: QUESTION,
    });
    fireEvent.click(
      within(confirm).getByRole("button", { name: "ゴミ箱に移動" }),
    );

    await waitFor(() => expect(document.getElementById("memo-m1")).toBeNull());
    expect(mocks.softDeleteMemoFn).toHaveBeenCalledWith({
      data: { memoId: "m1" },
    });
    expect(invalidate).not.toHaveBeenCalled();
    expect(toastRegion().textContent).toBe("");

    del.resolve({ deleted: true });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.getElementById("memo-m1")).toBeNull();
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m2",
    ]);
    expect(toastRegion().textContent).toBe("メモをゴミ箱に移動しました");
    expect(screen.queryByRole("alert")).toBeNull();
    // The memo took its `…` along, so the list has the focus.
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "メモ一覧" }),
    );
  });

  it("keeps it gone when a window read before the delete comes last", async () => {
    mocks.softDeleteMemoFn.mockResolvedValue({ deleted: true });
    const window = () => page([memo("m1", "goes", JAN_1_LATE)]);
    const { router, swap } = await renderSwappable(window());
    vi.spyOn(router, "invalidate").mockResolvedValue();
    const dialog = await openDeleteDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "ゴミ箱に移動" }),
    );
    await waitFor(() =>
      expect(toastRegion().textContent).toBe("メモをゴミ箱に移動しました"),
    );
    swap(window());
    expect(screen.queryAllByRole("article")).toHaveLength(0);
  });

  describe("beside reads of different ages", () => {
    const m = (hour: number) =>
      memo(`m${hour}`, `${hour}時`, new Date(Date.UTC(2026, 0, 1, hour)));

    /** The window 9, 8 with 7 and 6 scrolled in after it. */
    const scrolledIn = async () => {
      mocks.softDeleteMemoFn.mockResolvedValue({ deleted: true });
      const { element, arrive } = arriving(
        page([m(9), m(8)], "c1"),
        (window) => (
          <AppShell account={null} today={TODAY}>
            <TimelineBoard initial={window} search={{}} />
          </AppShell>
        ),
      );
      const { router } = await renderWithRouter(element);
      vi.spyOn(router, "invalidate").mockResolvedValue();
      await loadOlder([m(7), m(6)]);
      return arrive;
    };
    const remove = async (hour: number) => {
      const row = document.getElementById(`memo-m${hour}`) as HTMLElement;
      fireEvent.click(within(row).getByRole("button", { name: "メモの操作" }));
      fireEvent.click(within(row).getByRole("button", { name: "削除" }));
      fireEvent.click(
        within(await screen.findByRole("dialog", { name: QUESTION })).getByRole(
          "button",
          { name: "ゴミ箱に移動" },
        ),
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.getElementById(`memo-m${hour}`)).toBeNull();
    };
    /** Later than everything that was done here. */
    const later = () => Date.now() + 1;

    it.each([
      [[10], ["10時", "9時", "7時", "6時"]],
      [
        [11, 10],
        ["11時", "10時", "9時", "7時", "6時"],
      ],
    ])(
      "keeps the last of the window gone when %j are posted meanwhile",
      async (posted, expected) => {
        const arrive = await scrolledIn();
        await remove(8);
        const window = [...posted, 9].slice(0, 2).map(m);
        arrive(page(window, "c2"), later());
        expect(bodies()).toEqual(expected);
        // The window before joins what is held once more.
        arrive(page([m(12), m(11)], "c3"), later() + 1);
        expect(bodies()).not.toContain("8時");
        expect(bodies()?.slice(-3)).toEqual(["9時", "7時", "6時"]);
      },
    );

    it("keeps one of a page scrolled in gone", async () => {
      const arrive = await scrolledIn();
      await remove(7);
      arrive(page([m(10), m(9)], "c2"), later());
      expect(bodies()).toEqual(["10時", "9時", "8時", "6時"]);
    });

    it("lets in one that a read from after the delete has: it was restored", async () => {
      const arrive = await scrolledIn();
      await remove(8);
      arrive(page([m(9), m(8)], "c1"), later());
      expect(bodies()).toEqual(["9時", "8時", "7時", "6時"]);
      arrive(page([m(10), m(9)], "c2"), later() + 1);
      expect(bodies()).toEqual(["10時", "9時", "8時", "7時", "6時"]);
    });

    it("keeps what was edited as it was saved, once pushed out of the window", async () => {
      const arrive = await scrolledIn();
      for (const [hour, body] of [
        [8, "直した窓"],
        [7, "直した続き"],
      ] as const) {
        mocks.editMemoFn.mockResolvedValueOnce({
          result: "saved",
          memo: { ...m(hour), body, version: 2, latestRevisionNumber: 2 },
          conflict: null,
        });
        fireEvent.click(screen.getByText(`${hour}時`));
        const editor = await screen.findByRole("dialog", {
          name: "メモを編集",
        });
        fireEvent.change(within(editor).getByRole("textbox"), {
          target: { value: body },
        });
        fireEvent.click(within(editor).getByRole("button", { name: "保存" }));
        await screen.findByText(body);
      }
      arrive(page([m(10), m(9)], "c2"), later());
      expect(bodies()).toEqual([
        "10時",
        "9時",
        "直した窓",
        "直した続き",
        "6時",
      ]);
    });
  });

  it("brings the memo back with the failure under it and a retry", async () => {
    mocks.softDeleteMemoFn.mockRejectedValueOnce(
      new AppServerError({
        kind: "system",
        code: "DATABASE_ERROR",
        message: "x",
        retryable: true,
      }),
    );
    await renderBoard(page([memo("m1", "flaky", JAN_1_LATE)]));
    const dialog = await openDeleteDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "ゴミ箱に移動" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("削除できませんでした。再試行");
    await waitFor(() =>
      expect(document.getElementById("memo-m1")).not.toBeNull(),
    );
    expect(
      document.getElementById("memo-m1")?.parentElement?.nextElementSibling,
    ).toBe(alert);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.softDeleteMemoFn).toHaveBeenCalledTimes(1);
    expect(toastRegion().textContent).toBe("");

    mocks.softDeleteMemoFn.mockResolvedValueOnce({ deleted: true });
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(mocks.softDeleteMemoFn).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(document.getElementById("memo-m1")).toBeNull());
  });

  it("says why when the reason is one to act on", async () => {
    mocks.softDeleteMemoFn.mockRejectedValueOnce(
      new AppServerError({
        kind: "unauthorized",
        code: "UNAUTHENTICATED",
        message: "x",
      }),
    );
    await renderBoard(page([memo("m1", "flaky", JAN_1_LATE)]));
    const dialog = await openDeleteDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "ゴミ箱に移動" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "認証が必要です再試行",
    );
  });

  it("lets go of a memo somebody else has deleted already, and says so", async () => {
    mocks.softDeleteMemoFn.mockRejectedValueOnce(
      new AppServerError({
        kind: "notFound",
        code: "MEMO_NOT_FOUND",
        message: "x",
      }),
    );
    const { router } = await renderBoard(
      page([memo("m2", "stays", JAN_2_EARLY), memo("m1", "gone", JAN_1_LATE)]),
    );
    const invalidate = vi.spyOn(router, "invalidate");
    const m1 = document.getElementById("memo-m1") as HTMLElement;
    fireEvent.click(within(m1).getByRole("button", { name: "メモの操作" }));
    fireEvent.click(within(m1).getByRole("button", { name: "削除" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: QUESTION })).getByRole(
        "button",
        { name: "ゴミ箱に移動" },
      ),
    );
    await waitFor(() =>
      expect(toastRegion().textContent).toBe("メモはすでに削除されています"),
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByRole("article").map((a) => a.id)).toEqual([
      "memo-m2",
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the focus in the list when a retry takes its own button away", async () => {
    const failure = () =>
      new AppServerError({
        kind: "system",
        code: "DATABASE_ERROR",
        message: "x",
      });
    mocks.softDeleteMemoFn.mockRejectedValueOnce(failure());
    await renderBoard(page([memo("m1", "flaky", JAN_1_LATE)]));
    const dialog = await openDeleteDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "ゴミ箱に移動" }),
    );
    const retry = await screen.findByRole("button", { name: "再試行" });
    retry.focus();
    mocks.softDeleteMemoFn.mockRejectedValueOnce(failure());
    fireEvent.click(retry);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "メモ一覧" }),
      ),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

describe("TimelineBoard: an edit opened from a memo's body", () => {
  it("gives the focus back to the list without scrolling it", async () => {
    await renderSwappable(page([memo("m1", "朝の散歩", JAN_1_LATE)]));
    const list = screen.getByRole("region", { name: "メモ一覧" });
    // A browser focuses the nearest focusable element around a press; jsdom
    // does not.
    act(() => list.focus());
    fireEvent.click(screen.getByText("朝の散歩"));
    const editor = await screen.findByRole("dialog", { name: "メモを編集" });
    expect(document.activeElement).toBe(within(editor).getByRole("textbox"));

    const focus = vi.spyOn(list, "focus");
    fireEvent.click(within(editor).getByRole("button", { name: "キャンセル" }));
    expect(document.activeElement).toBe(list);
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });
});
