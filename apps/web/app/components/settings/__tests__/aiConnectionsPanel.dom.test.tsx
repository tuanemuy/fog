import type { AiClientConnectionView } from "@repo/core/application/identity/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { arriving } from "@/components/__tests__/arriving";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import { AiConnectionsPanel } from "@/components/settings/AiConnectionsPanel";
import { TodayProvider } from "@/components/ui/Today";

const mocks = vi.hoisted(() => ({
  revokeAllAiClientConnectionsFn: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  revokeAllAiClientConnectionsFn: mocks.revokeAllAiClientConnectionsFn,
}));

afterEach(() => {
  vi.resetAllMocks();
});

const connection = (
  id: string,
  overrides: Partial<AiClientConnectionView> = {},
): AiClientConnectionView => ({
  connectionId: id,
  kind: "oauth",
  clientName: "Claude Desktop",
  status: "active",
  connectedAt: new Date("2026-05-10T00:30:00.000Z"),
  lastUsedAt: new Date("2026-06-18T01:29:00.000Z"),
  revokedAt: null,
  ...overrides,
});

const drawConnections = (list: readonly AiClientConnectionView[]) => (
  <AiConnectionsPanel connections={list} />
);

const drawPanel = (
  connections: readonly AiClientConnectionView[] = [connection("conn-1")],
) =>
  renderWithRouter(
    <TodayProvider today="2026-06-20">
      {withToasts(arriving(connections, drawConnections).element)}
    </TodayProvider>,
    { path: "/password-reset/done" },
  );

const REVOKE_ALL = "すべての接続を解除";

/** Presses 「すべての接続を解除」, then the dialog's own confirmation. */
async function revokeAll() {
  fireEvent.click(screen.getByRole("button", { name: REVOKE_ALL }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: REVOKE_ALL }));
}

describe("AiConnectionsPanel", () => {
  it("lists the active connections with no control of their own", async () => {
    await drawPanel([
      connection("conn-1"),
      connection("conn-2", {
        clientName: "Cursor",
        connectedAt: new Date("2025-12-31T09:00:00.000Z"),
        lastUsedAt: null,
      }),
      connection("conn-3", {
        kind: "bot",
        clientName: "fog bot",
        lastUsedAt: null,
      }),
      connection("conn-old", { clientName: "Old", status: "revoked" }),
    ]);
    const list = screen.getByRole("list", { name: "AI クライアント" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Claude Desktop外部クライアント接続 5/10 09:30　·　最終利用 6/18 10:29",
      "Cursor外部クライアント接続 2025/12/31 18:00　·　最終利用 未使用",
      "fog botbot接続 5/10 09:30　·　最終利用 未使用",
    ]);
    expect(within(list).queryByRole("button")).toBeNull();
  });

  it("says there is none, and offers nothing to revoke, without an active one", async () => {
    await drawPanel([connection("conn-old", { status: "revoked" })]);
    expect(screen.getByText("有効な接続はありません。")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks first; cancelling calls nothing", async () => {
    await drawPanel();
    fireEvent.click(screen.getByRole("button", { name: REVOKE_ALL }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading").textContent).toBe(
      "AIとの接続をすべて解除しますか？",
    );
    expect(dialog.textContent).toContain(
      "外部のAIアプリとfogのbotからのアクセスを停止します。",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.revokeAllAiClientConnectionsFn).not.toHaveBeenCalled();
  });

  it("says 「解除中…」 and takes no second press while it runs", async () => {
    let settle!: (value: unknown) => void;
    mocks.revokeAllAiClientConnectionsFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await drawPanel();
    await revokeAll();
    const running = await screen.findByRole("button", { name: "解除中…" });
    expect((running as HTMLButtonElement).disabled).toBe(true);
    settle({ revokedCount: 0, failedCount: 1 });
    await screen.findByRole("button", { name: REVOKE_ALL });
  });

  it("revokes everything, reconciles, and says how many in a toast with nothing left on the screen, even if the reload brings no new list", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({
      revokedCount: 3,
      failedCount: 0,
    });
    const { router } = await drawPanel();
    const invalidate = vi.spyOn(router, "invalidate");
    await revokeAll();
    await waitFor(() =>
      expect(toastsShown()).toEqual(["3件の接続を解除しました"]),
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await screen.findByText("有効な接続はありません。")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("leaves nothing on the screen either when a list read before it comes last", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({
      revokedCount: 1,
      failedCount: 0,
    });
    const { element, arrive } = arriving<readonly AiClientConnectionView[]>(
      [connection("conn-1")],
      drawConnections,
    );
    await renderWithRouter(
      <TodayProvider today="2026-06-20">{withToasts(element)}</TodayProvider>,
      { path: "/password-reset/done" },
    );
    await revokeAll();
    await screen.findByText("有効な接続はありません。");
    // The second one was allowed too late for this screen to have shown it.
    arrive([connection("conn-1"), connection("conn-2")]);
    expect(screen.queryByRole("list")).toBeNull();
    // Allowed again since: the load that began after it says so.
    arrive([connection("conn-3")], Date.now());
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  // A partial failure is split — the part that went through is a toast, the
  // part that did not stays over the list with a retry.
  it("splits a partial failure: the revoked count as a toast, the rest over the list with a retry", async () => {
    mocks.revokeAllAiClientConnectionsFn
      .mockResolvedValueOnce({ revokedCount: 2, failedCount: 1 })
      .mockResolvedValueOnce({ revokedCount: 1, failedCount: 0 });
    await drawPanel();
    await revokeAll();
    const alert = await screen.findByRole("alert");
    expect(toastsShown()).toEqual(["2件の接続を解除しました"]);
    expect(
      screen
        .getByRole("list", { name: "AI クライアント" })
        .compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(alert.textContent).toBe("1件の接続を解除できませんでした。再試行");
    expect(toastsShown().join("")).not.toContain("解除できませんでした");

    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    // The alert is away while the retry runs; the toast says that it ended.
    await waitFor(() =>
      expect(toastsShown()).toEqual([
        "2件の接続を解除しました",
        "1件の接続を解除しました",
      ]),
    );
    expect(await screen.findByText("有効な接続はありません。")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.revokeAllAiClientConnectionsFn).toHaveBeenCalledTimes(2);
  });

  it("raises no toast when nothing was revoked and something could not be", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({
      revokedCount: 0,
      failedCount: 2,
    });
    await drawPanel();
    await revokeAll();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("2件の接続を解除できませんでした。");
    expect(toastsShown()).toEqual([]);
  });

  // Reachable after every connection was revoked in another tab: nothing to
  // revoke, nothing that failed. Saying 「0件の接続を解除しました」 would claim a
  // success that did not happen.
  it("says nothing was there to revoke when neither count moved", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({
      revokedCount: 0,
      failedCount: 0,
    });
    await drawPanel();
    await revokeAll();
    await waitFor(() =>
      expect(toastsShown()).toEqual(["解除する接続はありませんでした"]),
    );
    expect(toastsShown().join("")).not.toContain("解除しました");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("treats an answer without the failure count as a failure, over the list", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({ revokedCount: 3 });
    await drawPanel();
    await revokeAll();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("接続を解除できませんでした。再試行");
    expect(toastsShown()).toEqual([]);
  });

  it("treats an unexpected answer as a failure", async () => {
    mocks.revokeAllAiClientConnectionsFn.mockResolvedValue({ nope: true });
    await drawPanel();
    await revokeAll();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("接続を解除できませんでした。");
  });
});
