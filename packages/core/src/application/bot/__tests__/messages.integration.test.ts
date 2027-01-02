import { inUserDataStorage } from "@repo/core/adapters/cloudflare/__tests__/helpers";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { describe, expect, it } from "vitest";
import {
  countRevisions,
  post,
  readMemoRow,
} from "../../memo/__tests__/memoFixtures";
import {
  ANTHROPIC,
  type BotUser,
  botUser,
  Chat,
  expectRefused,
  latestRevisionActor,
  memosWith,
  only,
  revokeBot,
  snapshot,
  type ToolCallTuple,
  timed,
} from "./botFixtures";

/** u1, a2, u3 and a4, where a4 carries `calls`. */
async function fourMessages(
  user: BotUser,
  calls: readonly ToolCallTuple[] = [],
) {
  const chat = await Chat.start(user, "最初");
  await chat.answer();
  await chat.say("次");
  const callIds = await chat.call(...calls);
  const [u1 = "", a2 = "", u3 = "", a4 = ""] = await chat.messageIds();
  return { chat, callIds, u1, a2, u3, a4 };
}

const LOST_RACE = "OPTIMISTIC_LOCK_FAILURE";

describe("appendUserMessage", () => {
  it("adds the message after the bot's", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    const { version } = chat;

    const { result, expectNow } = await timed(() => chat.say("続けて"));

    expect(result).toMatchObject({
      message: { role: "user", seq: 3, text: "続けて", attachment: null },
      conversation: { version: version + 1, messageCount: 3 },
      cancelledToolCallIds: [],
    });
    expectNow(result.conversation.updatedAt);
    expect((await chat.read()).messages.at(-1)).toEqual(result.message);
  });

  it("cancels what the last bot message left open", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const [done = "", awaiting = "", requested = ""] = await chat.call(
      ["search", { keyword: "x" }],
      ["post_memo", { body: "承認待ち" }],
      ["post_memo", { body: "未着手" }],
    );
    await chat.execute(done);
    await chat.execute(awaiting);

    const { result, expectNow } = await timed(() => chat.say());

    expect(result.cancelledToolCallIds).toEqual([awaiting, requested]);
    expect((await chat.toolCall(done)).state.status).toBe("completed");
    for (const id of [awaiting, requested]) {
      const { state } = await chat.toolCall(id);
      if (state.status !== "cancelled") throw new Error(state.status);
      expectNow(state.settledAt);
    }
    const before = await snapshot(user.userId);
    const late = await chat.approve(awaiting);
    expect(late.replayed).toBe(true);
    expect(late.toolCall.state.status).toBe("cancelled");
    expect(await snapshot(user.userId)).toEqual(before);
    expect(await memosWith(user.userId, "承認待ち")).toEqual([]);
  });

  it("goes on after a message that was stopped", async () => {
    const chat = await Chat.start(await botUser());
    await chat.answer([], { completion: "stopped" });

    expect((await chat.say()).message.seq).toBe(3);
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "投稿" }]));
    const stale = chat.otherScreen();
    await chat.execute(id);

    await expectRefused(user.userId, () => stale.say(), LOST_RACE);
  });

  it("does not follow a message the bot has not answered", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);

    await expectRefused(
      user.userId,
      () => chat.say(),
      BotErrorCode.UnexpectedUserMessage,
    );
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.execute(only(await chat.call(["post_memo", { body: "投稿" }])));
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.say(), "BOT_NOT_ENABLED");
  });

  it.each([
    ["blank", " ", BotErrorCode.EmptyUserMessage],
    ["too long", "長".repeat(20_001), BotErrorCode.UserMessageTooLong],
  ])("refuses a text that is %s", async (_label, text, code) => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.call(["post_memo", { body: "投稿" }]);

    await expectRefused(user.userId, () => chat.say(text), code);
  });

  it("does not find a conversation that is gone", async () => {
    const chat = await Chat.start(await botUser());
    await chat.answer();
    await chat.delete();

    await expect(chat.say()).rejects.toMatchObject({
      code: "CONVERSATION_NOT_FOUND",
    });
  });
});

