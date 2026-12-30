export type AvatarProps = Readonly<{ email: string; size: "sm" | "lg" }>;

const SIZE = {
  sm: "size-avatar bg-canvas text-body",
  lg: "size-avatar-lg bg-canvas text-section",
} as const;

/** The account's mark: the first letter of its address on a disc. */
export function Avatar({ email, size }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-base font-semibold tracking-latin uppercase text-ink ${SIZE[size]}`}
    >
      {email.slice(0, 1)}
    </span>
  );
}
