import type { ParsedLocation } from "@tanstack/react-router";

/** Where a conversation is read: following its end, or at an offset. */
export type ReadingPlace = "end" | number;

/**
 * The visit a location is, which going back to it returns to. The router keys
 * the offsets it keeps by the same. Those are not used here: they are also
 * written by what stands at the address before the conversation does, and are
 * put back before it is as high as it was.
 */
export const visitOf = (location: ParsedLocation) =>
  location.state.__TSR_key ?? location.href;

const keyOf = (visit: string) => `fog:conversation-place:${visit}`;

/** Kept as long as the tab, so that a reload finds it too. */
export function keepPlace(visit: string, place: ReadingPlace) {
  try {
    window.sessionStorage.setItem(keyOf(visit), String(place));
  } catch {
    // Full or refused: going back shows the end.
  }
}

/** Its end, unless it was left somewhere else. */
export function keptPlace(visit: string): ReadingPlace {
  try {
    const offset = Number(window.sessionStorage.getItem(keyOf(visit)) ?? "end");
    return Number.isFinite(offset) ? offset : "end";
  } catch {
    return "end";
  }
}
