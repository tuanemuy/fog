import { useRouter } from "@tanstack/react-router";
import { useCallback, useSyncExternalStore } from "react";

const began = new WeakMap<object, number>();

/**
 * Notes on what a loader hands out when its load began, by the browser's clock:
 * what was changed on the screen after that is not in it, however late it
 * comes. A loader that awaits its call takes the time before that.
 */
export function begun<T extends object>(content: T, at = Date.now()): T {
  began.set(content, at);
  return content;
}

/** What the server drew into the page has no note: it is older than any change. */
export const beganAt = (content: object): number =>
  began.get(content) ?? Number.NEGATIVE_INFINITY;

/** What was confirmed on one kind of screen; `initial` is nothing yet. */
export type MadeHere<T> = Readonly<{ initial: T }>;

type Cell = { value: unknown; listeners: Set<() => void> };

const cells = new WeakMap<object, Map<object, Cell>>();

function cellOf(router: object, made: MadeHere<unknown>): Cell {
  const ofRouter = cells.get(router) ?? new Map<object, Cell>();
  cells.set(router, ofRouter);
  const cell = ofRouter.get(made) ?? {
    value: made.initial,
    listeners: new Set(),
  };
  ofRouter.set(made, cell);
  return cell;
}

/**
 * A state for the changes the server has confirmed, which outlives the screen
 * they were made on. The router keeps what the screen had loaded, and shows it
 * on the way back until its reload comes, or for good if that fails; so the
 * record of what is no longer true of it must be there as well. An answer that
 * comes after the screen was left is recorded like any other.
 *
 * It ends with the page, and does not tell one address from another: a record
 * names what it is about.
 */
export function useMadeHere<T>(
  made: MadeHere<T>,
): readonly [value: T, change: (next: (value: T) => T) => void] {
  const router = useRouter();
  const subscribe = useCallback(
    (listener: () => void) => {
      const { listeners } = cellOf(router, made);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    [router, made],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => cellOf(router, made).value as T,
    () => made.initial,
  );
  const change = useCallback(
    (next: (value: T) => T) => {
      const cell = cellOf(router, made);
      cell.value = next(cell.value as T);
      for (const listener of cell.listeners) listener();
    },
    [router, made],
  );
  return [value, change];
}
