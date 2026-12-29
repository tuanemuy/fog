import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { ExportPanel } from "@/components/settings/ExportPanel";

const fetchMock =
  vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const clicks: string[] = [];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function zipResponse(filename = "fog-export-20260720.zip"): Response {
  return new Response(new Uint8Array([0x50, 0x4b, 0x05, 0x06]), {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}

const createObjectURL = vi.fn(() => "blob:fog/export");
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  // jsdom has no object URLs; the real `URL` constructor must survive.
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
  });
  clicks.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(`${this.download}|${this.getAttribute("href")}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});

const START = "エクスポートを開始";
const form = () => screen.getByRole("form", { name: "データのエクスポート" });
const start = () =>
  fireEvent.click(screen.getByRole("button", { name: START }));

const refusal = (code: string, status: number, kind = "system") =>
  Response.json({ error: { kind, code, message: "x" } }, { status });

const renderPanel = () =>
  renderWithRouter(<ExportPanel />, { path: "/settings/export" });

describe("ExportPanel", () => {
  it("says what the zip holds in a form that posts the browser's zone to /export", async () => {
    await renderPanel();
    expect(form().getAttribute("action")).toBe("/export");
    expect(form().getAttribute("method")).toBe("post");
    const zone = form().querySelector(
      'input[name="timezone"]',
    ) as HTMLInputElement;
    expect(zone.type).toBe("hidden");
    await waitFor(() =>
      expect(zone.value).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone),
    );
    expect(screen.getByText("Markdown で書き出す")).toBeTruthy();
    expect(
      screen.getByText(
        "メモ、トピック、ドキュメントを ZIP にまとめます。ゴミ箱と変更履歴は含みません。",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: START })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows that the file is being made, then offers it by name, saved on 「ダウンロード」 as often as wanted", async () => {
    const pending = deferred<Response>();
    fetchMock.mockReturnValue(pending.promise);
    await renderPanel();
    start();
    const busy = await screen.findByRole("button", {
      name: "ファイルを準備中…",
    });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    // How far along it is is not known, so no value is claimed.
    const bar = screen.getByRole("progressbar", {
      name: "エクスポートの進行状況",
    });
    expect(bar.getAttribute("aria-valuenow")).toBeNull();
    expect(screen.queryByRole("button", { name: START })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    if (init === undefined) throw new Error("fetch was called without init");
    expect(String(url)).toMatch(/\/export$/);
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("timezone")).toBeTruthy();

    pending.resolve(zipResponse());
    const download = await screen.findByRole("button", {
      name: "ダウンロード",
    });
    expect(screen.getByRole("status").textContent).toBe(
      "fog-export-20260720.zip準備完了",
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button", { name: START })).toBeNull();
    // Nothing is saved until asked for.
    expect(clicks).toEqual([]);

    fireEvent.click(download);
    fireEvent.click(download);
    expect(clicks).toEqual([
      "fog-export-20260720.zip|blob:fog/export",
      "fog-export-20260720.zip|blob:fog/export",
    ]);
    // The same Blob, not another request.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });

  it("lets the Blob go when the screen does", async () => {
    fetchMock.mockResolvedValue(zipResponse());
    const { unmount } = await renderPanel();
    start();
    await screen.findByRole("button", { name: "ダウンロード" });
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fog/export");
  });

  it.each([
    [
      "the server's failure",
      () => Promise.resolve(refusal("DATABASE_ERROR", 500)),
    ],
    [
      "an answer that is not the server's own",
      () => Promise.resolve(new Response("<html>", { status: 502 })),
    ],
    ["a lost network", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s offers another run, and the button comes back", async (_, answer) => {
    fetchMock.mockImplementationOnce(answer);
    fetchMock.mockResolvedValueOnce(zipResponse());
    await renderPanel();
    start();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "エクスポート用のファイルを作成できませんでした。再試行",
    );
    expect(screen.getByRole("button", { name: START })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await screen.findByRole("button", { name: "ダウンロード" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says that the data is too large without offering a run that cannot go through", async () => {
    fetchMock.mockResolvedValue(refusal("EXPORT_TOO_LARGE", 500));
    await renderPanel();
    start();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "データ量が上限を超えているためエクスポートできません。サポートに連絡してください",
    );
    expect(within(alert).queryByRole("button")).toBeNull();
    expect(within(alert).queryByRole("link")).toBeNull();
  });

  it("a lost session says so and links to the login that returns here", async () => {
    fetchMock.mockResolvedValue(refusal("UNAUTHENTICATED", 401, "validation"));
    const { expectInternalHrefsToResolve } = await renderPanel();
    start();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "セッションが切れています。ログインし直してください。ログイン",
    );
    expect(
      within(alert)
        .getByRole("link", { name: "ログイン" })
        .getAttribute("href"),
    ).toBe("/login?redirect=%2Fsettings%2Fexport");
    // Running it again cannot help without a session.
    expect(within(alert).queryByRole("button")).toBeNull();
    expectInternalHrefsToResolve();
  });
});
