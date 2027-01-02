import { SystemError, SystemErrorCode } from "@repo/core/application/errors";
import { screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  renderWithRouter,
  type StubPath,
} from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import {
  AiClientsFeed,
  LoginMethodsFeed,
  PasswordFeed,
  RetentionFeed,
  SettingsFeed,
} from "@/components/settings/SettingsFeed";
import { SettingsUnavailable } from "@/components/settings/SettingsUnavailable";

const mocks = vi.hoisted(() => ({
  requireUserId: vi.fn<() => Promise<string>>(),
  loaders: [] as Array<ReturnType<typeof vi.fn>>,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({
  loginFn: vi.fn(),
  registerFn: vi.fn(),
  logoutFn: vi.fn(),
}));

vi.mock("@/components/settings/actions", () => ({
  changeTrashRetentionDaysFn: vi.fn(),
  changePasswordFn: vi.fn(),
  unlinkSsoCredentialFn: vi.fn(),
  revokeAiClientConnectionFn: vi.fn(),
  revokeAllAiClientConnectionsFn: vi.fn(),
}));

vi.mock("@/components/timeline/actions", () => ({
  loadMemoToEditFn: vi.fn(),
  editMemoFn: vi.fn(),
}));

vi.mock("@/presentation/currentUser", () => ({
  requireUserId: mocks.requireUserId,
}));

// The guard's redaction and logging are the middleware's tests; here it
// only has to let the failure through as the leaf sees it.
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

const PASSWORD_CREDENTIAL = {
  credentialId: "cred-email",
  kind: "email",
  label: "",
  usableForLogin: true,
};
const GOOGLE_CREDENTIAL = {
  credentialId: "cred-google",
  kind: "sso",
  label: "google",
  usableForLogin: true,
};

function serveAccount({
  credentials = [PASSWORD_CREDENTIAL] as readonly unknown[],
  ssoProviders = [] as readonly string[],
  aiConnections = [] as readonly unknown[],
} = {}) {
  const [loadCurrentUser, loadAiConnections] = mocks.loaders;
  mocks.requireUserId.mockResolvedValue(USER_ID);
  loadCurrentUser?.mockResolvedValue({
    user: {
      userId: USER_ID,
      email: "user@example.com",
      credentials,
      trashRetentionDays: 45,
    },
    ssoProviders,
  });
  loadAiConnections?.mockResolvedValue({
    aiConnections,
    mcpUrl: "http://localhost:3000/mcp",
  });
}

const draw = async (feed: Promise<ReactElement>, path: StubPath) =>
  renderWithRouter(withShell(await feed), { path });

describe("SettingsUnavailable", () => {
  it("draws the load failure's one sentence with logout as its one control", async () => {
    await renderWithRouter(<SettingsUnavailable userId={USER_ID} />, {
      path: "/settings",
    });
    expect(screen.getByRole("alert").textContent).toBe("読み込めませんでした");
    expect(
      screen.getAllByRole("button").map((control) => control.textContent),
    ).toEqual(["ログアウト"]);
  });
});

describe("SettingsFeed", () => {
  it("degrades to the error block with logout when the account cannot be read", async () => {
    serveAccount();
    mocks.loaders[0]?.mockRejectedValue(
      new SystemError(
        SystemErrorCode.DataIntegrityError,
        "The account's email address could not be read",
      ),
    );
    await draw(SettingsFeed(), "/settings");
    expect(screen.getByRole("alert").textContent).toBe("読み込めませんでした");
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(document.body.textContent).not.toContain("email address");
  });

  it("draws the list when the account loads", async () => {
    serveAccount();
    await draw(SettingsFeed(), "/settings");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("user@example.com")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /^ゴミ箱の保持期間/ }).textContent,
    ).toBe("ゴミ箱の保持期間45日");
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeTruthy();
  });

  it("lets the guard's redirect through", async () => {
    const redirectLike = { isRedirect: true } as unknown as Error;
    mocks.requireUserId.mockRejectedValue(redirectLike);
    await expect(SettingsFeed()).rejects.toBe(redirectLike);
  });
});

describe("LoginMethodsFeed", () => {
  it("offers the password change and a link for each configured provider that is not linked", async () => {
    serveAccount({
      credentials: [PASSWORD_CREDENTIAL, GOOGLE_CREDENTIAL],
      ssoProviders: ["google", "apple"],
    });
    await draw(LoginMethodsFeed(), "/settings/login-methods");
    const section = screen.getByRole("region", { name: "ログイン方法" });
    expect(
      within(section)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["パスワードを変更", "Apple と連携"]);
  });

  // S-AC-07: decided by `usableForLogin`, not by the presence of an email
  // row — an SSO-only account has one too.
  it("offers no password change to an account whose email is a uniqueness hold only", async () => {
    serveAccount({
      credentials: [
        { ...PASSWORD_CREDENTIAL, usableForLogin: false },
        GOOGLE_CREDENTIAL,
      ],
    });
    await draw(LoginMethodsFeed(), "/settings/login-methods");
    expect(screen.getByText("Google")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("PasswordFeed", () => {
  it("draws the form for an account with a password", async () => {
    serveAccount();
    await draw(PasswordFeed(), "/settings/password");
    expect(screen.getByRole("form", { name: "パスワード変更" })).toBeTruthy();
  });

  it("draws neither the form nor the reset for one without", async () => {
    serveAccount({
      credentials: [
        { ...PASSWORD_CREDENTIAL, usableForLogin: false },
        GOOGLE_CREDENTIAL,
      ],
    });
    await draw(PasswordFeed(), "/settings/password");
    expect(
      screen.getByText("このアカウントにはパスワードが設定されていません。"),
    ).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("AiClientsFeed", () => {
  it("lists the connections under 「有効な接続」", async () => {
    serveAccount({
      aiConnections: [
        {
          connectionId: "conn-1",
          clientName: "Claude",
          status: "active",
          connectedAt: new Date("2026-05-10T00:30:00.000Z"),
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
    });
    await draw(AiClientsFeed(), "/settings/ai-clients");
    const section = screen.getByRole("region", { name: "有効な接続" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(1);
    expect(
      within(section).getByRole("button", { name: "Claude の接続を解除" }),
    ).toBeTruthy();
  });

  it("tells where to connect when there is none", async () => {
    serveAccount();
    await draw(AiClientsFeed(), "/settings/ai-clients");
    expect(screen.getByText(/http:\/\/localhost:3000\/mcp/)).toBeTruthy();
  });
});

describe("RetentionFeed", () => {
  it("starts the form from the account's own value", async () => {
    serveAccount();
    await draw(RetentionFeed(), "/settings/retention");
    expect(
      (screen.getByLabelText("ゴミ箱の保持期間（日）") as HTMLInputElement)
        .value,
    ).toBe("45");
  });
});

// Only the list has something to keep on screen without the account; the
// others fall to the route's own error, retry included.
describe.each([
  ["LoginMethodsFeed", LoginMethodsFeed, 0],
  ["PasswordFeed", PasswordFeed, 0],
  ["AiClientsFeed", AiClientsFeed, 1],
  ["RetentionFeed", RetentionFeed, 0],
] as const)("%s when its data cannot be read", (_name, feed, loader) => {
  it("fails, for the route to say so", async () => {
    serveAccount();
    const failure = new SystemError(SystemErrorCode.DatabaseError, "down");
    mocks.loaders[loader]?.mockRejectedValue(failure);
    await expect(feed()).rejects.toBe(failure);
  });
});
