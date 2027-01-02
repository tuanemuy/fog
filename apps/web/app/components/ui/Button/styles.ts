/**
 * The button steps. The icon-only step is `IconButton`.
 *
 * - `primary` — a form's or a dialog's main action, on the dark fill
 * - `primary-lg` — the one action of a `ResultCard`
 * - `primary-sm` — the same action in an editor's header
 * - `primary-pill` — the same action in a page's header, beside `text-strong`
 * - `secondary` — the white action beside or under a primary one, on the canvas
 * - `google` — the white action that starts a Google sign-in, in the colours,
 *   type and gap Google's branding guidelines set rather than fog's own
 * - `quiet` — the canvas-coloured action on a white card
 * - `chip` / `chip-current` — a pill in a row of actions or filters, and the
 *   chosen or main one of the row
 * - `text` — a bare word of body size (キャンセル)
 * - `text-strong` — the same word beside a page's title
 * - `text-sm` / `text-sm-muted` — a bare word beside a heading or under a row
 * - `text-sm-danger` — the same for what cannot be undone
 */
export type ButtonVariant =
  | "primary"
  | "primary-lg"
  | "primary-sm"
  | "primary-pill"
  | "secondary"
  | "google"
  | "quiet"
  | "chip"
  | "chip-current"
  | "text"
  | "text-strong"
  | "text-sm"
  | "text-sm-muted"
  | "text-sm-danger";

// Hover goes through `not-disabled:` rather than `enabled:` so the same string
// serves `<a>`, which never matches `:enabled`.
const FRAME =
  "inline-flex cursor-pointer items-center justify-center select-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default";
const BASE = `${FRAME} gap-sm font-base transition-colors`;

const BLOCK =
  "rounded-control p-(--pad-btn) text-body font-semibold tracking-latin";
// A button whose own action is running is disabled and still dark: what is pale
// is what cannot be pressed yet.
const DARK =
  "bg-dock text-surface focus-visible:outline-focus not-disabled:hover:bg-dock-hover disabled:not-aria-busy:bg-line disabled:not-aria-busy:text-muted";
const LIGHT =
  "bg-surface text-ink focus-visible:outline-focus not-disabled:hover:bg-sheet disabled:text-muted";
// The hover darkens the line and leaves the fill: Google's logo may only stand
// on white.
const GOOGLE =
  "gap-google rounded-control bg-google-fill p-(--pad-google) font-google text-google font-medium text-google-ink inset-ring inset-ring-google-line transition-shadow focus-visible:outline-focus not-disabled:hover:inset-ring-google-ink";
const CHIP =
  "min-w-chip rounded-full p-(--pad-chip) text-control font-medium tracking-latin";
const BARE = "rounded-sm bg-transparent py-xs focus-visible:outline-focus";

const VARIANT = {
  primary: `${BLOCK} ${DARK}`,
  "primary-lg": `rounded-control p-(--pad-btn-lg) text-body font-semibold tracking-latin ${DARK}`,
  "primary-sm": `min-w-submit rounded-control p-(--pad-btn-sm) text-body font-semibold tracking-latin ${DARK}`,
  "primary-pill": `min-w-pill rounded-full p-(--pad-btn-pill) text-body font-semibold tracking-latin ${DARK}`,
  secondary: `${BLOCK} ${LIGHT}`,
  google: GOOGLE,
  quiet: `${BLOCK} bg-canvas text-ink focus-visible:outline-focus not-disabled:hover:bg-line disabled:text-muted`,
  chip: `${CHIP} ${LIGHT}`,
  "chip-current": `${CHIP} ${DARK}`,
  text: `${BARE} text-body font-medium text-ink not-disabled:hover:text-muted disabled:opacity-35`,
  "text-strong": `${BARE} text-body font-semibold tracking-latin text-ink not-disabled:hover:text-muted disabled:opacity-35`,
  "text-sm": `${BARE} text-control font-medium text-ink not-disabled:hover:text-muted disabled:text-muted`,
  "text-sm-muted": `${BARE} text-control font-medium text-muted not-disabled:hover:text-ink`,
  "text-sm-danger":
    "rounded-sm bg-transparent py-xs text-control font-medium text-urgent focus-visible:outline-focus-danger not-disabled:hover:underline disabled:text-muted",
} as const satisfies Record<ButtonVariant, string>;

/** The classes of one button step, shared by `Button` and `ButtonLink`. */
export const buttonClassName = (variant: ButtonVariant): string =>
  `${variant === "google" ? FRAME : BASE} ${VARIANT[variant]}`;
