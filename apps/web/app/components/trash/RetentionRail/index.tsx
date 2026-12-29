"use client";

import { RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";

/** How long the trash keeps an item, in the right rail; `null` until it is read. */
export function RetentionRail({ days }: Readonly<{ days: number | null }>) {
  return (
    <Rail>
      <RailCard title="保持期間">
        {days === null ? null : (
          <RailLink to="/settings/retention">{`${days}日間`}</RailLink>
        )}
        <RailLink to="/settings/retention">設定で変更する</RailLink>
      </RailCard>
    </Rail>
  );
}
