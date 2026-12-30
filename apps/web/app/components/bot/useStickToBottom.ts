"use client";

import { useRouter } from "@tanstack/react-router";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useScreenScrollContainer } from "@/components/layout/ShellSlots";

/** How near the end still counts as reading the end. */
const NEAR_PX = 80;

const fromEnd = (container: HTMLElement) =>
  container.scrollHeight - container.scrollTop - container.clientHeight;

/**
 * Opens a conversation at its end and follows what is added there, unless the
 * reader has gone up. What is added at the head (`firstId` changes) leaves
 * the lines being read where they are. `content` is the conversation, while it
 * is `shown` and no step stands in its place.
 */
export function useStickToBottom(
  content: RefObject<HTMLElement | null>,
  shown: boolean,
  firstId: string | undefined,
  end: unknown,
) {
  const router = useRouter();
  const container: RefObject<HTMLElement | null> = useScreenScrollContainer();
  const near = useRef(true);
  const distance = useRef(0);
  const seenFirst = useRef(firstId);
  // Mounted together with the shell, a screen has no container until its
  // layout effects are over.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` and `mounted` are when to look again
  useLayoutEffect(() => {
    const element = container.current;
    if (element === null || !shown) return;
    const grewAtHead = seenFirst.current !== firstId;
    seenFirst.current = firstId;
    if (near.current) {
      element.scrollTop = element.scrollHeight;
    } else if (grewAtHead) {
      element.scrollTop =
        element.scrollHeight - element.clientHeight - distance.current;
    }
  }, [container, mounted, shown, firstId, end]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `mounted` is when to look again
  useLayoutEffect(() => {
    const element = container.current;
    if (element === null || !shown) return;
    const measure = () => {
      distance.current = fromEnd(element);
      near.current = distance.current <= NEAR_PX;
    };
    element.addEventListener("scroll", measure, { passive: true });
    // The router puts a newly opened screen at its top, and one gone back to
    // where it was left. It does so before this is called.
    const unsubscribe = router.subscribe("onRendered", () => {
      if (element.scrollTop === 0) element.scrollTop = element.scrollHeight;
      measure();
    });
    // Not all of the height comes with a change of the conversation: the model
    // in use is read from the browser, and a long text makes its field higher.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (near.current) element.scrollTop = element.scrollHeight;
          });
    observer?.observe(element);
    if (content.current !== null) observer?.observe(content.current);
    return () => {
      element.removeEventListener("scroll", measure);
      unsubscribe();
      observer?.disconnect();
    };
  }, [container, content, router, mounted, shown]);
}
