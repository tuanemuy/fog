import { inUserDataStorage } from "@repo/core/adapters/cloudflare/__tests__/helpers";
import { isNotFoundError, isSystemError } from "@repo/core/application/errors";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import { restoreMemo } from "@repo/core/application/trash/restoreMemo";
import { describe, expect, it } from "vitest";
import { document, topic } from "../../knowledge/__tests__/knowledgeFixtures";
import {
  countRevisions,
  post,
  readMemoRow,
  searchHits,
} from "../../memo/__tests__/memoFixtures";
import { executeBotToolCallProcedure } from "../executeBotToolCall";
import {
  botLastUsedAt,
  botUser,
  Chat,
  callProcedure,
  expectRefused,
  latestRevisionActor,
  memosWith,
  only,
  renameRecordedTool,
  revokeBot,
  rewriteRecordedInput,
  sabotage,
  setApprovalMode,
  snapshot,
  timed,
} from "./botFixtures";

describe("executeBotToolCall", () => {
  it("runs a read without an approval and records its output", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "青い自転車のメモ");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "青い自転車" }]));
    const { version } = chat;
    expect(await botLastUsedAt(user)).toBeNull();

    const { result, expectNow } = await timed(() => chat.execute(id));

    expect(result.replayed).toBe(false);
    expect(result.conversation.version).toBe(version + 1);
    expectNow(result.conversation.updatedAt);
    const { state } = result.toolCall;
    if (state.status !== "completed") throw new Error(state.status);
    expect(state.output.truncated).toBe(false);
    expect(JSON.parse(state.output.content)).toMatchObject({
      items: [{ id: memo.id }],
    });
    expectNow(state.settledAt);
    expectNow(await botLastUsedAt(user));
    expect(await chat.toolCall(id)).toEqual(result.toolCall);
  });

  it("leaves a write awaiting approval and does not run it", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "書かないで" }]));
    const { version } = chat;

    const { toolCall, conversation, replayed } = await chat.execute(id);

    expect(toolCall.state).toEqual({
      status: "awaitingApproval",
      referencedItems: [],
    });
    expect(replayed).toBe(false);
    expect(conversation.version).toBe(version + 1);
    expect(await memosWith(user.userId, "書かないで")).toEqual([]);
    expect(await botLastUsedAt(user)).toBeNull();
  });

  it("asks only for the delete under askDeletesOnly", async () => {
    const user = await botUser("askDeletesOnly");
    const memo = await post(user.container, user.userId, "本の感想");
    const chat = await Chat.start(user);
    const [write = "", remove = ""] = await chat.call(
      ["post_memo", { body: "投稿する" }],
      ["delete", { type: "memo", id: memo.id }],
    );

    const written = await chat.execute(write);
    const removed = await chat.execute(remove);

    expect(written.toolCall.state.status).toBe("completed");
    expect(await memosWith(user.userId, "投稿する")).toHaveLength(1);
    expect(removed.toolCall.state).toEqual({
      status: "awaitingApproval",
      referencedItems: [{ type: "memo", id: memo.id, bodyHead: "本の感想" }],
    });
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("active");
  });

  it("moves the target to the trash under neverAsk, and arms the purge in the same scope", async () => {
    const user = await botUser("neverAsk");
    const memo = await post(user.container, user.userId, "消すメモ");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["delete", { type: "memo", id: memo.id }]));
    await inUserDataStorage(user.userId, (_sql, _instance, { storage }) =>
      storage.deleteAlarm(),
    );

    const { toolCall } = await chat.execute(id);

    expect(toolCall.state.status).toBe("completed");
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("trashed");
    const alarm = await inUserDataStorage(
      user.userId,
      (_sql, _instance, { storage }) => storage.getAlarm(),
    );
    expect(alarm).not.toBeNull();
    const jobs = await inUserDataStorage(user.userId, (sql) =>
      sql.exec("SELECT kind FROM jobs WHERE kind = 'purge-trash'").toArray(),
    );
    expect(jobs).toHaveLength(1);

    await restoreMemo({
      container: user.container,
      input: { userId: user.userId, memoId: memo.id },
    });
    expect(await readMemoRow(user.userId, memo.id)).toMatchObject({
      status: "active",
      body: "消すメモ",
    });
  });

  it("keeps an always-allowed operation to its operation and its conversation", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "元の本文");
    const allowed = await Chat.start(user);
    const first = only(await allowed.call(["post_memo", { body: "一" }]));
    await allowed.execute(first);
    await allowed.approve(first, true);
    const [again = "", other = ""] = await allowed.call(
      ["post_memo", { body: "二" }],
      ["update_memo", { id: memo.id, body: "書き換え" }],
    );
    const elsewhere = await Chat.start(user);
    const third = only(await elsewhere.call(["post_memo", { body: "三" }]));

    expect((await allowed.execute(again)).toolCall.state.status).toBe(
      "completed",
    );
    expect((await allowed.execute(other)).toolCall.state.status).toBe(
      "awaitingApproval",
    );
    expect((await elsewhere.execute(third)).toolCall.state.status).toBe(
      "awaitingApproval",
    );
  });

  it("reads the mode as it is when the call runs", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "いま" }]));
    await setApprovalMode(user, "neverAsk");

    const { toolCall } = await chat.execute(id);

    expect(toolCall.state.status).toBe("completed");
  });

  it("replays a call that awaits approval even after the mode stops asking", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "待つ" }]));
    await chat.execute(id);
    await setApprovalMode(user, "neverAsk");
    const before = await snapshot(user.userId);

    const { toolCall, replayed } = await chat.execute(id);

    expect(replayed).toBe(true);
    expect(toolCall.state.status).toBe("awaitingApproval");
    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("writes as the bot connection, named after the message's model", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "bot の投稿" }]));

    await chat.execute(id);

    const memoId = only(await memosWith(user.userId, "bot の投稿"));
    expect(await latestRevisionActor(user.userId, memoId)).toEqual({
      actor_type: "ai_client",
      actor_connection_id: user.connectionId,
      actor_client_name: "fog bot · Anthropic · claude-sonnet-4-5",
    });
  });

  it("throws an operation's own failure and leaves neither its writes nor a record", async () => {
    const user = await botUser("neverAsk");
    const { id: topicId } = await topic(user.container, user.userId);
    const chat = await Chat.start(user);
    const toolCallId = only(
      await chat.call([
        "create_document",
        {
          topicId,
          title: "題",
          body: "本文",
          sourceMemoIds: ["no-such-memo"],
        },
      ]),
    );
    const before = await snapshot(user.userId);

    await expect(
      callProcedure(user, (ctx, run) =>
        executeBotToolCallProcedure(ctx, { ...chat.observed, toolCallId }, run),
      ),
    ).rejects.toSatisfy(isNotFoundError);

    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("rolls the operation back when its record cannot be saved, and runs once on a retry", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "一度だけZQ" }]));
    const { version } = chat;
    const release = await sabotage(
      user.userId,
      "UPDATE",
      "conversation_tool_calls",
      "ABORT",
    );

    await expect(chat.execute(id)).rejects.toSatisfy(isSystemError);

    expect(await memosWith(user.userId, "一度だけZQ")).toEqual([]);
    expect(await searchHits(user.userId, '"一度だけZQ"')).toEqual([]);
    expect((await chat.toolCall(id)).state.status).toBe("requested");
    expect((await chat.read()).conversation.version).toBe(version);

    await release();
    expect((await chat.execute(id)).toolCall.state.status).toBe("completed");
    expect(await memosWith(user.userId, "一度だけZQ")).toHaveLength(1);
  });

  it("answers a stale screen with the conflict, not with the recorded result", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "x" }]));
    const stale = chat.otherScreen();
    await chat.execute(id);

    await expectRefused(
      user.userId,
      () => stale.execute(id),
      "OPTIMISTIC_LOCK_FAILURE",
    );

    expect((await stale.toolCall(id)).state.status).toBe("completed");
  });

  it("replays a completed call without running it again", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "一件" }]));
    const first = await chat.execute(id);
    const before = await snapshot(user.userId);

    const second = await chat.execute(id);

    expect(second).toEqual({ ...first, replayed: true });
    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("cuts an output that is over the size limit on a code point", async () => {
    const user = await botUser();
    const { id: topicId } = await topic(user.container, user.userId);
    const { id: documentId } = await document(
      user.container,
      user.userId,
      topicId,
      { body: "あ".repeat(200_000) },
    );
    const chat = await Chat.start(user);
    const id = only(
      await chat.call(["get", { type: "document", id: documentId }]),
    );

    const { state } = (await chat.execute(id)).toolCall;

    if (state.status !== "completed") throw new Error(state.status);
    expect(state.output.truncated).toBe(true);
    const bytes = new TextEncoder().encode(state.output.content).length;
    expect(bytes).toBeLessThanOrEqual(500_000);
    expect(bytes).toBeGreaterThan(500_000 - 4);
    expect(state.output.content).not.toContain("\uFFFD");
    expect((await chat.toolCall(id)).state).toEqual(state);
  });

  it("runs nothing once the bot connection is revoked", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "x" }]));
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.execute(id), "BOT_NOT_ENABLED");
  });

  it.each([
    ["of another conversation", (id: string) => id],
    ["that does not exist", () => "no-such-call"],
    ["whose id no id can be", () => " "],
  ])("does not find a tool call %s", async (_label, toId) => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["search", { keyword: "x" }]));
    const other = await Chat.start(user);

    await expectRefused(
      user.userId,
      () => other.execute(toId(id)),
      "TOOL_CALL_NOT_FOUND",
    );
  });

  it("fails a call whose operation has left the catalogue", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "書かれない" }]));
    await renameRecordedTool(user.userId, id, "archive_memo");
    const { version } = chat;

    const { toolCall, conversation, replayed } = await chat.execute(id);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: { kind: "validation", code: "UNKNOWN_AI_OPERATION" },
    });
    expect(replayed).toBe(false);
    expect(conversation.version).toBe(version + 1);
    expect(await memosWith(user.userId, "書かれない")).toEqual([]);
    expect(await botLastUsedAt(user)).toBeNull();
  });

  it("fails a call whose recorded input no longer fits its schema", async () => {
    const user = await botUser("neverAsk");
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "買い物" }]));
    await rewriteRecordedInput(user.userId, id, { text: "買い物" });
    const { version } = chat;

    const { toolCall, conversation, replayed } = await chat.execute(id);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: {
        kind: "validation",
        code: "TOOL_INPUT_SCHEMA_VIOLATION",
        message: expect.stringContaining("body"),
      },
    });
    expect(replayed).toBe(false);
    expect(conversation.version).toBe(version + 1);
    expect(await memosWith(user.userId, "買い物")).toEqual([]);
    expect(await botLastUsedAt(user)).toBeNull();
  });

  it("does not ask for an approval of an input that no longer fits", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "そのまま");
    const chat = await Chat.start(user);
    const id = only(
      await chat.call(["update_memo", { id: memo.id, body: "案" }]),
    );
    await rewriteRecordedInput(user.userId, id, { id: memo.id });

    const { toolCall } = await chat.execute(id);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: { code: "TOOL_INPUT_SCHEMA_VIOLATION" },
    });
    expect((await readMemoRow(user.userId, memo.id))?.body).toBe("そのまま");
    expect(await countRevisions(user.userId, memo.id)).toBe(1);
  });

  it("throws the operation's not-found instead of asking about a trashed target", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "ゴミ箱のメモ");
    const { id: topicId } = await topic(user.container, user.userId);
    await softDeleteMemo({
      container: user.container,
      input: { userId: user.userId, memoId: memo.id },
    });
    const chat = await Chat.start(user);
    const calls = await chat.call(
      ["update_memo", { id: memo.id, body: "案" }],
      [
        "create_document",
        { topicId, title: "題", body: "本文", sourceMemoIds: [memo.id] },
      ],
    );
    const before = await snapshot(user.userId);

    for (const toolCallId of calls) {
      await expect(
        callProcedure(user, (ctx, run) =>
          executeBotToolCallProcedure(
            ctx,
            { ...chat.observed, toolCallId },
            run,
          ),
        ),
      ).rejects.toSatisfy(isNotFoundError);
    }

    expect(calls).toHaveLength(2);
    expect(await snapshot(user.userId)).toEqual(before);
  });
});
