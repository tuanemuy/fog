"use client";

import { Link } from "@tanstack/react-router";
import { DOCK_TABS, type DockTab } from "@/components/layout/navigation";
import { Icon } from "@/components/ui/Icon";

export type DockProps = Readonly<{ pathname: string; onWrite: () => void }>;

const ITEM_CLASS =
  "flex h-dock-item-h w-dock-item-w cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-surface";
const IDLE_CLASS = "text-dock-idle hover:text-surface";

function Tab({ tab, current }: Readonly<{ tab: DockTab; current: boolean }>) {
  return (
    <Link
      to={tab.to}
      aria-label={tab.label}
      aria-current={current ? "page" : undefined}
      className={`${ITEM_CLASS} ${current ? "text-surface" : IDLE_CLASS}`}
    >
      <Icon name={tab.icon} size="dock" />
    </Link>
  );
}

/**
 * The narrow screen's navigation: a dark pill at the foot of the screen with
 * the tabs as icons and, in the middle, 「メモを書く」, which opens the memo
 * editor over whichever tab is on and is never the current one itself.
 */
export function Dock({ pathname, onWrite }: DockProps) {
  return (
    <nav
      aria-label="ドック"
      className="pointer-events-auto flex items-center rounded-full bg-dock p-(--pad-dock)"
    >
      {DOCK_TABS.before.map((tab) => (
        <Tab key={tab.to} tab={tab} current={tab.to === pathname} />
      ))}
      <button
        type="button"
        aria-label="メモを書く"
        className={`${ITEM_CLASS} ${IDLE_CLASS}`}
        onClick={onWrite}
      >
        <Icon name="plus" size="dock" />
      </button>
      {DOCK_TABS.after.map((tab) => (
        <Tab key={tab.to} tab={tab} current={tab.to === pathname} />
      ))}
    </nav>
  );
}
