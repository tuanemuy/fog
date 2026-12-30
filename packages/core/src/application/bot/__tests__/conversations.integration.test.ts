import { inUserDataStorage } from "@repo/core/adapters/cloudflare/__tests__/helpers";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import { search } from "@repo/core/application/search/search";
import { hardDeleteTrashItem } from "@repo/core/application/trash/hardDeleteTrashItem";
import { listTrash } from "@repo/core/application/trash/listTrash";
import { restoreMemo } from "@repo/core/application/trash/restoreMemo";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { describe, expect, it } from "vitest";
import { topic } from "../../knowledge/__tests__/knowledgeFixtures";
import { post, readMemoRow } from "../../memo/__tests__/memoFixtures";
import { getConversation } from "../getConversation";
import { listConversations } from "../listConversations";
import { startConversation } from "../startConversation";
import {
  ANTHROPIC,
  type BotUser,
  botUser,
  Chat,
  countRows,
  expectRefused,
  memosWith,
  only,
  renameRecordedTool,
  revokeBot,
  sabotage,
  seedConversations,
  setUpdatedAt,
  timed,
} from "./botFixtures";

const PAST = Date.UTC(2026, 0, 1);

const CONVERSATION_TABLES = [
  "conversations",
  "conversation_messages",
  "conversation_tool_calls",
  "conversation_tool_outputs",
  "conversation_digests",
];

function list(
  { container, userId }: BotUser,
  page: Readonly<{ cursor?: string | null; limit?: number }> = {},
) {
  return listConversations({
    container,
    input: { userId, limit: 50, ...page },
  });
}

function trash({ container, userId }: BotUser, memoId: string) {
  return softDeleteMemo({ container, input: { userId, memoId } });
}

function start(user: BotUser, text: string, attachedMemoId?: string) {
  return startConversation({
    container: user.container,
    input: {
      userId: user.userId,
      text,
      attachedMemoId: attachedMemoId ?? null,
    },
  });
}

describe("startConversation", () => {
  it("makes a conversation of its first message", async () => {
    const user = await botUser();

    const { result, expectNow } = await timed(() =>
      start(user, "読書メモを整理したい"),
    );

    expect(result.conversation).toMatchObject({
      title: null,
      firstUserMessageHead: "読書メモを整理したい",
      alwaysAllowedTools: [],
      messageCount: 1,
      version: 0,
    });
    expectNow(result.conversation.updatedAt);
    expect(result.message).toMatchObject({
      role: "user",
      seq: 1,
      attachment: null,
    });
    const { items } = await list(user);
    expect(items.map(({ conversationId }) => conversationId)).toEqual([
      result.conversation.conversationId,
    ]);
  });

  it("attaches a memo to the first message", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");

    const { message } = await start(user, "この投稿について相談", memo.id);

    expect(message.attachment).toEqual({
      memoId: memo.id,
      memo: { body: "本の感想", postedAt: memo.postedAt },
    });
  });

  it("does not attach a memo that is in the trash or cannot exist", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    await trash(user, memo.id);

    for (const memoId of [memo.id, "no-such-memo", " "]) {
      await expectRefused(
        user.userId,
        () => start(user, "相談", memoId),
        "ATTACHED_MEMO_NOT_FOUND",
      );
    }
  });

  it("makes room by dropping the conversation that was updated longest ago", async () => {
    const user = await botUser("neverAsk");
    const renamed = await Chat.start(user);
    const oldest = await Chat.start(user);
    const id = only(await oldest.call(["post_memo", { body: "残るメモ" }]));
    await oldest.execute(id);
    await oldest.compact(1);
    await setUpdatedAt(renamed, PAST);
    await setUpdatedAt(oldest, PAST + 1);
    await renamed.rename("改名した");
    await seedConversations(user.userId, 198, PAST + 2);

    const started = await start(user, "201件目");

    expect(await countRows(user.userId, "conversations")).toBe(200);
    for (const table of CONVERSATION_TABLES) {
      const column = table === "conversations" ? "id" : "conversation_id";
      if (table === "conversation_tool_outputs") {
        expect(await countRows(user.userId, table)).toBe(0);
        continue;
      }
      const left = await inUserDataStorage(user.userId, (sql) =>
        sql
          .exec(`SELECT 1 FROM ${table} WHERE ${column} = ?`, oldest.id)
          .toArray(),
      );
      expect(left, table).toEqual([]);
    }
    await expect(oldest.read()).rejects.toMatchObject({
      code: "CONVERSATION_NOT_FOUND",
    });
    expect(await memosWith(user.userId, "残るメモ")).toHaveLength(1);
    expect((await renamed.read()).conversation.title).toBe("改名した");
    expect((await list(user)).items[0]?.conversationId).toBe(
      started.conversation.conversationId,
    );
  });

  it("drops nothing when the new conversation is refused", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    await trash(user, memo.id);
    await seedConversations(user.userId, 200, PAST);

    await expectRefused(
      user.userId,
      () => start(user, "相談", memo.id),
      "ATTACHED_MEMO_NOT_FOUND",
    );
    await expectRefused(
      user.userId,
      () => start(user, " "),
      BotErrorCode.EmptyUserMessage,
    );
    await revokeBot(user);
    await expectRefused(
      user.userId,
      () => start(user, "相談"),
      "BOT_NOT_ENABLED",
    );
  });

  it.each([
    ["blank", " \n", BotErrorCode.EmptyUserMessage],
    ["too long", "長".repeat(20_001), BotErrorCode.UserMessageTooLong],
  ])("refuses a first message that is %s", async (_label, text, code) => {
    const user = await botUser();

    await expectRefused(user.userId, () => start(user, text), code);
  });

  it("does not show in the search", async () => {
    const user = await botUser();
    await start(user, "合言葉はZQXWです");

    const { items } = await search({
      container: user.container,
      input: { userId: user.userId, keyword: "ZQXW", limit: 20 },
    });

    expect(items).toEqual([]);
  });
});

