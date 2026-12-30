import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { systemFailure } from "@/presentation/bot/__tests__/fakeConversationServer";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import { AppServerError } from "@/presentation/errorResponse";
import { ConversationList } from "../ConversationList";
import {
  backend,
  keepKey,
  listItem,
  ON_OLD_DEFAULT,
  RAW_KEY,
  USER,
} from "./fakeBackend";
import {
  browserRead,
  button,
  inDialog,
  press,
  settingsFromNotice,
  textOf,
} from "./screenQueries";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/bot/actions", async () => {
  const { fakeActions } = await import("./fakeBackend");
  return fakeActions;
});
vi.mock("@/presentation/bot/providers", async () => {
  const { fakeClients } = await import("./fakeBackend");
  return { LLM_PROVIDER_CLIENTS: fakeClients };
});

beforeEach(() => {
  window.localStorage.clear();
  backend.reset();
});

async function open(nextCursor: string | null = null) {
  const { loaded } = backend;
  const result = await renderWithRouter(
    withShell(
      <ConversationList
        loaded={{
          ...loaded,
          conversations: { ...loaded.conversations, nextCursor },
        }}
      />,
    ),
    { path: "/bot" },
  );
  await browserRead();
  return result;
}

const enterKey = (raw: string) =>
  fireEvent.change(screen.getByLabelText("API キー"), {
    target: { value: raw },
  });
const registered = () => browserApiKeyStore.listProviders(USER);

describe("the conversations", () => {
  it("are listed by day, with their names and last words", async () => {
    await keepKey();
    backend.conversations = [
      listItem("a", { updatedAt: new Date("2026-06-20T00:05:00.000Z") }),
      listItem("b", { title: null, firstUserMessageHead: "名前はまだない" }),
      listItem("c", { latestMessageHead: { role: "assistant", text: "" } }),
    ];
    const { expectInternalHrefsToResolve } = await open();
    const today = screen.getByRole("region", { name: /今日/ });
    const row = within(today).getByRole("link");
    expect(textOf(row)).toContain("会話 a");
    expect(textOf(row)).toContain("最新の返事");
    expect(textOf(row)).toContain("9:05");
    expect(row.getAttribute("href")).toBe("/bot/a");
    expect(screen.getByRole("link", { name: /名前はまだない/ })).toBeDefined();
    expect(
      screen.getByRole("link", { name: /会話 c.*fog の操作を提案しています/s }),
    ).toBeDefined();
    expect(
      screen
        .getAllByRole("link", { name: "新規チャット" })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/bot/new", "/bot/new"]);
    expectInternalHrefsToResolve();
  });

  it("can be read before the bot is begun", async () => {
    backend.botEnabled = false;
    backend.conversations = [listItem("a")];
    await open();
    expect(screen.getByText("過去の会話を表示しています")).toBeDefined();
    expect(screen.getByRole("link", { name: /会話 a/ })).toBeDefined();
    press("使い始める");
    expect(
      await screen.findByRole("heading", { name: "bot を始める" }),
    ).toBeDefined();
    press("会話一覧へ");
    expect(screen.getByRole("link", { name: /会話 a/ })).toBeDefined();
  });

  it("come after the word that the default instructions changed", async () => {
    backend.changeSettings(ON_OLD_DEFAULT);
    await keepKey();
    await open();
    expect(screen.getByText("標準の指示が更新されました")).toBeDefined();
    settingsFromNotice();
    press("変更点を見る");
    press("自分の文のまま保存");
    await screen.findByText("まだ会話はありません");
    expect(screen.queryByText("標準の指示が更新されました")).toBeNull();
  });

  it("offer one way to the first conversation while there is none", async () => {
    await keepKey();
    await open();
    expect(screen.getByText("まだ会話はありません")).toBeDefined();
    expect(
      screen.getByRole("link", { name: "新しい会話" }).getAttribute("href"),
    ).toBe("/bot/new");
    expect(screen.queryByRole("link", { name: "新規チャット" })).toBeNull();
  });

  it("are read a page at a time, again after a failure, none of them twice", async () => {
    await keepKey();
    backend.conversations = [listItem("a"), listItem("b")];
    backend.nextPage = [listItem("b"), listItem("c")];
    backend.fail("listConversations", systemFailure());
    await open("cursor-1");
    press("さらに表示");
    expect(
      await screen.findByText("続きを読み込めませんでした。"),
    ).toBeDefined();
    press("再試行");
    expect(await screen.findByRole("link", { name: /会話 c/ })).toBeDefined();
    expect(screen.getAllByRole("link", { name: /会話 b/ })).toHaveLength(1);
    expect(backend.inputsOf("listConversations")).toEqual([
      { cursor: "cursor-1" },
      { cursor: "cursor-1" },
    ]);
    expect(screen.queryByRole("button", { name: "さらに表示" })).toBeNull();
  });
});

describe("beginning the bot", () => {
  beforeEach(() => {
    backend.botEnabled = false;
  });
  const start = async () => {
    const opened = await open();
    press("使い始める");
    press("使い始める");
    return opened;
  };

  it("registers a key, enables the bot and opens a new conversation", async () => {
    const { router } = await start();
    expect(button("登録して有効化").disabled).toBe(true);
    enterKey("   ");
    expect(button("登録して有効化").disabled).toBe(true);
    enterKey(RAW_KEY);
    press("登録して有効化");
    expect(textOf(await screen.findByRole("dialog"))).toContain(
      "会話の内容と、回答に必要なメモやドキュメントをAnthropicに送信します。",
    );
    expect(await registered()).toEqual([]);
    await inDialog("同意して続ける");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/bot/new"),
    );
    expect(await registered()).toEqual(["anthropic"]);
    expect(backend.sent.map(({ name }) => name)).toContain("enableBot");
    expect(JSON.stringify(backend.sent)).not.toContain(RAW_KEY);
  });

  it("keeps nothing without consent", async () => {
    await start();
    enterKey(RAW_KEY);
    press("登録して有効化");
    await inDialog("同意しない");
    expect(
      await screen.findByText("APIキーは登録されていません。"),
    ).toBeDefined();
    expect(await registered()).toEqual([]);
    expect(backend.providers.listed).toBe(0);
    expect(backend.inputsOf("enableBot")).toEqual([]);
  });

  it("does not enable the bot for a key the provider refuses", async () => {
    backend.providers.models = { ok: false, error: { kind: "invalidKey" } };
    await start();
    enterKey(RAW_KEY);
    press("登録して有効化");
    await inDialog("同意して続ける");
    expect(
      await screen.findByText(/^AnthropicのAPIキーが無効です。/),
    ).toBeDefined();
    expect(await registered()).toEqual([]);
    expect(backend.inputsOf("enableBot")).toEqual([]);
  });

  it("does only what is left when enabling fails: the key is kept", async () => {
    const { router } = await start();
    backend.fail("enableBot", systemFailure());
    enterKey(RAW_KEY);
    press("登録して有効化");
    await inDialog("同意して続ける");
    expect(
      await screen.findByText(
        "通信エラーで bot を有効にできませんでした。登録済みのキーでやり直せます。",
      ),
    ).toBeDefined();
    expect(await registered()).toEqual(["anthropic"]);
    expect(screen.queryByLabelText("API キー")).toBeNull();
    press("有効にし直す");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/bot/new"),
    );
    expect(backend.providers.listed).toBe(1);
    expect(backend.inputsOf("enableBot")).toHaveLength(2);
  });
});

