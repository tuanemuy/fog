import type { ParsedLocation } from "@tanstack/react-router";

/**
 * Where a conversation is read: following its end, or with the top of a message
 * at a distance from the top of the frame. A height would not do: the messages
 * above and the notices below are not the same on every visit.
 */
export type ReadingPlace = "end" | Readonly<{ message: string; top: number }>;

/** The visit a location is, which going back to it returns to. */
export const visitOf = (location: ParsedLocation) =>
  location.state.__TSR_key ?? location.href;

const keyOf = (visit: string) => `fog:conversation-place:${visit}`;

/** Kept as long as the tab, so that a reload finds it too. */
export function keepPlace(visit: string, place: ReadingPlace) {
  try {
    window.sessionStorage.setItem(keyOf(visit), JSON.stringify(place));
  } catch {
    // Full or refused: the next visit goes without.
  }
}

/** Its end, unless it was left somewhere else. */
export function keptPlace(visit: string): ReadingPlace {
  try {
    return JSON.parse(
      window.sessionStorage.getItem(keyOf(visit)) ?? '"end"',
    ) as ReadingPlace;
  } catch {
    return "end";
  }
}
