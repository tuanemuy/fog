import type {
  MessageView,
  ToolCallStateView,
} from "@repo/core/application/bot/view";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { ModelName } from "@repo/core/domain/bot/valueObject";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import { toastsShown } from "@/components/__tests__/toastFrame";
import {
  lostAnswer,
  refusal,
  systemFailure,
} from "@/presentation/bot/__tests__/fakeConversationServer";
import {
  botMessage,
  completedWith,
  userMessage,
} from "@/presentation/bot/__tests__/messages";
import {
  calls,
  fails,
  M1,
  M2,
  SMALL,
  says,
} from "@/presentation/bot/__tests__/sessionScreen";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import type { ProviderErrorKind } from "@/presentation/bot/llmProviderClient";
import { browserModelPreferenceStore } from "@/presentation/bot/modelPreferenceStore";
import { Conversation } from "../Conversation";
import { pendingStarts } from "../pendingStarts";
import {
  backend,
  hold,
  keepKey,
  ON_OLD_DEFAULT,
  RAW_KEY,
  USER,
} from "./fakeBackend";
import {
  browserRead,
  button,
  composer,
  inDialog,
  press,
  settingsFromNotice,
  textOf,
  write,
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

const AT = new Date("2026-06-18T01:24:00.000Z");
const awaiting = (
  referencedItems: Extract<
    ToolCallStateView,
    { status: "awaitingApproval" }
  >["referencedItems"] = [],
): ToolCallStateView => ({ status: "awaitingApproval", referencedItems });
const requested: ToolCallStateView = { status: "requested" };

beforeEach(async () => {
  window.localStorage.clear();
  pendingStarts.clear();
  backend.reset();
  await keepKey();
  await browserModelPreferenceStore.put(USER, M1.provider, M1.model);
});

async function open(...messages: readonly MessageView[]) {
  if (messages.length > 0) hold(...messages);
  const result = await renderWithRouter(
    withShell(
      <Conversation
        loaded={backend.loaded}
        page={backend.conversation.page()}
      />,
    ),
    { path: "/bot/$conversationId" },
  );
  await browserRead();
  return result;
}

const chooseFromMenu = async (name: string) => {
  press("会話の操作");
  await waitFor(() => press(name));
};
/** The bot is done: the composer is back. */
const settled = () => screen.findByRole("textbox", { name: "メッセージ" });

const TALK = [userMessage(1, "質問"), botMessage(2, "最初の返事")] as const;

describe("what a conversation shows", () => {
  it("draws both sides, whose words they are, and what the bot did", async () => {
    await open(
      userMessage(1, "散歩のメモをまとめて", {
        memoId: "memo-1",
        memo: { body: "朝の川沿い", postedAt: AT },
      } as never),
      botMessage(2, "まとめました。", [
        {
          tool: "search",
          input: { keyword: "散歩" },
          state: completedWith(JSON.stringify({ items: [], count: 2 })),
        },
        {
          tool: "create_document",
          state: completedWith(
            JSON.stringify({
              id: "doc-1",
              title: "散歩のしおり",
              sourceMemoIds: ["a", "b"],
            }),
          ),
        },
      ]),
      botMessage(3, "ほかにもありますか？"),
    );
    expect(
      screen
        .getByRole("link", { name: /相談したメモ.*朝の川沿い/s })
        .getAttribute("href"),
    ).toBe("/?memo=memo-1");
    expect(
      screen.getByText("相談したメモ", { exact: false }).textContent,
    ).toMatch(/^相談したメモ　·　\d/);
    expect(button(/^モデルを変更/).textContent).toBe(`Anthropic　${M1.model}`);
    const [first] = screen.getAllByRole("article", { name: "bot の返事" });
    expect(textOf(first)).toContain("Anthropic / claude-sonnet-5");
    expect(textOf(first)).toContain(
      "メモとドキュメントを2件検索 · ドキュメントを作成",
    );
    expect(
      screen
        .getByRole("link", { name: /散歩のしおり.*元になったメモ 2件/s })
        .getAttribute("href"),
    ).toBe("/documents/doc-1");
    // One reply is regenerated as a whole, from its end.
    expect(
      screen.getAllByRole("button", { name: "この返事を再生成" }),
    ).toHaveLength(1);
  });

  it("says that an attached memo is gone", async () => {
    await open(
      userMessage(1, "相談", { memoId: "memo-1", memo: null } as never),
      botMessage(2, "はい"),
    );
    expect(screen.getByText("削除されたメモ")).toBeDefined();
  });

  it.each<[string, ToolCallStateView, string]>([
    ["requested", requested, "まだ実行していません"],
    ["rejected", { status: "rejected", reason: null, settledAt: AT }, "拒否"],
    [
      "rejected with a reason",
      { status: "rejected", reason: "まだ早い", settledAt: AT },
      "拒否　·　まだ早い",
    ],
    [
      "cancelled",
      { status: "cancelled", settledAt: AT },
      "取消　·　新しいメッセージを受信",
    ],
    [
      "failed for a changed target",
      {
        status: "failed",
        error: {
          kind: "conflict",
          code: "TARGET_CHANGED_WHILE_AWAITING",
          message: "changed",
        },
        settledAt: AT,
      },
      "失敗　·　確認待ちの間に対象が更新されました",
    ],
    [
      "failed for a missing target",
      {
        status: "failed",
        error: { kind: "notFound", code: "MEMO_NOT_FOUND", message: "none" },
        settledAt: AT,
      },
      "失敗　·　対象が見つかりません",
    ],
    [
      "failed for an input the model got wrong",
      {
        status: "failed",
        error: {
          kind: "validation",
          code: "TOOL_INPUT_SCHEMA_VIOLATION",
          message: "body: required",
        },
        settledAt: AT,
      },
      "失敗　·　操作の内容が正しくありません",
    ],
  ])("says how an operation ended: %s", async (_name, state, text) => {
    await open(
      userMessage(1, "投稿して"),
      botMessage(2, "", [{ tool: "post_memo", state }]),
    );
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" && element.textContent === text,
      ),
    ).toBeDefined();
    expect(screen.getByText("メモの投稿")).toBeDefined();
  });

  it("marks how far the summary reaches", async () => {
    const server = hold(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    server.digest = {
      text: "要約の本文",
      coversThroughSeq: 2,
      provider: "anthropic",
      model: "claude-sonnet-5",
      createdAt: AT,
    };
    await open();
    expect(textOf(screen.getByText(/^ここまでを要約しました/))).toContain(
      "10:24",
    );
    expect(screen.queryByText("要約の本文")).toBeNull();
  });
});

