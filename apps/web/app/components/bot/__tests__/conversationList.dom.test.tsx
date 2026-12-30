import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import {
  refusal,
  systemFailure,
} from "@/presentation/bot/__tests__/fakeConversationServer";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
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
const keyField = () => screen.getByLabelText("API キー");
const describedBy = (field: HTMLElement) =>
  (field.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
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

  it("says at the field that a key has white space in it, and asks nothing yet", async () => {
    await start();
    enterKey("sk ant");
    press("登録して有効化");
    await waitFor(() =>
      expect(describedBy(keyField())).toContain(
        "APIキーに空白や改行が入っています。入力し直してください。",
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(keyField()));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(backend.providers.listed).toBe(0);
  });

  it("does not blame the key when the provider could not be reached", async () => {
    backend.providers.models = { ok: false, error: { kind: "network" } };
    await start();
    enterKey(RAW_KEY);
    press("登録して有効化");
    await inDialog("同意して続ける");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "通信エラーでモデルを取得できませんでした。",
    );
    expect(keyField().getAttribute("aria-invalid")).toBeNull();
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
    expect(keyField().getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(keyField())).toContain("AnthropicのAPIキーが無効です。");
    expect(await registered()).toEqual([]);
    expect(backend.inputsOf("enableBot")).toEqual([]);
  });

  it("does only what is left when enabling fails: the key is kept", async () => {
    const { router } = await start();
    const release = backend.hold("enableBot");
    backend.fail("enableBot", systemFailure());
    enterKey(RAW_KEY);
    press("登録して有効化");
    await inDialog("同意して続ける");
    await screen.findByText("bot を有効にしています…");
    const settings = within(
      screen.getByRole("complementary"),
    ).getByRole<HTMLButtonElement>("button", { name: "bot の設定" });
    expect(settings.disabled).toBe(true);
    release();
    expect(
      await screen.findByText(
        "通信エラーで bot を有効にできませんでした。登録済みのキーでやり直せます。",
      ),
    ).toBeDefined();
    expect(settings.disabled).toBe(false);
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

  const mode = (name: string) =>
    screen.getByRole<HTMLInputElement>("radio", { name });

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
    expect(describedBy(field)).toEqual(["20,000文字まで"]);
    fireEvent.change(field, { target: { value: "敬語で" } });
    backend.fail("changeSystemPrompt", systemFailure());
    press("保存する");
    await screen.findByText("設定を保存できませんでした。");
    expect(button("再試行").disabled).toBe(false);
    fireEvent.change(field, { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    expect(describedBy(field)).toEqual([
      expect.stringMatching(/^空欄にはできません。/),
      "20,000文字まで",
    ]);
  });

  describe("whose answer did not come", () => {
    const writePrompt = (text: string) => {
      press("全文を編集");
      fireEvent.change(
        screen.getByRole("textbox", { name: "プロンプトを編集" }),
        { target: { value: text } },
      );
    };
    const settingsClosed = () => screen.findByText("まだ会話はありません");

    it("are saved when they are found to be, with what was still to be sent", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      writePrompt("敬語で");
      backend.lose("changeApprovalMode");
      backend.lose("changeSystemPrompt");
      press("保存する");
      expect(await screen.findByText("bot の設定を保存しました")).toBeDefined();
      expect(backend.inputsOf("changeApprovalMode")).toEqual([
        { expectedVersion: 4, approvalMode: "neverAsk" },
      ]);
      expect(backend.inputsOf("changeSystemPrompt")).toEqual([
        { expectedVersion: 5, text: "敬語で" },
      ]);
    });

    it("keep the user's own words once, when it was that which was found", async () => {
      backend.changeSettings(ON_OLD_DEFAULT);
      await keepKey();
      await open();
      settingsFromNotice();
      press("変更点を見る");
      backend.lose("changeSystemPrompt");
      press("自分の文のまま保存");
      await settingsClosed();
      expect(backend.inputsOf("changeSystemPrompt")).toHaveLength(1);
    });

    it("are the default again, when that was found", async () => {
      backend.changeSettings(ON_OLD_DEFAULT);
      await keepKey();
      await open();
      settingsFromNotice();
      press("標準の指示に戻す");
      backend.lose("resetSystemPrompt");
      press("保存する");
      expect(await screen.findByText("bot の設定を保存しました")).toBeDefined();
      expect(backend.inputsOf("resetSystemPrompt")).toHaveLength(1);
    });

    it("are not taken for the user's own words kept when only the rest was saved since", async () => {
      backend.changeSettings(ON_OLD_DEFAULT);
      await keepKey();
      await open();
      settingsFromNotice();
      press("変更点を見る");
      backend.fail("changeSystemPrompt", systemFailure());
      const answer = backend.hold("getBotSettings");
      press("自分の文のまま保存");
      await waitFor(() =>
        expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
      );
      backend.changeSettings({ approvalMode: "neverAsk" });
      backend.changeSettings({ approvalMode: "askEveryWrite" });
      answer();
      expect(
        await screen.findByText(
          "別の画面で設定が更新されました。最新の設定から編集し直してください。",
        ),
      ).toBeDefined();
      expect(screen.getByText("標準の指示が更新されました")).toBeDefined();
    });

    it("are shown as another screen left them, when it saved since", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      backend.fail("changeApprovalMode", systemFailure());
      const release = backend.hold("getBotSettings");
      press("保存する");
      await waitFor(() =>
        expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
      );
      backend.changeSettings({
        ...ON_OLD_DEFAULT,
        approvalMode: "neverAsk",
      });
      release();
      await screen.findByText(/^別の画面で設定が更新されました。/);
      expect(screen.getByText("自分の指示")).toBeDefined();
      expect(button("保存する").disabled).toBe(true);
      expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    });

    it("are another screen's too when only what was asked before is", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      backend.fail("changeApprovalMode", systemFailure());
      const release = backend.hold("getBotSettings");
      press("保存する");
      await waitFor(() =>
        expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
      );
      backend.changeSettings({ approvalMode: "askDeletesOnly" });
      release();
      await screen.findByText(/^別の画面で設定が更新されました。/);
      expect(mode("削除時のみ確認").checked).toBe(true);
    });

    it("leave only what was not saved to be saved again", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      writePrompt("敬語で");
      backend.lose("changeApprovalMode");
      backend.fail("changeSystemPrompt", systemFailure());
      press("保存する");
      await screen.findByText("設定を保存できませんでした。");
      press("標準の指示に戻す");
      expect(mode("確認しない").checked).toBe(true);
      expect(button("保存する").disabled).toBe(true);
    });

    it("are not sent again for nothing once set back, when they were not saved", async () => {
      backend.changeSettings(ON_OLD_DEFAULT);
      await keepKey();
      await open();
      settingsFromNotice();
      writePrompt("敬語で");
      backend.fail("changeSystemPrompt", systemFailure());
      press("保存する");
      await screen.findByText("設定を保存できませんでした。");
      fireEvent.change(
        screen.getByRole("textbox", { name: "プロンプトを編集" }),
        { target: { value: "自分の指示" } },
      );
      expect(button("保存する").disabled).toBe(true);
      expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
      fireEvent.click(mode("確認しない"));
      press("保存する");
      await settingsClosed();
      expect(backend.inputsOf("changeSystemPrompt")).toHaveLength(1);
      expect(screen.getByText("標準の指示が更新されました")).toBeDefined();
    });

    describe("and cannot be read either", () => {
      const NOT_KNOWN = "設定を保存できたか確かめられませんでした。";
      const saveUnreadably = async () => {
        backend.fail("getBotSettings", systemFailure());
        press("保存する");
        await screen.findByText(NOT_KNOWN);
      };

      it("are read before anything is sent again", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        writePrompt("敬語で");
        backend.lose("changeApprovalMode");
        await saveUnreadably();
        fireEvent.click(mode("毎回確認"));
        press("再試行");
        await settingsClosed();
        expect(backend.inputsOf("changeApprovalMode")).toEqual([
          { expectedVersion: 4, approvalMode: "neverAsk" },
          { expectedVersion: 5, approvalMode: "askEveryWrite" },
        ]);
        expect(backend.inputsOf("changeSystemPrompt")).toEqual([
          { expectedVersion: 6, text: "敬語で" },
        ]);
      });

      it("can be saved though set back, for they may have been saved", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        backend.lose("changeApprovalMode");
        await saveUnreadably();
        fireEvent.click(mode("毎回確認"));
        press("保存する");
        await settingsClosed();
        expect(backend.settings.approvalMode).toBe("askEveryWrite");
      });

      it("are no longer in doubt once they were read", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        backend.fail("changeApprovalMode", systemFailure());
        await saveUnreadably();
        backend.fail("changeApprovalMode", systemFailure());
        button("再試行").focus();
        press("再試行");
        await screen.findByText("設定を保存できませんでした。");
        await waitFor(() =>
          expect(document.activeElement).toBe(screen.getByRole("form")),
        );
        fireEvent.click(mode("毎回確認"));
        expect(button("保存する").disabled).toBe(true);
      });

      it("keep the user's own words once, when they had been", async () => {
        backend.changeSettings(ON_OLD_DEFAULT);
        await keepKey();
        await open();
        settingsFromNotice();
        press("変更点を見る");
        backend.lose("changeSystemPrompt");
        backend.fail("getBotSettings", systemFailure());
        press("自分の文のまま保存");
        await screen.findByText(NOT_KNOWN);
        press("再試行");
        await settingsClosed();
        expect(backend.inputsOf("changeSystemPrompt")).toHaveLength(1);
      });

      it.each(["保存する", "再試行"])(
        "are saved though the default was updated since, and it is told of (%s)",
        async (again) => {
          backend.changeSettings(ON_OLD_DEFAULT);
          await keepKey();
          await open();
          settingsFromNotice();
          press("変更点を見る");
          backend.lose("changeSystemPrompt");
          backend.fail("getBotSettings", systemFailure());
          press("自分の文のまま保存");
          await screen.findByText(NOT_KNOWN);
          const { settings } = backend;
          backend.settings = {
            ...settings,
            guidance: { revision: 3, text: "さらに新しい標準の指示" },
            defaultUpdated: true,
          } as typeof settings;
          press(again);
          expect(
            await screen.findByText("bot の設定を保存しました"),
          ).toBeDefined();
          expect(backend.inputsOf("changeSystemPrompt")).toHaveLength(1);
          expect(screen.getByText("標準の指示が更新されました")).toBeDefined();
        },
      );

      it("keep the user's own words, when they had not been and that is saved", async () => {
        backend.changeSettings(ON_OLD_DEFAULT);
        await keepKey();
        await open();
        settingsFromNotice();
        press("変更点を見る");
        backend.fail("changeSystemPrompt", systemFailure());
        backend.fail("getBotSettings", systemFailure());
        press("自分の文のまま保存");
        await screen.findByText(NOT_KNOWN);
        press("保存する");
        await settingsClosed();
        expect(backend.inputsOf("changeSystemPrompt")).toHaveLength(2);
        expect(screen.queryByText("標準の指示が更新されました")).toBeNull();
      });

      it("say why they cannot be read as they open again", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        backend.lose("changeApprovalMode");
        await saveUnreadably();
        press("戻る");
        backend.fail("getBotSettings", refusal("unauthorized", "UNAUTHORIZED"));
        press("bot の設定");
        expect(await screen.findByText("認証が必要です")).toBeDefined();
      });

      it("are shown as another screen left them, and in doubt no more", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        backend.fail("changeApprovalMode", systemFailure());
        await saveUnreadably();
        backend.changeSettings({ approvalMode: "askDeletesOnly" });
        press("再試行");
        await screen.findByText(/^別の画面で設定が更新されました。/);
        expect(mode("削除時のみ確認").checked).toBe(true);
        expect(button("保存する").disabled).toBe(true);
      });

      it("are read before any is shown as the settings open again", async () => {
        await openSettings();
        fireEvent.click(mode("確認しない"));
        backend.lose("changeApprovalMode");
        await saveUnreadably();
        press("戻る");
        const release = backend.hold("getBotSettings");
        backend.fail("getBotSettings", systemFailure());
        press("bot の設定");
        await screen.findByText("設定を読み込んでいます…");
        expect(screen.queryByRole("form")).toBeNull();
        release();
        await screen.findByText("最新の設定を読み込めませんでした。");
        expect(screen.queryByRole("form")).toBeNull();
        button("再読み込み").focus();
        press("再読み込み");
        await waitFor(() => expect(mode("確認しない").checked).toBe(true));
        await waitFor(() =>
          expect(document.activeElement).toBe(screen.getByRole("form")),
        );
        expect(screen.queryByText(/別の画面/)).toBeNull();
        press("戻る");
        press("bot の設定");
        await browserRead();
        expect(backend.inputsOf("getBotSettings")).toHaveLength(3);
      });
    });
  });

  it("let nothing else open from the rail until the answer is shown", async () => {
    await openSettings();
    const rail = within(screen.getByRole("complementary"));
    const others = () =>
      rail.getAllByRole<HTMLButtonElement>("button").map((b) => b.disabled);
    fireEvent.click(mode("確認しない"));
    const release = backend.hold("changeApprovalMode");
    backend.fail("changeApprovalMode", systemFailure());
    press("保存する");
    await waitFor(() => expect(new Set(others())).toEqual(new Set([true])));
    expect(button("保存しています…").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("設定を読み込んでいます…")).toBeNull();
    release();
    await screen.findByText("設定を保存できませんでした。");
    expect(new Set(others())).toEqual(new Set([false]));
  });

  describe("saved elsewhere first", () => {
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
      backend.fail("getBotSettings", systemFailure());
      press("保存する");
      expect(
        await screen.findByText(
          "別の画面で設定が更新されました。最新の設定を読み込めませんでした。",
        ),
      ).toBeDefined();
      expect(mode("確認しない").checked).toBe(true);
      const answer = backend.hold("getBotSettings");
      press("再読み込み");
      expect(await screen.findByText("設定を読み込んでいます…")).toBeDefined();
      expect(button("保存する").hasAttribute("aria-busy")).toBe(false);
      answer();
      await waitFor(() => expect(mode("削除時のみ確認").checked).toBe(true));
      expect(screen.queryByText("設定を読み込んでいます…")).toBeNull();
      expect(backend.inputsOf("changeApprovalMode")).toHaveLength(1);
    });

    it("say why they could not be read", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      backend.changeSettings({ approvalMode: "askDeletesOnly" });
      backend.fail("getBotSettings", refusal("unauthorized", "UNAUTHORIZED"));
      press("保存する");
      expect(
        await screen.findByText(
          "別の画面で設定が更新されました。認証が必要です",
        ),
      ).toBeDefined();
    });

    it("are read as the settings open again when that failed", async () => {
      await openSettings();
      fireEvent.click(mode("確認しない"));
      backend.changeSettings({ approvalMode: "askDeletesOnly" });
      backend.fail("getBotSettings", systemFailure());
      press("保存する");
      await screen.findByText(/最新の設定を読み込めませんでした。$/);
      press("戻る");
      press("bot の設定");
      await waitFor(() => expect(mode("削除時のみ確認").checked).toBe(true));
    });
  });
});
