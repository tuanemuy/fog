"use client";

import { Link } from "@tanstack/react-router";
import { BrandLockup } from "@/components/layout/BrandLockup";
import { NAV_ITEMS } from "@/components/layout/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";

/** Whose account the shell is drawn for. */
export type ShellAccount = Readonly<{ userId: string; email: string }>;

export type SidebarProps = Readonly<{
  pathname: string;
  account: ShellAccount | null;
  /** Opens the memo editor; `null` leaves the button out. */
  onWrite: (() => void) | null;
}>;

const ITEM_CLASS =
  "flex items-center gap-lg rounded-full h-item shrink-0 px-lg font-base text-body font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The wide screen's navigation: a white card with the lockup, the
 * destinations, 「メモを書く」 and, at its foot, the account, which leads to
 * the settings.
 */
export function Sidebar({ pathname, account, onWrite }: SidebarProps) {
  return (
    <div className="flex h-full flex-col overflow-y-auto rounded-xl bg-surface px-lg py-2xl">
      <Link
        to="/"
        aria-label="fog タイムライン"
        className="flex h-brand shrink-0 items-center self-start rounded-md px-sm focus-visible:outline-2 focus-visible:outline-focus"
      >
        <BrandLockup />
      </Link>
      <nav
        aria-label="メインナビゲーション"
        className="mt-2xl flex flex-col gap-sm"
      >
        {NAV_ITEMS.map((item) => {
          const current = item.match(pathname);
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={current ? "page" : undefined}
              className={`${ITEM_CLASS} ${current ? "bg-dock text-surface" : "text-ink hover:bg-canvas"}`}
            >
              <Icon name={item.icon} size="lg" />
              <span className={current ? undefined : "text-muted"}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
      {onWrite === null ? null : (
        <button
          type="button"
          className="mt-xl flex h-item shrink-0 cursor-pointer items-center justify-center gap-sm rounded-full bg-ink px-lg font-base text-body font-medium text-surface transition-colors hover:bg-dock focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          onClick={onWrite}
        >
          <Icon name="plus" size="lg" />
          メモを書く
        </button>
      )}
      {account === null ? null : (
        <Link
          to="/settings"
          aria-label={`アカウント: ${account.email}`}
          className="mt-auto flex items-center gap-md rounded-lg p-sm transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Avatar email={account.email} size="sm" />
          <span className="min-w-[0] flex-1">
            <span className="block truncate text-body font-medium text-ink">
              {account.email}
            </span>
            <span className="block text-caption font-medium text-muted">
              個人アカウント
            </span>
          </span>
          <Icon name="more" size="lg" />
        </Link>
      )}
    </div>
  );
}
