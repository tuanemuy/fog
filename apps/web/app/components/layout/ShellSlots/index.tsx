"use client";

import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";

// `undefined` is "no shell around this"; `null` is "the shell is there but
// its slot has not mounted yet" — the SSR pass and the first client render.
const HeaderActionsSlot = createContext<HTMLElement | null | undefined>(
  undefined,
);
const TakeoverSlot = createContext<HTMLElement | null | undefined>(undefined);
const TakeOver = createContext<((taken: boolean) => void) | null>(null);
const RailSlot = createContext<HTMLElement | null | undefined>(undefined);
const HideWriteEntry = createContext<((hidden: boolean) => void) | null>(null);
const HideRail = createContext<((hidden: boolean) => void) | null>(null);

const NO_SCROLL_CONTAINER: RefObject<HTMLElement | null> = { current: null };
const ScreenScrollContainer =
  createContext<RefObject<HTMLElement | null>>(NO_SCROLL_CONTAINER);

export type ShellSlotsProviderProps = Readonly<{
  headerActions: HTMLElement | null;
  headerTakeover: HTMLElement | null;
  onHeaderTakeover: (taken: boolean) => void;
  rail: HTMLElement | null;
  scroller: RefObject<HTMLElement | null>;
  /** Takes the dock and 「メモを書く」 away while the screen is searching. */
  onHideWriteEntry: (hidden: boolean) => void;
  /** Takes the right column away from a route that declares one. */
  onHideRail?: (hidden: boolean) => void;
  children: ReactNode;
}>;

/** Hands the shell's slots and its scroll container to the screen under it. */
export function ShellSlotsProvider({
  headerActions,
  headerTakeover,
  onHeaderTakeover,
  rail,
  scroller,
  onHideWriteEntry,
  onHideRail,
  children,
}: ShellSlotsProviderProps) {
  return (
    <HeaderActionsSlot.Provider value={headerActions}>
      <TakeoverSlot.Provider value={headerTakeover}>
        <TakeOver.Provider value={onHeaderTakeover}>
          <RailSlot.Provider value={rail}>
            <HideWriteEntry.Provider value={onHideWriteEntry}>
              <HideRail.Provider value={onHideRail ?? null}>
                <ScreenScrollContainer.Provider value={scroller}>
                  {children}
                </ScreenScrollContainer.Provider>
              </HideRail.Provider>
            </HideWriteEntry.Provider>
          </RailSlot.Provider>
        </TakeOver.Provider>
      </TakeoverSlot.Provider>
    </HeaderActionsSlot.Provider>
  );
}

function usePortalTarget(
  context: typeof HeaderActionsSlot,
  name: string,
): HTMLElement | null {
  const target = useContext(context);
  if (target === undefined) {
    throw new Error(`${name} must be drawn inside the AppShell`);
  }
  return target;
}

function createHost(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const host = document.createElement("div");
  host.className = "contents";
  return host;
}

/**
 * Draws into `target` from an element of its own. The router keeps the screen
 * that is being left, hidden, while the next one loads, and React hides what
 * is under the boundary but not what a portal has put elsewhere: the element
 * leaves the slot with its screen, and comes back if the screen does.
 */
function SlotPortal({
  target,
  children,
}: Readonly<{ target: HTMLElement | null; children: ReactNode }>) {
  const [host] = useState(createHost);
  useLayoutEffect(() => {
    if (target === null || host === null) return;
    target.appendChild(host);
    return () => {
      host.remove();
    };
  }, [target, host]);
  return target === null || host === null ? null : createPortal(children, host);
}

/**
 * Puts a screen's controls into the header the shell draws: the actions that
 * need the screen's data or state. The portal is opened once the header has
 * mounted, so the controls are not in the server HTML and appear after
 * hydration. Throws outside the shell, rather than dropping the controls
 * silently.
 */
export function HeaderActions({ children }: Readonly<{ children: ReactNode }>) {
  const target = usePortalTarget(HeaderActionsSlot, "HeaderActions");
  return <SlotPortal target={target}>{children}</SlotPortal>;
}

/**
 * Puts a screen's own row — a search field — where the shell's title stands,
 * for as long as it is mounted. The title stays the page's heading for a
 * screen reader.
 */
export function HeaderTakeover({
  children,
}: Readonly<{ children: ReactNode }>) {
  const target = usePortalTarget(TakeoverSlot, "HeaderTakeover");
  const takeOver = useContext(TakeOver);
  useLayoutEffect(() => {
    takeOver?.(true);
    return () => takeOver?.(false);
  }, [takeOver]);
  return <SlotPortal target={target}>{children}</SlotPortal>;
}

/**
 * Puts cards into the right rail of a wide screen, for a route that declares
 * `staticData.rail`. What is only here is a shortcut: a narrower screen does
 * not draw the rail. Mounted after hydration and throwing outside the shell,
 * as `HeaderActions`.
 */
export function Rail({ children }: Readonly<{ children: ReactNode }>) {
  const target = usePortalTarget(RailSlot, "Rail");
  return <SlotPortal target={target}>{children}</SlotPortal>;
}

/**
 * Hides the dock and 「メモを書く」 while `hidden` — the timeline while it is
 * being filtered.
 */
export function useHiddenWriteEntry(hidden: boolean): void {
  const hide = useContext(HideWriteEntry);
  useLayoutEffect(() => {
    if (!hidden || hide === null) return;
    hide(true);
    return () => hide(false);
  }, [hidden, hide]);
}

/**
 * Takes the right column away while `hidden`, and with it centres the screen's
 * own: for a route that declares `staticData.rail` and finds, once its data is
 * there, that it has nothing to put in it.
 */
export function useHiddenRail(hidden: boolean): void {
  const hide = useContext(HideRail);
  useLayoutEffect(() => {
    if (!hidden || hide === null) return;
    hide(true);
    return () => hide(false);
  }, [hidden, hide]);
}

/**
 * The element the screen scrolls in — the shell's own, not the window.
 * Read `.current` in an effect: by then it has mounted. Outside the shell it
 * stays `null`, which an `IntersectionObserver` reads as the viewport.
 */
export function useScreenScrollContainer(): RefObject<HTMLElement | null> {
  return useContext(ScreenScrollContainer);
}
