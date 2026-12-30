"use client";

import { HeaderActions } from "@/components/layout/ShellSlots";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { DateJump } from "../DateJump";
import type { TimelineSearch } from "../search";
import { useTimelineJump } from "../TimelineJump";

/**
 * The timeline's header controls: the calendar, and before it the way to P-11
 * on a narrow screen, where the sidebar that has it is not drawn.
 */
export function TimelineHeader({
  search,
}: Readonly<{ search: TimelineSearch }>) {
  const jumpTo = useTimelineJump(search);
  return (
    <HeaderActions>
      <span className="flex lg:hidden">
        <IconButtonLink
          to="/search"
          icon="search"
          label="検索"
          placement="round"
        />
      </span>
      <DateJump date={search.date} onJump={jumpTo} />
    </HeaderActions>
  );
}
