import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  AuthForm,
  CONNECTION_MESSAGE,
  classifyAuthError,
} from "@/components/auth/AuthForm";
import {
  AppServerError,
  type SerializedError,
} from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  loginFn:
    vi.fn<
      (input: { data: { email: string; password: string } }) => Promise<unknown>
    >(),
  registerFn:
    vi.fn<
      (input: { data: { email: string; password: string } }) => Promise<unknown>
    >(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({
  loginFn: mocks.loginFn,
  registerFn: mocks.registerFn,
  logoutFn: vi.fn(),
}));

const assign = vi.fn<(url: string) => void>();
const originalLocation = window.location;

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign },
  });
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  });
  vi.clearAllMocks();
});

const INVALID_EMAIL: SerializedError = {
  kind: "business",
  code: "INVALID_EMAIL",
  message: "Invalid email",
};
const PASSWORD_TOO_WEAK: SerializedError = {
  kind: "business",
  code: "PASSWORD_TOO_WEAK",
  message: "Weak password",
};
const EMAIL_ALREADY_REGISTERED: SerializedError = {
  kind: "conflict",
  code: "EMAIL_ALREADY_REGISTERED",
  message: "Registered",
};
const INVALID_CREDENTIALS: SerializedError = {
  kind: "validation",
  code: "INVALID_CREDENTIALS",
  message: "Invalid credentials",
};

const EMAIL_MESSAGE = "メールアドレスの形式を確認してください";
const PASSWORD_MESSAGE = "8文字以上で入力してください";
const CREDENTIALS_MESSAGE =
  "メールアドレスまたはパスワードが正しくありません。";
const DUPLICATE_MESSAGE = "このメールアドレスは既に登録されています。";
const PASSWORD_LABEL = /^パスワード(（8文字以上）)?$/;
const REGISTERED_MESSAGE =
  "このアカウントまたはメールアドレスはすでに登録されています。パスワードでログインしてください。";
const PROVIDERS = ["google", "apple"] as const;

describe("classifyAuthError", () => {
  it("attributes signup failures to their field", () => {
    expect(classifyAuthError(INVALID_EMAIL, "signup")).toEqual({
      fieldErrors: { email: EMAIL_MESSAGE },
      formError: null,
      duplicate: false,
    });
    expect(classifyAuthError(PASSWORD_TOO_WEAK, "signup")).toEqual({
      fieldErrors: { password: PASSWORD_MESSAGE },
      formError: null,
      duplicate: false,
    });
  });

  it("turns a duplicate address into a form error that offers login", () => {
    expect(classifyAuthError(EMAIL_ALREADY_REGISTERED, "signup")).toEqual({
      fieldErrors: {},
      formError: DUPLICATE_MESSAGE,
      duplicate: true,
    });
  });

  it("collapses every login failure into one form message", () => {
    for (const serialized of [
      INVALID_CREDENTIALS,
      INVALID_EMAIL,
      PASSWORD_TOO_WEAK,
      EMAIL_ALREADY_REGISTERED,
    ]) {
      const state = classifyAuthError(serialized, "login");
      expect(state.fieldErrors).toEqual({});
      expect(state.duplicate).toBe(false);
      expect(state.formError).not.toBeNull();
    }
    expect(classifyAuthError(INVALID_CREDENTIALS, "login").formError).toBe(
      CREDENTIALS_MESSAGE,
    );
  });

  it("says only that it did not connect when the failure is none of the user's", () => {
    for (const serialized of [
      { kind: "system", code: "SESSION_ERROR", message: "boom" },
      { kind: "unknown", code: null, message: "boom" },
    ] as SerializedError[]) {
      expect(classifyAuthError(serialized, "login").formError).toBe(
        "接続できませんでした。もう一度お試しください。",
      );
    }
  });
});

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("メールアドレス"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText(PASSWORD_LABEL), {
    target: { value: password },
  });
}

/** The form's failure is the box at its head, above the first field. */
function expectAtTheHeadOfTheForm(alert: HTMLElement) {
  const email = screen.getByLabelText("メールアドレス");
  const form = email.closest("form");
  expect(form?.firstElementChild).toBe(alert);
}

/** Whether the screen has closed up to make room for its failure. */
const closedUp = () =>
  screen.getByRole("heading", { level: 1 }).classList.contains("max-lg:-mt-xl");

const drawLogin = (
  props: Partial<Parameters<typeof AuthForm>[0]> = {},
): ReturnType<typeof renderWithRouter> =>
  renderWithRouter(
    <AuthForm
      mode="login"
      redirectTo={undefined}
      ssoProviders={PROVIDERS}
      {...props}
    />,
    { path: "/login" },
  );

