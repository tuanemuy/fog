import type {
  AiClientConnectionView,
  CurrentUserView,
} from "@repo/core/application/identity/view";
import { providerName } from "@/components/auth/SsoButtons";
import { Avatar } from "@/components/ui/Avatar";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ArrivedGroup } from "../ArrivedGroup";
import { LogoutButton } from "../LogoutButton";
import { SettingsRow } from "../SettingsRow";

/** 「メールアドレス、Google」 — the login methods in one line. */
export function loginMethodsLabel(user: CurrentUserView): string {
  return user.credentials
    .filter((c) => c.usableForLogin)
    .map((c) => (c.kind === "email" ? "メールアドレス" : providerName(c.label)))
    .join("、");
}

export function aiClientsLabel(
  connections: readonly AiClientConnectionView[],
): string {
  const names = connections
    .filter((c) => c.status === "active")
    .map((c) => c.clientName);
  return names.length === 0 ? "接続なし" : names.join("、");
}

export type SettingsMenuProps = Readonly<{
  user: CurrentUserView;
  aiConnections: readonly AiClientConnectionView[];
}>;

/**
 * P-13: whose account this is, and every setting with what it is now, each
 * leading to a screen of its own. The trash is reached from here on a narrow
 * screen, whose dock does not carry it.
 */
export function SettingsMenu({ user, aiConnections }: SettingsMenuProps) {
  const retention = `${user.trashRetentionDays}日`;
  return (
    <div className="flex flex-1 flex-col gap-md lg:-mt-sm lg:pb-sm">
      <ArrivedGroup />
      <div className="flex items-center gap-lg rounded-lg bg-surface p-xl font-base">
        <Avatar email={user.email} size="lg" />
        <div className="min-w-[0]">
          <p className="text-label font-medium wrap-anywhere">{user.email}</p>
          <p className="mt-xs text-meta font-regular text-muted">
            個人アカウント
          </p>
        </div>
      </div>
      <section
        aria-labelledby="settings-account"
        className="flex flex-col gap-md pt-sm lg:pt-lg"
      >
        <SectionHeading id="settings-account">アカウント</SectionHeading>
        <SettingsRow
          to="/settings/login-methods"
          icon="shield"
          name="ログイン方法"
          current={loginMethodsLabel(user)}
        />
        <SettingsRow
          to="/settings/ai-clients"
          icon="chat"
          iconShape="square"
          name="AI クライアント"
          current={aiClientsLabel(aiConnections)}
        />
      </section>
      <section
        aria-labelledby="settings-data"
        className="flex flex-col gap-md pt-sm lg:pt-lg"
      >
        <SectionHeading id="settings-data">データ管理</SectionHeading>
        <div className="flex flex-col lg:hidden">
          <SettingsRow
            to="/trash"
            icon="delete"
            name="ゴミ箱"
            current={`保持期間　${retention}`}
          />
        </div>
        <SettingsRow
          to="/settings/retention"
          icon="moon"
          name="ゴミ箱の保持期間"
          current={retention}
        />
        <SettingsRow
          to="/settings/export"
          icon="settings"
          name="エクスポート"
          current="Markdown で書き出す"
        />
      </section>
      <div className="mt-auto pt-xs">
        <LogoutButton userId={user.userId} />
      </div>
    </div>
  );
}
