"use client";

import { createLink } from "@tanstack/react-router";
import {
  type ComponentPropsWithRef,
  createContext,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import {
  IconButton,
  type IconButtonPlacement,
} from "@/components/ui/IconButton";
import { SheetDialog } from "@/components/ui/SheetDialog";

const CloseMenu = createContext<(() => void) | null>(null);

const useCloseMenu = (): (() => void) => {
  const close = useContext(CloseMenu);
  if (close === null) {
    throw new Error("An action menu item must be drawn inside an ActionMenu");
  }
  return close;
};

const triggerIcon = (
  placement: IconButtonPlacement,
): Readonly<{ icon: IconName; wideIcon?: IconName }> =>
  placement === "round"
    ? { icon: "more-detail", wideIcon: "more" }
    : { icon: "more" };

export type ActionMenuProps = Readonly<{
  /** The trigger's accessible name and the sheet's title (「メモの操作」). */
  label: string;
  placement: IconButtonPlacement;
  /** `ActionMenuItem` / `ActionMenuLink` elements, in menu order. */
  children: ReactNode;
  /**
   * Controlled open state, for a menu that also opens from somewhere else
   * (a right click or a long press on its card). Leave both out and the menu
   * keeps its own.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Leaves the `…` out, for a menu opened only from outside it. */
  hideTrigger?: boolean;
}>;

/**
 * The `…` of a memo, a topic or a document and the sheet it opens. The
 * sheet closes on the ×, on Escape, on a press outside it and on choosing an
 * item; focus goes back to the trigger.
 */
export function ActionMenu({
  label,
  placement,
  children,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: ActionMenuProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const trigger = useRef<HTMLButtonElement>(null);
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      {hideTrigger ? null : (
        <IconButton
          ref={trigger}
          {...triggerIcon(placement)}
          label={label}
          placement={placement}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        />
      )}
      {open ? (
        <CloseMenu.Provider value={close}>
          <SheetDialog title={label} onClose={close}>
            <ul className="flex flex-col gap-md">{children}</ul>
          </SheetDialog>
        </CloseMenu.Provider>
      ) : null}
    </>
  );
}

/**
 * The `…` of a page's header while what its menu is about loads: it stands in
 * its place from the start and does not answer yet.
 */
export function ActionMenuPending({ label }: Readonly<{ label: string }>) {
  return (
    <IconButton
      {...triggerIcon("round")}
      label={label}
      placement="round"
      aria-haspopup="dialog"
      aria-disabled
    />
  );
}

/**
 * - `neutral` — an ordinary action
 * - `danger` — the destructive one (削除), red; it confirms before it runs
 */
export type ActionMenuItemTone = "neutral" | "danger";

const ITEM_CLASS =
  "flex min-h-option w-full cursor-pointer items-center gap-lg rounded-md px-md text-left font-base text-body font-medium transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus";

export type ActionMenuItemProps = Readonly<{
  icon: IconName;
  children: string;
  tone?: ActionMenuItemTone;
  /** Runs once the menu has closed and focus is back on the trigger. */
  onSelect: () => void;
}>;

/** An action in an `ActionMenu`. */
export function ActionMenuItem({
  icon,
  children,
  tone = "neutral",
  onSelect,
}: ActionMenuItemProps) {
  const close = useCloseMenu();
  return (
    <li>
      <button
        type="button"
        className={ITEM_CLASS}
        onClick={() => {
          close();
          onSelect();
        }}
      >
        <Icon name={icon} size="lg" />
        <span className={tone === "danger" ? "text-urgent" : "text-ink"}>
          {children}
        </span>
      </button>
    </li>
  );
}

type MenuAnchorProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children"
> &
  Readonly<{ icon: IconName; children: string }>;

// See `ButtonLink`: the router's merged `className` / `style` are overwritten.
// The click stays the router's own; the menu closes on it as it bubbles.
function MenuAnchor({ icon, children, ...rest }: MenuAnchorProps) {
  const close = useCloseMenu();
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click is the anchor's, bubbling; Enter on it arrives as the same click
    <li onClick={close}>
      <a {...rest} className={ITEM_CLASS} style={undefined}>
        <Icon name={icon} size="lg" />
        {children}
      </a>
    </li>
  );
}

/** A destination in an `ActionMenu` (履歴): `Link`'s typed props and the words. */
export const ActionMenuLink = createLink(MenuAnchor);
