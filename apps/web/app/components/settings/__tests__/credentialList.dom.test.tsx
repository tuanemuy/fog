import type { CredentialView } from "@repo/core/application/identity/view";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { arriving } from "@/components/__tests__/arriving";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import {
  CredentialList,
  LAST_METHOD_NOTE,
} from "@/components/settings/CredentialList";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  unlinkSsoCredentialFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  assign: vi.fn<(url: string) => void>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  unlinkSsoCredentialFn: mocks.unlinkSsoCredentialFn,
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const EMAIL: CredentialView = {
  credentialId: "c-email",
  kind: "email",
  label: "",
  usableForLogin: true,
};
const GOOGLE: CredentialView = {
  credentialId: "c-google",
  kind: "sso",
  label: "google",
  usableForLogin: true,
};
const APPLE: CredentialView = {
  credentialId: "c-apple",
  kind: "sso",
  label: "apple",
  usableForLogin: true,
};
// An SSO-only account: the email credential only holds the address's
// uniqueness, so it is no login method.
const HELD_EMAIL: CredentialView = { ...EMAIL, usableForLogin: false };

const draw = (
  credentials: readonly CredentialView[],
  settings: Parameters<typeof CredentialList>[0]["settings"],
) =>
  renderWithRouter(
    withToasts(
      <CredentialList
        credentials={credentials}
        email="user@example.com"
        settings={settings}
      />,
    ),
    { path: "/settings/login-methods" },
  );

const P13 = { linkProviders: ["google", "apple"], passwordEntry: true };

const rows = () =>
  within(screen.getByRole("list", { name: "ログイン方法" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

const controls = () =>
  [...document.querySelectorAll("a, button")].map((el) => el.textContent);

const unlinkButton = (name = "Google の連携を解除") =>
  screen.getByRole("button", { name });

function expectFocusOnTheList() {
  const focused = document.activeElement;
  expect(focused).not.toBe(document.body);
  expect(
    focused?.contains(screen.getByRole("list", { name: "ログイン方法" })),
  ).toBe(true);
}

async function confirmUnlink(name?: string) {
  fireEvent.click(unlinkButton(name));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "解除する" }));
}