describe("listConversations", () => {
  async function three(user: BotUser) {
    const chats = {
      a: await Chat.start(user, "一つめ"),
      b: await Chat.start(user, "二つめ"),
      c: await Chat.start(user, "三つめ"),
    };
    await setUpdatedAt(chats.a, PAST);
    await setUpdatedAt(chats.b, PAST + 1);
    await setUpdatedAt(chats.c, PAST + 2);
    return chats;
  }

  const idsIn = async (user: BotUser) =>
    (await list(user)).items.map(({ conversationId }) => conversationId);

  it("orders by the last update, newest first", async () => {
    const user = await botUser();
    const { a, b, c } = await three(user);

    const { items, nextCursor } = await list(user);

    expect(items.map(({ conversationId }) => conversationId)).toEqual([
      c.id,
      b.id,
      a.id,
    ]);
    expect(items[0]).toEqual({
      conversationId: c.id,
      title: null,
      firstUserMessageHead: "三つめ",
      latestMessageHead: { role: "user", text: "三つめ" },
      messageCount: 1,
      updatedAt: new Date(PAST + 2),
      createdAt: c.header.createdAt,
      version: 0,
    });
    expect(nextCursor).toBeNull();
  });

  it("counts a tool call and a new title as updates", async () => {
    const user = await botUser();
    const { a, b, c } = await three(user);
    const id = only(await b.call(["search", { keyword: "x" }]));
    await setUpdatedAt(b, PAST + 1);
    expect(await idsIn(user)).toEqual([c.id, b.id, a.id]);

    await b.execute(id);
    expect(await idsIn(user)).toEqual([b.id, c.id, a.id]);

    await new Promise((resolve) => setTimeout(resolve, 5));
    await a.rename("改名した");
    expect(await idsIn(user)).toEqual([a.id, b.id, c.id]);
  });

  it("shows the head of the first and of the latest message", async () => {
    const user = await botUser();
    const chat = await Chat.start(user, "あ".repeat(150));
    await chat.answer([], { text: "い".repeat(150) });

    const { items } = await list(user);

    expect(items).toMatchObject([
      {
        title: null,
        firstUserMessageHead: "あ".repeat(100),
        latestMessageHead: { role: "assistant", text: "い".repeat(100) },
      },
    ]);
  });

  it("has no head to show for a message of tool calls alone", async () => {
    const user = await botUser();
    const chat = await Chat.start(user, "探して");
    await chat.answer([{ tool: "search", input: { keyword: "x" } }], {
      text: "",
    });

    const { items } = await list(user);

    expect(items).toMatchObject([
      { latestMessageHead: { role: "assistant", text: "" } },
    ]);
  });

  it("answers no conversation with an empty page", async () => {
    expect(await list(await botUser())).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("goes on from its cursor", async () => {
    const user = await botUser();
    const { a, b, c } = await three(user);

    const first = await list(user, { limit: 2 });
    const second = await list(user, { limit: 2, cursor: first.nextCursor });

    expect(first.items.map(({ conversationId }) => conversationId)).toEqual([
      c.id,
      b.id,
    ]);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map(({ conversationId }) => conversationId)).toEqual([
      a.id,
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it.each([0, 51, 1.5])("refuses a limit of %s", async (limit) => {
    await expect(list(await botUser(), { limit })).rejects.toMatchObject({
      code: "INVALID_LIMIT",
    });
  });

  it("lists while the bot is disabled", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await revokeBot(user);

    expect(await idsIn(user)).toEqual([chat.id]);
  });
});

describe("getConversation", () => {
  it("hands back all it takes to go on from an approval", async () => {
    const user = await botUser();
    const chat = await Chat.start(user, "調べて投稿して");
    const [read = "", write = ""] = await chat.call(
      ["search", { keyword: "x" }],
      ["post_memo", { body: "投稿" }],
    );
    await chat.execute(read);
    await chat.execute(write);

    const page = await chat.read();

    expect(page.conversation).toEqual(chat.header);
    expect(page.digest).toBeNull();
    expect(page.hasOlder).toBe(false);
    expect(page.messages).toMatchObject([
      { seq: 1, role: "user", text: "調べて投稿して" },
      {
        seq: 2,
        role: "assistant",
        toolCalls: [
          {
            toolCallId: read,
            input: '{"keyword":"x"}',
            state: {
              status: "completed",
              output: { truncated: false },
              settledAt: expect.any(Date),
            },
          },
          {
            toolCallId: write,
            input: '{"body":"投稿"}',
            state: { status: "awaitingApproval", referencedItems: [] },
          },
        ],
      },
    ]);
  });

  it("reads what an awaiting call refers to as it is now", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    const { id: topicId } = await topic(user.container, user.userId, "読書");
    const chat = await Chat.start(user);
    const [remove = "", create = ""] = await chat.call(
      ["delete", { type: "memo", id: memo.id }],
      [
        "create_document",
        { topicId, title: "題", body: "本文", sourceMemoIds: [memo.id] },
      ],
    );
    await chat.execute(remove);
    await chat.execute(create);
    const itemsOf = async (id: string) => {
      const { state } = await chat.toolCall(id);
      if (state.status !== "awaitingApproval") throw new Error(state.status);
      return state.referencedItems;
    };
    const target = { type: "topic", id: topicId, name: "読書" };
    const source = { type: "memo", id: memo.id, bodyHead: "本の感想" };

    expect(await itemsOf(remove)).toEqual([source]);
    expect(await itemsOf(create)).toEqual([target, source]);

    await trash(user, memo.id);
    const gone = { ...source, bodyHead: null };
    expect(await itemsOf(remove)).toEqual([gone]);
    expect(await itemsOf(create)).toEqual([target, gone]);
  });

  it("shows no referenced item of an operation that has left the catalogue", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["delete", { type: "memo", id: memo.id }]));
    await chat.execute(id);
    await renameRecordedTool(user.userId, id, "archive_memo");

    expect(await chat.toolCall(id)).toMatchObject({
      tool: "archive_memo",
      state: { status: "awaitingApproval", referencedItems: [] },
    });
  });

  it("keeps every message beside the digest", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    await chat.say();
    await chat.answer();
    await chat.say();
    await chat.answer();
    await chat.compact(4, "四つめまでの要約");

    const { digest, messages } = await chat.read();

    expect(digest).toMatchObject({
      text: "四つめまでの要約",
      coversThroughSeq: 4,
      ...ANTHROPIC,
    });
    expect(messages.map(({ seq }) => seq)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("pages back from the latest message, and still heads the page with the first", async () => {
    const user = await botUser();
    const chat = await Chat.start(user, "あ".repeat(150));
    await inUserDataStorage(user.userId, (sql) => {
      for (let seq = 2; seq <= 120; seq++) {
        const bot = seq % 2 === 0;
        sql.exec(
          "INSERT INTO conversation_messages (id, conversation_id, seq, role, provider, model, completion, created_at, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '本文')",
          `message-${seq}`,
          chat.id,
          seq,
          bot ? "assistant" : "user",
          bot ? "anthropic" : null,
          bot ? "claude-sonnet-4-5" : null,
          bot ? "complete" : null,
          PAST,
        );
      }
      sql.exec("UPDATE conversations SET message_count = 120");
    });
    const seqs = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, index) => from + index);

    const latest = await chat.read({ limit: 50 });
    const older = await chat.read({ beforeSeq: 71, limit: 50 });

    expect(latest.messages.map(({ seq }) => seq)).toEqual(seqs(71, 120));
    expect(latest.hasOlder).toBe(true);
    expect(latest.conversation).toMatchObject({
      title: null,
      firstUserMessageHead: "あ".repeat(100),
    });
    expect(older.messages.map(({ seq }) => seq)).toEqual(seqs(21, 70));
    expect(older.hasOlder).toBe(true);
  });

  it("leaves out an always-allowed operation that has left the catalogue", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await inUserDataStorage(user.userId, (sql) => {
      sql.exec(
        `UPDATE conversations SET always_allowed_tools = '["post_memo","archive_memo"]'`,
      );
    });

    expect((await chat.read()).conversation.alwaysAllowedTools).toEqual([
      "post_memo",
    ]);
  });

  it("keeps the provider and the model of each message", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    await chat.say();
    await chat.answer([], { provider: "openai", model: "gpt-5" });

    expect((await chat.read()).messages).toMatchObject([
      { seq: 1 },
      { seq: 2, ...ANTHROPIC },
      { seq: 3 },
      { seq: 4, provider: "openai", model: "gpt-5" },
    ]);
  });

  it("loses the attached memo to the trash and gets it back", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    const chat = await Chat.start(user, "相談", memo.id);
    const attachment = async () => {
      const first = only((await chat.read()).messages);
      return first.role === "user" ? first.attachment : undefined;
    };

    await trash(user, memo.id);
    expect(await attachment()).toEqual({ memoId: memo.id, memo: null });

    await restoreMemo({
      container: user.container,
      input: { userId: user.userId, memoId: memo.id },
    });
    expect(await attachment()).toEqual({
      memoId: memo.id,
      memo: { body: "本の感想", postedAt: memo.postedAt },
    });
  });

  it("keeps the copies of a memo that was deleted for good", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "秘密の下書き");
    const chat = await Chat.start(user, "相談", memo.id);
    const { message } = await chat.answer(
      [
        { tool: "get", input: { type: "memo", id: memo.id } },
        {
          tool: "update_memo",
          input: { id: memo.id, body: "秘密の下書きの続き" },
        },
      ],
      { text: "「秘密の下書き」とありますね" },
    );
    await chat.execute(message.toolCalls[0]?.toolCallId ?? "");
    await trash(user, memo.id);
    await hardDeleteTrashItem({
      container: user.container,
      input: { userId: user.userId, kind: "memo", id: memo.id },
    });

    const { messages } = await chat.read();

    expect(messages).toMatchObject([
      { attachment: { memoId: memo.id, memo: null } },
      {
        text: "「秘密の下書き」とありますね",
        toolCalls: [
          {
            state: {
              output: { content: expect.stringContaining("秘密の下書き") },
            },
          },
          { input: expect.stringContaining("秘密の下書き") },
        ],
      },
    ]);
  });

  it("reads while the bot is disabled", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "投稿" }]));
    await chat.execute(id);
    await revokeBot(user);

    expect((await chat.toolCall(id)).state.status).toBe("awaitingApproval");
  });

  it.each(["no-such-conversation", " "])(
    "does not find a conversation of the id %j",
    async (conversationId) => {
      const { container, userId } = await botUser();

      await expect(
        getConversation({
          container,
          input: { userId, conversationId, limit: 50 },
        }),
      ).rejects.toMatchObject({ code: "CONVERSATION_NOT_FOUND" });
    },
  );

  it("does not find a conversation of another user", async () => {
    const chat = await Chat.start(await botUser());
    const { container, userId } = await botUser();

    await expect(
      getConversation({
        container,
        input: { userId, conversationId: chat.id, limit: 50 },
      }),
    ).rejects.toMatchObject({ code: "CONVERSATION_NOT_FOUND" });
  });

  it.each([0, 101])("refuses a limit of %s", async (limit) => {
    const chat = await Chat.start(await botUser());

    await expect(chat.read({ limit })).rejects.toMatchObject({
      code: "INVALID_LIMIT",
    });
  });

  it("keeps a provider and an operation that are no longer known", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "x" }]));
    await chat.execute(id);
    await renameRecordedTool(user.userId, id, "archive_memo");
    await inUserDataStorage(user.userId, (sql) => {
      sql.exec(
        "UPDATE conversation_messages SET provider = 'mistral' WHERE seq = 2",
      );
    });

    expect((await chat.read()).messages[1]).toMatchObject({
      provider: "mistral",
      toolCalls: [{ tool: "archive_memo", state: { status: "completed" } }],
    });
  });
});

