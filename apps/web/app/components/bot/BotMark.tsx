/** The product's mark alone, for what the bot said: decorative beside its name. */
export function BotMark({ disc = false }: Readonly<{ disc?: boolean }>) {
  const mark = (
    <svg
      viewBox="3 10 26 20"
      aria-hidden="true"
      className="block w-icon-lg shrink-0 text-ink"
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
  return disc ? (
    <span className="flex size-brand shrink-0 items-center justify-center rounded-full bg-surface">
      {mark}
    </span>
  ) : (
    mark
  );
}
