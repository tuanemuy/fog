/**
 * The value of `data-scroll-restoration-id` on the element a signed-in screen
 * scrolls in — the shell's own, not the window. The router's
 * `scrollToTopSelectors` names it by this, and scroll restoration keys its
 * offset on this instead of on a structural `nth-child` path.
 */
export const SCREEN_SCROLL_ID = "app-screen";

export const SCREEN_SCROLL_SELECTOR = `[data-scroll-restoration-id="${SCREEN_SCROLL_ID}"]`;
