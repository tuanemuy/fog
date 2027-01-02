import type { CurrentUserView } from "@repo/core/application/identity/view";
import { isNotFound, isRedirect } from "@tanstack/react-router";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { AiConnectionsList } from "../AiConnectionsList";
import { CredentialList } from "../CredentialList";
import { PasswordChangeForm } from "../PasswordChangeForm";
import { RetentionForm } from "../RetentionForm";
import { SettingsMenu } from "../SettingsMenu";
import { SettingsUnavailable } from "../SettingsUnavailable";

const loadCurrentUser = serverData(
  () => import("@repo/core/application/identity/getCurrentUser"),
  async ({ container }, { getCurrentUser }, userId: string) => ({
    user: await getCurrentUser({ container, input: { userId } }),
    ssoProviders: container.config.ssoProviders,
  }),
);

const loadAiConnections = serverData(
  () => import("@repo/core/application/identity/listAiClientConnections"),
  async ({ container }, { listAiClientConnections }, userId: string) => ({
    aiConnections: (
      await listAiClientConnections({ container, input: { userId } })
    ).connections,
    mcpUrl: new URL("/mcp", container.config.appUrl).toString(),
  }),
);

async function requireUser(): Promise<string> {
  const { requireUserId } = await import("@/presentation/currentUser");
  return requireUserId();
}

/** The password form exists only for an account that can log in with one (S-AC-07). */
export function hasPasswordCredential(user: CurrentUserView): boolean {
  return user.credentials.some((c) => c.kind === "email" && c.usableForLogin);
}

/**
 * The streamed leaf of `/settings`. The guard's redirect (no session) is
 * the only failure that leaves this component; a failure to read the
 * account degrades to {@link SettingsUnavailable}, which still lets the
 * user sign out. The guard has already logged and redacted it.
 */
export async function SettingsFeed() {
  const userId = await guardStreamedRender(requireUser);
  try {
    const { user, aiConnections } = await guardStreamedRender(async () => {
      const [{ user }, { aiConnections }] = await Promise.all([
        loadCurrentUser(userId),
        loadAiConnections(userId),
      ]);
      return { user, aiConnections };
    });
    return <SettingsMenu user={user} aiConnections={aiConnections} />;
  } catch (error) {
    if (isRedirect(error) || isNotFound(error)) throw error;
    return <SettingsUnavailable userId={userId} />;
  }
}

/** The streamed leaf of `/settings/login-methods`. */
export async function LoginMethodsFeed() {
  const { user, ssoProviders } = await guardStreamedRender(async () =>
    loadCurrentUser(await requireUser()),
  );
  return (
    <section
      aria-labelledby="settings-login-methods"
      className="flex flex-1 flex-col gap-lg"
    >
      <SectionHeading id="settings-login-methods">ログイン方法</SectionHeading>
      <CredentialList
        credentials={user.credentials}
        email={user.email}
        settings={{
          linkProviders: ssoProviders,
          passwordEntry: hasPasswordCredential(user),
        }}
      />
    </section>
  );
}

/** The streamed leaf of `/settings/password`. */
export async function PasswordFeed() {
  const { user } = await guardStreamedRender(async () =>
    loadCurrentUser(await requireUser()),
  );
  return hasPasswordCredential(user) ? (
    <PasswordChangeForm />
  ) : (
    <p className="font-base text-body font-medium text-muted">
      このアカウントにはパスワードが設定されていません。
    </p>
  );
}

/** The streamed leaf of `/settings/ai-clients`. */
export async function AiClientsFeed() {
  const { aiConnections, mcpUrl } = await guardStreamedRender(async () =>
    loadAiConnections(await requireUser()),
  );
  return (
    <section
      aria-labelledby="settings-ai-active"
      className="flex flex-col gap-lg"
    >
      <SectionHeading id="settings-ai-active" mark="done">
        有効な接続
      </SectionHeading>
      <AiConnectionsList connections={aiConnections} mcpUrl={mcpUrl} />
    </section>
  );
}

/** The streamed leaf of `/settings/retention`. */
export async function RetentionFeed() {
  const { user } = await guardStreamedRender(async () =>
    loadCurrentUser(await requireUser()),
  );
  return <RetentionForm retentionDays={user.trashRetentionDays} />;
}
