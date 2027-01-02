import type {
  AiClientConnectionView,
  CredentialView,
} from "@repo/core/application/identity/view";
import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { AuthFrame } from "@/components/layout/AuthFrame";
import { PasswordResetDoneFeed } from "@/components/settings/PasswordResetDoneFeed";
import { PasswordResetDonePending } from "@/components/settings/PasswordResetDoneScreen";
import { LoadProvider } from "@/components/ui/Loaded";
import { TodayProvider } from "@/components/ui/Today";

const mocks = vi.hoisted(() => ({
  requireUserId: vi.fn<() => Promise<string>>(),
  loaders: [] as Array<ReturnType<typeof vi.fn>>,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  unlinkSsoCredentialFn: vi.fn(),
  revokeAiClientConnectionFn: vi.fn(),
  revokeAllAiClientConnectionsFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: mocks.requireUserId,
}));

vi.mock("@/presentation/errorResponseMiddleware", () => ({
  guardStreamedRender: (load: () => Promise<unknown>) => load(),
}));

// `serverData` is called twice at module load, in source order: the
// account first, the AI connections second.
vi.mock("@/presentation/serverAction", () => ({
  serverData: () => {
    const loader = vi.fn();
    mocks.loaders.push(loader);
    return loader;
  },
}));

const USER_ID = "01950000-0000-7000-8000-000000000001";

const credentials: readonly CredentialView[] = [
  { credentialId: "c-email", kind: "email", label: "", usableForLogin: true },
  {
    credentialId: "c-google",
    kind: "sso",
    label: "google",
    usableForLogin: true,
  },
];

const connections: readonly AiClientConnectionView[] = [
  {
    connectionId: "conn-1",
    kind: "oauth",
    clientName: "Claude Desktop",
    status: "active",
    connectedAt: new Date("2025-12-15T09:00:00.000Z"),
    lastUsedAt: null,
    revokedAt: null,
  },
];

async function drawFeed(
  aiConnections: readonly AiClientConnectionView[] = connections,
) {
  const [loadCurrentUser, loadAiConnections] = mocks.loaders;
  mocks.requireUserId.mockResolvedValue(USER_ID);
  loadCurrentUser?.mockResolvedValue({
    userId: USER_ID,
    email: "user@example.com",
    credentials,
    trashRetentionDays: 30,
  });
  loadAiConnections?.mockResolvedValue(aiConnections);
  // Drawn in its frame, whose toasts the lists may raise their successes on.
  const feed = await PasswordResetDoneFeed();
  return renderWithRouter(
    <TodayProvider today="2026-06-20">
      <LoadProvider value={0}>
        <AuthFrame>{feed}</AuthFrame>
      </LoadProvider>
    </TodayProvider>,
    { path: "/password-reset/done" },
  );
}

/** Whether the screen has closed up to make room for its lists. */
const closedUp = () =>
  screen
    .getByRole("heading", { level: 1, name: "再設定が完了しました" })
    .classList.contains("max-lg:-mt-xl");

describe("PasswordResetDoneFeed", () => {
  it("says it is done with what to do next, before the lists and while they load", async () => {
    await drawFeed();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("再設定が完了しました");
    const lead = "心当たりのない連携や接続を解除してください。";
    expect(title.nextElementSibling?.textContent).toBe(lead);
    cleanup();
    render(<PasswordResetDonePending />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "再設定が完了しました",
    );
    expect(screen.getByText(lead)).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("closes up for the connections to go over, and has room without an active one", async () => {
    await drawFeed();
    expect(closedUp()).toBe(true);
    cleanup();
    await drawFeed([]);
    expect(closedUp()).toBe(false);
    cleanup();
    await drawFeed(
      connections.map((connection) => ({
        ...connection,
        status: "revoked" as const,
        revokedAt: new Date("2026-01-10T09:00:00.000Z"),
      })),
    );
    expect(closedUp()).toBe(false);
  });

  it("puts the login methods and the AI clients under their headings, and the way on to the timeline after them", async () => {
    const { expectInternalHrefsToResolve } = await drawFeed();
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["ログイン方法", "AI クライアント"]);
    const methods = screen.getByRole("region", { name: "ログイン方法" });
    expect(within(methods).getByText("user@example.com")).toBeTruthy();
    expect(
      within(methods).getByRole("button", { name: "Google の連携を解除" }),
    ).toBeTruthy();
    const ai = screen.getByRole("region", { name: "AI クライアント" });
    expect(within(ai).getByText("Claude Desktop")).toBeTruthy();
    expect(
      within(ai).getByRole("button", { name: "すべての接続を解除" }),
    ).toBeTruthy();
    const onward = screen.getByRole("link", { name: "タイムラインへ" });
    expect(onward.getAttribute("href")).toBe("/");
    expect(
      ai.compareDocumentPosition(onward) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expectInternalHrefsToResolve();
  });

  it("offers nothing to revoke when there is no connection, and still the way on", async () => {
    await drawFeed([]);
    const ai = screen.getByRole("region", { name: "AI クライアント" });
    expect(within(ai).getByText("有効な接続はありません。")).toBeTruthy();
    expect(within(ai).queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "タイムラインへ" })).toBeTruthy();
  });

  // The screen removes what the user does not recognise; it never adds.
  it("offers no way to link another account or to change the password", async () => {
    const { container } = await drawFeed();
    const hrefs = [...container.querySelectorAll("a[href]")].map(
      (anchor) => anchor.getAttribute("href") ?? "",
    );
    expect(hrefs).toContain("/");
    expect(hrefs.filter((href) => href.includes("intent=link"))).toEqual([]);
    expect(hrefs).not.toContain("/settings/password");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lets the guard's redirect through", async () => {
    const redirectLike = { isRedirect: true } as unknown as Error;
    mocks.requireUserId.mockRejectedValue(redirectLike);
    await expect(PasswordResetDoneFeed()).rejects.toBe(redirectLike);
  });
});
