/**
 * Counts a string in Unicode code points, not UTF-16 code units.
 *
 * Every "N 文字" bound in the spec is a code-point bound (memo bodies,
 * client names, passwords). `String.prototype.length` counts surrogate
 * pairs twice, which silently relaxes minimums and tightens maximums for
 * text containing emoji or non-BMP scripts — on a password minimum that is
 * a real weakening. Domains that enforce a length invariant use this.
 */
export function codePointLength(value: string): number {
  let count = 0;
  for (const _ of value) count++;
  return count;
}

/** The first `max` code points: the cut that matches {@link codePointLength}. */
export function headOfCodePoints(value: string, max: number): string {
  let count = 0;
  let end = 0;
  for (const char of value) {
    if (count === max) return value.slice(0, end);
    count += 1;
    end += char.length;
  }
  return value;
}