describe("CredentialList on P-13", () => {
  it("lists the address under the email method, which cannot be removed, and offers 「解除する」 on the SSO row", async () => {
    const { expectInternalHrefsToResolve } = await draw([EMAIL, GOOGLE], P13);
    expect(rows()).toEqual([
      "メールアドレス解除不可user@example.com",
      "Google解除する",
    ]);
    // Google is linked already, so only Apple is left to link.
    expect(controls()).toEqual([
      "解除する",
      "パスワードを変更",
      "Apple と連携",
    ]);
    expect(
      screen
        .getByRole("link", { name: "パスワードを変更" })
        .getAttribute("href"),
    ).toBe("/settings/password");
    expect(screen.queryByText(LAST_METHOD_NOTE)).toBeNull();
    expectInternalHrefsToResolve();
  });

  // spec/pages/index.md P-13: the last login method cannot be unlinked, and
  // a uniqueness hold is not a login method.
  it("marks the last login method and says why it stays, and lists no uniqueness hold", async () => {
    await draw([HELD_EMAIL, GOOGLE], { ...P13, passwordEntry: false });
    expect(rows()).toEqual(["Google最後のログイン方法"]);
    expect(screen.getByText(LAST_METHOD_NOTE)).toBeTruthy();
    expect(LAST_METHOD_NOTE).toBe(
      "ほかにログイン方法がないため、連携を解除できません。",
    );
    expect(controls()).toEqual(["Apple と連携"]);
  });

  it("offers to unlink either of two SSO methods without an email one", async () => {
    await draw([HELD_EMAIL, GOOGLE, APPLE], { ...P13, passwordEntry: false });
    expect(rows()).toEqual(["Google解除する", "Apple解除する"]);
    expect(screen.queryByText(LAST_METHOD_NOTE)).toBeNull();
    fireEvent.click(unlinkButton("Apple の連携を解除"));
    expect((await screen.findByRole("dialog")).textContent).toContain(
      "解除後は、ほかのログイン方法でログインしてください。",
    );
  });

  it("offers no link for a provider outside the configured list, and leaves the note off an email-only account", async () => {
    await draw([EMAIL], { linkProviders: ["google"], passwordEntry: true });
    expect(controls()).toEqual(["パスワードを変更", "Google と連携"]);
    expect(screen.queryByText(LAST_METHOD_NOTE)).toBeNull();
  });

  it("links the entry to the provider's start with the link intent, and says it is on its way", async () => {
    vi.stubGlobal("location", { ...window.location, assign: mocks.assign });
    await draw([EMAIL], P13);
    // A bare handler of the request Worker, not a route: a plain anchor, so
    // it opens in a new tab and its address can be copied.
    const entry = screen.getByRole("link", { name: "Google と連携" });
    expect(entry.getAttribute("href")).toBe(
      "/auth/sso/google/start?intent=link",
    );
    fireEvent.click(entry);
    expect(entry.textContent).toBe("連携中…");
    expect(entry.getAttribute("aria-disabled")).toBe("true");
    // The other provider waits for this one.
    fireEvent.click(screen.getByRole("link", { name: "Apple と連携" }));
    expect(mocks.assign.mock.calls).toEqual([
      ["/auth/sso/google/start?intent=link"],
    ]);
    // Back out of the back/forward cache, it can be started again.
    fireEvent(window, new Event("pageshow"));
    expect(entry.textContent).toBe("Google と連携");
  });

  it("has Google's look and logo on its entry alone, and a spinner there only while that link is on its way", async () => {
    vi.stubGlobal("location", { ...window.location, assign: mocks.assign });
    await draw([EMAIL], P13);
    const google = screen.getByRole("link", { name: "Google と連携" });
    const apple = screen.getByRole("link", { name: "Apple と連携" });
    const marks = () =>
      [google, apple].map((entry) =>
        [...entry.querySelectorAll("img, svg")].map(
          (mark) => mark.getAttribute("data-icon") ?? mark.tagName,
        ),
      );
    expect(google.classList.contains("bg-google-fill")).toBe(true);
    expect(apple.classList.contains("bg-dock")).toBe(true);
    expect(marks()).toEqual([["IMG"], []]);
    fireEvent.click(google);
    expect(marks()).toEqual([["spinner"], []]);
    fireEvent(window, new Event("pageshow"));
    expect(marks()).toEqual([["IMG"], []]);
    fireEvent.click(apple);
    expect(marks()).toEqual([["IMG"], ["spinner"]]);
  });

  it("asks first, naming what is left to log in with; cancelling calls nothing", async () => {
    await draw([EMAIL, GOOGLE], P13);
    fireEvent.click(unlinkButton());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading").textContent).toBe(
      "Google 連携を解除しますか？",
    );
    expect(dialog.textContent).toContain(
      "解除後はメールアドレスとパスワードでログインしてください。",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(rows()).toHaveLength(2);
    expect(mocks.unlinkSsoCredentialFn).not.toHaveBeenCalled();
  });

  it("removes the row at once, then says so and reconciles through the router", async () => {
    let settle!: (value: unknown) => void;
    mocks.unlinkSsoCredentialFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { router } = await draw([EMAIL, GOOGLE], P13);
    const invalidate = vi.spyOn(router, "invalidate");
    await confirmUnlink();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toastsShown()).toEqual([]);
    settle({ credentialId: "c-google" });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(mocks.unlinkSsoCredentialFn).toHaveBeenCalledWith({
      data: { credentialId: "c-google" },
    });
    await waitFor(() => expect(toastsShown()).toEqual(["連携を解除しました"]));
    expect(screen.queryByRole("alert")).toBeNull();
    // The row that held the focus is gone: the keyboard goes on from the list.
    await waitFor(expectFocusOnTheList);
  });

  it("keeps the row out when the reload after it brings no new list", async () => {
    mocks.unlinkSsoCredentialFn.mockResolvedValue({ credentialId: "c-google" });
    const { router } = await draw([EMAIL, GOOGLE], P13);
    const reload = Promise.resolve();
    vi.spyOn(router, "invalidate").mockReturnValue(reload);
    await confirmUnlink();
    await waitFor(() => expect(toastsShown()).toEqual(["連携を解除しました"]));
    await act(() => reload);
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Google と連携" })).toBeTruthy();
  });

  it("keeps the row out when a list read before the unlinking comes last", async () => {
    mocks.unlinkSsoCredentialFn.mockResolvedValue({ credentialId: "c-google" });
    const { element, arrive } = arriving([EMAIL, GOOGLE], (credentials) => (
      <CredentialList
        credentials={credentials}
        email="user@example.com"
        settings={P13}
      />
    ));
    await renderWithRouter(withToasts(element), {
      path: "/settings/login-methods",
    });
    await confirmUnlink();
    await waitFor(() => expect(toastsShown()).toEqual(["連携を解除しました"]));
    arrive([EMAIL, GOOGLE]);
    expect(rows()).toHaveLength(1);
  });

  it("puts the row back with a failure to try again between the password entry and the link", async () => {
    mocks.unlinkSsoCredentialFn
      .mockRejectedValueOnce(
        new AppServerError({
          kind: "system",
          code: "DATABASE_ERROR",
          message: "boom",
        }),
      )
      .mockResolvedValueOnce({ credentialId: "c-google" });
    await draw([EMAIL, GOOGLE], P13);
    await confirmUnlink();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("解除できませんでした。再試行");
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(controls()).toEqual([
      "解除する",
      "パスワードを変更",
      "再試行",
      "Apple と連携",
    ]);
    expect(toastsShown()).toEqual([]);
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(toastsShown()).toEqual(["連携を解除しました"]));
    expect(mocks.unlinkSsoCredentialFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("draws the server's refusal of the last method without offering to repeat it", async () => {
    mocks.unlinkSsoCredentialFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "LAST_CREDENTIAL_REMOVAL",
        message: "Cannot remove the last credential",
      }),
    );
    await draw([EMAIL, GOOGLE], P13);
    await confirmUnlink();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(LAST_METHOD_NOTE);
    expect(within(alert).queryByRole("button")).toBeNull();
  });
});

describe("CredentialList on P-03", () => {
  it("puts the address beside the email method and offers only to unlink", async () => {
    await draw([EMAIL, GOOGLE], null);
    expect(rows()).toEqual([
      "メールアドレスuser@example.com",
      "Google連携を解除",
    ]);
    expect(controls()).toEqual(["連携を解除"]);
  });

  it("asks in its own words", async () => {
    await draw([EMAIL, GOOGLE], null);
    fireEvent.click(unlinkButton());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading").textContent).toBe(
      "連携を解除しますか？",
    );
    expect(dialog.textContent).toContain(
      "Google でのログインができなくなります。",
    );
    expect(
      within(dialog)
        .getAllByRole("button")
        .map((control) => control.textContent),
    ).toEqual(["キャンセル", "解除する"]);
  });
});