describe("renameConversation", () => {
  it("names a conversation and names it again", async () => {
    const chat = await Chat.start(await botUser());
    await chat.answer();
    await chat.applyTitle("メモ整理の相談");
    const { version } = chat;

    const { result, expectNow } = await timed(() => chat.rename("本の整理"));

    expect(result.conversation).toMatchObject({
      title: "本の整理",
      version: version + 1,
    });
    expectNow(result.conversation.updatedAt);
    expect((await chat.read()).conversation).toEqual(result.conversation);
  });

  it("renames while the bot is disabled", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await revokeBot(user);

    expect((await chat.rename("読書メモの整理")).conversation.title).toBe(
      "読書メモの整理",
    );
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    const stale = chat.otherScreen();
    await chat.say();

    await expectRefused(
      user.userId,
      () => stale.rename("本の整理"),
      "OPTIMISTIC_LOCK_FAILURE",
    );
  });

  it.each([
    ["blank", " ", BotErrorCode.EmptyConversationTitle],
    ["too long", "長".repeat(101), BotErrorCode.ConversationTitleTooLong],
  ])("refuses a title that is %s", async (_label, title, code) => {
    const user = await botUser();
    const chat = await Chat.start(user);

    await expectRefused(user.userId, () => chat.rename(title), code);
  });
});

