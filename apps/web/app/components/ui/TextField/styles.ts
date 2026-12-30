const FIELD_BOX =
  "w-full min-w-[0] bg-surface font-base text-field font-medium text-ink placeholder:text-muted";

// The line of a field is inside its edge, where no sheet or neighbour can cut
// it; a shadow, because an outline is rounded down to a whole pixel, with a
// transparent outline that forced colors draw.

/**
 * On a page. The line of a refused field is red and stays so in focus, which a
 * refused submit gives it: the ring outside is then what tells the focus.
 */
export const TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-field p-(--pad-input) not-aria-invalid:focus-visible:inset-ring-(length:--border-field) not-aria-invalid:focus-visible:inset-ring-dock not-aria-invalid:focus-visible:outline-hidden aria-invalid:inset-ring-(length:--border-field) aria-invalid:inset-ring-urgent aria-invalid:focus-visible:outline-2 aria-invalid:focus-visible:outline-offset-2 aria-invalid:focus-visible:outline-focus`;

/**
 * In a sheet, where the field is a card like the options are. A refused one is
 * told by the error under it alone.
 */
export const SHEET_TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-lg p-xl focus-visible:inset-ring-(length:--border-field) focus-visible:inset-ring-dock focus-visible:outline-hidden`;

/**
 * The line of the focus around a box that holds the control and more: its label,
 * its toolbar, an icon. The control in it draws no focus of its own.
 */
export const FIELD_AROUND_CLASS =
  "has-[:is(input,textarea):focus-visible]:inset-ring-(length:--border-field) has-[:is(input,textarea):focus-visible]:inset-ring-dock has-[:is(input,textarea):focus-visible]:outline-hidden";
