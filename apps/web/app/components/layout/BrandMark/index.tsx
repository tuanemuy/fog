/**
 * The mark of `BrandLockup` alone, where the row has no room for a name. It is
 * decoration: what stands with it in the markup carries the name.
 */
export function BrandMark() {
  return (
    <svg
      viewBox="4.5 12.4 23 16.4"
      width="36"
      height="26"
      aria-hidden="true"
      className="block shrink-0 text-ink"
    >
      <path
        d="M6 22H26M9.33 27.33H20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.93"
        strokeLinecap="round"
      />
      <circle cx="22" cy="15.33" r="2.93" className="fill-new" />
    </svg>
  );
}