describe("appendAssistantMessage", () => {
  it("records the tool calls and runs none", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const { version } = chat;

    const { conversation, message } = await chat.answer([
      { tool: "search", input: { keyword: "x" } },
      { tool: "post_memo", input: { body: "まだ書かない" } },
    ]);

    expect(conversation.version).toBe(version + 1);
    expect(message).toMatchObject({
      seq: 2,
      completion: "complete",
      ...ANTHROPIC,
      toolCalls: [
        { ordinal: 0, tool: "search", state: { status: "requested" } },
        { ordinal: 1, tool: "post_memo", state: { status: "requested" } },
      ],
    });
    const ids = message.toolCalls.map(({ toolCallId }) => toolCallId);
    expect(new Set(ids).size).toBe(2);
    expect(await memosWith(user.userId, "まだ書かない")).toEqual([]);
    expect((await chat.read()).messages.at(-1)).toEqual(message);
  });

  it("records a message that was stopped", async () => {
    const chat = await Chat.start(await botUser());

    expect(
      (await chat.answer([], { completion: "stopped", text: "途中まで" }))
        .message,
    ).toMatchObject({
      completion: "stopped",
      text: "途中まで",
      toolCalls: [],
    });
  });

  it("fails only the call whose input misses its schema", async () => {
    const user = await botUser("neverAsk");
    const memo = await post(user.container, user.userId, "元の本文");
    const kept = await readMemoRow(user.userId, memo.id);
    const chat = await Chat.start(user);

    const { result, expectNow } = await timed(() =>
      chat.answer([
        { tool: "search", input: { keyword: "x" } },
        { tool: "update_memo", input: { foo: 1 } },
      ]),
    );
    expect(await readMemoRow(user.userId, memo.id)).toEqual(kept);

    const [ok, bad] = result.message.toolCalls;
    expect(ok?.state.status).toBe("requested");
    if (bad?.state.status !== "failed") throw new Error(bad?.state.status);
    expect(bad.state.error).toMatchObject({
      kind: "validation",
      code: "TOOL_INPUT_SCHEMA_VIOLATION",
    });
    expectNow(bad.state.settledAt);
  });

  it("waits for the calls of the message before it", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.execute(only(await chat.call(["post_memo", { body: "投稿" }])));

    await expectRefused(
      user.userId,
      () => chat.answer(),
      BotErrorCode.PendingToolCalls,
    );
  });

  it("goes on once every call has ended", async () => {
    const chat = await Chat.start(await botUser());
    const [read = "", write = ""] = await chat.call(
      ["search", { keyword: "x" }],
      ["post_memo", { body: "投稿" }],
    );
    await chat.execute(read);
    await chat.execute(write);
    await chat.reject(write);

    expect((await chat.answer()).message.seq).toBe(3);
  });

  it("does not follow a complete message of the bot", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();

    await expectRefused(
      user.userId,
      () => chat.answer(),
      BotErrorCode.UnexpectedAssistantMessage,
    );
  });

  it("refuses a message with too many calls", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const calls = Array.from({ length: 40 }, () => ({
      tool: "search",
      input: { keyword: "x" },
    }));

    await expectRefused(
      user.userId,
      () => chat.answer(calls),
      BotErrorCode.TooManyToolCalls,
    );
  });

  it("refuses a provider that is not supported", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);

    await expectRefused(
      user.userId,
      () => chat.answer([], { provider: "mistral" }),
      BotErrorCode.UnsupportedProvider,
    );
  });

  it("takes any model name the browser gives", async () => {
    const chat = await Chat.start(await botUser());

    expect(
      (await chat.answer([], { model: "my-own-model-x" })).message.model,
    ).toBe("my-own-model-x");
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    await chat.answer();
    const stale = chat.otherScreen();
    await chat.say();

    await expectRefused(user.userId, () => stale.answer(), LOST_RACE);
  });

  it.each(["complete", "stopped"] as const)(
    "needs the bot connection to record a %s message",
    async (completion) => {
      const user = await botUser();
      const chat = await Chat.start(user);
      await revokeBot(user);

      await expectRefused(
        user.userId,
        () => chat.answer([], { completion }),
        "BOT_NOT_ENABLED",
      );
    },
  );
});

