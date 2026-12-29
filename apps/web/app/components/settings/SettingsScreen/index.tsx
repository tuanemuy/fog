"use client";

import type { ReactNode } from "react";
import { RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

/** The settings beside the one that is open; a group leads to its place on the list. */
function SettingsRail() {
  return (
    <Rail>
      <RailCard title="設定">
        <RailLink to="/settings" hash="settings-account">
          アカウント
        </RailLink>
        <RailLink to="/settings/login-methods">ログイン方法</RailLink>
        <RailLink to="/settings/ai-clients">AI クライアント</RailLink>
        <RailLink to="/settings" hash="settings-data">
          データ管理
        </RailLink>
      </RailCard>
    </Rail>
  );
}

/** One setting's screen: its content under the shell's header, and the rail. */
export function SettingsScreen({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <SettingsRail />
      <div className="mt-xs flex flex-1 flex-col pt-2xl lg:mt-[0] lg:pt-xl">
        {children}
      </div>
    </>
  );
}

/** The same screen while the way to it is slow: only the content is missing. */
export function SettingsPending() {
  return (
    <SettingsScreen>
      <SkeletonCards even />
    </SettingsScreen>
  );
}
