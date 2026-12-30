"use client";

import { type RefObject, useEffect, useRef } from "react";

/**
 * Keeps the keyboard where the user was working when what held the focus goes
 * away: a button that was disabled while it ran, a row that left its list, the
 * alert its own retry dismissed. Once `busy` is over — or `moment` changes
 * without it — a focus that was lost goes to the first refused field inside
 * the returned element, or to the element itself, which needs `tabIndex={-1}`.
 * A focus that is still somewhere is left alone.
 */
export function useFocusKept<T extends HTMLElement>(
  busy: boolean,
  moment: unknown = null,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const seen = useRef<readonly [boolean, unknown]>([busy, moment]);
  useEffect(() => {
    const [wasBusy, before] = seen.current;
    seen.current = [busy, moment];
    if (busy || (wasBusy === busy && Object.is(before, moment))) return;
    const container = ref.current;
    const active = document.activeElement;
    if (container === null) return;
    if (
      active !== null &&
      active !== document.body &&
      active !== container &&
      !active.matches(":disabled")
    ) {
      return;
    }
    const refused = container.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (refused === null) container.focus({ preventScroll: true });
    else refused.focus();
  }, [busy, moment]);
  return ref;
}
