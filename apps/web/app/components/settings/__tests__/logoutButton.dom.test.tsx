import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "@/components/settings/LogoutButton";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  logoutFn: vi.fn<(input: object) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/auth/actions", () => ({ logoutFn: mocks.logoutFn }));

const assign = vi.fn<(url: string) => void>();

beforeEach(() => {
  vi.stubGlobal("location", { ...window.location, assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const ask = async () => {
  fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
  return screen.findByRole("dialog");
};

async function confirm() {
  const dialog = await ask();
  fireEvent.click(within(dialog).getByRole("button", { name: "ログアウト" }));
  return dialog;
}

describe("LogoutButton", () => {
  it("asks first; cancelling keeps the session", async () => {
    render(<LogoutButton />);
    const dialog = await ask();
    expect(within(dialog).getByRole("heading").textContent).toBe(
      "ログアウトしますか？",
    );
    expect(dialog.textContent).toContain(
      "もう一度使うには、ログインが必要です。",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.logoutFn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("navigates to /login once the server confirms the session ended, not before", async () => {
    let settle!: (value: unknown) => void;
    mocks.logoutFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    render(<LogoutButton />);
    const dialog = await confirm();
    const running = await within(dialog).findByRole("button", {
      name: "ログアウト中",
    });
    expect((running as HTMLButtonElement).disabled).toBe(true);
    expect(assign).not.toHaveBeenCalled();
    settle({ ok: true });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // A resolved value that is not the server function's — the platform
  // answering for it — is not a confirmation that the cookie was cleared.
  it.each([
    [
      "a rejection",
      () =>
        mocks.logoutFn.mockRejectedValue(
          new AppServerError({
            kind: "system",
            code: "SESSION_ERROR",
            message: "x",
            retryable: false,
          }),
        ),
    ],
    [
      "a resolved value of the wrong shape",
      () => mocks.logoutFn.mockResolvedValue({ status: 500, unhandled: true }),
    ],
  ])("stays in the question on %s", async (_label, fail) => {
    fail();
    render(<LogoutButton />);
    const dialog = await confirm();
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "ログアウトできませんでした。",
    );
    expect(assign).not.toHaveBeenCalled();
    // Asked again, it starts over.
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await ask();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
