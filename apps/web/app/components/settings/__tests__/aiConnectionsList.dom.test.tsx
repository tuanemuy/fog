import type { AiClientConnectionView } from "@repo/core/application/identity/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { arriving } from "@/components/__tests__/arriving";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import { AiConnectionsList } from "@/components/settings/AiConnectionsList";
import { TodayProvider } from "@/components/ui/Today";
import {
  AppServerError,
  type SerializedError,
} from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  revokeAiClientConnectionFn: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  revokeAiClientConnectionFn: mocks.revokeAiClientConnectionFn,
}));

const connections: AiClientConnectionView[] = [
  {
    connectionId: "conn-1",
    kind: "oauth",
    clientName: "Claude",
    status: "active",
    connectedAt: new Date("2026-09-01T09:00:00.000Z"),
    lastUsedAt: new Date("2026-09-07T15:34:00.000Z"),
    revokedAt: null,
  },
  {
    connectionId: "conn-2",
    kind: "oauth",
    clientName: "Cursor",
    status: "active",
    connectedAt: new Date("2025-12-31T09:00:00.000Z"),
    lastUsedAt: null,
    revokedAt: null,
  },
  {
    connectionId: "conn-old",
    kind: "oauth",
    clientName: "Old Client",
    status: "revoked",
    connectedAt: new Date("2026-08-01T09:00:00.000Z"),
    lastUsedAt: null,
    revokedAt: new Date("2026-08-15T09:00:00.000Z"),
  },
];

const MCP_URL = "http://localhost:3000/mcp";

afterEach(() => {
  vi.resetAllMocks();
});

const drawList = (list: readonly AiClientConnectionView[] = connections) =>
  renderWithRouter(
    <TodayProvider today="2026-09-10">
      {withToasts(<AiConnectionsList connections={list} mcpUrl={MCP_URL} />)}
    </TodayProvider>,
    { path: "/settings/ai-clients" },
  );

const drawArriving = async () => {
  const { element, arrive } = arriving(connections, (list) => (
    <AiConnectionsList connections={list} mcpUrl={MCP_URL} />
  ));
  await renderWithRouter(
    <TodayProvider today="2026-09-10">{withToasts(element)}</TodayProvider>,
    { path: "/settings/ai-clients" },
  );
  return arrive;
};

const rows = () =>
  within(screen.getByRole("list", { name: "AI クライアント" })).getAllByRole(
    "listitem",
  );

function row(index: number): HTMLElement {
  const found = rows()[index];
  if (found === undefined) throw new Error(`no row ${index}`);
  return found;
}

async function revoke(clientName: string) {
  fireEvent.click(
    screen.getByRole("button", { name: `${clientName} の接続を解除` }),
  );
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "解除する" }));
}

const failure = (error: SerializedError) => new AppServerError(error);

