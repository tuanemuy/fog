// The box of every one-line field: a white field with no border, ringed
// on focus and lined red while invalid.
const FIELD_BOX =
  "w-full min-w-[0] bg-surface font-base text-field font-medium text-ink placeholder:text-muted aria-invalid:outline-1 aria-invalid:outline-urgent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** On a page. */
export const TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-field p-(--pad-input)`;

/** In a sheet, where the field is a card like the options are. */
export const SHEET_TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-lg p-xl`;
