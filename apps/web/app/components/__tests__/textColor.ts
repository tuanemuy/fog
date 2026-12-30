import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const THEME = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../styles/theme.css",
);

const COLOR_UTILITIES = new Set(
  [...readFileSync(THEME, "utf8").matchAll(/^ {2}--color-([\w-]+):/gm)].map(
    ([, name]) => `text-${name}`,
  ),
);

/**
 * The colour utility an element is drawn in at rest: its own, or the one it
 * inherits. jsdom applies no CSS; `Icon` draws in `currentColor`, so this is
 * an icon's colour as much as a word's.
 */
export function textColorOf(element: Element | null | undefined): string {
  for (let at = element ?? null; at !== null; at = at.parentElement) {
    const own = [...at.classList].filter((name) => COLOR_UTILITIES.has(name));
    if (own.length > 1) throw new Error(`two colours: ${own.join(" ")}`);
    if (own[0] !== undefined) return own[0];
  }
  throw new Error("no colour is set from here up");
}
