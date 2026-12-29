import { ButtonLink } from "@/components/ui/ButtonLink";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { guardStreamedRender } from "@/presentation/errorResponseMiddleware";
import { serverData } from "@/presentation/serverAction";
import { AiConnectionsPanel } from "../AiConnectionsPanel";
import { CredentialList } from "../CredentialList";
import { PasswordResetDoneScreen } from "../PasswordResetDoneScreen";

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
 * login methods with their unlink, the AI connections with the one control
 * that revokes them all, and the way on to the timeline. The link-adding entry
 * is deliberately absent — this screen removes what the user does not
 * recognise; it never adds.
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
  const connected = aiConnections.some((c) => c.status === "active");
  const gap = `flex flex-col lg:gap-xl ${connected ? "gap-lg" : "gap-xl"}`;
  return (
    <PasswordResetDoneScreen connected={connected}>
      <section aria-labelledby="reset-done-credentials" className={gap}>
        <SectionHeading id="reset-done-credentials">
          ログイン方法
        </SectionHeading>
        <CredentialList
          credentials={user.credentials}
          email={user.email}
          settings={null}
        />
      </section>
      <section aria-labelledby="reset-done-ai" className={gap}>
        <SectionHeading id="reset-done-ai">AI クライアント</SectionHeading>
        <AiConnectionsPanel connections={aiConnections} />
      </section>
      <div className="flex flex-col">
        <ButtonLink variant="primary" to="/">
          タイムラインへ
        </ButtonLink>
      </div>
    </PasswordResetDoneScreen>
  );
}
