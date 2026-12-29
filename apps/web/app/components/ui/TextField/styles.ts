// The field box both text controls share: a white field with no border, ringed
// on focus and lined red while invalid.
const FIELD_BOX =
  "w-full min-w-[0] bg-surface font-base text-field font-medium text-ink placeholder:text-muted aria-invalid:outline-1 aria-invalid:outline-urgent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus read-only:text-muted disabled:text-muted";

/** One line. */
export const TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-field p-(--pad-input)`;

/** One line in a sheet, where the field is a card like the options are. */
export const SHEET_TEXT_INPUT_CLASS = `${FIELD_BOX} rounded-lg p-xl`;

/**
 * Several lines: at least two lines tall, growing with its content where the
 * browser sizes a field by its content.
 */
export const TEXT_AREA_CLASS = `${FIELD_BOX} rounded-field block min-h-[calc(2lh+2*var(--space-md))] resize-none p-(--pad-input) field-sizing-content`;
