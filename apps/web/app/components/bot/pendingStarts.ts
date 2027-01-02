import type { AnyRouter } from "@tanstack/react-router";

/**
 * Conversations just made on `/bot/new`, whose screen takes the first reply
 * up. One that is only opened, or opened again by a reload, never goes on by
 * itself.
 */
export const pendingStarts = new Set<string>();

/** The screen an address opens: a place within it is none of its own. */
export const screenAt = ({
  pathname,
  searchStr,
}: Readonly<{ pathname: string; searchStr: string }>) => pathname + searchStr;

export const conversationScreen = (conversationId: string) =>
  `/bot/${conversationId}`;

/**
 * Follows the user from the sending of a first message to the conversation it
 * makes, and answers the function to call with that conversation. Its bot
 * begins by itself only when they go nowhere else on the way.
 */
export function followStart(
  router: AnyRouter,
): (conversationId: string) => void {
  let expected = screenAt(router.latestLocation);
  let moved = false;
  let made: Readonly<{ id: string; screen: string }> | null = null;
  const stop = router.subscribe("onBeforeLoad", ({ toLocation }) => {
    const to = screenAt(toLocation);
    if (to === made?.screen) expected = to;
    if (to === expected) return;
    stop();
    moved = true;
    if (made !== null) pendingStarts.delete(made.id);
  });
  return (conversationId) => {
    if (moved) return;
    made = { id: conversationId, screen: conversationScreen(conversationId) };
    pendingStarts.add(conversationId);
  };
}