const drawSignup = (
  props: Partial<Parameters<typeof AuthForm>[0]> = {},
): ReturnType<typeof renderWithRouter> =>
  renderWithRouter(
    <AuthForm
      mode="signup"
      redirectTo={undefined}
      ssoProviders={PROVIDERS}
      {...props}
    />,
    { path: "/signup" },
  );

const register = () =>
  fireEvent.click(screen.getByRole("button", { name: "登録する" }));

describe("AuthForm — SSO and the entries around the form", () => {
  it("offers the providers with the redirect carried and the two entries on login", async () => {
    const { expectInternalHrefsToResolve } = await drawLogin({
      redirectTo: "/topics",
    });
    const providers = screen.getByRole("navigation", {
      name: "外部アカウント",
    });
    expect(
      within(providers)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Google で続行", "/auth/sso/google/start?redirect=%2Ftopics"],
      ["Apple で続行", "/auth/sso/apple/start?redirect=%2Ftopics"],
    ]);
    expect(screen.getByText("または")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "パスワードをお忘れですか？" })
        .getAttribute("href"),
    ).toBe("/password-reset");
    expectInternalHrefsToResolve();
  });

  // The logo is beside the words that name the button, so it has none itself.
  // It may only stand on the ground Google sets, which is no other provider's.
  it.each([
    ["login", drawLogin, "Google で続行", "Apple で続行"],
    ["signup", drawSignup, "Google で登録", "Apple で登録"],
  ] as const)(
    "draws Google's button in its own look with the logo first on %s, and another provider's in fog's",
    async (_, drawForm, google, apple) => {
      await drawForm();
      const link = screen.getByRole("link", { name: google });
      const logo = link.querySelector("img");
      expect(link.firstChild).toBe(logo);
      expect(logo?.getAttribute("alt")).toBe("");
      expect(link.classList.contains("bg-google-fill")).toBe(true);
      const other = screen.getByRole("link", { name: apple });
      expect(other.querySelector("img, svg")).toBeNull();
      expect(other.classList.contains("bg-surface")).toBe(true);
    },
  );

  // P-01: the form's own button first, the providers under it.
  it("puts the providers after the form's button", async () => {
    await drawLogin();
    expect(
      screen
        .getByRole("button", { name: "ログイン" })
        .compareDocumentPosition(
          screen.getByRole("link", { name: "Google で続行" }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // The buttons are the configured list and nothing else: a provider with
  // no adapter (Apple in a deployment) is never offered, and no list means
  // no SSO section at all.
  it("offers only the configured providers, and nothing without any", async () => {
    const { unmount } = await drawLogin({ ssoProviders: ["google"] });
    expect(screen.getByRole("link", { name: "Google で続行" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Apple で続行" })).toBeNull();
    unmount();
    await drawLogin({ ssoProviders: [] });
    expect(
      screen.queryByRole("navigation", { name: "外部アカウント" }),
    ).toBeNull();
    expect(screen.queryByText("または")).toBeNull();
  });

  it("names a provider the screens have no name for by its own", async () => {
    await drawLogin({ ssoProviders: ["github"] });
    expect(screen.getByRole("link", { name: "github で続行" })).toBeTruthy();
  });

  it("signup says 登録 on the providers, carries its origin so an error returns here, and has no reset entry", async () => {
    await drawSignup();
    expect(
      screen.getByRole("link", { name: "Google で登録" }).getAttribute("href"),
    ).toBe("/auth/sso/google/start?from=signup");
    expect(screen.getByRole("link", { name: "Apple で登録" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Google で続行" })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "パスワードをお忘れですか？" }),
    ).toBeNull();
  });

  it.each(["email_registered", "already_used"] as const)(
    "draws %s from the SSO callback at the head of the form, with the way to log in on signup only",
    async (ssoError) => {
      const { unmount } = await drawSignup({ ssoError, redirectTo: "/topics" });
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toBe(`${REGISTERED_MESSAGE}ログイン`);
      expect(
        within(alert)
          .getByRole("link", { name: "ログイン" })
          .getAttribute("href"),
      ).toBe("/login?redirect=%2Ftopics");
      expectAtTheHeadOfTheForm(alert);
      unmount();
      await drawLogin({ ssoError });
      expect(screen.getByRole("alert").textContent).toBe(REGISTERED_MESSAGE);
    },
  );

  it.each([
    ["unverified", "外部アカウントのメールアドレスが確認されていません。"],
    ["failed", "外部サービスでの認証に失敗しました。"],
  ] as const)("draws %s as an error on login", async (ssoError, wording) => {
    await drawLogin({ ssoError });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(wording);
    expect(within(alert).queryByRole("link")).toBeNull();
    expectAtTheHeadOfTheForm(alert);
    expect(closedUp()).toBe(true);
    // The way to try again is the provider's button, which stays.
    expect(screen.getByRole("link", { name: "Google で続行" })).toBeTruthy();
  });

  it("replaces the SSO failure with the failure of the attempt made on the page", async () => {
    mocks.registerFn.mockRejectedValue(
      new AppServerError(EMAIL_ALREADY_REGISTERED),
    );
    await drawSignup({ ssoError: "failed" });
    expect(screen.getByRole("alert").textContent).toContain(
      "外部サービスでの認証に失敗しました。",
    );
    fill("dup@example.com", "password1");
    register();
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        DUPLICATE_MESSAGE,
      ),
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByText(/外部サービスでの認証/)).toBeNull();
  });
});

/** The sentence right under the screen's title. */
const leadOf = (title: string) => {
  const next = screen.getByRole("heading", {
    level: 1,
    name: title,
  }).nextElementSibling;
  return next?.tagName === "P" ? next.textContent : null;
};

describe("AuthForm", () => {
  it("signup names the requirement in the label and links to /login with the redirect", async () => {
    const { expectInternalHrefsToResolve } = await drawSignup({
      redirectTo: "/settings",
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "アカウント登録",
    );
    expect(leadOf("アカウント登録")).toBeNull();
    expect(screen.getByLabelText("パスワード（8文字以上）")).toBeTruthy();
    expect(screen.getByRole("button", { name: "登録する" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "登録済みの方はログイン" });
    expect(link.getAttribute("href")).toBe("/login?redirect=%2Fsettings");
    expect(screen.queryByRole("link", { name: "アカウントを作成" })).toBeNull();
    expectInternalHrefsToResolve();
  });

  it("login links to /signup and omits the requirement", async () => {
    const { expectInternalHrefsToResolve } = await drawLogin();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ログイン",
    );
    expect(leadOf("ログイン")).toBeNull();
    expect(screen.getByLabelText("パスワード")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "アカウントを作成" })
        .getAttribute("href"),
    ).toBe("/signup");
    expect(
      screen.queryByRole("link", { name: "登録済みの方はログイン" }),
    ).toBeNull();
    expectInternalHrefsToResolve();
  });

  // P-01: a visitor sent here by an AI client is told what comes next.
  it("tells a visitor on the way to P-14 what follows the login, and nobody else", async () => {
    const note = "ログイン後に接続の許可を確認します。";
    const { unmount } = await drawLogin({
      redirectTo: "/ai-clients/authorize?request=blob",
    });
    expect(leadOf("ログイン")).toBe(note);
    unmount();
    await drawLogin({ redirectTo: "/settings/ai-clients" });
    expect(screen.queryByText(note)).toBeNull();
  });

  it("holds the fields and the button while the attempt is in flight, and says so on the button", async () => {
    let settle!: (value: unknown) => void;
    mocks.loginFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await renderWithRouter(
      <AuthForm mode="login" redirectTo="/settings" ssoProviders={[]} />,
      { path: "/login" },
    );
    fill("user@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    const busy = await screen.findByRole("button", { name: "ログイン中…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByLabelText("メールアドレス") as HTMLInputElement).readOnly,
    ).toBe(true);
    // Read-only rather than disabled: a disabled field drops the focus, and a
    // refused attempt would leave the keyboard nowhere.
    const password = screen.getByLabelText(PASSWORD_LABEL) as HTMLInputElement;
    expect([password.readOnly, password.disabled]).toEqual([true, false]);
    settle({ userId: "u1" });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/settings"));
    // Still leaving: a second press would log in twice.
    const leaving = screen.getByRole("button", { name: "ログイン中…" });
    expect((leaving as HTMLButtonElement).disabled).toBe(true);
    // Back out of the back/forward cache, the form works again.
    fireEvent(window, new Event("pageshow"));
    expect(
      (
        (await screen.findByRole("button", {
          name: "ログイン",
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("registers once however often the button is pressed", async () => {
    let settle!: (value: unknown) => void;
    mocks.registerFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await drawSignup();
    fill("user@example.com", "password1");
    const button = screen.getByRole("button", { name: "登録する" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "登録中…" }));
    // Settled, since React holds every later action back behind this one.
    settle({ userId: "u1" });
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(mocks.registerFn).toHaveBeenCalledTimes(1);
  });

  // spec/pages/index.md P-02: the timeline says so, once it is there.
  it.each([
    [undefined, "/?account=created"],
    ["/ai-clients/authorize?request=r", "/ai-clients/authorize?request=r"],
  ])("signup carried to %s lands on %s", async (redirectTo, landed) => {
    mocks.registerFn.mockResolvedValue({ userId: "u1" });
    await drawSignup({ redirectTo });
    fill("user@example.com", "password1");
    register();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(landed));
  });

  it("login claims no new account", async () => {
    mocks.loginFn.mockResolvedValue({ userId: "u1" });
    await drawLogin();
    fill("user@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
  });

  it("login navigates to the carried target once the session is confirmed", async () => {
    mocks.loginFn.mockResolvedValue({ userId: "u1" });
    await renderWithRouter(
      <AuthForm mode="login" redirectTo="/settings" ssoProviders={PROVIDERS} />,
      {
        path: "/login",
      },
    );
    fill("user@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/settings"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // The platform answering a 500 as JSON resolves on the client; that is
  // not a session, and navigating on it would loop through the guard.
  it("treats a resolved value of the wrong shape as a failed connection and stays", async () => {
    mocks.registerFn.mockResolvedValue({ status: 500, unhandled: true });
    await renderWithRouter(
      <AuthForm
        mode="signup"
        redirectTo={undefined}
        ssoProviders={PROVIDERS}
      />,
      {
        path: "/signup",
      },
    );
    fill("user@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "登録する" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(CONNECTION_MESSAGE);
    expectAtTheHeadOfTheForm(alert);
    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.getByLabelText("メールアドレス").getAttribute("aria-invalid"),
    ).toBeNull();
  });

  // S-AC-03: the login never tells which part of an attempt was off, so a
  // password no account could have is asked about like any other.
  it("login sends a password shorter than the rule instead of refusing it", async () => {
    mocks.loginFn.mockRejectedValue(new AppServerError(INVALID_CREDENTIALS));
    await renderWithRouter(
      <AuthForm mode="login" redirectTo={undefined} ssoProviders={[]} />,
      { path: "/login" },
    );
    fireEvent.change(screen.getByLabelText("メールアドレス"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText(PASSWORD_LABEL), {
      target: { value: "short" },
    });
    fireEvent.submit(document.querySelector("form") as HTMLFormElement);
    expect((await screen.findByRole("alert")).textContent).toBe(
      CREDENTIALS_MESSAGE,
    );
    expect(mocks.loginFn).toHaveBeenCalledWith({
      data: { email: "user@example.com", password: "short" },
    });
  });

  it("login draws a rejected attempt as one message at the head of the form, no field error", async () => {
    mocks.loginFn.mockRejectedValue(new AppServerError(INVALID_CREDENTIALS));
    await renderWithRouter(
      <AuthForm mode="login" redirectTo={undefined} ssoProviders={PROVIDERS} />,
      {
        path: "/login",
      },
    );
    fill("user@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.textContent).toBe(CREDENTIALS_MESSAGE);
    expectAtTheHeadOfTheForm(alerts[0] as HTMLElement);
    expect(mocks.loginFn).toHaveBeenCalledWith({
      data: { email: "user@example.com", password: "password1" },
    });
    expect(
      screen.getByLabelText("メールアドレス").getAttribute("aria-invalid"),
    ).toBeNull();
    expect(
      screen.getByLabelText(PASSWORD_LABEL).getAttribute("aria-invalid"),
    ).toBeNull();
    expect(within(alerts[0] as HTMLElement).queryByRole("link")).toBeNull();
  });

  it("takes the last failure away while the next attempt runs", async () => {
    let refuse!: (error: unknown) => void;
    mocks.loginFn
      .mockRejectedValueOnce(new AppServerError(INVALID_CREDENTIALS))
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          refuse = reject;
        }),
      );
    await renderWithRouter(
      <AuthForm mode="login" redirectTo={undefined} ssoProviders={[]} />,
      { path: "/login" },
    );
    fill("user@example.com", "password1");
    expect(closedUp()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    await screen.findByRole("alert");
    expect(closedUp()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
    await screen.findByRole("button", { name: "ログイン中…" });
    expect(screen.queryByRole("alert")).toBeNull();
    // The room stays as it was, so that the title does not move twice.
    expect(closedUp()).toBe(true);
    refuse(new AppServerError(INVALID_CREDENTIALS));
    expect((await screen.findByRole("alert")).textContent).toBe(
      CREDENTIALS_MESSAGE,
    );
  });

  // TC-12 / TC-13 / TC-34 / TC-35 / TC-36: refused before it is sent, each
  // under its own field, and both at once.
  it.each([
    [
      "blank fields",
      "",
      "",
      "メールアドレスを入力してください",
      "パスワードを入力してください",
    ],
    ["an address without @", "invalid-email", "password1", EMAIL_MESSAGE, null],
    ["an address without a domain", "local@", "password1", EMAIL_MESSAGE, null],
    [
      "an address of 321 characters",
      `${"a".repeat(309)}@example.com`,
      "password1",
      EMAIL_MESSAGE,
      null,
    ],
    [
      "a password of 7 characters",
      "user@example.com",
      "abcd123",
      null,
      PASSWORD_MESSAGE,
    ],
    [
      "a password of 129 characters",
      "user@example.com",
      "a".repeat(129),
      null,
      "128文字以内で入力してください",
    ],
    ["both", "bad", "short", EMAIL_MESSAGE, PASSWORD_MESSAGE],
  ])(
    "signup refuses %s under the field, without calling the server",
    async (_label, email, password, emailError, passwordError) => {
      await drawSignup();
      fill(email, password);
      register();
      await screen.findAllByRole("alert");
      const expected = [emailError, passwordError].filter((e) => e !== null);
      expect(
        screen.getAllByRole("alert").map((alert) => alert.textContent),
      ).toEqual(expected);
      for (const [label, error] of [
        ["メールアドレス", emailError],
        [PASSWORD_LABEL, passwordError],
      ] as const) {
        const field = screen.getByLabelText(label) as HTMLInputElement;
        expect(field.getAttribute("aria-invalid")).toBe(
          error === null ? null : "true",
        );
        if (error !== null) {
          expect(field.getAttribute("aria-describedby")).toBe(
            screen.getByText(error).id,
          );
        }
      }
      // What was typed is still there to correct.
      expect(
        (screen.getByLabelText(PASSWORD_LABEL) as HTMLInputElement).value,
      ).toBe(password);
      expect(mocks.registerFn).not.toHaveBeenCalled();
    },
  );

  it.each([
    [`${"a".repeat(308)}@example.com`, "abcd1234"],
    ["user@example.com", "a".repeat(128)],
  ])("signup sends what stands on the bound", async (email, password) => {
    mocks.registerFn.mockResolvedValue({ userId: "u1" });
    await drawSignup();
    fill(email, password);
    register();
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/?account=created"),
    );
    expect(mocks.registerFn).toHaveBeenCalledWith({
      data: { email, password },
    });
  });

  it.each([
    [INVALID_EMAIL, EMAIL_MESSAGE, "メールアドレス"],
    [PASSWORD_TOO_WEAK, PASSWORD_MESSAGE, PASSWORD_LABEL],
  ] as const)(
    "signup draws the server's own refusal under its field",
    async (error, wording, label) => {
      mocks.registerFn.mockRejectedValue(new AppServerError(error));
      await drawSignup();
      fill("user@example.com", "password1");
      register();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(wording);
      expect(
        screen.getByLabelText(label).getAttribute("aria-describedby"),
      ).toBe(alert.id);
      expect(screen.getAllByRole("alert")).toHaveLength(1);
    },
  );

  it("signup draws a duplicate address at the head of the form with a login link", async () => {
    mocks.registerFn.mockRejectedValue(
      new AppServerError(EMAIL_ALREADY_REGISTERED),
    );
    const { expectInternalHrefsToResolve } = await renderWithRouter(
      <AuthForm
        mode="signup"
        redirectTo="/settings"
        ssoProviders={PROVIDERS}
      />,
      { path: "/signup" },
    );
    fill("dup@example.com", "password1");
    fireEvent.click(screen.getByRole("button", { name: "登録する" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(DUPLICATE_MESSAGE);
    expectAtTheHeadOfTheForm(alert);
    expect(closedUp()).toBe(false);
    const link = within(alert).getByRole("link", { name: "ログイン" });
    const url = new URL(
      link.getAttribute("href") ?? "",
      "http://harness.local",
    );
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("redirect")).toBe("/settings");
    expect(
      screen.getByLabelText("メールアドレス").getAttribute("aria-invalid"),
    ).toBeNull();
    expectInternalHrefsToResolve();
  });
});
