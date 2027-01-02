import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

export type EmptyStateProps = Readonly<{
  /** What is not there. */
  title: string;
  /** What to do about it, in a sentence. */
  description?: string;
  /** At most one control, as wide as the card (`Button` / `ButtonLink`). */
  action?: ReactNode;
  /**
   * The title is the page's `h1`, with the same look: for a route error or
   * 404 standing in for a screen whose frame draws no heading
   * (`usePageHeadingOwner`).
   */
  asPageHeading?: boolean;
}>;

const TITLE_CLASS = "text-label font-medium wrap-anywhere";

/**
 * A missing target: a card that says so and, when there is somewhere to go,
 * one control under the words. A list with nothing in it is an `EmptyList`.
 */
export function EmptyState({
  title,
  description,
  action,
  asPageHeading = false,
}: EmptyStateProps) {
  return (
    <Card>
      {asPageHeading ? (
        <h1 className={TITLE_CLASS}>{title}</h1>
      ) : (
        <p className={TITLE_CLASS}>{title}</p>
      )}
      {description === undefined ? null : (
        <p className="mt-md text-body font-medium text-muted wrap-anywhere">
          {description}
        </p>
      )}
      {action === undefined ? null : (
        <div className="mt-md flex flex-col">{action}</div>
      )}
    </Card>
  );
}