describe("talking", () => {
  it("sends a message, draws the reply and never sends the key to fog", async () => {
    backend.providers.replies = [calls("search"), says("見つけました")];
    await open(...TALK);
    write("探して");
    press("送信");
    expect(await screen.findByText("見つけました")).toBeDefined();
    await settled();
    expect(composer().value).toBe("");
    expect(backend.sent.map(({ name }) => name)).toEqual([
      "appendUserMessage",
      "appendAssistantMessage",
      "executeToolCall",
      "appendAssistantMessage",
    ]);
    expect(JSON.stringify(backend.sent)).not.toContain(RAW_KEY);
  });

  it("keeps a text that was not saved, and sends it again", async () => {
    await open(...TALK);
    backend.fail("appendUserMessage", systemFailure());
    write("大事な話");
    press("送信");
    expect(
      await screen.findByText("メッセージを保存できませんでした。"),
    ).toBeDefined();
    expect(composer().value).toBe("大事な話");
    write(" ");
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
    write("あ".repeat(20_001));
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
    write("大事な話");
    press("再送信");
    await waitFor(() => expect(composer().value).toBe(""));
    expect(backend.conversation.messages.map(({ text }) => text)).toEqual([
      "質問",
      "最初の返事",
      "大事な話",
      "返事",
    ]);
  });

  it("does not offer to send again onto another screen's unanswered message", async () => {
    await open(...TALK);
    backend.conversation.changeElsewhere(() => {
      backend.conversation.messages.push(userMessage(3, "別の画面から"));
    });
    write("こちらから");
    press("送信");
    expect(await screen.findByText("別の画面から")).toBeDefined();
    expect(
      await screen.findByText("別の画面で会話が更新されました。"),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
  });

  it("says that another screen's change kept a message from being saved, and sends it again", async () => {
    await open(...TALK);
    backend.conversation.changeElsewhere(() => {});
    write("続きです");
    press("送信");
    const again = await screen.findByRole("button", { name: "再送信" });
    expect(screen.getByText("別の画面で会話が更新されました。")).toBeDefined();
    expect(composer().value).toBe("続きです");
    fireEvent.click(again);
    expect(await screen.findByText("返事")).toBeDefined();
    expect(screen.queryByText("別の画面で会話が更新されました。")).toBeNull();
  });

  it("no longer speaks of the text once something else was asked", async () => {
    backend.providers.helpers = [];
    await open(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    backend.fail("appendUserMessage", systemFailure());
    write("大事な話");
    press("送信");
    await screen.findByText("メッセージを保存できませんでした。");
    backend.fail("compactConversation", systemFailure());
    backend.providers.helpers = [says("これまでの要約")];
    await chooseFromMenu("会話を要約する");
    await inDialog("会話を要約する");
    expect(
      await screen.findByText("要約を保存できませんでした。"),
    ).toBeDefined();
    expect(screen.queryByText("メッセージを保存できませんでした。")).toBeNull();
    expect(composer().value).toBe("大事な話");
  });

  it("says that the default instructions changed, with the way to settle it", async () => {
    backend.changeSettings(ON_OLD_DEFAULT);
    await open(...TALK);
    settingsFromNotice();
    press("変更点を見る");
    press("自分の文のまま保存");
    await settled();
    expect(screen.queryByText("標準の指示が更新されました")).toBeNull();
  });

  it("says which operation runs, and its place only among several", async () => {
    await open(
      userMessage(1, "探して"),
      botMessage(2, "", [
        { tool: "search", state: requested },
        { tool: "search", state: requested },
      ]),
    );
    const release = backend.hold("executeToolCall");
    press("続ける");
    expect(
      await screen.findByText(/^メモとドキュメントを検索中\s1 \/ 2$/),
    ).toBeDefined();
    release();
    expect(await screen.findByText("返事")).toBeDefined();

    backend.providers.replies = [calls("search"), says("終わりです")];
    const releaseOne = backend.hold("executeToolCall");
    write("もう一度");
    press("送信");
    expect(await screen.findByText("メモとドキュメントを検索中")).toBeDefined();
    releaseOne();
    expect(await screen.findByText("終わりです")).toBeDefined();
  });

  it("holds the text as it is while it is being saved", async () => {
    await open(...TALK);
    const release = backend.hold("appendUserMessage");
    write("質問です");
    press("送信");
    await waitFor(() => expect(composer().readOnly).toBe(true));
    expect(composer().value).toBe("質問です");
    expect(button("送信").disabled).toBe(true);
    release();
    expect(await screen.findByText("返事")).toBeDefined();
  });

  it("sends with ⌘ or Ctrl and Enter, and never while a word is being composed", async () => {
    await open(...TALK);
    write("　 \n");
    expect(button("送信").disabled).toBe(true);
    fireEvent.keyDown(composer(), { key: "Enter", ctrlKey: true });
    write("質問です");
    fireEvent.keyDown(composer(), { key: "Enter" });
    fireEvent.keyDown(composer(), {
      key: "Enter",
      ctrlKey: true,
      isComposing: true,
    });
    await browserRead();
    expect(backend.sent).toEqual([]);
    fireEvent.keyDown(composer(), { key: "Enter", metaKey: true });
    expect(await screen.findByText("返事")).toBeDefined();
    expect(backend.inputsOf("appendUserMessage")).toHaveLength(1);
  });

  it("records nothing of a reply that was left behind", async () => {
    backend.providers.replies = [
      { open: [{ type: "textDelta", text: "まず" }] },
    ];
    const { unmount } = await open(...TALK);
    write("長い話");
    press("送信");
    expect(await screen.findByText("まず")).toBeDefined();
    unmount();
    expect(backend.providers.turns.at(-1)?.signal.aborted).toBe(true);
    await browserRead();
    expect(backend.inputsOf("appendAssistantMessage")).toEqual([]);
    expect(backend.conversation.messages.at(-1)?.role).toBe("user");
  });

  it("records nothing of a reply that failed midway", async () => {
    backend.providers.replies = [
      [{ type: "textDelta", text: "途中まで" }, ...fails("invalidResponse")],
    ];
    await open(...TALK);
    write("質問です");
    press("送信");
    await screen.findByText("返事を読み取って保存できませんでした。");
    expect(screen.queryByText("途中まで")).toBeNull();
    expect(backend.inputsOf("appendAssistantMessage")).toEqual([]);
  });

  it("stops the bot and offers the reply again", async () => {
    backend.providers.replies = [
      { open: [{ type: "textDelta", text: "途中まで" }] },
    ];
    await open(...TALK);
    write("長い話");
    press("送信");
    expect(await screen.findByText("途中まで")).toBeDefined();
    expect(screen.getByText("返事を生成中…")).toBeDefined();
    press("停止");
    expect(await screen.findByText("生成を停止しました")).toBeDefined();
    expect(screen.getByText("ここで生成を停止しました")).toBeDefined();
    backend.providers.replies = [says("改めての返事")];
    press("返事を再生成");
    expect(await screen.findByText("改めての返事")).toBeDefined();
    expect(screen.queryByText("途中まで")).toBeNull();
  });

  it("does not take a second message before the first is answered", async () => {
    await open(userMessage(1, "質問"));
    write("もう一つ");
    expect(button("送信").disabled).toBe(true);
    expect(
      screen.getByText(
        "返事の生成前に中断しました。続けるか、メッセージを編集してください。",
      ),
    ).toBeDefined();
    expect(backend.providers.turns).toHaveLength(0);
    press("続ける");
    expect(await screen.findByText("返事")).toBeDefined();
  });

  it("replies by itself only to a conversation that was just begun here", async () => {
    pendingStarts.add("c1");
    await open(userMessage(1, "はじめまして"));
    expect(await screen.findByText("返事")).toBeDefined();
    expect(pendingStarts.size).toBe(0);
  });

  it("says before a message what it would cancel", async () => {
    await open(
      userMessage(1, "作って"),
      botMessage(2, "", [
        { tool: "search", state: completedWith("[]") },
        { tool: "create_document", state: requested },
        { tool: "search", state: requested },
      ]),
    );
    expect(textOf(screen.getByText(/^まだ実行していない操作が/))).toContain(
      "まだ実行していない操作が2件あります。新しいメッセージを送ると、その操作は取り消されます。ドキュメントはまだ保存されていません。",
    );
  });

  it("stops at the limit of model calls and goes on when told to", async () => {
    backend.providers.replies = [calls("search")];
    await open(...TALK);
    write("ずっと探して");
    press("送信");
    expect(
      await screen.findByText(
        "モデルの呼び出しが上限の20回に達しました。",
        {},
        { timeout: 5_000 },
      ),
    ).toBeDefined();
    backend.providers.replies = [says("終わりました")];
    press("続ける");
    expect(await screen.findByText("終わりました")).toBeDefined();
  });

  it("holds back an over-long message", async () => {
    await open(...TALK);
    write("あ".repeat(20_001));
    expect(
      screen.getByText("20,000文字以内に短くしてください。"),
    ).toBeDefined();
    expect(button("送信").disabled).toBe(true);
    // Counted as fog counts them: one for each, however many units it takes.
    write("🌫".repeat(20_000));
    expect(button("送信").disabled).toBe(false);
  });
});

describe("what stopped the bot", () => {
  it.each<[ProviderErrorKind, string, string]>([
    ["invalidKey", "AnthropicのAPIキーが無効です。", "キーを再登録"],
    [
      "rateLimited",
      "リクエストが集中しています。時間をおいてください。",
      "続ける",
    ],
    ["quotaExceeded", "Anthropicの利用枠を使い切りました。", "モデルを変更"],
    ["providerUnavailable", "Anthropicから応答がありません。", "続ける"],
    ["network", "ネットワークに接続できません。", "続ける"],
    ["invalidResponse", "返事を読み取って保存できませんでした。", "続ける"],
  ])("%s", async (kind, text, wayOn) => {
    backend.providers.replies = [fails(kind)];
    await open(...TALK);
    write("質問です");
    press("送信");
    const alert = (await screen.findByText(text)).closest('[role="alert"]');
    if (!(alert instanceof HTMLElement)) throw new Error("no alert is drawn");
    fireEvent.click(within(alert).getByRole("button", { name: wayOn }));
    switch (wayOn) {
      case "続ける":
        await waitFor(() =>
          expect(backend.providers.replyTurns).toHaveLength(2),
        );
        break;
      case "モデルを変更":
        expect(
          await screen.findByRole("dialog", { name: "モデルを選択" }),
        ).toBeDefined();
        break;
      default:
        expect(
          await screen.findByRole("dialog", { name: "API キーを管理" }),
        ).toBeDefined();
    }
    // The message is saved: it is not offered to be sent again.
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
  });

  it("offers a new conversation when a summary cannot make room", async () => {
    backend.providers.replies = [fails("contextTooLong")];
    await open(userMessage(1, "長い話"));
    press("続ける");
    expect(
      await screen.findByText(
        "会話が長すぎて、このモデルでは一度に処理できません。",
      ),
    ).toBeDefined();
    expect(
      screen.getByRole("link", { name: "新しい会話へ" }).getAttribute("href"),
    ).toBe("/bot/new");
  });

  it("offers a new conversation when a summary is too long to make, and records none", async () => {
    backend.providers.helpers = [fails("contextTooLong")];
    await open(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    await chooseFromMenu("会話を要約する");
    await inDialog("会話を要約する");
    expect(
      await screen.findByText("長すぎるため要約できませんでした。"),
    ).toBeDefined();
    expect(
      screen.getByRole("link", { name: "新しい会話へ" }).getAttribute("href"),
    ).toBe("/bot/new");
    expect(backend.inputsOf("compactConversation")).toEqual([]);
    write("続きです");
    expect(button("送信").disabled).toBe(false);
  });

  it("says that older messages no longer reach the model", async () => {
    await browserModelPreferenceStore.put(USER, SMALL.provider, SMALL.model);
    backend.providers.helpers = [fails("contextTooLong")];
    const long = "あ".repeat(50_000);
    await open(
      ...[1, 3, 5].flatMap((seq) => [
        userMessage(seq, long),
        botMessage(seq + 1, long, [], { model: SMALL.model }),
      ]),
    );
    expect(
      screen.queryByText("古いメッセージの一部を省いて送信しています"),
    ).toBeNull();
    write("続きです");
    press("送信");
    expect(
      await screen.findByText("古いメッセージの一部を省いて送信しています"),
    ).toBeDefined();
    expect(await screen.findByText("返事")).toBeDefined();
    expect(
      screen.getByRole("link", { name: /^新しい会話へ/ }).getAttribute("href"),
    ).toBe("/bot/new");
    expect(backend.inputsOf("compactConversation")).toEqual([]);
  });

  it("says that another screen changed the conversation while the bot replied", async () => {
    await open(userMessage(1, "質問"));
    backend.conversation.changeElsewhere(() => {
      backend.conversation.title = "別の画面で付けた名前";
    });
    press("続ける");
    expect(
      await screen.findByText("別の画面で会話が更新されました。"),
    ).toBeDefined();
    expect(
      await screen.findByRole("heading", { name: "別の画面で付けた名前" }),
    ).toBeDefined();
    expect(button("続ける").disabled).toBe(false);
    expect(backend.inputsOf("appendAssistantMessage")).toHaveLength(1);
  });

  it("says that another screen changed the conversation, and shows it", async () => {
    await open(...TALK);
    backend.conversation.changeElsewhere(() => {
      backend.conversation.messages.push(
        userMessage(3, "別の画面から"),
        botMessage(4, "別の返事"),
      );
    });
    write("こちらから");
    press("送信");
    expect(await screen.findByText("別の返事")).toBeDefined();
    await screen.findByRole("button", { name: "再送信" });
    expect(composer().value).toBe("こちらから");
    expect(button("再送信").disabled).toBe(false);
  });

  it("offers to read the conversation again, and nothing else until then", async () => {
    await open(...TALK);
    backend.fail("appendUserMessage", lostAnswer());
    backend.fail("getConversation", systemFailure());
    write("届いた？");
    press("送信");
    expect(
      await screen.findByText("会話を再読み込みできませんでした。"),
    ).toBeDefined();
    expect(button("送信").disabled).toBe(true);
    expect(button("このメッセージを編集").disabled).toBe(true);
    press("再読み込み");
    await waitFor(() =>
      expect(
        screen.queryByText("会話を再読み込みできませんでした。"),
      ).toBeNull(),
    );
    expect(composer().value).toBe("届いた？");
    expect(button("送信").disabled).toBe(false);
  });

  it("leads to the list when the conversation is gone", async () => {
    await open(...TALK);
    backend.conversation.deleted = true;
    write("まだいる？");
    press("送信");
    expect(await screen.findByText("会話が見つかりません")).toBeDefined();
    expect(
      screen.getByRole("link", { name: "会話一覧へ" }).getAttribute("href"),
    ).toBe("/bot");
  });
});

describe("a write that waits for an answer", () => {
  const post = (body: string) => ({
    tool: "post_memo",
    input: { body },
    state: awaiting(),
  });
  const card = () => screen.getByRole("region", { name: "確認待ちの操作" });

  it("shows the operation, its target and what would change", async () => {
    await open(
      userMessage(1, "しおりにして"),
      botMessage(2, "", [
        {
          tool: "create_document",
          input: { title: "散歩のしおり", body: "# 朝\n川沿いを歩く" },
          state: awaiting([
            { type: "topic", id: "topic-1", name: "散歩" },
            { type: "memo", id: "memo-1", bodyHead: "朝の川沿い" },
            { type: "memo", id: "memo-2", bodyHead: null },
          ] as never),
        },
      ]),
    );
    expect(textOf(card())).toContain("ドキュメントを作成 · 散歩");
    expect(
      within(card()).getByRole("heading", { name: "散歩のしおり" }),
    ).toBeDefined();
    expect(textOf(card())).toContain(
      "新しいメッセージを送ると、確認待ちの操作は取り消されます。",
    );
    expect(button("作成しない").disabled).toBe(false);
    press("保存先と元のメモを見る");
    const dialog = await screen.findByRole("dialog", { name: "操作の詳細" });
    expect(textOf(dialog)).toContain("保存先 散歩");
    expect(
      within(dialog)
        .getByRole("link", { name: "朝の川沿い" })
        .getAttribute("href"),
    ).toBe("/?memo=memo-1");
    expect(textOf(dialog)).toContain("見つからないメモ");
    expect(within(dialog).getByText("川沿いを歩く")).toBeDefined();
  });

  it("takes what was opened over it along when another screen has answered it", async () => {
    const server = hold(userMessage(1, "質問"));
    server.mode = "askEveryWrite";
    server.title = null;
    backend.providers.replies = [says("返事"), calls("post_memo", "post_memo")];
    backend.providers.helpers = [says("題名")];
    let name = () => {};
    backend.providers.helpersReady = new Promise<void>((resolve) => {
      name = resolve;
    });
    await open();
    press("続ける");
    await screen.findByText("返事");
    await settled();
    write("投稿して");
    press("送信");
    await waitFor(() => expect(textOf(card())).toContain("確認待ち 1 / 2"));
    press("投稿しない");
    await screen.findByLabelText("理由（任意）");
    await server.rejectToolCall({
      conversationId: "c1",
      expectedVersion: server.version,
      toolCallId: "t4-0",
      reason: null,
    });
    // The name of the conversation finds the change, and it is read again.
    name();
    expect(await screen.findByText("確認待ち")).toBeDefined();
    expect(screen.queryByLabelText("理由（任意）")).toBeNull();
  });

  it("goes on once it is allowed, for this time", async () => {
    await open(userMessage(1, "投稿して"), botMessage(2, "", [post("一つめ")]));
    expect(screen.getByText("確認待ち")).toBeDefined();
    press("この会話ではメモの投稿を常に許可");
    const dialog = await screen.findByRole("dialog");
    expect(textOf(dialog)).not.toContain("確認待ちの投稿依頼");
    await inDialog("キャンセル");
    expect(backend.sent).toEqual([]);
    press("今回だけ許可");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(backend.inputsOf("approveToolCall")).toEqual([
      expect.objectContaining({ toolCallId: "t2-0", alwaysAllow: false }),
    ]);
  });

  it("passes the reason of a refusal on, or none", async () => {
    await open(
      userMessage(1, "投稿して"),
      botMessage(2, "", [post("一つめ"), post("二つめ")]),
    );
    expect(textOf(card())).toContain("確認待ち 1 / 2");
    press("投稿しない");
    fireEvent.change(await screen.findByLabelText("理由（任意）"), {
      target: { value: "まだ早い" },
    });
    await inDialog("拒否する");
    await waitFor(() => expect(textOf(card())).toContain("二つめ"));
    press("投稿しない");
    await inDialog("拒否する");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(backend.inputsOf("rejectToolCall")).toEqual([
      expect.objectContaining({ toolCallId: "t2-0", reason: "まだ早い" }),
      expect.objectContaining({ toolCallId: "t2-1", reason: null }),
    ]);
  });

  it("asks before it allows an operation for good, and says what follows", async () => {
    await open(
      userMessage(1, "投稿して"),
      botMessage(2, "", [post("一つめ"), post("二つめ")]),
    );
    press("この会話ではメモの投稿を常に許可");
    expect(textOf(await screen.findByRole("dialog"))).toContain(
      "この提案を実行します。この会話では、次回から確認なしでメモを投稿します。確認待ちの投稿依頼1件も順に実行します。",
    );
    expect(backend.sent).toEqual([]);
    await inDialog("常に許可");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(
      backend.conversation.messages.flatMap((message) =>
        message.role === "assistant"
          ? message.toolCalls.map(({ state }) => state.status)
          : [],
      ),
    ).toEqual(["completed", "completed"]);
  });

  it.each([
    ["approveToolCall", () => press("今回だけ許可")],
    [
      "rejectToolCall",
      async () => {
        press("投稿しない");
        await inDialog("拒否する");
      },
    ],
  ] as const)(
    "no longer speaks of an unsent text once %s failed",
    async (name, answer) => {
      await open(
        userMessage(1, "投稿して"),
        botMessage(2, "", [post("一つめ")]),
      );
      backend.fail("appendUserMessage", systemFailure());
      write("大事な話");
      press("送信");
      await screen.findByText("メッセージを保存できませんでした。");
      backend.fail(name, systemFailure());
      await answer();
      expect(
        await screen.findByText("会話を保存できませんでした。"),
      ).toBeDefined();
      expect(
        screen.queryByText("メッセージを保存できませんでした。"),
      ).toBeNull();
      expect(composer().value).toBe("大事な話");
    },
  );

  it("asks for a model before it takes an answer", async () => {
    await open(
      userMessage(1, "投稿して"),
      botMessage(2, "", [post("一つめ")], { model: "claude-retired-1" }),
    );
    expect(
      screen.getByText(
        "操作を許可または拒否するには、モデルを選んでください。",
      ),
    ).toBeDefined();
    expect(button("今回だけ許可").disabled).toBe(true);
    expect(button("投稿しない").disabled).toBe(true);
  });
});

describe("changing what was said", () => {
  const written = botMessage(2, "投稿しました", [
    { tool: "post_memo", state: completedWith("{}") },
  ]);

  it("edits a message in the composer and replies to it anew", async () => {
    await open(...TALK);
    write("書きかけ");
    press("このメッセージを編集");
    expect(composer().value).toBe("質問");
    expect(document.activeElement).toBe(composer());
    write("");
    expect(screen.getByText("空のメッセージは保存できません。")).toBeDefined();
    write("質問を直した");
    press("編集を保存して送信");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(screen.queryByText("最初の返事")).toBeNull();
    // What was being written before is still there.
    expect(composer().value).toBe("書きかけ");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks first when what the bot wrote would stay behind", async () => {
    await open(userMessage(1, "投稿して"), written);
    press("このメッセージを編集");
    write("やっぱり");
    press("編集を保存して送信");
    expect(textOf(await screen.findByRole("dialog"))).toContain(
      "これ以降の会話は消えます。bot が fog に書き込んだ内容は残ります。",
    );
    expect(backend.sent).toEqual([]);
    await inDialog("キャンセル");
    expect(composer().value).toBe("やっぱり");
    press("編集を保存して送信");
    await inDialog("保存");
    expect(await screen.findByText("返事")).toBeDefined();
  });

  it("keeps an edit that was not saved", async () => {
    await open(...TALK);
    press("このメッセージを編集");
    write("質問を直した");
    backend.fail("editUserMessage", systemFailure());
    press("編集を保存して送信");
    expect(
      await screen.findByText("編集内容を保存できませんでした。"),
    ).toBeDefined();
    expect(composer().value).toBe("質問を直した");
    write("");
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    write("質問を直した");
    press("再試行");
    expect(await screen.findByText("返事")).toBeDefined();
  });

  it("reads back to the message first, and keeps an edit when it cannot", async () => {
    const server = hold(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    server.pageSize = 2;
    await open();
    press("以前のメッセージを表示");
    await screen.findByText("質問");
    const [first] = within(screen.getByRole("main")).getAllByRole("button", {
      name: "このメッセージを編集",
    });
    fireEvent.click(first as HTMLElement);
    write("質問を直した");
    // The save finds a change of another screen, and the latest page is shown.
    server.changeElsewhere(() => {});
    press("編集を保存して送信");
    await screen.findByText("別の画面で会話が更新されました。");
    expect(screen.queryByText("最初の返事")).toBeNull();
    expect(backend.inputsOf("editUserMessage")).toHaveLength(1);

    backend.fail("getConversation", systemFailure());
    const answer = backend.hold("getConversation");
    press("再試行");
    expect(button("編集を保存して送信").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "停止" })).toBeNull();
    expect(screen.queryByText("別の画面で会話が更新されました。")).toBeNull();
    answer();
    await screen.findByText("編集内容を保存できませんでした。");
    expect(composer().value).toBe("質問を直した");
    expect(backend.inputsOf("editUserMessage")).toHaveLength(1);

    press("再試行");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(server.messages.map(({ text }) => text)).toEqual([
      "質問を直した",
      "返事",
    ]);
  });

  it("still says that an edit was not saved when its next try is given up", async () => {
    await open(userMessage(1, "投稿して"), written);
    press("このメッセージを編集");
    write("やっぱり");
    backend.fail("editUserMessage", systemFailure());
    press("編集を保存して送信");
    await inDialog("保存");
    await screen.findByText("編集内容を保存できませんでした。");
    press("再試行");
    await inDialog("キャンセル");
    expect(screen.getByText("編集内容を保存できませんでした。")).toBeDefined();
    expect(button("再試行").disabled).toBe(false);
  });

  it("still says that a message was not saved when a new reply is given up", async () => {
    await open(
      userMessage(1, "投稿して"),
      written,
      botMessage(3, "投稿しました"),
    );
    backend.fail("appendUserMessage", systemFailure());
    write("大事な話");
    press("送信");
    await screen.findByText("メッセージを保存できませんでした。");
    press("この返事を再生成");
    await inDialog("キャンセル");
    expect(
      screen.getByText("メッセージを保存できませんでした。"),
    ).toBeDefined();
    expect(button("再送信").disabled).toBe(false);
  });

  it("says that it could not read back, in place of what failed before", async () => {
    const server = hold(
      userMessage(1, "投稿して"),
      written,
      botMessage(3, "投稿しました"),
    );
    server.pageSize = 1;
    await open();
    backend.fail("appendUserMessage", systemFailure());
    write("大事な話");
    press("送信");
    await screen.findByText("メッセージを保存できませんでした。");
    backend.fail("getConversation", systemFailure());
    press("この返事を再生成");
    expect(
      await screen.findByText("会話を読み込めませんでした。"),
    ).toBeDefined();
    expect(screen.queryByText("メッセージを保存できませんでした。")).toBeNull();
  });

  it("says that an edit was not saved when it cannot read back to it", async () => {
    const server = hold(
      userMessage(1, "投稿して"),
      written,
      botMessage(3, "投稿しました"),
    );
    await open();
    press("このメッセージを編集");
    write("やっぱり");
    server.pageSize = 1;
    server.changeElsewhere(() => {});
    backend.fail("renameConversation", systemFailure());
    await chooseFromMenu("会話の名前を変更");
    fireEvent.change(await screen.findByRole("textbox", { name: "会話名" }), {
      target: { value: "散歩" },
    });
    await inDialog("保存");
    await waitFor(() => expect(screen.queryAllByText("投稿して")).toEqual([]));
    await inDialog("閉じる");
    backend.fail("getConversation", systemFailure());
    press("編集を保存して送信");
    expect(
      await screen.findByText("編集内容を保存できませんでした。"),
    ).toBeDefined();
    expect(button("再試行").disabled).toBe(false);
  });

  describe("a question found by reading back", () => {
    const REGENERATE = "返事を再生成しますか？";
    const saveName = async (name: string) => {
      fireEvent.change(await screen.findByRole("textbox", { name: "会話名" }), {
        target: { value: name },
      });
      await inDialog("保存");
    };
    /** Only the last message is loaded, and what comes before it is held. */
    const readBackLate = async (action: string) => {
      const server = hold(
        userMessage(1, "投稿して"),
        written,
        botMessage(3, "投稿しました"),
      );
      await open();
      if (action === "編集を保存して送信") {
        press("このメッセージを編集");
        write("やっぱり");
      }
      server.pageSize = 1;
      server.changeElsewhere(() => {});
      backend.fail("renameConversation", systemFailure());
      // The failed name shows the latest page alone.
      await chooseFromMenu("会話の名前を変更");
      await saveName("散歩");
      await waitFor(() =>
        expect(screen.queryAllByText("投稿して")).toEqual([]),
      );
      await inDialog("閉じる");
      const answer = backend.hold("getConversation");
      press(action);
      return {
        server,
        answer: async () => {
          answer();
          await browserRead();
          await browserRead();
        },
      };
    };

    it.each([
      [
        "編集を保存しますか？",
        "編集を保存して送信",
        "会話の名前を変更",
        "会話名",
      ],
      [REGENERATE, "この返事を再生成", "API キーを管理", "API キー"],
    ])(
      "asks %s only after what was opened by then",
      async (title, action, opened, label) => {
        const { answer } = await readBackLate(action);
        await chooseFromMenu(opened);
        const field = await screen.findByLabelText<HTMLInputElement>(label);
        fireEvent.change(field, { target: { value: "書きかけ" } });
        await answer();
        expect(field.isConnected && field.value).toBe("書きかけ");
        expect(screen.queryByText(title)).toBeNull();
        await inDialog("閉じる");
        expect(await screen.findByText(title)).toBeDefined();
      },
    );

    it("asks only after the settings", async () => {
      const { answer } = await readBackLate("この返事を再生成");
      await chooseFromMenu("bot の設定");
      await screen.findByRole("form", { name: "bot の設定" });
      await answer();
      expect(screen.queryByText(REGENERATE)).toBeNull();
      press("戻る");
      expect(await screen.findByText(REGENERATE)).toBeDefined();
    });

    it("is not asked of what another screen made of the conversation", async () => {
      const { server, answer } = await readBackLate("この返事を再生成");
      await chooseFromMenu("会話の名前を変更");
      await answer();
      server.changeElsewhere(() => {
        server.messages.push(
          userMessage(4, "別の画面の話"),
          botMessage(5, "別の画面の返事"),
        );
      });
      await saveName("夜の散歩");
      expect(await screen.findByText("別の画面の返事")).toBeDefined();
      await inDialog("閉じる");
      await browserRead();
      expect(screen.queryByText(REGENERATE)).toBeNull();
      expect(server.messages).toHaveLength(5);
      press("この返事を再生成");
      expect(await screen.findByText("返事")).toBeDefined();
      expect(server.messages).toHaveLength(5);
    });

    it("is still asked once the conversation has its new name", async () => {
      const { answer } = await readBackLate("この返事を再生成");
      await chooseFromMenu("会話の名前を変更");
      await answer();
      await saveName("夜の散歩");
      expect(await screen.findByText(REGENERATE)).toBeDefined();
    });
  });

  it("makes a reply again, asking first only when writes stay behind", async () => {
    await open(...TALK);
    press("この返事を再生成");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(screen.queryByText("最初の返事")).toBeNull();
    expect(backend.inputsOf("rewindConversation")).toHaveLength(1);
  });

  it("asks before it makes a reply again that wrote something", async () => {
    await open(userMessage(1, "投稿して"), written, botMessage(3, "以上です"));
    press("この返事を再生成");
    expect(textOf(await screen.findByRole("dialog"))).toContain(
      "返事を再生成しますか？",
    );
    await inDialog("キャンセル");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(backend.inputsOf("rewindConversation")).toHaveLength(0);
    expect(screen.getByText("以上です")).toBeDefined();
    press("この返事を再生成");
    await inDialog("再生成");
    expect(await screen.findByText("返事")).toBeDefined();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(backend.inputsOf("rewindConversation")).toHaveLength(1);
  });
});

describe("the conversation itself", () => {
  it("is renamed, and keeps what was typed when that fails", async () => {
    await open(...TALK);
    await chooseFromMenu("会話の名前を変更");
    const field = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "会話名",
    });
    expect(field.value).toBe("名前のある会話");
    fireEvent.change(field, { target: { value: "  " } });
    await inDialog("保存");
    expect(
      await screen.findByText("会話の名前を入力してください。"),
    ).toBeDefined();
    fireEvent.change(field, { target: { value: "あ".repeat(101) } });
    await inDialog("保存");
    expect(
      await screen.findByText("100文字以内に短くしてください。"),
    ).toBeDefined();
    expect(backend.sent).toEqual([]);
    fireEvent.change(field, { target: { value: "散歩の相談" } });
    backend.fail("renameConversation", systemFailure());
    await inDialog("保存");
    expect(
      await screen.findByText("名前を変更できませんでした。"),
    ).toBeDefined();
    expect(field.value).toBe("散歩の相談");
    await inDialog("保存");
    expect(
      await screen.findByRole("heading", { name: "散歩の相談" }),
    ).toBeDefined();
  });

  it("is summarised on request, when there is something to summarise", async () => {
    backend.providers.helpers = [says("これまでの要約")];
    await open(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    await chooseFromMenu("会話を要約する");
    await inDialog("会話を要約する");
    expect(await screen.findByText(/^ここまでを要約しました/)).toBeDefined();
    await chooseFromMenu("会話を要約する");
    const dialog = await screen.findByRole("dialog");
    expect(textOf(dialog)).toContain(
      "新しく要約できるメッセージがありません。",
    );
    expect(
      within(dialog).getByRole<HTMLButtonElement>("button", {
        name: "会話を要約する",
      }).disabled,
    ).toBe(true);
  });

  it("says that a summary failed, and tries again", async () => {
    await open(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    await chooseFromMenu("会話を要約する");
    await inDialog("会話を要約する");
    expect(
      await screen.findByText(
        "要約を作成できませんでした。ネットワークに接続できません。",
      ),
    ).toBeDefined();
    backend.providers.helpers = [says("これまでの要約")];
    press("再試行");
    expect(await screen.findByText(/^ここまでを要約しました/)).toBeDefined();
  });

  it("is deleted for good after a question, and leads to the list", async () => {
    const { router } = await open(...TALK);
    await chooseFromMenu("会話を削除");
    expect(textOf(await screen.findByRole("dialog"))).toContain(
      "ゴミ箱には移動しません。削除した会話は元に戻せません。",
    );
    backend.fail("deleteConversation", systemFailure());
    await inDialog("削除する");
    expect(
      await screen.findByText("会話を削除できませんでした。"),
    ).toBeDefined();
    await inDialog("削除する");
    await waitFor(() => expect(router.state.location.pathname).toBe("/bot"));
    expect(toastsShown()).toEqual(["会話を削除しました"]);
  });

  it("says that it was already gone, and leads to the list", async () => {
    const { router } = await open(...TALK);
    backend.fail(
      "deleteConversation",
      refusal("notFound", BotErrorCode.ConversationNotFound),
    );
    await chooseFromMenu("会話を削除");
    await inDialog("削除する");
    await waitFor(() => expect(router.state.location.pathname).toBe("/bot"));
    expect(toastsShown()).toEqual(["会話はすでに削除されています"]);
  });

  it("reads older messages on request, and says when it cannot", async () => {
    const server = hold(...TALK, userMessage(3, "次"), botMessage(4, "はい"));
    server.pageSize = 2;
    await open();
    expect(screen.queryByText("質問")).toBeNull();
    backend.fail("getConversation", systemFailure());
    press("以前のメッセージを表示");
    expect(
      await screen.findByText("以前のメッセージを読み込めませんでした。"),
    ).toBeDefined();
    press("再試行");
    expect(await screen.findByText("質問")).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "以前のメッセージを表示" }),
    ).toBeNull();
  });
});

