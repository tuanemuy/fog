import type { ConversationListItemView } from "@repo/core/application/bot/view";
import { describe, expect, it, vi } from "vitest";
import {
  AppServerError,
  type SerializedError,
} from "@/presentation/errorResponse";
import { startConversation } from "../conversationStart";
import { lostAnswer, systemFailure } from "./fakeConversationServer";
import { userMessage } from "./messages";

const AT = new Date("2026-06-18T01:24:00.000Z");
const TEXT = `${"あ".repeat(100)}、続き`;

const item = (
  conversationId: string,
  rest: Partial<ConversationListItemView> = {},
): ConversationListItemView => ({
  conversationId,
  title: null,
  firstUserMessageHead: "あ".repeat(100),
  latestMessageHead: { role: "user", text: "あ".repeat(100) },
  messageCount: 1,
  updatedAt: AT,
  createdAt: AT,
  version: 1,
  ...rest,
});

const setUp = (error: unknown, items: readonly ConversationListItemView[]) => ({
  startConversation: vi.fn(async () => {
    if (error !== null) throw error;
    const { latestMessageHead: _, ...header } = item("new");
    return {
      conversation: { ...header, alwaysAllowedTools: [] },
      message: userMessage(1, TEXT),
    };
  }),
  listLatest: vi.fn(async () => ({ items, nextCursor: null })),
});

const input = { text: TEXT, attachedMemoId: null };

describe("startConversation", () => {
  it("answers with the conversation it made", async () => {
    const server = setUp(null, []);
    expect(await startConversation(server, input)).toEqual({
      kind: "started",
      conversationId: "new",
    });
    expect(server.listLatest).not.toHaveBeenCalled();
  });

  it.each([lostAnswer(), systemFailure()])(
    "finds what was made though the answer was lost: %s",
    async (error) => {
      const server = setUp(error, [
        item("busy", { messageCount: 2 }),
        item("other", { latestMessageHead: { role: "user", text: "別" } }),
        item("made"),
        item("older"),
      ]);
      expect(await startConversation(server, input)).toEqual({
        kind: "found",
        conversationId: "made",
      });
      expect(server.startConversation).toHaveBeenCalledTimes(1);
    },
  );

  it("fails without asking again when nothing was made", async () => {
    const error = lostAnswer();
    const server = setUp(error, [item("busy", { messageCount: 2 })]);
    expect(await startConversation(server, input)).toEqual({
      kind: "failed",
      error,
    });
    expect(server.startConversation).toHaveBeenCalledTimes(1);
  });

  it("fails when the list cannot be read either", async () => {
    const error = lostAnswer();
    const server = setUp(error, []);
    server.listLatest.mockRejectedValue(lostAnswer());
    expect(await startConversation(server, input)).toEqual({
      kind: "failed",
      error,
    });
  });

  const refusal = (kind: string, code: string) =>
    new AppServerError({ kind, code, message: code } as SerializedError);

  it("tells a missing memo from the rest, without reading the list", async () => {
    const missing = setUp(refusal("notFound", "ATTACHED_MEMO_NOT_FOUND"), []);
    expect(await startConversation(missing, input)).toEqual({
      kind: "memoMissing",
    });
    const off = refusal("forbidden", "BOT_NOT_ENABLED");
    const refused = setUp(off, [item("made")]);
    expect(await startConversation(refused, input)).toEqual({
      kind: "failed",
      error: off,
    });
    expect(refused.listLatest).not.toHaveBeenCalled();
  });
});
