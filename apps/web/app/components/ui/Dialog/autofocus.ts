/**
 * The ref of the control a dialog opens on. `showModal()` focuses the first
 * focusable element — a sheet's × — unless one carries `autofocus`, and React
 * runs its `autoFocus` prop as a `focus()` before the dialog opens instead of
 * writing the attribute. A ref is attached before the effect that opens it.
 */
export function opensDialogOn(node: HTMLElement | null): void {
  node?.setAttribute("autofocus", "");
}
