import type { CredentialView } from "@repo/core/application/identity/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import type { SsoErrorCode } from "@/components/auth/schema";
import { CredentialList } from "@/components/settings/CredentialList";
import {
  SSO_LINKED_MESSAGE,
  SsoNotice,
  ssoLinkErrorMessage,
} from "@/components/settings/SsoNotice";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  unlinkSsoCredentialFn: vi.fn(),
}));

const assign = vi.fn<(url: string) => void>();

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const credentials: readonly CredentialView[] = [
  { credentialId: "c-email", kind: "email", label: "", usableForLogin: true },
  {
    credentialId: "c-google",
    kind: "sso",
    label: "google",
    usableForLogin: true,
  },
];

// The route's shape: the notice around the streamed fragment that holds the
// login methods and their link entry.
const drawLoginMethods = (
  sso: "linked" | undefined,
  ssoError: SsoErrorCode | undefined,
  ssoProvider?: string,
) =>
  renderWithRouter(
    withToasts(
      <SsoNotice sso={sso} ssoError={ssoError} ssoProvider={ssoProvider}>
        <CredentialList
          credentials={credentials}
          email="user@example.com"
          settings={{
            linkProviders: ["google", "apple"],
            passwordEntry: true,
          }}
        />
      </SsoNotice>,
    ),
    {
      path:
        sso === undefined
          ? "/settings/login-methods"
          : "/settings/login-methods?sso=linked",
    },
  );

const linkEntry = () => screen.getByRole("link", { name: "Apple と連携" });

describe("SsoNotice", () => {
  it("says nothing when the callback sent neither outcome", async () => {
    await drawLoginMethods(undefined, undefined);
    expect(linkEntry()).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastsShown()).toEqual([]);
  });

  it("raises a link that went through as a toast, with nothing on the screen", async () => {
    await drawLoginMethods("linked", undefined);
    await waitFor(() => expect(toastsShown()).toEqual([SSO_LINKED_MESSAGE]));
    expect(SSO_LINKED_MESSAGE).toBe("連携しました");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes the outcome out of the URL once it is said, so a reload stays quiet", async () => {
    const { router } = await drawLoginMethods("linked", undefined);
    await waitFor(() =>
      expect(router.state.location.href).toBe("/settings/login-methods"),
    );
    expect(router.history.length).toBe(1);
    expect(toastsShown()).toEqual([SSO_LINKED_MESSAGE]);
  });

  // spec/pages/index.md P-13: a subject already in use is named as such,
  // and the list does not change.
  it("draws a subject already in use over the link entry, with nothing to repeat, and leaves the list as it was", async () => {
    await drawLoginMethods(undefined, "already_used", "apple");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("このアカウントは既に使われています。");
    expect(
      linkEntry().compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(toastsShown()).toEqual([]);
  });

  it("tries a failed link again with the provider it was started with", async () => {
    vi.stubGlobal("location", { ...window.location, assign });
    await drawLoginMethods(undefined, "failed", "apple");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(
      "外部サービスとの連携に失敗しました。再試行",
    );
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    expect(assign).toHaveBeenCalledWith("/auth/sso/apple/start?intent=link");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: "連携中…" })).toBeTruthy();
  });

  // The query is anyone's to write: only a provider the screen offers counts.
  it.each([undefined, "google", "github"])(
    "offers no retry with %s, which is not there to link",
    async (provider) => {
      await drawLoginMethods(undefined, "failed", provider);
      expect(screen.getByRole("alert").textContent).toBe(
        "外部サービスとの連携に失敗しました。",
      );
    },
  );

  it.each(["email_registered", "unverified", "failed"] as const)(
    "words %s as a failed link",
    (code) => {
      expect(ssoLinkErrorMessage(code)).toBe(
        "外部サービスとの連携に失敗しました。",
      );
    },
  );
});
