/**
 * Where an icon-only control sits, which decides its box.
 *
 * - `round` — a header or a sheet: the white disc
 * - `bare` — beside text (a memo's `…`, an input's clear): the glyph alone,
 *   with a pressable area reaching past it
 * - `field` — over the end of a text field: `bare`, in grey
 */
export type IconButtonPlacement = "round" | "bare" | "field";

const BASE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-default disabled:text-dock-idle";

const PLACEMENT = {
  round: "size-action bg-surface text-ink not-disabled:hover:bg-sheet",
  bare: "-m-sm p-sm text-ink not-disabled:hover:bg-hover",
  field: "-m-sm p-sm text-muted not-disabled:hover:bg-hover",
} as const satisfies Record<IconButtonPlacement, string>;

/** Shared by `IconButton` and `IconButtonLink`. */
export const iconButtonClassName = (placement: IconButtonPlacement): string =>
  `${BASE} ${PLACEMENT[placement]}`;
