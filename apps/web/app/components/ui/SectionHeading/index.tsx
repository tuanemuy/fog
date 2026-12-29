import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * - `new` — the orange star (今日, 進行中)
 * - `done` — the green check (完了済み)
 * - `live` — the green dot (有効な接続)
 */
export type SectionMark = "new" | "done" | "live";

export type SectionHeadingProps = Readonly<{
  children: ReactNode;
  id?: string;
  level?: 2 | 3;
  mark?: SectionMark;
  /** The one control at the heading's right end. */
  action?: ReactNode;
}>;

function Mark({ mark }: Readonly<{ mark: SectionMark }>) {
  switch (mark) {
    case "new":
      return (
        <span className="flex shrink-0 text-new">
          <Icon name="star" size="lg" />
        </span>
      );
    case "done":
      return (
        <span className="flex size-icon-lg shrink-0 items-center justify-center">
          <span className="flex size-mark items-center justify-center rounded-full bg-done">
            <Icon name="check" size="sm" />
          </span>
        </span>
      );
    case "live":
      return <span className="size-dot shrink-0 rounded-full bg-done" />;
  }
}

/** The heading of a block of the screen: a day, a list, a group of settings. */
export function SectionHeading({
  children,
  id,
  level = 2,
  mark,
  action,
}: SectionHeadingProps) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="flex min-h-line items-center justify-between gap-md">
      <Heading
        id={id}
        className="flex min-w-[0] items-center gap-md font-base text-section font-medium tracking-latin text-ink wrap-anywhere"
      >
        {mark === undefined ? null : <Mark mark={mark} />}
        {children}
      </Heading>
      {action === undefined ? null : (
        <div className="flex shrink-0 items-center">{action}</div>
      )}
    </div>
  );
}
