"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useScreenScrollContainer } from "@/components/layout/ShellSlots";

/** How near the end still counts as reading the end. */
const NEAR_PX = 80;

const fromEnd = (container: HTMLElement) =>
  container.scrollHeight - container.scrollTop - container.clientHeight;

/**
 * Opens a conversation at its end and follows what is added there, unless the
 * reader has gone up. What is added at the head (`firstId` changes) leaves
 * the lines being read where they are.
 */
export function useStickToBottom(firstId: string | undefined, end: unknown) {
  const container: RefObject<HTMLElement | null> = useScreenScrollContainer();
  const near = useRef(true);
  const distance = useRef(0);
  const seenFirst = useRef(firstId);

  useEffect(() => {
    const element = container.current;
    if (element === null) return;
    const measure = () => {
      distance.current = fromEnd(element);
      near.current = distance.current <= NEAR_PX;
    };
    element.addEventListener("scroll", measure, { passive: true });
    return () => element.removeEventListener("scroll", measure);
  }, [container]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `end` is when to look again
  useLayoutEffect(() => {
    const element = container.current;
    if (element === null) return;
    const grewAtHead = seenFirst.current !== firstId;
    seenFirst.current = firstId;
    if (near.current) {
      element.scrollTop = element.scrollHeight;
    } else if (grewAtHead) {
      element.scrollTop =
        element.scrollHeight - element.clientHeight - distance.current;
    }
  }, [container, firstId, end]);
}
