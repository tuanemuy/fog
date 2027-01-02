import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import {
  LIMIT_WAIT_MS,
  PASSWORD_CHANGED_MESSAGE,
  PasswordChangeForm,
} from "@/components/settings/PasswordChangeForm";
import {
  AppServerError,
  type SerializedError,
} from "@/presentation/errorResponse";

const CURRENT_REQUIRED = "現在のパスワードを入力してください";
const REQUIRED = "パスワードを入力してください";
const TOO_SHORT = "8文字以上で入力してください";
const TOO_LONG = "128文字以内で入力してください";

const mocks = vi.hoisted(() => ({
  changePasswordFn: vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  changePasswordFn: mocks.changePasswordFn,
}));

afterEach(() => {
  vi.resetAllMocks();
});

const drawForm = () =>
  renderWithRouter(withToasts(<PasswordChangeForm />), {
    path: "/settings/password",
  });

const CURRENT = "現在のパスワード";
const NEXT = "新しいパスワード（8文字以上）";

const form = () => screen.getByRole("form", { name: "パスワード変更" });
const input = (label: string) =>
  screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(input(label), { target: { value } });
const save = () =>
  screen.getByRole("button", { name: "変更を保存" }) as HTMLButtonElement;

function fill(current: string, next: string) {
  type(CURRENT, current);
  type(NEXT, next);
  fireEvent.submit(form());
}

const failWith = (error: SerializedError) =>
  mocks.changePasswordFn.mockRejectedValueOnce(new AppServerError(error));