describe("AiConnectionsList", () => {
  it("draws the active connections with their dates in Asia/Tokyo, never a revoked one", async () => {
    await drawList();
    expect(rows().map((item) => item.textContent)).toEqual([
      "Claude外部クライアント接続日時9月1日 18:00最終利用日時9月8日 00:34接続を解除",
      "Cursor外部クライアント接続日時2025年12月31日 18:00最終利用日時未使用接続を解除",
    ]);
    expect(screen.queryByText("Old Client")).toBeNull();
    expect(screen.queryByText("接続中のAIアプリはありません")).toBeNull();
  });

  it("draws the bot's connection as a row of its own kind, and it alone is no connected app", async () => {
    await drawList(
      connections.slice(1, 2).map((connection) => ({
        ...connection,
        kind: "bot",
        clientName: "fog bot",
      })),
    );
    expect(rows().map((item) => item.textContent)).toEqual([
      "fog botbot接続日時2025年12月31日 18:00最終利用日時未使用接続を解除",
    ]);
    expect(screen.getByText("接続中のAIアプリはありません")).toBeTruthy();
  });

  it("with the bot's connection beside an AI app's, does not say that no app is connected", async () => {
    await drawList(
      connections.slice(0, 2).map((connection, index) => ({
        ...connection,
        kind: index === 0 ? "oauth" : "bot",
      })),
    );
    expect(rows()).toHaveLength(2);
    expect(screen.queryByText("接続中のAIアプリはありません")).toBeNull();
  });

  it("with no active connection, says how to connect one and where", async () => {
    await drawList(connections.slice(2));
    expect(screen.getByText("接続中のAIアプリはありません")).toBeTruthy();
    expect(
      screen.getByText("AIアプリでfogを選び、アクセスを許可してください。"),
    ).toBeTruthy();
    expect(screen.getByText(new RegExp(MCP_URL))).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("revoke asks first; cancelling keeps the row and calls nothing", async () => {
    await drawList();
    fireEvent.click(
      screen.getByRole("button", { name: "Claude の接続を解除" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "接続を解除しますか？" }),
    ).toBeTruthy();
    expect(dialog.textContent).toContain(
      "Claude から fog を操作できなくなります。",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(rows()).toHaveLength(2);
    expect(mocks.revokeAiClientConnectionFn).not.toHaveBeenCalled();
  });

  it("confirming says 「解除中…」 on that row alone, then a toast, and reconciles", async () => {
    let settle!: (value: unknown) => void;
    mocks.revokeAiClientConnectionFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { router } = await drawList();
    const invalidate = vi.spyOn(router, "invalidate");
    await revoke("Claude");
    const running = await within(row(0)).findByRole("button", {
      name: "Claude の接続を解除中…",
    });
    expect((running as HTMLButtonElement).disabled).toBe(true);
    expect(running.textContent).toBe("解除中…");
    expect(
      (within(row(1)).getByRole("button") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(mocks.revokeAiClientConnectionFn).toHaveBeenCalledWith({
      data: { connectionId: "conn-1" },
    });
    expect(toastsShown()).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
    settle({ connectionId: "conn-1" });
    await waitFor(() => expect(toastsShown()).toEqual(["接続を解除しました"]));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the row is gone after a reload that brought no new list, with nothing left on the last one", async () => {
    mocks.revokeAiClientConnectionFn.mockImplementation(async () => ({
      connectionId: "x",
    }));
    await drawList();
    await revoke("Claude");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(row(0).textContent).toContain("Cursor");
    await revoke("Cursor");
    expect(
      await screen.findByText("接続中のAIアプリはありません"),
    ).toBeTruthy();
  });

  it("the row stays gone when a list read before the revocation comes last", async () => {
    mocks.revokeAiClientConnectionFn.mockResolvedValue({
      connectionId: "conn-1",
    });
    const arrive = await drawArriving();
    await revoke("Claude");
    await waitFor(() => expect(rows()).toHaveLength(1));
    arrive([...connections]);
    expect(rows()).toHaveLength(1);
    expect(row(0).textContent).toContain("Cursor");
  });

  it("a failure stays under its own row, and 「再試行」 runs it again", async () => {
    mocks.revokeAiClientConnectionFn
      .mockRejectedValueOnce(
        failure({
          kind: "system",
          code: "DATABASE_ERROR",
          message: "boom",
          retryable: false,
        }),
      )
      .mockResolvedValueOnce({ connectionId: "conn-2" });
    await drawList();
    await revoke("Cursor");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("接続を解除できませんでした。再試行");
    expect(row(1).contains(alert)).toBe(true);
    expect(row(0).contains(alert)).toBe(false);
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement?.contains(alert)).toBe(true);
    expect(
      screen.getByRole("button", { name: "Cursor の接続を解除" }),
    ).toBeTruthy();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() => expect(toastsShown()).toEqual(["接続を解除しました"]));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.revokeAiClientConnectionFn).toHaveBeenCalledTimes(2);
  });

  // Another tab may have revoked it already: the reload shows which it was.
  it("a lost race reloads instead of claiming either outcome", async () => {
    mocks.revokeAiClientConnectionFn.mockRejectedValue(
      failure({
        kind: "conflict",
        code: "OPTIMISTIC_LOCK_FAILURE",
        message: "x",
      }),
    );
    const { router } = await drawList();
    const invalidate = vi.spyOn(router, "invalidate");
    await revoke("Claude");
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByRole("button", { name: "Claude の接続を解除" }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastsShown()).toEqual([]);
  });
});
