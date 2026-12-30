import type {
  AiClientConnectionView,
  CredentialView,
  CurrentUserView,
} from "@repo/core/application/identity/view";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  aiClientsLabel,
  loginMethodsLabel,
  SettingsMenu,
} from "@/components/settings/SettingsMenu";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({ logoutFn: vi.fn() }));

// A verifier-looking string handed in where a careless projection could
// leak it; the screen must never draw it.
const VERIFIER_LOOKING = "pbkdf2$100000$saltsalt$hashhash";

const emailCredential: CredentialView = {
  credentialId: "cred-email",
  kind: "email",
  label: `user@example.com ${VERIFIER_LOOKING}`,
  usableForLogin: true,
};

const ssoCredential: CredentialView = {
  credentialId: "cred-sso",
  kind: "sso",
  label: "google",
  usableForLogin: true,
};

const user: CurrentUserView = {
  userId: "01950000-0000-7000-8000-000000000001",
  email: "user@example.com",
  credentials: [emailCredential, ssoCredential],
  trashRetentionDays: 45,
};

const connection = (
  clientName: string,
  status: AiClientConnectionView["status"] = "active",
): AiClientConnectionView => ({
  connectionId: `conn-${clientName}`,
  kind: "oauth",
  clientName,
  status,
  connectedAt: new Date("2026-05-10T00:30:00.000Z"),
  lastUsedAt: null,
  revokedAt: null,
});

const draw = (path: "/settings" | "/settings#settings-data" = "/settings") =>
  renderWithRouter(
    <SettingsMenu
      user={user}
      aiConnections={[
        connection("Claude"),
        connection("Cursor"),
        connection("Old", "revoked"),
      ]}
    />,
    { path },
  );

const linksIn = (name: string) =>
  within(screen.getByRole("region", { name }))
    .getAllByRole("link")
    .map((link) => [link.getAttribute("href"), link.textContent]);

const scrolled = vi.fn<(id: string) => void>();
const { scrollIntoView } = Element.prototype;

afterEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.clearAllMocks();
});

describe("SettingsMenu", () => {
  it.each([
    ["/settings#settings-data", ["settings-data"]],
    ["/settings", []],
  ] as const)("opened at %s, brings %j into view", async (path, expected) => {
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.id);
    };
    await draw(path);
    // The router's own look at the hash, if any, names the same group.
    expect([...new Set(scrolled.mock.calls.flat())]).toEqual(expected);
  });

  it("says whose account it is by its address", async () => {
    await draw();
    // There is no display name to show (spec/pages/index.md P-13).
    expect(screen.getByText("user@example.com").nextSibling?.textContent).toBe(
      "個人アカウント",
    );
    expect(screen.getByText("u")).toBeTruthy();
  });

  it("lists each setting under its group with what it is now, leading to its own screen", async () => {
    const { expectInternalHrefsToResolve } = await draw();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["アカウント", "データ管理"]);
    expect(linksIn("アカウント")).toEqual([
      ["/settings/login-methods", "ログイン方法メールアドレス、Google"],
      ["/settings/ai-clients", "AI クライアントClaude、Cursor"],
    ]);
    expect(linksIn("データ管理")).toEqual([
      ["/trash", "ゴミ箱保持期間　45日"],
      ["/settings/retention", "ゴミ箱の保持期間45日"],
      ["/settings/export", "エクスポートMarkdown で書き出す"],
    ]);
    expectInternalHrefsToResolve();
  });

  it("sets what a setting is now as close to its name as the account's own caption", async () => {
    await draw();
    const gap = (caption: string) =>
      [...screen.getByText(caption).classList].filter((name) =>
        name.startsWith("mt-"),
      );
    expect(gap("個人アカウント")).toEqual(["mt-xs"]);
    expect(gap("45日")).toEqual(gap("個人アカウント"));
  });

  it("leaves the settings themselves to those screens: logout is the one control", async () => {
    await draw();
    expect(
      screen.getAllByRole("button").map((control) => control.textContent),
    ).toEqual(["ログアウト"]);
    expect(document.querySelector("input")).toBeNull();
  });

  it("never draws a verifier-looking value or the user id", async () => {
    const { container } = await draw();
    expect(container.textContent).toContain("メールアドレス、Google");
    expect(container.innerHTML).not.toContain("pbkdf2");
    expect(container.innerHTML).not.toContain(user.userId);
  });
});

describe("the current values", () => {
  it("names only the methods that can log in", () => {
    expect(loginMethodsLabel(user)).toBe("メールアドレス、Google");
    expect(
      loginMethodsLabel({
        ...user,
        credentials: [
          { ...emailCredential, usableForLogin: false },
          ssoCredential,
        ],
      }),
    ).toBe("Google");
  });

  it("names the active clients, and says so when there is none", () => {
    expect(aiClientsLabel([connection("Claude")])).toBe("Claude");
    expect(aiClientsLabel([connection("Old", "revoked")])).toBe("接続なし");
    expect(aiClientsLabel([])).toBe("接続なし");
  });
});