describe("PasswordChangeForm", () => {
  it("offers the reset", async () => {
    const { expectInternalHrefsToResolve } = await drawForm();
    expect(
      within(form())
        .getByRole("link", { name: "パスワードを再設定" })
        .getAttribute("href"),
    ).toBe("/password-reset");
    expect(save().disabled).toBe(false);
    expectInternalHrefsToResolve();
  });

  it("holds the fields read-only and says 「保存中…」 while the change runs", async () => {
    let settle!: (value: unknown) => void;
    mocks.changePasswordFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    const busy = await screen.findByRole("button", { name: "保存中…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(input(CURRENT).readOnly).toBe(true);
    expect(input(NEXT).readOnly).toBe(true);
    settle({ ok: true });
    await waitFor(() => expect(save().disabled).toBe(false));
    expect(input(CURRENT).readOnly).toBe(false);
  });

  it("posts both passwords, clears the fields, and says so in a toast rather than on the form", async () => {
    mocks.changePasswordFn.mockResolvedValue({ ok: true });
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    await waitFor(() =>
      expect(toastsShown()).toEqual([PASSWORD_CHANGED_MESSAGE]),
    );
    expect(PASSWORD_CHANGED_MESSAGE).toBe("パスワードを変更しました");
    expect(mocks.changePasswordFn).toHaveBeenCalledWith({
      data: { currentPassword: "old-pass-1", newPassword: "new-pass-12" },
    });
    await waitFor(() => expect(input(CURRENT).value).toBe(""));
    expect(input(NEXT).value).toBe("");
    expect(form().textContent).not.toContain(PASSWORD_CHANGED_MESSAGE);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["no current password", "", "new-pass-12", CURRENT, NEXT, CURRENT_REQUIRED],
    ["seven characters", "old-pass-1", "1234567", NEXT, CURRENT, TOO_SHORT],
    ["129 characters", "old-pass-1", "a".repeat(129), NEXT, CURRENT, TOO_LONG],
    ["no new password", "old-pass-1", "", NEXT, CURRENT, REQUIRED],
  ])(
    "refuses %s under its field without asking the server, and rests until something changes",
    async (_label, current, next, field, other, wording) => {
      await drawForm();
      fill(current, next);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(wording);
      expect(input(field).getAttribute("aria-invalid")).toBe("true");
      expect(input(field).getAttribute("aria-describedby")).toBe(alert.id);
      expect(input(other).getAttribute("aria-invalid")).toBeNull();
      expect(mocks.changePasswordFn).not.toHaveBeenCalled();
      await waitFor(() => expect(save().disabled).toBe(true));
      type(field, "something-else");
      expect(save().disabled).toBe(false);
    },
  );

  it.each([8, 128])("sends a new password of %i characters", async (length) => {
    mocks.changePasswordFn.mockResolvedValue({ ok: true });
    await drawForm();
    fill("old", "a".repeat(length));
    await waitFor(() =>
      expect(toastsShown()).toEqual([PASSWORD_CHANGED_MESSAGE]),
    );
  });

  it("draws a wrong current password on its field and lets it be sent again", async () => {
    failWith({
      kind: "validation",
      code: "CURRENT_PASSWORD_MISMATCH",
      message: "no",
    });
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("現在のパスワードが正しくありません");
    expect(input(CURRENT).getAttribute("aria-describedby")).toBe(alert.id);
    expect(input(CURRENT).value).toBe("old-pass-1");
    expect(input(NEXT).getAttribute("aria-invalid")).toBeNull();
    await waitFor(() => expect(save().disabled).toBe(false));
    expect(toastsShown()).toEqual([]);
  });

  it("draws the domain's refusal of a weak password on the new one", async () => {
    failWith({ kind: "business", code: "PASSWORD_TOO_WEAK", message: "no" });
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(TOO_SHORT);
    expect(input(NEXT).getAttribute("aria-describedby")).toBe(alert.id);
    expect(input(CURRENT).getAttribute("aria-invalid")).toBeNull();
    await waitFor(() => expect(save().disabled).toBe(true));
  });

  // spec/pages/index.md P-13: logged in, the limit is named, not hidden.
  it("names the attempt limit over a button that rests until the limit's first step is over", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      failWith({
        kind: "validation",
        code: "TOO_MANY_ATTEMPTS",
        message: "no",
      });
      await drawForm();
      fill("old-pass-1", "new-pass-12");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toBe(
        "試行回数を制限しています。しばらく待ってから、もう一度お試しください。",
      );
      expect(alert.nextElementSibling).toBe(save());
      expect(input(CURRENT).getAttribute("aria-invalid")).toBeNull();
      expect(input(NEXT).getAttribute("aria-invalid")).toBeNull();
      expect(save().disabled).toBe(true);
      expect(LIMIT_WAIT_MS).toBe(30_000);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(LIMIT_WAIT_MS - 1);
      });
      expect(save().disabled).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(save().disabled).toBe(false);
      expect(toastsShown()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps what was typed when the session has ended, and saves it after a login in another tab", async () => {
    mocks.changePasswordFn
      .mockRejectedValueOnce(sessionEnded())
      .mockResolvedValueOnce({ ok: true });
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    expectSessionEnded(await screen.findByRole("alert"));
    expect(input(CURRENT).value).toBe("old-pass-1");
    expect(input(NEXT).value).toBe("new-pass-12");
    expect(save().disabled).toBe(false);
    fireEvent.submit(form());
    await waitFor(() =>
      expect(toastsShown()).toEqual([PASSWORD_CHANGED_MESSAGE]),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps what was typed on a failed save and tries it again from the message", async () => {
    failWith({ kind: "system", code: "DATABASE_ERROR", message: "no" });
    mocks.changePasswordFn.mockResolvedValueOnce({ ok: true });
    await drawForm();
    fill("old-pass-1", "new-pass-12");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expect(input(CURRENT).value).toBe("old-pass-1");
    expect(input(NEXT).value).toBe("new-pass-12");
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(toastsShown()).toEqual([PASSWORD_CHANGED_MESSAGE]),
    );
    expect(mocks.changePasswordFn.mock.calls[1]).toEqual(
      mocks.changePasswordFn.mock.calls[0],
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
