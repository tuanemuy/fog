// The focus of every field is a line inside its edge, where no sheet or
// neighbour can cut it; a shadow, because an outline is rounded down to a whole
// pixel, with a transparent outline that forced colors draw. It is the one line
// a field has: an invalid field is told by the error under it.
const FIELD_BOX =
  "w-full min-w-[0] bg-surface font-base text-field font-medium text-ink placeholder:text-muted focus-visible:inset-ring-(length:--border-field) focus-visible:inset-ring-dock focus-visible:outline-hidden";

/** On a page. */
export const TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-field p-(--pad-input)`;

/** In a sheet, where the field is a card like the options are. */
export const SHEET_TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-lg p-xl`;

/**
 * The same line around a box that holds the control and more: its label, its
 * toolbar, an icon. The control in it draws no focus of its own.
 */
export const FIELD_AROUND_CLASS =
  "has-[:is(input,textarea):focus-visible]:inset-ring-(length:--border-field) has-[:is(input,textarea):focus-visible]:inset-ring-dock has-[:is(input,textarea):focus-visible]:outline-hidden";
