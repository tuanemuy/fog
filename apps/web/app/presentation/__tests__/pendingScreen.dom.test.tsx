import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withPendingScreensWaiting } from "@/presentation/pendingScreen";
import {
  advance,
  buildSlowRouter,
  EMPTY,
  HOP_MS,
  openHome,
  type SlowRouter,
} from "./slowRoutes";

type Step = (router: SlowRouter) => unknown;

const press =
  (to: "/" | "/topics" | "/settings"): Step =>
  (router) =>
    router.navigate({ to });
const preload: Step = (router) => router.preloadRoute({ to: "/topics" });

const back: Step = (router) => router.history.back();
const forward: Step = (router) => router.history.forward();
const invalidate: Step = (router) => router.invalidate();

const TOPICS = "トピックの中身";
const SETTINGS = "設定の中身";

/** What meets the load of a screen, one step after another. */
const MEETINGS: [name: string, end: string, steps: Step[]][] = [
  ["its link pressed twice", TOPICS, [press("/topics"), press("/topics")]],
  [
    "a preload after the press",
    TOPICS,
    [press("/settings"), press("/topics"), preload],
  ],
  [
    "a preload before two presses",
    TOPICS,
    [preload, press("/topics"), press("/topics")],
  ],
  [
    "another screen in between",
    TOPICS,
    [press("/topics"), press("/settings"), press("/topics")],
  ],
  ["the way back", TOPICS, [press("/topics"), press("/settings"), back]],
  [
    "the way back and forward",
    SETTINGS,
    [press("/topics"), press("/settings"), back, forward],
  ],
  ["an invalidation", TOPICS, [press("/topics"), invalidate]],
];

/** How much sooner each session check answers, and the wait between two steps. */
const TIMINGS = [10, 40].flatMap((gain) =>
  Array.from({ length: 24 }, (_, index) => [gain, 25 + index * 25] as const),
);

/** The timings that emptied the page, and every page that was left at last. */
async function meet(steps: Step[], wrap: (router: SlowRouter) => SlowRouter) {
  const emptied: number[][] = [];
  const ends = new Set<string | null>();
  for (const [gain, gap] of TIMINGS) {
    const router = wrap(buildSlowRouter(gain).router);
    await openHome(router);
    let empty = false;
    const look = async (ms: number) => {
      for (let at = 0; at < ms; at += 25) {
        await advance(25);
        empty ||= document.body.textContent === EMPTY;
      }
    };
    for (const step of steps) {
      act(() => void step(router));
      await look(gap);
    }
    await look(HOP_MS * 8);
    if (empty) emptied.push([gain, gap]);
    ends.add(document.body.textContent);
  }
  return { emptied, ends: [...ends] };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("withPendingScreensWaiting", () => {
  it.each(MEETINGS)("shows the screen after %s", async (_name, end, steps) => {
    expect(await meet(steps, withPendingScreensWaiting)).toEqual({
      emptied: [],
      ends: [end],
    });
  });

  // The negative control: red here means that the router no longer needs it.
  it.each(MEETINGS)("is needed after %s", async (_name, _end, steps) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { emptied } = await meet(steps, (router) => router);
    expect(emptied).not.toEqual([]);
  });
});
