import type { ReactElement } from "react";

type IconShape = Readonly<{ viewBox: string; body: ReactElement }>;

const stroke = {
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

// The line art, one entry per drawing. Each glyph is drawn once and sized
// by `IconSize`.
const ICONS = {
  back: {
    viewBox: "0 0 20 20",
    body: <path d="M12.5 4L6.5 10L12.5 16" strokeWidth="1.8" {...stroke} />,
  },
  // The way back of a detail screen's header on a narrow screen: taller and
  // lighter than the one of a row or a calendar.
  "back-detail": {
    viewBox: "1.04 1.04 20 20",
    body: (
      <path
        d="M13.8 3.68L6.44 11.04L13.8 18.4"
        strokeWidth="1.38"
        {...stroke}
      />
    ),
  },
  edit: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M13.5 3.5L16.5 6.5L7 16H4V13L13.5 3.5Z"
        strokeWidth="1.6"
        {...stroke}
      />
    ),
  },
  history: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle cx="10" cy="10" r="7.5" strokeWidth="1.5" {...stroke} />
        <path d="M10 6V10L12.5 11.5" strokeWidth="1.5" {...stroke} />
      </>
    ),
  },
  delete: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M4 6H16M8 6V4.5C8 4 8.4 3.5 9 3.5H11C11.6 3.5 12 4 12 4.5V6M6.5 6L7 16C7 16.5 7.5 17 8 17H12C12.5 17 13 16.5 13 16L13.5 6"
        strokeWidth="1.5"
        {...stroke}
      />
    ),
  },
  plus: {
    viewBox: "0 0 20 20",
    body: <path d="M10 4V16M4 10H16" strokeWidth="1.7" {...stroke} />,
  },
  minus: {
    viewBox: "0 0 20 20",
    body: <path d="M4 10H16" strokeWidth="1.6" {...stroke} />,
  },
  close: {
    viewBox: "0 0 20 20",
    body: <path d="M5 5L15 15M15 5L5 15" strokeWidth="1.7" {...stroke} />,
  },
  check: {
    viewBox: "0 0 20 20",
    body: <path d="M4 10.5L8.5 15L16 5.5" strokeWidth="1.8" {...stroke} />,
  },
  more: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle cx="3.75" cy="10" r="1.75" fill="currentColor" />
        <circle cx="10" cy="10" r="1.75" fill="currentColor" />
        <circle cx="16.25" cy="10" r="1.75" fill="currentColor" />
      </>
    ),
  },
  // The `…` of the same header.
  "more-detail": {
    viewBox: "1.04 1.04 20 20",
    body: (
      <path
        d="M3.68 11.04H4.6M10.12 11.04H11.04M16.56 11.04H17.48"
        strokeWidth="1.38"
        {...stroke}
      />
    ),
  },
  jump: {
    viewBox: "0 0 20 20",
    body: <path d="M5 15L15 5M15 12.5V5H7.5" strokeWidth="1.8" {...stroke} />,
  },
  arrow: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M3.3 10H16.7M11.7 15L16.7 10L11.7 5"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  "chevron-right": {
    viewBox: "0 0 20 20",
    body: <path d="M7 4L14 10L7 16" strokeWidth="3" {...stroke} />,
  },
  // The light one at the end of a settings row.
  "chevron-row": {
    viewBox: "0 0 18.4 18.4",
    body: (
      <path d="M6.9 3.83L12.27 9.2L6.9 14.57" strokeWidth="1.15" {...stroke} />
    ),
  },
  "chevron-down": {
    viewBox: "0 0 18.4 18.4",
    body: (
      <path d="M3.83 6.9L9.2 12.27L14.57 6.9" strokeWidth="1.15" {...stroke} />
    ),
  },
  // The larger, lighter glass at the head of a keyword field.
  keyword: {
    viewBox: "0 0 20.8 20.8",
    body: (
      <>
        <circle cx="9.5" cy="9.5" r="7.8" strokeWidth="1.3" {...stroke} />
        <path d="M15.8 16L19 19.1" strokeWidth="1.3" {...stroke} />
      </>
    ),
  },
  search: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle cx="9" cy="9" r="5.5" strokeWidth="1.7" {...stroke} />
        <path d="M13.5 13.5L17 17" strokeWidth="1.7" {...stroke} />
      </>
    ),
  },
  calendar: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <rect
          x="3"
          y="4.5"
          width="14"
          height="12"
          rx="2.5"
          strokeWidth="1.6"
          {...stroke}
        />
        <path d="M3 8.5H17M7 2.8V6M13 2.8V6" strokeWidth="1.6" {...stroke} />
      </>
    ),
  },
  error: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle cx="10" cy="10" r="7.5" strokeWidth="1.5" {...stroke} />
        <path d="M10 6.5V10.5M10 13.3V13.5" strokeWidth="1.6" {...stroke} />
      </>
    ),
  },
  spinner: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle
          cx="10"
          cy="10"
          r="7"
          strokeWidth="1.8"
          strokeOpacity="0.25"
          {...stroke}
        />
        <path d="M10 3A7 7 0 0 1 17 10" strokeWidth="1.8" {...stroke} />
      </>
    ),
  },
  home: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M2.5 8.3L10 2.1L17.5 8.3V17.5H12.5V11.7H7.5V17.5H2.5V8.3Z"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  grid: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M3.1 1.7H7.7A1.4 1.4 0 0 1 9.2 3.1V7.7A1.4 1.4 0 0 1 7.7 9.2H3.1A1.4 1.4 0 0 1 1.7 7.7V3.1A1.4 1.4 0 0 1 3.1 1.7ZM12.2 1.7H16.9A1.4 1.4 0 0 1 18.3 3.1V7.7A1.4 1.4 0 0 1 16.9 9.2H12.2A1.4 1.4 0 0 1 10.8 7.7V3.1A1.4 1.4 0 0 1 12.2 1.7ZM3.1 10.8H7.7A1.4 1.4 0 0 1 9.2 12.2V16.9A1.4 1.4 0 0 1 7.7 18.3H3.1A1.4 1.4 0 0 1 1.7 16.9V12.2A1.4 1.4 0 0 1 3.1 10.8ZM12.2 10.8H16.9A1.4 1.4 0 0 1 18.3 12.2V16.9A1.4 1.4 0 0 1 16.9 18.3H12.2A1.4 1.4 0 0 1 10.8 16.9V12.2A1.4 1.4 0 0 1 12.2 10.8Z"
        fill="currentColor"
      />
    ),
  },
  "grid-outline": {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M2.5 2.5H8.3V8.3H2.5V2.5ZM11.7 2.5H17.5V8.3H11.7V2.5ZM2.5 11.7H8.3V17.5H2.5V11.7ZM11.7 11.7H17.5V17.5H11.7V11.7Z"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  settings: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <circle cx="9.2" cy="5.8" r="2.5" strokeWidth="1.25" {...stroke} />
        <circle cx="13.3" cy="14.2" r="2.5" strokeWidth="1.25" {...stroke} />
        <path
          d="M2.5 5.8H6.7M11.7 5.8H17.5M2.5 14.2H10.8M15.8 14.2H17.5"
          strokeWidth="1.25"
          {...stroke}
        />
      </>
    ),
  },
  shield: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M10 2.5L16 4.7V9.5C16 13.3 13.6 16.2 10 17.5C6.4 16.2 4 13.3 4 9.5V4.7L10 2.5ZM7.4 10L9.2 11.8L12.7 8.2"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  send: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M17.2 2.8L2.8 8.3L8.9 11.1L11.7 17.2L17.2 2.8ZM17.2 2.8L8.9 11.1"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  chat: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M2.5 3.3H17.5V14.2H6.7L2.5 17.5V3.3Z"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  moon: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M17 11.4A7 7 0 1 1 8.6 3A5.5 5.5 0 0 0 17 11.4Z"
        strokeWidth="1.25"
        {...stroke}
      />
    ),
  },
  star: {
    viewBox: "0 0 20 20",
    body: (
      <path
        d="M10 1.2L12.7 6.9L18.9 7.7L14.3 12.2L15.5 18.5L10 15.4L4.5 18.5L5.7 12.2L1.1 7.7L7.3 6.9L10 1.2Z"
        fill="currentColor"
      />
    ),
  },
  eye: {
    viewBox: "0 0 20 20",
    body: (
      <>
        <path
          d="M1.8 10S4.8 4.5 10 4.5S18.2 10 18.2 10S15.2 15.5 10 15.5S1.8 10 1.8 10Z"
          strokeWidth="1.4"
          {...stroke}
        />
        <circle cx="10" cy="10" r="2.5" strokeWidth="1.4" {...stroke} />
      </>
    ),
  },
  "eye-off": {
    viewBox: "0 0 20 20",
    body: (
      <>
        <path
          d="M1.8 10S4.8 4.5 10 4.5S18.2 10 18.2 10S15.2 15.5 10 15.5S1.8 10 1.8 10Z"
          strokeWidth="1.4"
          {...stroke}
        />
        <circle cx="10" cy="10" r="2.5" strokeWidth="1.4" {...stroke} />
        <path d="M3.5 16.5L16.5 3.5" strokeWidth="1.4" {...stroke} />
      </>
    ),
  },
} as const satisfies Record<string, IconShape>;

