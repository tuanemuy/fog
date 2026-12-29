import { LoadingRegion } from "@/components/ui/LoadingRegion";

export type SkeletonCardsProps = Readonly<{
  /** The label is the page's `h1` (`LoadingRegion`). */
  asPageHeading?: boolean;
  /** How many: one in a picker, where the full four would not fit. */
  count?: 1 | 2 | 3 | 4;
  /** One gap between the cards at every width, as the settings have it. */
  even?: boolean;
  /** The narrow screen's gap at every width, as the topic list has it. */
  close?: boolean;
}>;

const CARDS = ["1", "2", "3", "4"] as const;

/**
 * A screen while its content streams in: four cards with a title's and a
 * line's bar, where the first items will stand. It does not animate.
 */
export function SkeletonCards({
  asPageHeading = false,
  count = 4,
  even = false,
  close = false,
}: SkeletonCardsProps) {
  return (
    <LoadingRegion asPageHeading={asPageHeading}>
      <div
        className={`flex flex-col ${even ? "gap-lg" : close ? "gap-md" : "gap-md lg:gap-xl"}`}
        data-skeleton=""
      >
        {CARDS.slice(0, count).map((card) => (
          <div
            key={card}
            className="flex flex-col gap-md rounded-xl bg-surface p-lg"
          >
            <span className="block h-bar-title w-bar-title-w max-w-full rounded-sm bg-canvas" />
            <span className="block h-bar-line w-bar-line-w max-w-full rounded-sm bg-canvas" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

const ROWS = ["1", "2", "3", "4"] as const;

/** Rows on the bare canvas instead of cards, for a list that has no cards. */
export function SkeletonRows() {
  return (
    <LoadingRegion>
      <div className="flex flex-col" data-skeleton="">
        {ROWS.map((row) => (
          <div
            key={row}
            className="flex flex-col gap-md border-b border-line py-lg"
          >
            <span className="flex justify-between">
              <span className="block h-bar-line w-1/6 rounded-full bg-line" />
              <span className="block h-bar-line w-1/6 rounded-full bg-line" />
            </span>
            <span className="block h-bar-line w-4/5 rounded-full bg-line" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
