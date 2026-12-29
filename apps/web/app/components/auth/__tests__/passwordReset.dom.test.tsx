import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown } from "@/components/__tests__/toastFrame";
import { PasswordResetForm } from "@/components/auth/PasswordResetForm";
import {
  PasswordResetRequestForm,
  RESET_REQUESTED_MESSAGE,
} from "@/components/auth/PasswordResetRequestForm";
import { AuthFrame } from "@/components/layout/AuthFrame";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  requestPasswordResetFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
  executePasswordResetFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({
  requestPasswordResetFn: mocks.requestPasswordResetFn,
  executePasswordResetFn: mocks.executePasswordResetFn,
  loginFn: vi.fn(),
  registerFn: vi.fn(),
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
  vi.resetAllMocks();
});

const SYSTEM_ERROR = new AppServerError({
  kind: "system",
  code: "SESSION_ERROR",
  message: "boom",
  retryable: false,
});

const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

/** P-03 starts further down on a narrow screen: its frame looks for the mark. */
function expectLowInTheFrame(title: string) {
  expect(
    screen
      .getByRole("heading", { level: 1, name: title })
      .closest("[data-auth-low]"),
  ).not.toBeNull();
}

/** P-03 draws a failed submit between the field and the button. */
function expectBetweenFieldAndButton(alert: HTMLElement, submit: string) {
  const field = document.querySelector("input");
  expect(
    alert.compareDocumentPosition(field as Node) &
      Node.DOCUMENT_POSITION_PRECEDING,
  ).toBeTruthy();
  expect(
    alert.compareDocumentPosition(button(submit)) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

// The toast lives on the frame, so the request form is drawn in it.
const drawRequestForm = () =>
  renderWithRouter(
    <AuthFrame>
      <PasswordResetRequestForm />
    </AuthFrame>,
    { path: "/password-reset" },
  );

const requestForm = () =>
  screen.getByRole("form", { name: "パスワードの再設定の依頼" });

function submitRequest(email: string) {
  fireEvent.change(screen.getByLabelText("メールアドレス"), {
    target: { value: email },
  });
  fireEvent.submit(requestForm());
}

describe("PasswordResetRequestForm", () => {
  it("says under the title that the mail goes only to a registered address, and leads back to the login", async () => {
    const { expectInternalHrefsToResolve } = await drawRequestForm();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("パスワードを再設定");
    const description = screen.getByText(
      "入力したメールアドレスが登録されている場合、再設定用のリンクを送ります。",
    );
    expect(
      title.compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "ログインに戻る" }).getAttribute("href"),
    ).toBe("/login");
    expectLowInTheFrame("パスワードを再設定");
    expect(screen.getByRole("main").className).toContain(
      "has-[[data-auth-low]]:",
    );
    expect(toastsShown()).toEqual([]);
    expectInternalHrefsToResolve();
  });

  it("posts the address and answers with the same toast on the same form, whatever the address", async () => {
    let settle!: (value: unknown) => void;
    mocks.requestPasswordResetFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { router } = await drawRequestForm();
    submitRequest("nobody@example.com");
    expect(
      (
        (await screen.findByRole("button", {
          name: "送信中…",
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    settle({ ok: true });
    await waitFor(() =>
      expect(toastsShown()).toEqual([RESET_REQUESTED_MESSAGE]),
    );
    expect(RESET_REQUESTED_MESSAGE).toBe("再設定の依頼を受け付けました");
    expect(mocks.requestPasswordResetFn).toHaveBeenCalledWith({
      data: { email: "nobody@example.com" },
    });
    expect(requestForm()).toBeTruthy();
    // The toast is raised inside the action, which ends in a later render.
    expect(
      (
        await screen.findByRole<HTMLButtonElement>("button", {
          name: "再設定メールを送信",
        })
      ).disabled,
    ).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(router.state.location.search).toEqual({});
  });

  it("draws a failed request over the button, raises no toast, and sends the same address again on 「再試行」", async () => {
    mocks.requestPasswordResetFn
      .mockRejectedValueOnce(SYSTEM_ERROR)
      .mockResolvedValueOnce({ ok: true });
    await drawRequestForm();
    submitRequest("user@example.com");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("送信できませんでした。再試行");
    expectBetweenFieldAndButton(alert, "再設定メールを送信");
    expect(toastsShown()).toEqual([]);

    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(toastsShown()).toEqual([RESET_REQUESTED_MESSAGE]),
    );
    expect(mocks.requestPasswordResetFn.mock.calls).toEqual([
      [{ data: { email: "user@example.com" } }],
      [{ data: { email: "user@example.com" } }],
    ]);
    await screen.findByRole("button", { name: "再設定メールを送信" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

const drawResetForm = () =>
  renderWithRouter(<PasswordResetForm token="1.0.secret" />, {
    path: "/password-reset",
  });

const resetForm = () =>
  screen.getByRole("form", { name: "新しいパスワードの設定" });

const newPassword = () =>
  screen.getByLabelText("新しいパスワード", {
    selector: "input",
  }) as HTMLInputElement;

function submitReset(value: string) {
  fireEvent.change(newPassword(), { target: { value } });
  fireEvent.submit(resetForm());
}

describe("PasswordResetForm", () => {
  it("asks for the new password with its requirement under the title", async () => {
    await drawResetForm();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "新しいパスワード",
    );
    expect(screen.getByText("8文字以上で入力してください。")).toBeTruthy();
    expectLowInTheFrame("新しいパスワード");
    expect(newPassword().type).toBe("password");
    expect(newPassword().getAttribute("aria-invalid")).toBeNull();
    expect(button("パスワードを再設定").disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("posts the token with the new password, navigates to the done screen, and stays busy until it is left", async () => {
    mocks.executePasswordResetFn.mockResolvedValue({ userId: "u1" });
    await drawResetForm();
    submitReset("new-pass-12");
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/password-reset/done"),
    );
    expect(mocks.executePasswordResetFn).toHaveBeenCalledWith({
      data: { token: "1.0.secret", newPassword: "new-pass-12" },
    });
    expect(button("保存中…").disabled).toBe(true);
  });

  // S-AC-07: a spent link and an expired one read the same.
  it("replaces the form with the way to a new request when the link is spent or expired", async () => {
    mocks.executePasswordResetFn.mockRejectedValue(
      new AppServerError({
        kind: "validation",
        code: "RESET_TOKEN_INVALID",
        message: "no",
      }),
    );
    const { expectInternalHrefsToResolve } = await drawResetForm();
    submitReset("new-pass-12");
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("heading", { level: 1 }).textContent).toBe(
      "リンクの期限が切れました",
    );
    expect(
      within(alert).getByText(
        "メールアドレスを入力して、新しいリンクを受け取ってください。",
      ),
    ).toBeTruthy();
    expect(
      within(alert)
        .getByRole("link", { name: "メールアドレスを入力" })
        .getAttribute("href"),
    ).toBe("/password-reset");
    expectLowInTheFrame("リンクの期限が切れました");
    expect(screen.queryByRole("form")).toBeNull();
    expect(assign).not.toHaveBeenCalled();
    expectInternalHrefsToResolve();
  });

  it("draws any other failure over the button, and 「再試行」 sends it again", async () => {
    mocks.executePasswordResetFn
      .mockRejectedValueOnce(SYSTEM_ERROR)
      .mockResolvedValueOnce({ userId: "u1" });
    await drawResetForm();
    submitReset("new-pass-12");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expectBetweenFieldAndButton(alert, "パスワードを再設定");
    expect(newPassword().getAttribute("aria-invalid")).toBeNull();
    expect(newPassword().value).toBe("new-pass-12");
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/password-reset/done"),
    );
    expect(mocks.executePasswordResetFn).toHaveBeenCalledTimes(2);
  });

  // TC-37: the refusal costs no token, because nothing is sent.
  it.each([
    ["", "パスワードを入力してください"],
    ["abcd123", "8文字以上で入力してください"],
    ["a".repeat(129), "128文字以内で入力してください"],
  ])(
    "refuses %s on the field without spending the token",
    async (value, wording) => {
      await drawResetForm();
      submitReset(value);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(wording);
      expect(newPassword().getAttribute("aria-invalid")).toBe("true");
      expect(newPassword().getAttribute("aria-describedby")).toBe(alert.id);
      expect(mocks.executePasswordResetFn).not.toHaveBeenCalled();
    },
  );

  it("marks the server's own refusal of the password on its field and keeps the form", async () => {
    mocks.executePasswordResetFn.mockRejectedValue(
      new AppServerError({
        kind: "business",
        code: "PASSWORD_TOO_WEAK",
        message: "no",
      }),
    );
    await drawResetForm();
    submitReset("abcd1234");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("8文字以上で入力してください");
    expect(newPassword().getAttribute("aria-describedby")).toBe(alert.id);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
