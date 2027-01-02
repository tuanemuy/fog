import type { ReactNode } from "react";

/**
 * A list with nothing in it: what is missing, in one short sentence in the
 * middle of the list's place, over at most one control. It stands on the
 * canvas without a card. A missing target is an `EmptyState`.
 */
export function EmptyList({
  children,
  action,
}: Readonly<{ children: ReactNode; action?: ReactNode }>) {
  return (
    <div className="flex flex-col items-center gap-lg pt-blank text-center font-base">
      <p className="text-body font-medium text-muted wrap-anywhere">
        {children}
      </p>
      {action}
    </div>
  );
}
