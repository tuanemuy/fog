import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { describe, expect, it } from "vitest";
import { post, readMemoRow } from "../../memo/__tests__/memoFixtures";
import {
  botUser,
  Chat,
  expectRefused,
  only,
  renameRecordedTool,
  revokeBot,
  snapshot,
  timed,
} from "./botFixtures";

async function awaitingDelete() {
  const user = await botUser();
  const memo = await post(user.container, user.userId, "残すメモ");
  const chat = await Chat.start(user);
  const id = only(await chat.call(["delete", { type: "memo", id: memo.id }]));
  await chat.execute(id);
  return { user, memo, chat, id };
}

describe("rejectBotToolCall", () => {
  it("records the reason and leaves the target alone", async () => {
    const { user, memo, chat, id } = await awaitingDelete();
    const { version } = chat;

    const { result, expectNow } = await timed(() =>
      chat.reject(id, "まだ残しておきたい"),
    );

    const { state } = result.toolCall;
    if (state.status !== "rejected") throw new Error(state.status);
    expect(state.reason).toBe("まだ残しておきたい");
    expectNow(state.settledAt);
    expect(result.replayed).toBe(false);
    expect(result.conversation.version).toBe(version + 1);
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("active");
  });

  it("takes a blank reason for none", async () => {
    const { chat, id } = await awaitingDelete();

    expect((await chat.reject(id, "  \n")).toolCall.state).toMatchObject({
      status: "rejected",
      reason: null,
    });
  });

  it("refuses a reason that is too long", async () => {
    const { user, chat, id } = await awaitingDelete();

    await expectRefused(
      user.userId,
      () => chat.reject(id, "長".repeat(1_000)),
      BotErrorCode.RejectionReasonTooLong,
    );
  });

  it("rejects an operation that has left the catalogue", async () => {
    const { user, chat, id } = await awaitingDelete();
    await renameRecordedTool(user.userId, id, "archive_memo");

    expect((await chat.reject(id)).toolCall).toMatchObject({
      tool: "archive_memo",
      state: { status: "rejected" },
    });
  });

  it("refuses a call nobody has been asked about", async () => {
    const user = await botUser();
    const chat = await Chat.start(user);
    const id = only(await chat.call(["post_memo", { body: "まだ" }]));

    await expectRefused(
      user.userId,
      () => chat.reject(id),
      "TOOL_CALL_NOT_AWAITING_APPROVAL",
    );
  });

  it("answers a stale screen with the conflict after another approved", async () => {
    const { user, memo, chat, id } = await awaitingDelete();
    const stale = chat.otherScreen();
    await chat.approve(id);

    await expectRefused(
      user.userId,
      () => stale.reject(id),
      "OPTIMISTIC_LOCK_FAILURE",
    );

    expect((await chat.toolCall(id)).state.status).toBe("completed");
    expect((await readMemoRow(user.userId, memo.id))?.status).toBe("trashed");
  });

  it("replays a call that has run", async () => {
    const { user, chat, id } = await awaitingDelete();
    const approved = await chat.approve(id);
    const before = await snapshot(user.userId);

    expect(await chat.reject(id)).toEqual({ ...approved, replayed: true });
    expect(await snapshot(user.userId)).toEqual(before);
  });

  it("needs the bot connection", async () => {
    const { user, chat, id } = await awaitingDelete();
    await revokeBot(user);

    await expectRefused(user.userId, () => chat.reject(id), "BOT_NOT_ENABLED");
  });
});
