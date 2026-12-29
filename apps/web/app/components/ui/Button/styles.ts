/**
 * The button steps. The icon-only step is `IconButton`.
 *
 * - `primary` — a form's or a dialog's main action, on the dark fill
 * - `primary-sm` — the same action in an editor's header
 * - `secondary` — the white action beside or under a primary one, on the canvas
 * - `quiet` — the canvas-coloured action on a white card
 * - `chip` / `chip-current` — a pill in a row of actions or filters, and the
 *   chosen or main one of the row
 * - `text` — a bare word of body size (キャンセル)
 * - `text-sm` / `text-sm-muted` — a bare word beside a heading or under a row
 * - `text-sm-danger` — the same for what cannot be undone
 */
export type ButtonVariant =
  | "primary"
  | "primary-sm"
  | "secondary"
  | "quiet"
  | "chip"
  | "chip-current"
  | "text"
  | "text-sm"
  | "text-sm-muted"
  | "text-sm-danger";

// Hover goes through `not-disabled:` rather than `enabled:` so the same string
// serves `<a>`, which never matches `:enabled`.
const BASE =
  "inline-flex cursor-pointer items-center justify-center gap-sm whitespace-nowrap font-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default";

const BLOCK = "rounded-lg p-(--pad-btn) text-body font-semibold";
const DARK =
  "bg-dock text-surface focus-visible:outline-focus not-disabled:hover:bg-dock-hover disabled:bg-line disabled:text-muted";
const LIGHT =
  "bg-surface text-ink focus-visible:outline-focus not-disabled:hover:bg-sheet disabled:text-muted";
const CHIP = "rounded-full p-(--pad-chip) text-control font-medium";
const BARE =
  "rounded-sm bg-transparent py-xs focus-visible:outline-focus disabled:text-muted";

const VARIANT = {
  primary: `${BLOCK} ${DARK}`,
  "primary-sm": `rounded-lg p-(--pad-btn-sm) text-body font-semibold ${DARK}`,
  secondary: `${BLOCK} ${LIGHT}`,
  quiet: `${BLOCK} bg-canvas text-ink focus-visible:outline-focus not-disabled:hover:bg-line disabled:text-muted`,
  chip: `${CHIP} ${LIGHT}`,
  "chip-current": `${CHIP} ${DARK}`,
  text: `${BARE} text-body font-medium text-ink not-disabled:hover:text-muted`,
  "text-sm": `${BARE} text-control font-medium text-ink not-disabled:hover:text-muted`,
  "text-sm-muted": `${BARE} text-control font-medium text-muted not-disabled:hover:text-ink`,
  "text-sm-danger":
    "rounded-sm bg-transparent py-xs text-control font-medium text-urgent focus-visible:outline-focus-danger not-disabled:hover:underline disabled:text-muted",
} as const satisfies Record<ButtonVariant, string>;

/** The classes of one button step, shared by `Button` and `ButtonLink`. */
export const buttonClassName = (variant: ButtonVariant): string =>
  `${BASE} ${VARIANT[variant]}`;