/** Every glyph the UI may draw. Adding one is an edit to this module. */
export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as readonly IconName[];

/** The three icon steps: the dock's, the default, and beside small text. */
export type IconSize = "dock" | "lg" | "sm";

const SIZE_CLASS = {
  dock: "size-icon-dock",
  lg: "size-icon-lg",
  sm: "size-icon-sm",
} as const satisfies Record<IconSize, string>;

export type IconProps = Readonly<{ name: IconName; size: IconSize }>;

/**
 * A glyph from the closed set above, drawn in `currentColor` at one of the
 * three icon sizes.
 *
 * Always decorative (`aria-hidden`): the meaning is carried by the text next
 * to it or by the accessible name of the control around it (`IconButton`'s
 * required `label`). `data-icon` names the glyph for tests. The spinner is the
 * one glyph that moves — the spin animation in `theme.css`, which
 * `prefers-reduced-motion` stops.
 */
export function Icon({ name, size }: IconProps) {
  const { viewBox, body } = ICONS[name];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      viewBox={viewBox}
      fill="none"
      className={
        name === "spinner"
          ? `${SIZE_CLASS[size]} shrink-0 animate-spin`
          : `${SIZE_CLASS[size]} shrink-0`
      }
    >
      {body}
    </svg>
  );
}