describe("editUserMessage", () => {
  it("takes the place of the message and of all that follows", async () => {
    const { chat, u1, a2, u3 } = await fourMessages(await botUser());
    const { version } = chat;

    const { conversation, message, digestDiscarded } = await chat.edit(
      u3,
      "言い直し",
    );

    expect(message).toMatchObject({ seq: 3, text: "言い直し" });
    expect(message.messageId).not.toBe(u3);
    expect(conversation).toMatchObject({
      messageCount: 3,
      version: version + 1,
    });
    expect(digestDiscarded).toBe(false);
    expect(await chat.messageIds()).toEqual([u1, a2, message.messageId]);
  });

  it("discards a digest that covered what went away", async () => {
    const { chat, u3 } = await fourMessages(await botUser());
    await chat.compact(4);

    expect((await chat.edit(u3, "言い直し")).digestDiscarded).toBe(true);
    expect((await chat.read()).digest).toBeNull();
  });

  it("keeps a digest of what stayed", async () => {
    const { chat, u3 } = await fourMessages(await botUser());
    await chat.compact(2);

    expect((await chat.edit(u3, "言い直し")).digestDiscarded).toBe(false);
    expect((await chat.read()).digest?.coversThroughSeq).toBe(2);
  });

  it("leaves what the bot wrote to fog", async () => {
    const user = await botUser("neverAsk");
    const memo = await post(user.container, user.userId, "元の本文");
    const { chat, callIds, u3 } = await fourMessages(user, [
      ["post_memo", { body: "bot の投稿" }],
      ["update_memo", { id: memo.id, body: "bot の書き換え" }],
    ]);
    for (const id of callIds) await chat.execute(id);

    await chat.edit(u3, "言い直し");

    const posted = only(await memosWith(user.userId, "bot の投稿"));
    expect((await readMemoRow(user.userId, memo.id))?.body).toBe(
      "bot の書き換え",
    );
    expect(await countRevisions(user.userId, memo.id)).toBe(2);
    for (const id of [posted, memo.id]) {
      expect((await latestRevisionActor(user.userId, id)).actor_type).toBe(
        "ai_client",
      );
    }
    expect(callIds).toHaveLength(2);
    for (const id of callIds) {
      await expectRefused(
        user.userId,
        () => chat.execute(id),
        "TOOL_CALL_NOT_FOUND",
      );
    }
  });

  it("hands the attachment on to the first message's replacement", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "本の感想");
    const chat = await Chat.start(user, "相談", memo.id);
    await chat.answer();
    const first = only(await chat.messageIds());

    const { conversation, message } = await chat.edit(first, "言い直し");

    expect(message).toMatchObject({
      seq: 1,
      attachment: { memoId: memo.id, memo: { body: "本の感想" } },
    });
    expect(conversation).toMatchObject({
      messageCount: 1,
      firstUserMessageHead: "言い直し",
    });
  });

  it("edits no message of the bot", async () => {
    const user = await botUser();
    const { chat, a4 } = await fourMessages(user);

    await expectRefused(
      user.userId,
      () => chat.edit(a4, "言い直し"),
      "NOT_A_USER_MESSAGE",
    );
  });

  it("does not find a message of another conversation", async () => {
    const user = await botUser();
    const { chat } = await fourMessages(user);
    const other = await Chat.start(user);

    for (const id of [only(await other.messageIds()), "no-such-message", " "]) {
      await expectRefused(
        user.userId,
        () => chat.edit(id, "言い直し"),
        "MESSAGE_NOT_FOUND",
      );
    }
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const { chat, u3 } = await fourMessages(user);
    const stale = chat.otherScreen();
    await chat.say();

    await expectRefused(
      user.userId,
      () => stale.edit(u3, "言い直し"),
      LOST_RACE,
    );
  });

  it.each([
    ["blank", " ", BotErrorCode.EmptyUserMessage],
    ["too long", "長".repeat(20_001), BotErrorCode.UserMessageTooLong],
  ])("removes nothing for a text that is %s", async (_label, text, code) => {
    const user = await botUser();
    const { chat, u3 } = await fourMessages(user);

    await expectRefused(user.userId, () => chat.edit(u3, text), code);
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const { chat, u3 } = await fourMessages(user);
    await revokeBot(user);

    await expectRefused(
      user.userId,
      () => chat.edit(u3, "言い直し"),
      "BOT_NOT_ENABLED",
    );
  });
});

