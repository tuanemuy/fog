import type { ReactNode } from "react";

export type ResultCardProps = Readonly<{
  title: string;
  description: string;
  /** The one control, as wide as the card (`primary-lg`). */
  action: ReactNode;
  /** The title is the page's `h1` (`usePageHeadingOwner`). */
  asPageHeading?: boolean;
}>;

const TITLE_CLASS = "text-result font-semibold wrap-anywhere";

/**
 * What stands where a whole screen would have: it could not be read, or there
 * is nothing on it yet. The card carries a shadow and never grows past a
 * narrow screen's width. An empty list among other things is an `EmptyState`.
 */
export function ResultCard({
  title,
  description,
  action,
  asPageHeading = false,
}: ResultCardProps) {
  return (
    <div className="flex w-full max-w-menu flex-col rounded-xl bg-surface p-(--pad-result) font-base shadow-result">
      {asPageHeading ? (
        <h1 className={TITLE_CLASS}>{title}</h1>
      ) : (
        <p className={TITLE_CLASS}>{title}</p>
      )}
      <p className="mt-sm mb-result text-control font-regular text-muted wrap-anywhere">
        {description}
      </p>
      {action}
    </div>
  );
}