describe("applyGeneratedTitle", () => {
  it("names a conversation that has no title", async () => {
    const chat = await Chat.start(await botUser());
    await chat.answer();
    const { version } = chat;

    const { result, expectNow } = await timed(() =>
      chat.applyTitle("メモ整理の相談"),
    );

    expect(result).toMatchObject({
      result: "applied",
      conversation: { title: "メモ整理の相談", version: version + 1 },
    });
    expectNow(result.conversation.updatedAt);
  });

  it("leaves the title the user gave", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    const { conversation } = await chat.rename("本の整理");

    expect(await chat.applyTitle("メモ整理の相談")).toEqual({
      result: "skipped",
      conversation,
    });
    expect((await chat.read()).conversation).toEqual(conversation);
  });

  it("refuses a title of several lines", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);

    await expectRefused(
      user.userId,
      () => chat.applyTitle("メモ整理\nの相談"),
      BotErrorCode.ConversationTitleMultiline,
    );
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    const stale = chat.otherScreen();
    await chat.say();
    await chat.answer();

    await expectRefused(
      user.userId,
      () => stale.applyTitle("メモ整理の相談"),
      "OPTIMISTIC_LOCK_FAILURE",
    );
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await revokeBot(user);

    await expectRefused(
      user.userId,
      () => chat.applyTitle("メモ整理の相談"),
      "BOT_NOT_ENABLED",
    );
  });
});

