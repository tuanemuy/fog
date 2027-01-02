import type { ReactNode } from "react";

export type ResultCardProps = Readonly<{
  title: string;
  description: string;
  /** The one control, as wide as the card (`primary-lg`). */
  action: ReactNode;
  /** The title is the page's `h1` (`usePageHeadingOwner`). */
  asPageHeading?: boolean;
}>;

const TITLE_CLASS = "text-result font-semibold tracking-title wrap-anywhere";

/**
 * What stands where a whole screen would have: it could not be read. The card
 * carries a shadow and never grows past a narrow screen's width. A list with
 * nothing in it is an `EmptyList`.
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