describe("who can talk to the bot", () => {
  const readOnly = () => {
    expect(button("送信").disabled).toBe(true);
    expect(button("このメッセージを編集").disabled).toBe(true);
    expect(button("この返事を再生成").disabled).toBe(true);
  };

  it("lets a bot that was disabled be enabled again, with its key", async () => {
    backend.botEnabled = false;
    await open(...TALK);
    expect(screen.getByText("bot は無効です")).toBeDefined();
    write("質問");
    readOnly();
    backend.fail("enableBot", systemFailure());
    press("有効にし直す");
    expect(
      await screen.findByText("bot を有効にできませんでした。"),
    ).toBeDefined();
    press("有効にし直す");
    await waitFor(() => expect(button("送信").disabled).toBe(false));
    expect(backend.providers.listed).toBe(0);
  });

  it("does not go on by itself or when told to while the bot is disabled", async () => {
    backend.botEnabled = false;
    await open(
      userMessage(1, "探して"),
      botMessage(2, "", [{ tool: "search", state: requested }]),
    );
    expect(button("続ける").disabled).toBe(true);
    press("続ける");
    await browserRead();
    expect(backend.sent).toEqual([]);
    expect(backend.providers.turns).toHaveLength(0);
  });

  it("does not go on without a model", async () => {
    await open(
      userMessage(1, "質問"),
      botMessage(2, "はい", [], { model: "claude-retired-1" }),
      userMessage(3, "次の質問"),
    );
    expect(button("続ける").disabled).toBe(true);
    press("続ける");
    await browserRead();
    expect(backend.sent).toEqual([]);
    expect(backend.providers.turns).toHaveLength(0);
  });

  it("finds out that the bot was disabled elsewhere when it is refused", async () => {
    await open(...TALK);
    backend.botEnabled = false;
    backend.fail(
      "appendUserMessage",
      refusal("forbidden", BotErrorCode.BotNotEnabled),
    );
    write("まだ使える？");
    press("送信");
    expect(await screen.findByText("bot は無効です")).toBeDefined();
    expect(composer().value).toBe("まだ使える？");
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
    // Only logging out takes the key out of the browser.
    expect(await browserApiKeyStore.listProviders(USER)).toEqual(["anthropic"]);
  });

  it("keeps settings read again behind the open step from being saved over", async () => {
    await open(...TALK);
    const release = backend.hold("appendUserMessage");
    backend.fail(
      "appendUserMessage",
      refusal("forbidden", BotErrorCode.BotNotEnabled),
    );
    write("まだ使える？");
    press("送信");
    await chooseFromMenu("bot の設定");
    backend.changeSettings(ON_OLD_DEFAULT);
    release();
    await waitFor(() =>
      expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
    );
    await browserRead();
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    press("保存する");
    await screen.findByText(/^別の画面で設定が更新されました。/);
    expect(screen.getByText("自分の指示")).toBeDefined();
    expect(backend.settings).toMatchObject({
      ...ON_OLD_DEFAULT,
      approvalMode: "askEveryWrite",
    });
  });

  it("does not take settings read before a save for those after it", async () => {
    await open(...TALK);
    const answerRead = backend.delay("getBotSettings");
    backend.fail(
      "appendUserMessage",
      refusal("forbidden", BotErrorCode.BotNotEnabled),
    );
    write("まだ使える？");
    press("送信");
    await waitFor(() =>
      expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
    );
    await chooseFromMenu("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    press("保存する");
    await screen.findByText("bot の設定を保存しました");
    answerRead();
    await browserRead();
    await chooseFromMenu("bot の設定");
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "確認しない" })
        .checked,
    ).toBe(true);
  });

  const refusedWhileReading = async () => {
    await open(...TALK);
    backend.botEnabled = false;
    const answerRead = backend.delay("getBotSettings");
    backend.fail(
      "appendUserMessage",
      refusal("forbidden", BotErrorCode.BotNotEnabled),
    );
    write("まだ使える？");
    press("送信");
    await waitFor(() =>
      expect(backend.inputsOf("getBotSettings")).toHaveLength(1),
    );
    await chooseFromMenu("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    return answerRead;
  };

  it("still finds out that the bot was disabled when settings were saved since", async () => {
    const answerRead = await refusedWhileReading();
    press("保存する");
    await screen.findByText("bot の設定を保存しました");
    answerRead();
    expect(await screen.findByText("bot は無効です")).toBeDefined();
  });

  it("does not take a read from before a save for what became of it", async () => {
    const answerRead = await refusedWhileReading();
    backend.lose("changeApprovalMode");
    backend.fail("getBotSettings", systemFailure());
    press("保存する");
    await screen.findByText("設定を保存できたか確かめられませんでした。");
    answerRead();
    await browserRead();
    press("戻る");
    await chooseFromMenu("bot の設定");
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLInputElement>("radio", { name: "確認しない" })
          .checked,
      ).toBe(true),
    );
  });

  it("reads settings again that were read before their save came in doubt", async () => {
    await open(...TALK);
    const refuse = backend.hold("appendUserMessage");
    backend.fail(
      "appendUserMessage",
      refusal("forbidden", BotErrorCode.BotNotEnabled),
    );
    write("まだ使える？");
    press("送信");
    await chooseFromMenu("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    backend.lose("changeApprovalMode");
    const failRead = backend.hold("getBotSettings");
    backend.fail("getBotSettings", systemFailure());
    press("保存する");
    const reads = (count: number) =>
      waitFor(() =>
        expect(backend.inputsOf("getBotSettings")).toHaveLength(count),
      );
    await reads(1);
    refuse();
    await reads(2);
    const answerRead = backend.delay("getBotSettings");
    failRead();
    await screen.findByText("設定を保存できたか確かめられませんでした。");
    answerRead();
    await browserRead();
    press("戻る");
    await chooseFromMenu("bot の設定");
    await reads(3);
  });

  const readStatusBySaving = async (enabled: boolean, name: string) => {
    backend.botEnabled = enabled;
    await chooseFromMenu("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name }));
    backend.lose("changeApprovalMode");
    press("保存する");
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "bot の設定" })).toBeNull(),
    );
  };

  it("forgets that it was not enabled once it is found to be", async () => {
    backend.botEnabled = false;
    await open(...TALK);
    backend.fail("enableBot", systemFailure());
    press("有効にし直す");
    await screen.findByText("bot を有効にできませんでした。");
    await readStatusBySaving(false, "削除時のみ確認");
    expect(screen.getByText("bot を有効にできませんでした。")).toBeDefined();
    await readStatusBySaving(true, "確認しない");
    expect(screen.queryByText("bot は無効です")).toBeNull();
    await readStatusBySaving(false, "毎回確認");
    expect(screen.getByText("bot は無効です")).toBeDefined();
    expect(screen.queryByText("bot を有効にできませんでした。")).toBeNull();
  });

  it("does not keep a failure to enable it that comes once it was found to be", async () => {
    backend.botEnabled = false;
    await open(...TALK);
    const answer = backend.delay("enableBot");
    backend.lose("enableBot");
    press("有効にし直す");
    await readStatusBySaving(true, "確認しない");
    answer();
    await browserRead();
    await readStatusBySaving(false, "毎回確認");
    expect(button("有効にし直す").disabled).toBe(false);
    expect(screen.queryByText("bot を有効にできませんでした。")).toBeNull();
  });

  it("does not take a read from before it was enabled for whether it is", async () => {
    backend.botEnabled = false;
    await open(...TALK);
    await chooseFromMenu("bot の設定");
    fireEvent.click(screen.getByRole("radio", { name: "確認しない" }));
    backend.lose("changeApprovalMode");
    backend.fail("getBotSettings", systemFailure());
    press("保存する");
    await screen.findByText("設定を保存できたか確かめられませんでした。");
    press("戻る");
    const answerRead = backend.delay("getBotSettings");
    await chooseFromMenu("bot の設定");
    await screen.findByText("設定を読み込んでいます…");
    press("戻る");
    press("有効にし直す");
    await waitFor(() =>
      expect(screen.queryByText("bot は無効です")).toBeNull(),
    );
    answerRead();
    await browserRead();
    expect(screen.queryByText("bot は無効です")).toBeNull();
    await chooseFromMenu("bot の設定");
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "確認しない" })
        .checked,
    ).toBe(true);
    expect(backend.inputsOf("getBotSettings")).toHaveLength(2);
  });

  it("shows that the bot was not enabled though a step was opened meanwhile", async () => {
    backend.botEnabled = false;
    await open(...TALK);
    const release = backend.hold("enableBot");
    backend.fail("enableBot", systemFailure());
    press("有効にし直す");
    await chooseFromMenu("bot の設定");
    press("戻る");
    expect(button("有効にし直す").disabled).toBe(true);
    await chooseFromMenu("bot の設定");
    release();
    await browserRead();
    press("戻る");
    expect(
      await screen.findByText("bot を有効にできませんでした。"),
    ).toBeDefined();
    expect(screen.queryByText("bot を有効にしました")).toBeNull();
    press("有効にし直す");
    await waitFor(() =>
      expect(screen.queryByText("bot は無効です")).toBeNull(),
    );
  });

  it("keeps the key when the session has ended", async () => {
    await open(...TALK);
    backend.fail("appendUserMessage", refusal("unauthorized", "UNAUTHORIZED"));
    write("まだいる？");
    press("送信");
    expect(await screen.findByText("認証が必要です")).toBeDefined();
    expect(await browserApiKeyStore.listProviders(USER)).toEqual(["anthropic"]);
  });

  const registerKey = async () => {
    press("API キーを登録");
    const dialog = await screen.findByRole("dialog", {
      name: "API キーを管理",
    });
    fireEvent.change(within(dialog).getByLabelText("API キー"), {
      target: { value: RAW_KEY },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "確認して登録" }),
    );
    const consent = await screen.findByRole("dialog", {
      name: "外部送信への同意",
    });
    fireEvent.click(
      within(consent).getByRole("button", { name: "同意して続ける" }),
    );
  };

  it("takes a key where there is none, and goes on with the conversation's model", async () => {
    window.localStorage.clear();
    await open(...TALK);
    write("書きかけ");
    readOnly();
    await registerKey();
    await waitFor(() => expect(button("送信").disabled).toBe(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(composer().value).toBe("書きかけ");
  });

  it("asks for a model after a key that brings none back", async () => {
    window.localStorage.clear();
    await open(
      userMessage(1, "質問"),
      botMessage(2, "はい", [], { model: "claude-retired-1" }),
    );
    await registerKey();
    expect(
      await screen.findByRole("dialog", { name: "モデルを選択" }),
    ).toBeDefined();
  });

  it("says that a key reaches no model a conversation can use", async () => {
    window.localStorage.clear();
    backend.providers.models = {
      ok: true,
      models: [ModelName.create("not-allowed-1")],
    };
    await open(...TALK);
    await registerKey();
    expect(
      await screen.findByText("会話に使えるモデルがありません。"),
    ).toBeDefined();
    expect(await browserApiKeyStore.listProviders(USER)).toEqual([]);
  });

  it("is read only before the bot is begun, and leads to beginning", async () => {
    window.localStorage.clear();
    backend.botEnabled = false;
    await open(...TALK);
    write("書きかけ");
    readOnly();
    press("キーを登録して有効化");
    expect(
      await screen.findByRole("heading", { name: "bot を始める" }),
    ).toBeDefined();
    press("会話に戻る");
    expect(composer().value).toBe("書きかけ");
  });

  it("starts with the model of the last reply, over the one last picked", async () => {
    await keepKey("openai");
    await browserModelPreferenceStore.put(USER, M2.provider, M2.model);
    await open(...TALK);
    expect(
      button("モデルを変更（使用中: Anthropic / claude-sonnet-5）"),
    ).toBeDefined();
  });

  it("does not count the model it starts with as picked", async () => {
    await keepKey("openai");
    await browserModelPreferenceStore.put(USER, M2.provider, M2.model);
    await open(...TALK);
    expect(await browserModelPreferenceStore.get(USER)).toEqual(M2);
  });

  it("keeps the model that was picked when a key is registered again", async () => {
    backend.providers.models = { ok: true, models: [M1.model, SMALL.model] };
    await open(...TALK);
    press(/^モデルを変更/);
    const models = await screen.findByRole("dialog", { name: "モデルを選択" });
    fireEvent.click(await within(models).findByText(/claude-haiku-4-5/));
    await inDialog("適用する");
    const inUse = "モデルを変更（使用中: Anthropic / claude-haiku-4-5）";
    await waitFor(() => expect(button(inUse)).toBeDefined());

    await chooseFromMenu("API キーを管理");
    const keys = await screen.findByRole("dialog", { name: "API キーを管理" });
    fireEvent.change(within(keys).getByLabelText("API キー"), {
      target: { value: "sk-ant-renewed" },
    });
    fireEvent.click(within(keys).getByRole("button", { name: "確認して登録" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(button(inUse)).toBeDefined();
  });

  it("asks for a model when the last one is not offered any more", async () => {
    await open(
      userMessage(1, "質問"),
      botMessage(2, "はい", [], { model: "claude-retired-1" }),
    );
    expect(screen.getByText("モデルが未選択です")).toBeDefined();
    write("続き");
    readOnly();
    const [choose] = screen.getAllByRole("button", { name: "モデルを選ぶ" });
    fireEvent.click(choose as HTMLElement);
    const dialog = await screen.findByRole("dialog", { name: "モデルを選択" });
    fireEvent.click(await within(dialog).findByText(/claude-sonnet-5/));
    // Only the families fog knows are offered.
    expect(within(dialog).queryByText(/not-allowed-1/)).toBeNull();
    await inDialog("適用する");
    await waitFor(() => expect(button("送信").disabled).toBe(false));
    expect(await browserModelPreferenceStore.get(USER)).toEqual(M1);
  });

  it("keeps the chosen model when its provider does not answer for the key", async () => {
    await open(...TALK);
    backend.providers.models = { ok: false, error: { kind: "invalidKey" } };
    press(/^モデルを変更/);
    const dialog = await screen.findByRole("dialog", { name: "モデルを選択" });
    expect(
      await within(dialog).findByText("AnthropicのAPIキーが無効です。"),
    ).toBeDefined();
    expect(
      within(dialog).getByRole<HTMLButtonElement>("button", {
        name: "適用する",
      }).disabled,
    ).toBe(true);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "キーを再登録" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "API キーを管理" }),
    ).toBeDefined();
    expect(
      button("モデルを変更（使用中: Anthropic / claude-sonnet-5）"),
    ).toBeDefined();
  });
});
