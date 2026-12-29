import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  ALLOWED_OPERATIONS,
  AuthorizeForm,
  DENIED_NOTE,
  INVALID_REQUEST_MESSAGE,
} from "@/components/aiClients/AuthorizeForm";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  approveAiClientAuthorizationFn: vi.fn<(input: unknown) => Promise<unknown>>(),
  denyAiClientAuthorizationFn: vi.fn<(input: unknown) => Promise<unknown>>(),
  assign: vi.fn<(url: string) => void>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/aiClients/actions", () => ({
  approveAiClientAuthorizationFn: mocks.approveAiClientAuthorizationFn,
  denyAiClientAuthorizationFn: mocks.denyAiClientAuthorizationFn,
}));

const view = {
  ok: true,
  clientName: "Claude",
  email: "user@example.com",
} as const;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

const draw = (
  request: string | undefined = "blob",
  requested: Parameters<typeof AuthorizeForm>[0]["view"] = view,
) => {
  vi.stubGlobal("location", { ...window.location, assign: mocks.assign });
  return renderWithRouter(
    <AuthorizeForm request={request} view={requested} />,
    {
      path: "/ai-clients/authorize",
    },
  );
};

const SYSTEM_ERROR = new AppServerError({
  kind: "system",
  code: "DATABASE_ERROR",
  message: "boom",
});

/** P-14's dead end: what to do instead, and no decision to make. */
function expectNoDecision() {
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "接続を開始できません",
  );
  expect(screen.getByText(INVALID_REQUEST_MESSAGE)).toBeTruthy();
  expect(INVALID_REQUEST_MESSAGE).toBe(
    "リンクが正しくないか、期限が切れています。接続元からやり直してください。",
  );
  expect(
    screen.getByRole("link", { name: "タイムラインへ" }).getAttribute("href"),
  ).toBe("/");
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryByRole("list")).toBeNull();
}

describe("AuthorizeForm", () => {
  it("names the client and the account, and says what is allowed and what is not", async () => {
    await draw();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Claude",
    );
    expect(
      screen.getByText("このアプリが fog へのアクセスを求めています。"),
    ).toBeTruthy();
    expect(screen.getByText("user@example.com")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 2, name: "許可する操作" }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(ALLOWED_OPERATIONS.map(({ name, detail }) => name + detail));
    expect(ALLOWED_OPERATIONS.map(({ name }) => name)).toEqual([
      "読み取り",
      "書き込み",
    ]);
    expect(screen.getByText(DENIED_NOTE)).toBeTruthy();
    expect(DENIED_NOTE).toBe(
      "完全削除、ゴミ箱内の操作、履歴の閲覧や復元は許可されません。",
    );
    expect(
      screen.getAllByRole("button").map((control) => control.textContent),
    ).toEqual(["拒否する", "許可する"]);
    expect(button("許可する").disabled).toBe(false);
    expect(button("拒否する").disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    [
      "approve",
      "許可する",
      mocks.approveAiClientAuthorizationFn,
      mocks.denyAiClientAuthorizationFn,
      "接続を許可しました",
      "http://127.0.0.1:8765/callback?code=c&state=s",
    ],
    [
      "deny",
      "拒否する",
      mocks.denyAiClientAuthorizationFn,
      mocks.approveAiClientAuthorizationFn,
      "接続を拒否しました",
      "http://127.0.0.1:8765/callback?error=access_denied",
    ],
  ] as const)(
    "%s posts the request, leaves nothing to press while it runs, then says so and leaves for the redirect",
    async (_label, name, called, other, settled, redirectTo) => {
      const pending = deferred<unknown>();
      called.mockReturnValue(pending.promise);
      await draw();
      fireEvent.click(button(name));
      expect((await screen.findByText("処理中…")).tagName).toBe("BUTTON");
      expect(
        (screen.getAllByRole("button") as HTMLButtonElement[]).map(
          (control) => [control.textContent, control.disabled],
        ),
      ).toEqual([
        ["処理中…", true],
        ["拒否する", true],
      ]);
      expect(called).toHaveBeenCalledWith({ data: { request: "blob" } });
      pending.resolve({ redirectTo });
      expect((await screen.findByText("移動中…")).getAttribute("role")).toBe(
        "status",
      );
      expect(mocks.assign).toHaveBeenCalledWith(redirectTo);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
        settled,
      );
      expect(screen.getByText("Claude に戻ります。")).toBeTruthy();
      expect(screen.queryAllByRole("button")).toEqual([]);
      expect(other).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["許可する", mocks.approveAiClientAuthorizationFn],
    ["拒否する", mocks.denyAiClientAuthorizationFn],
  ] as const)(
    "a failed 「%s」 stays over the decision, and 「再試行」 makes the same one again",
    async (name, called) => {
      called.mockRejectedValueOnce(SYSTEM_ERROR);
      called.mockResolvedValueOnce({ redirectTo: "http://client.test/cb" });
      await draw();
      button(name).focus();
      fireEvent.click(button(name));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("接続を完了できませんでした。再試行");
      // The button pressed was replaced while it ran.
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole("form", { name: "アクセス許可の決定" }),
        ),
      );
      expect(
        screen.getByRole("form", { name: "アクセス許可の決定" })
          .firstElementChild,
      ).toBe(alert);
      expect(button("許可する").disabled).toBe(false);
      expect(mocks.assign).not.toHaveBeenCalled();
      fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
      await waitFor(() =>
        expect(mocks.assign).toHaveBeenCalledWith("http://client.test/cb"),
      );
      expect(called).toHaveBeenCalledTimes(2);
      expect(
        mocks.approveAiClientAuthorizationFn.mock.calls.length +
          mocks.denyAiClientAuthorizationFn.mock.calls.length,
      ).toBe(2);
    },
  );

  // P-14: 「許可ボタンは隠す」 — an expiry noticed at the click is no different.
  it("a request that expired between the load and the click takes the decision away", async () => {
    mocks.approveAiClientAuthorizationFn.mockRejectedValue(
      new AppServerError({
        kind: "validation",
        code: "AUTHORIZATION_REQUEST_INVALID",
        message: "The authorization request is invalid or has expired",
      }),
    );
    await draw();
    fireEvent.click(button("許可する"));
    await screen.findByText(INVALID_REQUEST_MESSAGE);
    expectNoDecision();
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it("an invalid request draws what to do in place of the lists and the buttons", async () => {
    const { expectInternalHrefsToResolve } = await draw(undefined, {
      ok: false,
    });
    expectNoDecision();
    expectInternalHrefsToResolve();
  });
});