describe("deleteConversation", () => {
  it("takes everything of the conversation and nothing of fog", async () => {
    const user = await botUser("neverAsk");
    const memo = await post(user.container, user.userId, "捨てたメモ");
    const chat = await Chat.start(user);
    const [write = "", remove = ""] = await chat.call(
      ["post_memo", { body: "残るメモ" }],
      ["delete", { type: "memo", id: memo.id }],
    );
    await chat.execute(write);
    await chat.execute(remove);
    await chat.compact(1);

    await chat.delete();

    await expect(chat.read()).rejects.toMatchObject({
      code: "CONVERSATION_NOT_FOUND",
    });
    expect((await list(user)).items).toEqual([]);
    for (const table of CONVERSATION_TABLES) {
      expect(await countRows(user.userId, table), table).toBe(0);
    }
    expect(await memosWith(user.userId, "残るメモ")).toHaveLength(1);
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("trashed");
    const { items } = await listTrash({
      container: user.container,
      input: { userId: user.userId, page: 1, limit: 20 },
    });
    expect(items.map(({ id }) => id)).toEqual([memo.id]);
  });

  it("deletes while the bot is disabled", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await revokeBot(user);

    await chat.delete();

    expect(await countRows(user.userId, "conversations")).toBe(0);
  });

  it("does not find a conversation that is gone", async () => {
    const chat = await Chat.start(await botUser());
    await chat.delete();

    await expect(chat.delete()).rejects.toMatchObject({
      code: "CONVERSATION_NOT_FOUND",
    });
  });

  it("writes no row, so it goes through when nothing else can be written", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "x" }]));
    await chat.execute(id);
    const tables = await inUserDataStorage(user.userId, (sql) =>
      sql
        .exec<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE '%VIRTUAL%' AND name NOT LIKE '%\\_fts%' ESCAPE '\\' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'",
        )
        .toArray(),
    );
    expect(tables.length).toBeGreaterThan(CONVERSATION_TABLES.length);
    for (const { name } of tables) {
      await sabotage(user.userId, "INSERT", name, "ABORT");
      await sabotage(user.userId, "UPDATE", name, "ABORT");
    }

    await chat.delete();

    expect(await countRows(user.userId, "conversations")).toBe(0);
  });
});
