"use client";

import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

const MAIN = "main";

/** The page's heading, unless it only says that the screen is loading. */
const headingOf = (main: Element): HTMLElement | null =>
  [...main.querySelectorAll("h1")].find(
    (heading) => heading.closest('[role="status"][aria-busy="true"]') === null,
  ) ?? null;

/** The focus is nowhere: what had it left with the screen before. */
export const isFocusLost = () =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * Focuses what no key stops at. The `tabindex` leaves with the focus: a `main`
 * that kept it would take the focus on every press beside a control.
 */
function land(element: HTMLElement): void {
  // The shell's `h1` is one element across screens, and focusing what already
  // has the focus announces nothing.
  if (document.activeElement === element) element.blur();
  element.tabIndex = -1;
  const release = () => {
    // The window lost the focus, not the element.
    if (document.activeElement === element) return;
    element.removeEventListener("blur", release);
    element.removeAttribute("tabindex");
  };
  element.addEventListener("blur", release);
  element.focus({ preventScroll: true });
}

/**
 * Lands on the heading, or on `main` until one arrives, and follows it while
 * the screen fills in: a stand-in's title is another element than the title
 * that replaces it. What the reader does first ends the following, and so does
 * the returned call.
 */
export function landOnScreen(main: HTMLElement): () => void {
  let landed = headingOf(main) ?? main;
  land(landed);
  const observer = new MutationObserver(() => {
    if (document.activeElement !== landed && !isFocusLost()) {
      stop();
      return;
    }
    if (landed !== main && landed.isConnected) return;
    const next = headingOf(main) ?? main;
    if (next === landed) return;
    landed = next;
    land(landed);
  });
  const stop = () => {
    observer.disconnect();
    document.removeEventListener("keydown", stop, true);
    document.removeEventListener("pointerdown", stop, true);
  };
  observer.observe(main, { childList: true, subtree: true });
  document.addEventListener("keydown", stop, true);
  document.addEventListener("pointerdown", stop, true);
  return stop;
}

/**
 * Moves the focus to the page's `h1` after a navigation to another path, so a
 * screen reader says where the reader is and the next Tab goes into the
 * screen. A document's own load is the browser's to announce, and a change of
 * the search alone (a filter, a page) is the same screen. A screen or a dialog
 * that has taken the focus itself keeps it.
 *
 * Called once, at the root: a navigation may change the frame as well.
 */
export function useLandingFocus(): void {
  const router = useRouter();
  useEffect(() => {
    let path = router.latestLocation.pathname;
    let leftFrom: Element | null = null;
    let stopFollowing = () => {};
    const unsubscribe = [
      router.subscribe("onBeforeNavigate", ({ pathChanged }) => {
        if (!pathChanged) return;
        stopFollowing();
        leftFrom = document.activeElement;
      }),
      router.subscribe("onResolved", ({ toLocation }) => {
        if (toLocation.pathname === path) return;
        path = toLocation.pathname;
        const active = document.activeElement;
        const taken =
          active !== leftFrom &&
          active?.closest(`${MAIN}, dialog[open]`) != null;
        const main = document.querySelector<HTMLElement>(MAIN);
        if (!taken && main !== null) stopFollowing = landOnScreen(main);
      }),
    ];
    return () => {
      stopFollowing();
      for (const stop of unsubscribe) stop();
    };
  }, [router]);
}
