/** The focus is nowhere: what had it left the screen. */
export const isFocusLost = () =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * Focuses what no key stops at. The `tabindex` leaves with the focus: a `main`
 * that kept it would take the focus on every press beside a control.
 */
export function land(element: HTMLElement): void {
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

/** An element and everything around it, from the inside out. */
export type FocusPlace = readonly HTMLElement[];

/** Taken while the element is on the screen: once off it, nothing is around it. */
export function focusPlaceOf(element: HTMLElement): FocusPlace {
  const place: HTMLElement[] = [];
  for (
    let at: HTMLElement | null = element;
    at !== null;
    at = at.parentElement
  ) {
    place.push(at);
  }
  return place;
}

/**
 * Keeps the keyboard at `place` when a refetch takes its element off the
 * screen: a focus lost with it goes to the nearest one that is still there.
 * What the reader does first ends the watch, and so does the returned function.
 */
export function holdFocusPlace(place: FocusPlace): () => void {
  let held = place[0];
  const check = () => {
    if (held?.isConnected) return;
    const next = place.find((element) => element.isConnected);
    if (next === undefined || next === document.body || !isFocusLost()) {
      stop();
      return;
    }
    held = next;
    land(held);
  };
  const observer = new MutationObserver(check);
  const stop = () => {
    observer.disconnect();
    document.removeEventListener("keydown", stop, true);
    document.removeEventListener("pointerdown", stop, true);
  };
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", stop, true);
  document.addEventListener("pointerdown", stop, true);
  check();
  return stop;
}
