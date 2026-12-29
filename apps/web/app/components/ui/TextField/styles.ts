// The box of every one-line field: a white field with no border. The focus is
// a line inside its edge, where no sheet or neighbour can cut it; a shadow,
// because an outline is rounded down to a whole pixel, with a transparent
// outline that forced colors draw. An invalid field is lined red until the
// focus is on it, and then has the focus line alone: the error stays under it.
const FIELD_BOX =
  "w-full min-w-[0] bg-surface font-base text-field font-medium text-ink placeholder:text-muted aria-invalid:not-focus-visible:outline-1 aria-invalid:not-focus-visible:outline-urgent focus-visible:inset-ring-(length:--border-field) focus-visible:inset-ring-dock focus-visible:outline-hidden";

/** On a page. */
export const TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-field p-(--pad-input)`;

/** In a sheet, where the field is a card like the options are. */
export const SHEET_TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-lg p-xl`;