describe("the bot's settings", () => {
  const openSettings = async () => {
    await keepKey();
    const opened = await open();
    press("bot の設定");
    return opened;
  };

  it("change what is asked before, once they are saved", async () => {
    await openSettings();
    expect(button("保存する").disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    expect(
      screen.getByText("削除を含む書き込みを確認せずに実行します。"),
    ).toBeDefined();
    expect(backend.sent).toEqual([]);
    press("保存する");
    expect(await screen.findByText("bot の設定を保存しました")).toBeDefined();
    expect(backend.inputsOf("changeApprovalMode")).toEqual([
      { expectedVersion: 4, approvalMode: "neverAsk" },
    ]);
    expect(backend.inputsOf("changeSystemPrompt")).toEqual([]);
  });

  it("take the user's own instructions, and give the default back", async () => {
    await openSettings();
    press("全文を編集");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "プロンプトを編集",
    });
    expect(field.value).toBe("標準の指示の本文");
    fireEvent.change(field, { target: { value: " " } });
    expect(screen.getByText(/^空欄にはできません。/)).toBeDefined();
    expect(button("保存する").disabled).toBe(true);
    fireEvent.change(field, { target: { value: "あ".repeat(20_001) } });
    expect(
      screen.getByText("20,000文字以内に短くしてください。"),
    ).toBeDefined();
    fireEvent.change(field, { target: { value: "敬語で" } });
    press("保存する");
    await screen.findByText("まだ会話はありません");
    expect(backend.inputsOf("changeSystemPrompt")).toEqual([
      { expectedVersion: 4, text: "敬語で" },
    ]);
    press("bot の設定");
    expect(screen.getByText("敬語で")).toBeDefined();
    press("標準の指示に戻す");
    press("保存する");
    await screen.findByText("まだ会話はありません");
    expect(backend.inputsOf("resetSystemPrompt")).toEqual([
      { expectedVersion: 5 },
    ]);
  });

  it("show what changed in the default, and keep the user's own words", async () => {
    backend.changeSettings(ON_OLD_DEFAULT);
    await keepKey();
    await open();
    settingsFromNotice();
    press("変更点を見る");
    expect(
      screen.getByText("標準の指示の、更新前から更新後への変更点"),
    ).toBeDefined();
    press("自分の文のまま保存");
    await screen.findByText("まだ会話はありません");
    expect(backend.inputsOf("changeSystemPrompt")).toEqual([
      { expectedVersion: 5, text: "自分の指示" },
    ]);
  });

  it("keep the user's own words when that is tried again after a failure", async () => {
    backend.changeSettings(ON_OLD_DEFAULT);
    await keepKey();
    await open();
    settingsFromNotice();
    press("変更点を見る");
    backend.fail("changeSystemPrompt", systemFailure());
    press("自分の文のまま保存");
    expect(
      await screen.findByText("設定を保存できませんでした。"),
    ).toBeDefined();
    press("再試行");
    await screen.findByText("まだ会話はありません");
    expect(backend.inputsOf("changeSystemPrompt")).toEqual([
      { expectedVersion: 5, text: "自分の指示" },
      { expectedVersion: 5, text: "自分の指示" },
    ]);
  });

  it("try a failed save again only while it can be saved, and say why not", async () => {
    await openSettings();
    press("全文を編集");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "プロンプトを編集",
    });
    const describedBy = () =>
      (field.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent);
    expect(describedBy()).toEqual(["20,000文字まで"]);
    fireEvent.change(field, { target: { value: "敬語で" } });
    backend.fail("changeSystemPrompt", systemFailure());
    press("保存する");
    await screen.findByText("設定を保存できませんでした。");
    expect(button("再試行").disabled).toBe(false);
    fireEvent.change(field, { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    expect(describedBy()).toEqual([
      expect.stringMatching(/^空欄にはできません。/),
      "20,000文字まで",
    ]);
  });

  describe("saved elsewhere first", () => {
    const conflict = () =>
      new AppServerError({
        kind: "conflict",
        code: "OPTIMISTIC_LOCK_FAILURE",
        message: "conflict",
      } as never);
    const mode = (name: string) =>
      screen.getByRole<HTMLInputElement>("radio", { name });

    it("are shown as they are now, to be edited from there", async () => {
      await openSettings();
      press("全文を編集");
      fireEvent.change(
        screen.getByRole("textbox", { name: "プロンプトを編集" }),
        { target: { value: "この画面の指示" } },
      );
      fireEvent.click(mode("確認しない"));
      backend.changeSettings({
        ...ON_OLD_DEFAULT,
        approvalMode: "askDeletesOnly",
      });
      backend.fail("changeApprovalMode", conflict());
      press("保存する");
      expect(
        await screen.findByText(
          "別の画面で設定が更新されました。最新の設定から編集し直してください。",
        ),
      ).toBeDefined();
      expect(mode("削除時のみ確認").checked).toBe(true);
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.getByText("自分の指示")).toBeDefined();
      expect(button("保存する").disabled).toBe(true);
      expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
      fireEvent.click(mode("確認しない"));
      press("保存する");
      await screen.findByText("まだ会話はありません");
      expect(backend.inputsOf("changeApprovalMode")).toEqual([
        { expectedVersion: 4, approvalMode: "neverAsk" },
        { expectedVersion: 5, approvalMode: "neverAsk" },
      ]);
      expect(backend.inputsOf("changeSystemPrompt")).toEqual([]);
    });

    it("are read again on request when that failed", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      backend.changeSettings({ approvalMode: "askDeletesOnly" });
      backend.fail("changeApprovalMode", conflict());
      backend.fail("getBotSettings", systemFailure());
      press("保存する");
      expect(
        await screen.findByText(
          "別の画面で設定が更新されました。最新の設定を読み込めませんでした。",
        ),
      ).toBeDefined();
      expect(mode("確認しない").checked).toBe(true);
      press("再読み込み");
      await waitFor(() => expect(mode("削除時のみ確認").checked).toBe(true));
      expect(backend.inputsOf("changeApprovalMode")).toHaveLength(1);
    });
  });
});
