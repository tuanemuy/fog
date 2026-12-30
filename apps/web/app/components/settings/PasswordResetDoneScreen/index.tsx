import type { ReactNode } from "react";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

/**
 * P-03 after the reset, around its lists. With connections to go over it is
 * drawn closer and higher up; without one it has room.
 */
export function PasswordResetDoneScreen({
  connected,
  children,
}: Readonly<{ connected: boolean; children: ReactNode }>) {
  return (
    <div
      className={connected ? "lg:min-h-auth-done" : "lg:min-h-auth-done-clear"}
    >
      <AuthTitle
        dense={connected}
        lead="心当たりのない連携や接続を解除してください。"
      >
        再設定が完了しました
      </AuthTitle>
      <div
        className={`flex flex-col lg:mt-xl lg:gap-xl lg:pt-lg ${connected ? "mt-md gap-lg pt-md" : "mt-xl gap-xl pt-2xl"}`}
      >
        {children}
      </div>
    </div>
  );
}

/** The same screen while its lists are on their way. */
export function PasswordResetDonePending() {
  return (
    <PasswordResetDoneScreen connected={false}>
      <SkeletonCards />
    </PasswordResetDoneScreen>
  );
}
