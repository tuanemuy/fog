import { inUserDataStorage } from "@repo/core/adapters/cloudflare/__tests__/helpers";
import { isNotFoundError, isSystemError } from "@repo/core/application/errors";
import { enableBot } from "@repo/core/application/identity/enableBot";
import { getTopic } from "@repo/core/application/knowledge/getTopic";
import { editMemo } from "@repo/core/application/memo/editMemo";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import { describe, expect, it } from "vitest";
import { topic } from "../../knowledge/__tests__/knowledgeFixtures";
import {
  countRevisions,
  post,
  readMemoRow,
  userActor,
} from "../../memo/__tests__/memoFixtures";
import { approveBotToolCallProcedure } from "../approveBotToolCall";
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
  snapshot,
  timed,
} from "./botFixtures";

describe("approveBotToolCall", () => {
  it("runs the call that awaited approval", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "承認する" }]));
    await chat.execute(id);
    const { version } = chat;

    const { result, expectNow } = await timed(() => chat.approve(id));

    expect(result.toolCall.state.status).toBe("completed");
    expect(result.replayed).toBe(false);
    expect(result.conversation.alwaysAllowedTools).toEqual([]);
    expect(result.conversation.version).toBe(version + 1);
    const memoId = only(await memosWith(user.userId, "承認する"));
    expect(await latestRevisionActor(user.userId, memoId)).toMatchObject({
      actor_type: "ai_client",
      actor_connection_id: user.connectionId,
    });
    expectNow(await botLastUsedAt(user));
  });

  it("adds the operation to what the conversation always allows", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const first = only(await chat.call(["post_memo", { body: "一" }]));
    await chat.execute(first);
    const { version } = chat;

    const approved = await chat.approve(first, true);

    expect(approved.toolCall.state.status).toBe("completed");
    expect(approved.conversation.alwaysAllowedTools).toEqual(["post_memo"]);
    expect(approved.conversation.version).toBe(version + 2);
    const second = only(await chat.call(["post_memo", { body: "二" }]));
    expect((await chat.execute(second)).toolCall.state.status).toBe(
      "completed",
    );
  });

  it("does not count an operation that was always allowed already", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const [first = "", second = ""] = await chat.call(
      ["post_memo", { body: "一" }],
      ["post_memo", { body: "二" }],
    );
    await chat.execute(first);
    await chat.execute(second);
    await chat.approve(first, true);
    const { version } = chat;

    const { toolCall, conversation } = await chat.approve(second, true);

    expect(toolCall.state.status).toBe("completed");
    expect(conversation.alwaysAllowedTools).toEqual(["post_memo"]);
    expect(conversation.version).toBe(version + 1);
  });

  it("fails the call when the person changed its target meanwhile", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "元の本文");
    const chat = await Chat.start(user);
    const id = only(
      await chat.call(["update_memo", { id: memo.id, body: "bot の案" }]),
    );
    await chat.execute(id);
    await editMemo({
      container: user.container,
      input: {
        userId: user.userId,
        memoId: memo.id,
        body: "自分の修正",
        expectedVersion: memo.version,
        actor: userActor(user.userId),
      },
    });
    const revisions = await countRevisions(user.userId, memo.id);
    const { version } = chat;

    const { result, expectNow } = await timed(() => chat.approve(id));

    const { state } = result.toolCall;
    if (state.status !== "failed") throw new Error(state.status);
    expect(state.error).toMatchObject({
      kind: "conflict",
      code: "TARGET_CHANGED_WHILE_AWAITING",
    });
    expectNow(state.settledAt);
    expect(result.replayed).toBe(false);
    expect(result.conversation.version).toBe(version + 1);
    expect((await readMemoRow(user.userId, memo.id))?.body).toBe("自分の修正");
    expect(await countRevisions(user.userId, memo.id)).toBe(revisions);
    expect(await botLastUsedAt(user)).toBeNull();
  });

  it("fails an update of a topic that the call before it wrote to", async () => {
    const user = await botUser();
    const { id: topicId } = await topic(
      user.container,
      user.userId,
      "読書",
      "元の説明",
    );
    const chat = await Chat.start(user);
    const [create = "", update = ""] = await chat.call(
      ["create_document", { topicId, title: "題", body: "本文" }],
      ["update_topic", { id: topicId, description: "新しい説明" }],
    );
    await chat.execute(create);
    await chat.execute(update);

    expect((await chat.approve(create)).toolCall.state.status).toBe(
      "completed",
    );
    expect((await chat.approve(update)).toolCall.state).toMatchObject({
      status: "failed",
      error: { code: "TARGET_CHANGED_WHILE_AWAITING" },
    });

    const detail = await getTopic({
      container: user.container,
      input: { userId: user.userId, topicId },
    });
    expect(detail.topic).toMatchObject({
      name: "読書",
      description: "元の説明",
    });
    expect(detail.documents).toHaveLength(1);
  });

  it("fails the second of two updates of the same memo, always allowed or not", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "元の本文");
    const chat = await Chat.start(user);
    const [first = "", second = ""] = await chat.call(
      ["update_memo", { id: memo.id, body: "案1" }],
      ["update_memo", { id: memo.id, body: "案2" }],
    );
    await chat.execute(first);
    await chat.execute(second);

    const approved = await chat.approve(first, true);
    const late = await chat.approve(second);

    expect(approved.toolCall.state.status).toBe("completed");
    expect(approved.conversation.alwaysAllowedTools).toEqual(["update_memo"]);
    expect(late.toolCall.state).toMatchObject({
      status: "failed",
      error: { code: "TARGET_CHANGED_WHILE_AWAITING" },
    });
    expect((await readMemoRow(user.userId, memo.id))?.body).toBe("案1");
  });

  it("throws the operation's not-found and keeps nothing of the approval", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "元の本文");
    const chat = await Chat.start(user);
    const toolCallId = only(
      await chat.call(["update_memo", { id: memo.id, body: "案" }]),
    );
    await chat.execute(toolCallId);
    await softDeleteMemo({
      container: user.container,
      input: { userId: user.userId, memoId: memo.id },
    });
    const before = await snapshot(user.userId);

    await expect(
      callProcedure(user, (ctx, run) =>
        approveBotToolCallProcedure(
          ctx,
          { ...chat.observed, toolCallId, alwaysAllow: true },
          run,
        ),
      ),
    ).rejects.toSatisfy(isNotFoundError);

    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("refuses a call nobody has been asked about", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "まだ" }]));

    await expectRefused(
      user.userId,
      () => chat.approve(id, true),
      "TOOL_CALL_NOT_AWAITING_APPROVAL",
    );
  });

  it("fails an operation that has left the catalogue and does not allow its name", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "書かれない" }]));
    await chat.execute(id);
    await renameRecordedTool(user.userId, id, "archive_memo");

    const { toolCall, conversation, replayed } = await chat.approve(id, true);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: { kind: "validation", code: "UNKNOWN_AI_OPERATION" },
    });
    expect(replayed).toBe(false);
    expect(await memosWith(user.userId, "書かれない")).toEqual([]);
    expect(conversation.alwaysAllowedTools).toEqual([]);
    const stored = await inUserDataStorage(user.userId, (sql) =>
      sql.exec("SELECT always_allowed_tools FROM conversations").one(),
    );
    expect(stored).toEqual({ always_allowed_tools: "[]" });
  });

  it("answers a stale screen with the conflict", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "一件だけ" }]));
    await chat.execute(id);
    const stale = chat.otherScreen();
    await chat.approve(id);

    await expectRefused(
      user.userId,
      () => stale.approve(id),
      "OPTIMISTIC_LOCK_FAILURE",
    );

    expect(await memosWith(user.userId, "一件だけ")).toHaveLength(1);
  });

  it("replays a call that has run", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "一件" }]));
    await chat.execute(id);
    const first = await chat.approve(id);
    const before = await snapshot(user.userId);

    expect(await chat.approve(id, true)).toEqual({ ...first, replayed: true });
    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("keeps nothing when the record cannot be saved", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "残らない" }]));
    await chat.execute(id);
    const before = await snapshot(user.userId);
    await sabotage(user.userId, "UPDATE", "conversation_tool_calls", "ABORT");

    await expect(chat.approve(id, true)).rejects.toSatisfy(isSystemError);

    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("waits out a revocation and writes as the connection that is active then", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "あとで" }]));
    await chat.execute(id);
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.approve(id), "BOT_NOT_ENABLED");

    const { connectionId } = await enableBot({
      container: user.container,
      input: { userId: user.userId },
    });
    expect((await chat.approve(id)).toolCall.state.status).toBe("completed");
    const memoId = only(await memosWith(user.userId, "あとで"));
    expect(connectionId).not.toBe(user.connectionId);
    expect(
      (await latestRevisionActor(user.userId, memoId)).actor_connection_id,
    ).toBe(connectionId);
  });

  it("keeps the always-allow of a call whose input no longer fits", async () => {
    const user = await botUser();
    const memo = await post(user.container, user.userId, "元の本文");
    const chat = await Chat.start(user);
    const id = only(
      await chat.call(["update_memo", { id: memo.id, body: "案" }]),
    );
    await chat.execute(id);
    await rewriteRecordedInput(user.userId, id, { id: memo.id });

    const { toolCall, conversation, replayed } = await chat.approve(id, true);

    expect(toolCall.state).toMatchObject({
      status: "failed",
      error: { kind: "validation", code: "TOOL_INPUT_SCHEMA_VIOLATION" },
    });
    expect(replayed).toBe(false);
    expect((await readMemoRow(user.userId, memo.id))?.body).toBe("元の本文");
    expect(conversation.alwaysAllowedTools).toEqual(["update_memo"]);
  });
});