describe("rewindConversation", () => {
  it("drops the message, and the bot answers again in its place", async () => {
    const { chat, a4 } = await fourMessages(await botUser());
    const { version } = chat;

    const { conversation, digestDiscarded } = await chat.rewind(a4);

    expect(conversation).toMatchObject({
      messageCount: 3,
      version: version + 1,
    });
    expect(digestDiscarded).toBe(false);
    expect((await chat.answer()).message.seq).toBe(4);
  });

  it.each([
    [2, false],
    [4, true],
  ])("with a digest through %i, discards it: %s", async (through, gone) => {
    const { chat, a4 } = await fourMessages(await botUser());
    await chat.compact(through);

    expect((await chat.rewind(a4)).digestDiscarded).toBe(gone);
    expect((await chat.read()).digest?.coversThroughSeq).toBe(
      gone ? undefined : through,
    );
  });

  it("drops the open calls without settling them", async () => {
    const user = await botUser("askDeletesOnly");
    const memo = await post(user.container, user.userId, "消されないメモ");
    const chat = await Chat.start(user);
    const [write = "", remove = ""] = await chat.call(
      ["post_memo", { body: "bot の投稿" }],
      ["delete", { type: "memo", id: memo.id }],
    );
    await chat.execute(write);
    await chat.execute(remove);
    const [, a2 = ""] = await chat.messageIds();

    await chat.rewind(a2);

    const left = await inUserDataStorage(user.userId, (sql) =>
      sql.exec("SELECT id FROM conversation_tool_calls").toArray(),
    );
    expect(left).toEqual([]);
    expect(await memosWith(user.userId, "bot の投稿")).toHaveLength(1);
    await expectRefused(
      user.userId,
      () => chat.approve(remove),
      "TOOL_CALL_NOT_FOUND",
    );
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("active");
  });

  it("rewinds to no message of the user", async () => {
    const user = await botUser();
    const { chat, u3 } = await fourMessages(user);

    await expectRefused(
      user.userId,
      () => chat.rewind(u3),
      "NOT_AN_ASSISTANT_MESSAGE",
    );
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const { chat, callIds, a4 } = await fourMessages(user, [
      ["search", { keyword: "x" }],
    ]);
    const stale = chat.otherScreen();
    await chat.execute(only(callIds));

    await expectRefused(user.userId, () => stale.rewind(a4), LOST_RACE);
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const { chat, a4 } = await fourMessages(user);
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.rewind(a4), "BOT_NOT_ENABLED");
  });
});

describe("compactConversation", () => {
  async function sixMessages(
    user: BotUser,
    calls: readonly ToolCallTuple[] = [],
  ) {
    const { chat } = await fourMessages(user);
    await chat.say();
    const callIds = await chat.call(...calls);
    return { chat, callIds };
  }

  it("records the digest and keeps the messages", async () => {
    const { chat } = await sixMessages(await botUser());
    const { version } = chat;

    const { result, expectNow } = await timed(() =>
      chat.compact(4, "これまでの相談の要約"),
    );

    expect(result.digest).toEqual({
      text: "これまでの相談の要約",
      coversThroughSeq: 4,
      ...ANTHROPIC,
      createdAt: expect.any(Date),
    });
    expectNow(result.digest.createdAt);
    expect(result.conversation).toMatchObject({
      version: version + 1,
      messageCount: 6,
    });
    expectNow(result.conversation.updatedAt);
    const { digest, messages } = await chat.read();
    expect(digest).toEqual(result.digest);
    expect(messages).toHaveLength(6);
  });

  it("holds one digest, which only moves forward", async () => {
    const user = await botUser();
    const { chat } = await sixMessages(user);
    await chat.compact(4, "前");

    await expectRefused(
      user.userId,
      () => chat.compact(3),
      BotErrorCode.DigestRangeOutOfBounds,
    );
    await chat.compact(6, "後");

    expect((await chat.read()).digest).toMatchObject({
      text: "後",
      coversThroughSeq: 6,
    });
  });

  it("covers no call that is still open", async () => {
    const user = await botUser();
    const { chat, callIds } = await sixMessages(user, [
      ["post_memo", { body: "投稿" }],
    ]);
    await chat.execute(only(callIds));

    await expectRefused(
      user.userId,
      () => chat.compact(6),
      BotErrorCode.DigestCoversOpenToolCalls,
    );
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const { chat } = await sixMessages(user);
    const stale = chat.otherScreen();
    await chat.say();

    await expectRefused(user.userId, () => stale.compact(4), LOST_RACE);
  });

  it("refuses a blank digest", async () => {
    const user = await botUser();
    const { chat } = await sixMessages(user);

    await expectRefused(
      user.userId,
      () => chat.compact(4, " "),
      BotErrorCode.EmptyDigest,
    );
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const { chat } = await sixMessages(user);
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.compact(4), "BOT_NOT_ENABLED");
  });
});
