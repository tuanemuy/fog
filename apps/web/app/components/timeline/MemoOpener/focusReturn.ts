import { isFocusLost, landOnScreen } from "@/components/layout/useLandingFocus";

/** What was pressed, and what around it can take the focus, nearest first. */
export type Opener = Readonly<{
  pressed: HTMLElement;
  around: readonly HTMLElement[];
}>;

/** Read while it is on the screen: once removed, it has nothing around it. */
export function openerOf(pressed: HTMLElement): Opener {
  const around: HTMLElement[] = [];
  let next = pressed.closest<HTMLElement>('[tabindex="-1"]');
  while (next != null) {
    around.push(next);
    next = next.parentElement?.closest<HTMLElement>('[tabindex="-1"]') ?? null;
  }
  return { pressed, around };
}

/**
 * Holds the focus where the closed editor left it. The refetch may take the
 * pressed row off the screen, at once or whenever its answer streams in, and a
 * focus that goes with it lands on what is still there around it, or on the
 * screen's heading.
 */
export function keepFocusFrom({ pressed, around }: Opener): () => void {
  let stopLanding = () => {};
  const observer = new MutationObserver(() => follow());
  const follow = () => {
    if (pressed.isConnected) return;
    observer.disconnect();
    if (!isFocusLost()) return;
    const near = around.find((element) => element.isConnected);
    if (near !== undefined) {
      near.focus({ preventScroll: true });
      return;
    }
    const main = document.querySelector("main");
    if (main !== null) stopLanding = landOnScreen(main);
  };
  observer.observe(document.body, { childList: true, subtree: true });
  follow();
  return () => {
    observer.disconnect();
    stopLanding();
  };
}
