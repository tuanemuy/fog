import { ButtonLink } from "@/components/ui/ButtonLink";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { AiConnectionsList } from "../AiConnectionsList";
import { AiConnectionsPanel } from "../AiConnectionsPanel";
import { CredentialList } from "../CredentialList";

const loadCurrentUser = serverData(
  () => import("@repo/core/application/identity/getCurrentUser"),
  async ({ container }, { getCurrentUser }, userId: string) =>
    getCurrentUser({ container, input: { userId } }),
);

const loadAiConnections = serverData(
  () => import("@repo/core/application/identity/listAiClientConnections"),
  async ({ container }, { listAiClientConnections }, userId: string) =>
    (await listAiClientConnections({ container, input: { userId } }))
      .connections,
);

/**
 * The streamed leaf of `/password-reset/done` (P-03 after the reset): the
 * login methods with their unlink, the AI connections with their revocation,
 * and the way on to the timeline. The link-adding entry is deliberately
 * absent — this screen removes what the user does not recognise; it never
 * adds. 「すべての接続を解除」 is left out while there is none to revoke.
 */
export async function PasswordResetDoneFeed() {
  const { user, aiConnections } = await guardStreamedRender(async () => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const [user, aiConnections] = await Promise.all([
      loadCurrentUser(userId),
      loadAiConnections(userId),
    ]);
    return { user, aiConnections };
  });
  return (
    <div className="flex flex-col gap-2xl">
      <section
        aria-labelledby="reset-done-credentials"
        className="flex flex-col gap-md"
      >
        <SectionHeading id="reset-done-credentials">
          ログイン方法
        </SectionHeading>
        <CredentialList
          credentials={user.credentials}
          linkProviders={[]}
          email={user.email}
          passwordEntry={false}
        />
      </section>
      <section aria-labelledby="reset-done-ai" className="flex flex-col gap-md">
        <SectionHeading id="reset-done-ai">AI クライアント</SectionHeading>
        <AiConnectionsList connections={aiConnections} mcpUrl={null} />
        {aiConnections.length > 0 && <AiConnectionsPanel />}
      </section>
      <div className="flex flex-col">
        <ButtonLink variant="primary" to="/">
          タイムラインへ
        </ButtonLink>
      </div>
    </div>
  );
}
