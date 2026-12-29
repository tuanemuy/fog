"use client";

import { Link } from "@tanstack/react-router";
import { Rail } from "@/components/layout/ShellSlots";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

const SCREENS = [
  { to: "/settings/login-methods", label: "ログイン方法" },
  { to: "/settings/ai-clients", label: "AI クライアント" },
  { to: "/settings/retention", label: "ゴミ箱の保持期間" },
  { to: "/settings/export", label: "エクスポート" },
] as const;

const LINK_CLASS =
  "flex items-center justify-between gap-md rounded-sm py-sm text-body font-medium hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The settings beside the one that is open. */
export function SettingsRail() {
  return (
    <Rail>
      <Card>
        <nav aria-label="設定の項目">
          <Link to="/settings" className={LINK_CLASS}>
            <span className="text-label">設定</span>
          </Link>
          {SCREENS.map(({ to, label }) => (
            <Link key={to} to={to} className={LINK_CLASS}>
              {label}
              <Icon name="chevron-right" size="sm" />
            </Link>
          ))}
        </nav>
      </Card>
    </Rail>
  );
}
