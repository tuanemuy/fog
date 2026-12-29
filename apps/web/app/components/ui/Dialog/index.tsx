"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * - `card` — the white card of a confirmation, centred on every screen
 * - `sheet` — the pale card of a menu or a picker: centred on a wide screen,
 *   rising from the foot of a narrow one
 * - `editor` — the writing surface: a white card on a wide screen, the whole
 *   of a narrow one
 */
export type DialogLayout = "card" | "sheet" | "editor";

export type DialogProps = Readonly<{
  layout: DialogLayout;
  /** The id of the heading drawn inside, which names the dialog. */
  labelledBy: string;
  /** Escape and a press on the backdrop reach this. */
  onClose: () => void;
  /**
   * While what the dialog started is in flight, neither the backdrop nor
   * Escape closes it.
   */
  locked?: boolean;
  children: ReactNode;
}>;

const DIALOG_BASE =
  "max-h-none overflow-visible bg-transparent font-base text-ink backdrop:bg-scrim";

// The preflight's blanket `margin: 0` would pin a modal to the top left; each
// layout says where it stands instead.
const LAYOUT = {
  card: {
    dialog: "m-auto w-floating max-w-confirm",
    box: "max-h-dvh overflow-y-auto rounded-xl bg-surface p-2xl",
  },
  sheet: {
    dialog:
      "m-auto w-floating max-w-menu max-lg:mb-safe-inset max-lg:max-w-menu",
    box: "max-h-[85dvh] overflow-y-auto rounded-xl bg-sheet p-xl",
  },
  editor: {
    dialog:
      "m-[0] h-dvh w-full max-w-none lg:mx-auto lg:mt-[16dvh] lg:h-auto lg:max-w-editor",
    box: "flex h-full flex-col bg-canvas px-gutter pt-safe-top pb-safe-inset lg:h-auto lg:max-h-[75dvh] lg:rounded-xl lg:bg-surface lg:p-2xl",
  },
} as const satisfies Record<
  DialogLayout,
  Readonly<{ dialog: string; box: string }>
>;

/**
 * The native modal `<dialog>` every dialog of the app is built on:
 * `ConfirmDialog`, `SheetDialog` and `EditorDialog` are this with a heading
 * and controls of their own. `showModal()` runs on mount, so the caller mounts
 * it only while it is open.
 *
 * Escape is refused on the `cancel` event and handed to `onClose`, so the
 * caller may answer it with a question of its own (or, while `locked`, with
 * nothing) and the element stays shown. A browser closes a dialog on a
 * second Escape regardless; that one arrives as `close`.
 */
export function Dialog({
  layout,
  labelledBy,
  onClose,
  locked = false,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // An unmounted dialog does not hand focus back the way `close()` does.
    const opener = document.activeElement;
    // jsdom has no `showModal`; the attribute keeps the element visible there.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    // The click only detects a hit on the backdrop, which is the `<dialog>`
    // itself around the box — hence the box inside it rather than on it. The
    // keyboard path to the same cancel is the native Escape.
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    <dialog
      ref={ref}
      className={`${DIALOG_BASE} ${LAYOUT[layout].dialog}`}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        if (typeof event.currentTarget.showModal === "function") {
          event.currentTarget.showModal();
        }
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      <div className={LAYOUT[layout].box}>{children}</div>
    </dialog>
  );
}
