"use client";

import {
  type AnyRouter,
  type ParsedLocation,
  useRouter,
} from "@tanstack/react-router";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useScreenScrollContainer } from "@/components/layout/ShellSlots";
import {
  keepPlace,
  keptPlace,
  type ReadingPlace,
  visitOf,
} from "./readingPlace";

/** How near the end still counts as reading the end. */
const NEAR_PX = 80;

const fromEnd = (frame: HTMLElement) =>
  frame.scrollHeight - frame.scrollTop - frame.clientHeight;

/** Keeps the frame on the place a conversation is read at. */
function createReader(
  router: AnyRouter,
  content: RefObject<HTMLElement | null>,
) {
  let at: ParsedLocation | undefined;
  let place: ReadingPlace = "end";
  /** The offset `place` was read from or put at: any other is the reader's. */
  let seen = 0;

  const rows = () => [
    ...(content.current?.querySelectorAll<HTMLElement>("[data-message]") ?? []),
  ];
  const topIn = (frame: HTMLElement, row: HTMLElement) =>
    row.getBoundingClientRect().top - frame.getBoundingClientRect().top;

  const read = (frame: HTMLElement) => {
    seen = frame.scrollTop;
    const all = rows();
    const row =
      all.find(
        (each) =>
          each.getBoundingClientRect().bottom >
          frame.getBoundingClientRect().top,
      ) ?? all.at(-1);
    const message = row?.dataset.message;
    place =
      fromEnd(frame) <= NEAR_PX || row === undefined || message === undefined
        ? "end"
        : { message, top: topIn(frame, row) };
  };
  const put = (frame: HTMLElement) => {
    const { message, top } = place === "end" ? { top: 0 } : place;
    const row = rows().find((each) => each.dataset.message === message);
    if (row === undefined) {
      place = "end";
      frame.scrollTop = frame.scrollHeight;
    } else {
      const by = topIn(frame, row) - top;
      // Putting it where it is would end a scroll that is under way.
      if (by !== 0) frame.scrollTop += by;
    }
    seen = frame.scrollTop;
  };
  const enter = (to: ParsedLocation) => {
    at = to;
    place = keptPlace(visitOf(to)) ?? (to.hash === "" ? "end" : place);
  };
  const arrive = (frame: HTMLElement, to: ParsedLocation) => {
    enter(to);
    const named = document.getElementById(to.hash);
    if (named === null) put(frame);
    else {
      named.scrollIntoView();
      read(frame);
    }
  };
  const keep = () => {
    if (at !== undefined) keepPlace(visitOf(at), place);
  };
  /** The visit that takes the place of `at` in the same conversation, if any. */
  const next = () => {
    const { latestLocation } = router;
    return latestLocation.pathname === at?.pathname &&
      visitOf(latestLocation) !== visitOf(at)
      ? latestLocation
      : null;
  };
  // The browser shows what a link names before the router has it as a visit: the
  // one that is left is not read there, and the frame is no longer its own.
  const ahead = (frame: HTMLElement) =>
    frame.scrollTop !== seen && next() !== null;
  const scrolled = (frame: HTMLElement) => {
    if (frame.scrollTop !== seen && !ahead(frame)) read(frame);
  };

  return {
    keep,
    scrolled,
    /** Something else was in the frame until now. */
    open(frame: HTMLElement) {
      if (at === undefined) {
        arrive(frame, router.latestLocation);
        return;
      }
      // A link in what was there makes a visit, too, and the conversation has
      // not moved for it.
      const to = next();
      if (to !== null) enter(to);
      put(frame);
    },
    /** The conversation, or the frame, is not as high as it was. */
    resized(frame: HTMLElement) {
      if (ahead(frame)) return;
      scrolled(frame);
      put(frame);
    },
    /**
     * The router has moved the frame to where it would have a visit begin,
     * unless its address names a place. That place, it shows after this, but not
     * when the address was the same before, and a name of nothing leaves the
     * reader where they are.
     */
    visited(frame: HTMLElement, to: ParsedLocation) {
      if (at !== undefined && visitOf(at) === visitOf(to)) {
        put(frame);
        return;
      }
      keep();
      at = to;
      scrolled(frame);
      arrive(frame, to);
    },
  };
}

/**
 * Opens a conversation at its end, or where it was left when the user goes back
 * to it, and follows what is added at the end, unless the reader has gone up:
 * the lines being read then stay where they are, whatever is added around them.
 * A place whose message is not among those loaded is the end. `content` is the
 * conversation, while it is `shown` and no step stands in its place.
 */
export function useStickToBottom(
  content: RefObject<HTMLElement | null>,
  shown: boolean,
  conversation: unknown,
) {
  const router = useRouter();
  const container: RefObject<HTMLElement | null> = useScreenScrollContainer();
  const [reader] = useState(() => createReader(router, content));
  /** Something else is in the frame, or was until now. */
  const away = useRef(true);
  // Mounted together with the shell, a screen has no container until its
  // layout effects are over.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `conversation` and `mounted` are when to look again
  useLayoutEffect(() => {
    const frame = container.current;
    if (frame === null || !shown) return;
    if (away.current) reader.open(frame);
    else reader.resized(frame);
    away.current = false;
  }, [container, mounted, shown, conversation, reader]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `mounted` is when to look again
  useLayoutEffect(() => {
    const frame = container.current;
    if (frame === null || !shown) return;
    const scrolled = () => reader.scrolled(frame);
    frame.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("pagehide", reader.keep);
    // Nothing is rendered between two visits that have the same address.
    const unsubscribe = (["onRendered", "onResolved"] as const).map((event) =>
      router.subscribe(event, ({ toLocation }) =>
        reader.visited(frame, toLocation),
      ),
    );
    // Not all of the height comes with a change of the conversation: the model
    // in use is read from the browser, and a long text makes its field higher.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => reader.resized(frame));
    observer?.observe(frame);
    if (content.current !== null) observer?.observe(content.current);
    return () => {
      frame.removeEventListener("scroll", scrolled);
      window.removeEventListener("pagehide", reader.keep);
      for (const stop of unsubscribe) stop();
      observer?.disconnect();
      away.current = true;
      reader.keep();
    };
  }, [container, content, router, mounted, shown, reader]);
}
