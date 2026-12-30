import { isForbiddenError, isSystemError } from "@repo/core/application/errors";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import { describe, expect, it } from "vitest";
import { topic } from "../../knowledge/__tests__/knowledgeFixtures";
import {
  post,
  readMemoRow,
  searchHits,
} from "../../memo/__tests__/memoFixtures";
import { recordToolCallFailureProcedure } from "../recordToolCallFailure";
import {
  type BotUser,
  botLastUsedAt,
  botUser,
  Chat,
  callProcedure,
  countRows,
  expectRefused,
  only,
  revokeBot,
  sabotage,
  snapshot,
  timed,
} from "./botFixtures";

const NOT_FOUND = {
  kind: "notFound",
  code: "",
  message: "memo not found",
} as const;

function record(
  user: BotUser,
  chat: Chat,
  toolCallId: string,
  alwaysAllow: boolean,
) {
  return callProcedure(user, (ctx, run) =>
    recordToolCallFailureProcedure(
      ctx,
      {
        conversationId: chat.id,
        toolCallId,
        error: NOT_FOUND as never,
        alwaysAllow,
      },
      run.now,
    ),
  );
}

async function updateCall(user: BotUser) {
  const memo = await post(user.container, user.userId, "元の本文");
  const chat = await Chat.start(user);
  const id = only(
    await chat.call(["update_memo", { id: memo.id, body: "案" }]),
  );
  return { memo, chat, id };
}

function trash({ container, userId }: BotUser, memoId: string) {
  return softDeleteMemo({ container, input: { userId, memoId } });
}

describe("recordToolCallFailure", () => {
  it("fails a requested call", async () => {
    const user = await botUser();
    const { chat, id } = await updateCall(user);

    const { result, expectNow } = await timed(() =>
      record(user, chat, id, false),
    );

    const { state } = result.toolCall;
    if (state.status !== "failed") throw new Error(state.status);
    expect(state.error).toEqual(NOT_FOUND);
    expectNow(state.settledAt);
    expect(result.replayed).toBe(false);
    expect(result.conversation).toMatchObject({
      version: chat.version + 1,
      alwaysAllowedTools: [],
    });
    expectNow(result.conversation.updatedAt);
    expectNow(await botLastUsedAt(user));
    expect(await chat.toolCall(id)).toEqual(result.toolCall);
  });

  it("keeps the always-allow of the approval that failed", async () => {
    const user = await botUser();
    const { chat, id } = await updateCall(user);
    await chat.execute(id);

    const { toolCall, conversation } = await record(user, chat, id, true);

    expect(toolCall.state.status).toBe("failed");
    expect(conversation.alwaysAllowedTools).toEqual(["update_memo"]);
    expect(conversation.version).toBe(chat.version + 2);
  });

  it("needs the bot connection", async () => {
    const user = await botUser();
    const { chat, id } = await updateCall(user);
    await revokeBot(user);

    await expect(record(user, chat, id, false)).rejects.toSatisfy(
      isForbiddenError,
    );

    expect((await chat.toolCall(id)).state.status).toBe("requested");
  });

  it("holds a call that is not open for a caller's bug", async () => {
    const user = await botUser();
    const { chat, id } = await updateCall(user);
    await record(user, chat, id, false);
    const before = await snapshot(user.userId);

    await expect(record(user, chat, id, false)).rejects.toSatisfy(
      isSystemError,
    );
    await expect(record(user, chat, "no-such-call", false)).rejects.toSatisfy(
      isSystemError,
    );

    expect(await snapshot(user.userId)).toEqual(before);
  });
});

describe("the RPC entry of a tool call", () => {
  it("records what the operation refused and keeps nothing it wrote", async () => {
    const user = await botUser("neverAsk");
    const { id: topicId } = await topic(user.container, user.userId);
    const chat = await Chat.start(user);
    const id = only(
      await chat.call([
        "create_document",
        {
          topicId,
          title: "幻の題ZQ",
          body: "本文",
          sourceMemoIds: ["no-such-memo"],
        },
      ]),
    );
    const { version } = chat;
    const topicRow = async () =>
      JSON.stringify(
        ((await snapshot(user.userId)) as { topics: unknown }).topics,
      );
    const topicBefore = await topicRow();

    const { result, expectNow } = await timed(() => chat.execute(id));

    expect(result).toMatchObject({
      toolCall: { state: { status: "failed", error: { kind: "notFound" } } },
      conversation: { version: version + 1 },
      replayed: false,
    });
    expect(await countRows(user.userId, "documents")).toBe(0);
    expect(await countRows(user.userId, "source_links")).toBe(0);
    expect(await searchHits(user.userId, '"幻の題ZQ"')).toEqual([]);
    expect(await topicRow()).toBe(topicBefore);
    expectNow(await botLastUsedAt(user));
  });

  it("fails a call on a trashed memo without asking", async () => {
    const user = await botUser();
    const { memo, chat, id } = await updateCall(user);
    await trash(user, memo.id);

    expect((await chat.execute(id)).toolCall.state).toMatchObject({
      status: "failed",
      error: { kind: "notFound" },
    });
  });

  it("fails an approval whose memo went to the trash meanwhile", async () => {
    const user = await botUser();
    const { memo, chat, id } = await updateCall(user);
    await chat.execute(id);
    await trash(user, memo.id);

    const { toolCall, conversation } = await chat.approve(id, true);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: { kind: "notFound" },
    });
    expect(await readMemoRow(user.userId, memo.id)).toMatchObject({
      status: "trashed",
      body: "元の本文",
    });
    expect(conversation.alwaysAllowedTools).toEqual(["update_memo"]);
  });

  it("hands on a refusal of the approval itself", async () => {
    const user = await botUser();
    const { chat, id } = await updateCall(user);

    await expectRefused(
      user.userId,
      () => chat.approve(id),
      "TOOL_CALL_NOT_AWAITING_APPROVAL",
    );
  });

  it("hands on a race lost inside the operation", async () => {
    const user = await botUser("neverAsk");
    const { chat, id } = await updateCall(user);
    const release = await sabotage(user.userId, "UPDATE", "memos", "IGNORE");

    await expectRefused(
      user.userId,
      () => chat.execute(id),
      "OPTIMISTIC_LOCK_FAILURE",
    );

    await release();
    expect((await chat.execute(id)).toolCall.state.status).toBe("completed");
  });

  it("hands on a fault of the storage, and the call can run again", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "投稿" }]));
    const release = await sabotage(
      user.userId,
      "UPDATE",
      "conversation_tool_calls",
      "ABORT",
    );
    const before = await snapshot(user.userId);

    await expect(chat.execute(id)).rejects.toSatisfy(isSystemError);

    expect(await snapshot(user.userId)).toEqual(before);
    await release();
    expect((await chat.execute(id)).toolCall.state.status).toBe("completed");
  });
});
