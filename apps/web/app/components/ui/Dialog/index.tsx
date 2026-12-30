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
  /**
   * Escape reaches this, and so does a press on the backdrop — except in an
   * `editor`, where a stray press would cost what was written.
   */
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
// layout says where it stands instead. On a phone a card and a sheet keep the
// screen's own gutter on both sides, so nothing caps them there — and `none` is
// said out loud, because the browser caps a modal below that width itself.
const LAYOUT = {
  card: {
    dialog: "m-auto w-floating max-w-none sm:max-w-confirm",
    box: "max-h-dvh overflow-y-auto rounded-xl bg-surface p-2xl",
  },
  sheet: {
    dialog: "m-auto w-floating max-w-none max-lg:mb-safe-inset sm:max-w-menu",
    box: "max-h-[85dvh] overflow-y-auto rounded-xl bg-sheet p-xl",
  },
  editor: {
    dialog:
      "m-[0] h-dvh w-full max-w-none lg:mx-auto lg:mt-[16.5dvh] lg:h-auto lg:max-w-editor",
    box: "flex h-full flex-col bg-canvas px-gutter pt-safe-top pb-safe-inset lg:h-auto lg:max-h-[75dvh] lg:rounded-xl lg:bg-surface lg:p-2xl",
  },
} as const satisfies Record<
  DialogLayout,
  Readonly<{ dialog: string; box: string }>
>;

/**
 * Opens the dialog with the focus on the control `opensDialogOn` marked or,
 * with none, on the box around everything. Left to itself `showModal()` takes
 * the first control instead — a sheet's × — and draws its focus ring on a
 * press that never asked for one. From the box, Tab goes to that control.
 */
function show(dialog: HTMLDialogElement, box: HTMLElement | null): void {
  // jsdom has no `showModal`; the attribute keeps the element visible there.
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  if (dialog.querySelector("[autofocus]") === null) {
    box?.focus({ preventScroll: true });
  }
}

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
  const box = useRef<HTMLDivElement>(null);
  // A click on the `<dialog>` is a press on the backdrop only if it also began
  // there. A selection dragged out of a field ends in a click on the element
  // around both ends, and a long press that opened the dialog lifts over it.
  const pressedBackdrop = useRef(false);
  // Kept from the first run: `StrictMode` runs the effect again, and by then
  // the focus is inside the dialog.
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // An unmounted dialog does not hand focus back the way `close()` does.
    opener.current ??= document.activeElement;
    show(dialog, box.current);
    return () => {
      const element = opener.current;
      if (element instanceof HTMLElement && element.isConnected) {
        element.focus({ preventScroll: true });
      }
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
        show(event.currentTarget, box.current);
        if (!locked) onClose();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const onBackdrop =
          pressedBackdrop.current && event.target === event.currentTarget;
        pressedBackdrop.current = false;
        if (onBackdrop && !locked && layout !== "editor") onClose();
      }}
    >
      <div
        ref={box}
        tabIndex={-1}
        className={`outline-none ${LAYOUT[layout].box}`}
      >
        {children}
      </div>
    </dialog>
  );
}
