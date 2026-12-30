"use client";

import {
  createContext,
  type ReactNode,
  use,
  useContext,
  useDeferredValue,
} from "react";
import { beganAt } from "@/presentation/madeHere";

const LoadContext = createContext<number | null>(null);

/** Says when the load began that what is under it came from. */
export const LoadProvider = LoadContext.Provider;

/**
 * `Deferred`, for a screen that lays its own changes over what it is given:
 * while a new load is on its way the last content stays, and so does the time
 * that content's load began (`begun`).
 */
export function Loaded({ promise }: Readonly<{ promise: Promise<ReactNode> }>) {
  const shown = useDeferredValue(promise);
  const content = use(shown);
  return <LoadProvider value={beganAt(shown)}>{content}</LoadProvider>;
}

/**
 * When the load of what is drawn began, to be compared with when something was
 * done here.
 */
export function useLoadedAt(): number {
  const loadedAt = useContext(LoadContext);
  if (loadedAt === null) {
    throw new Error("What a load brought must be drawn inside a Loaded");
  }
  return loadedAt;
}
