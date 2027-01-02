import type { ReactNode } from "react";

export type ResultCardProps = Readonly<{
  title: string;
  description?: string;
  /** The one control, as wide as the card (`primary-lg`). */
  action: ReactNode;
  /** The title is the page's `h1` (`usePageHeadingOwner`). */
  asPageHeading?: boolean;
  /** As wide as the column it stands in, for a screen that keeps its frame. */
  wide?: boolean;
}>;

const TITLE_CLASS = "text-result font-semibold tracking-title wrap-anywhere";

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
  wide = false,
}: ResultCardProps) {
  return (
    <div
      className={`flex w-full flex-col rounded-xl bg-surface p-(--pad-result) font-base shadow-result ${wide ? "" : "max-w-menu"}`}
    >
      {asPageHeading ? (
        <h1 className={TITLE_CLASS}>{title}</h1>
      ) : (
        <p className={TITLE_CLASS}>{title}</p>
      )}
      {description === undefined ? null : (
        <p className="mt-sm text-control font-regular text-muted wrap-anywhere">
          {description}
        </p>
      )}
      <div
        className={`flex flex-col ${description === undefined ? "mt-xl" : "mt-result"}`}
      >
        {action}
      </div>
    </div>
  );
}
