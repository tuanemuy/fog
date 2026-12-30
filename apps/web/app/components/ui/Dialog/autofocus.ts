/**
 * The ref of the control a dialog opens on, for one that is there to be typed
 * into; without it the dialog opens on the box around its content. React runs
 * its `autoFocus` prop as a `focus()` before the dialog opens, which
 * `showModal()` then overrides, so the attribute `showModal()` reads is written
 * here. A ref is attached before the effect that opens it.
 */
export function opensDialogOn(node: HTMLElement | null): void {
  node?.setAttribute("autofocus", "");
}
