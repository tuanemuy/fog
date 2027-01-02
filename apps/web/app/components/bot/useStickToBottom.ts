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
import { keepPlace, keptPlace, visitOf } from "./readingPlace";

/** How near the end still counts as reading the end. */
const NEAR_PX = 80;

const fromEnd = (container: HTMLElement) =>
  container.scrollHeight - container.scrollTop - container.clientHeight;

/** What is kept of the reader between one look at the frame and the next. */
function createReader(router: AnyRouter) {
  let visit: string | undefined;
  /** At the end, and following it. */
  let near = true;
  let offset = 0;
  let distance = 0;

  const arrive = (element: HTMLElement, arrived: string) => {
    const { hash } = router.latestLocation;
    // The router shows what the address names, on every visit.
    const named = document.getElementById(hash) !== null;
    const place = named ? element.scrollTop : keptPlace(arrived);
    visit = arrived;
    near = place === "end";
    offset = place === "end" ? element.scrollTop : place;
  };
  const measure = (element: HTMLElement) => {
    distance = fromEnd(element);
    // The screen may have grown since it was put at its end, and tells of that
    // only after the scroll: whoever has not gone up still reads the end.
    near = distance <= NEAR_PX || (near && element.scrollTop >= offset);
    offset = element.scrollTop;
  };
  const put = (element: HTMLElement) => {
    element.scrollTop = near ? element.scrollHeight : offset;
    measure(element);
  };
  const follow = (element: HTMLElement) => {
    if (near) put(element);
    else measure(element);
  };
  const keep = () => {
    if (visit !== undefined) keepPlace(visit, near ? "end" : offset);
  };

  return {
    put,
    measure,
    follow,
    keep,
    begin(element: HTMLElement) {
      if (visit === undefined) arrive(element, visitOf(router.latestLocation));
    },
    grewAtHead(element: HTMLElement) {
      if (!near) {
        offset = element.scrollHeight - element.clientHeight - distance;
      }
      put(element);
    },
    /** The router has moved the frame to where it would have a visit begin. */
    routed(element: HTMLElement, to: ParsedLocation) {
      const arrived = visitOf(to);
      if (visit !== arrived) {
        keep();
        arrive(element, arrived);
      }
      put(element);
    },
  };
}

/**
 * Opens a conversation at its end, or where it was left when the user goes back
 * to it, and follows what is added at the end, unless the reader has gone up.
 * What is added at the head (`firstId` changes) leaves the lines being read
 * where they are. `content` is the conversation, while it is `shown` and no
 * step stands in its place.
 */
export function useStickToBottom(
  content: RefObject<HTMLElement | null>,
  shown: boolean,
  firstId: string | undefined,
  end: unknown,
) {
  const router = useRouter();
  const container: RefObject<HTMLElement | null> = useScreenScrollContainer();
  const [reader] = useState(() => createReader(router));
  /** Something else is in the frame, or was until now. */
  const away = useRef(true);
  const seenFirst = useRef(firstId);
  // Mounted together with the shell, a screen has no container until its
  // layout effects are over.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` and `mounted` are when to look again
  useLayoutEffect(() => {
    const element = container.current;
    if (element === null || !shown) return;
    reader.begin(element);
    if (seenFirst.current !== firstId) reader.grewAtHead(element);
    else if (away.current) reader.put(element);
    else reader.follow(element);
    seenFirst.current = firstId;
    away.current = false;
  }, [container, mounted, shown, firstId, end, reader]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `mounted` is when to look again
  useLayoutEffect(() => {
    const element = container.current;
    if (element === null || !shown) return;
    const scrolled = () => reader.measure(element);
    element.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("pagehide", reader.keep);
    const unsubscribe = router.subscribe("onRendered", ({ toLocation }) =>
      reader.routed(element, toLocation),
    );
    // Not all of the height comes with a change of the conversation: the model
    // in use is read from the browser, and a long text makes its field higher.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => reader.follow(element));
    observer?.observe(element);
    if (content.current !== null) observer?.observe(content.current);
    return () => {
      element.removeEventListener("scroll", scrolled);
      window.removeEventListener("pagehide", reader.keep);
      unsubscribe();
      observer?.disconnect();
      away.current = true;
      reader.keep();
    };
  }, [container, content, router, mounted, shown, reader]);
}
