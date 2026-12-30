"use client";

import {
  createContext,
  type ReactNode,
  use,
  useContext,
  useDeferredValue,
  useMemo,
  useState,
} from "react";

const LoadContext = createContext<number | null>(null);

/** The load that what is under it came from. */
export const LoadProvider = LoadContext.Provider;

/**
 * `Deferred`, with the load it is of: while a new one is on its way the last
 * content stays, and so does that content's own `loadId`. `loadId` is when the
 * load began, by the browser's clock.
 */
export function Loaded({
  promise,
  loadId,
}: Readonly<{ promise: Promise<ReactNode>; loadId: number }>) {
  const load = useDeferredValue(
    useMemo(() => ({ promise, loadId }), [promise, loadId]),
  );
  const content = use(load.promise);
  return <LoadProvider value={load.loadId}>{content}</LoadProvider>;
}

export function useLoadId(): number {
  const loadId = useContext(LoadContext);
  if (loadId === null) {
    throw new Error("What a load brought must be drawn inside a Loaded");
  }
  return loadId;
}

/**
 * When the load of what is drawn began, to be compared with when something was
 * done here. The first one a visit sees comes from the server or the cache, and
 * is older than anything done here whatever it says.
 */
export function useLoadedAt(): number {
  const loadId = useLoadId();
  const [first] = useState(loadId);
  return loadId === first ? Number.NEGATIVE_INFINITY : loadId;
}
