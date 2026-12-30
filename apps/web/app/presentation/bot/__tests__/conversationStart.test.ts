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
const FIRST = { knownIds: [], unsettled: false };

describe("startConversation", () => {
  it("answers with the conversation it made", async () => {
    const server = setUp(null, []);
    expect(await startConversation(server, input, FIRST)).toEqual({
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
      expect(await startConversation(server, input, FIRST)).toEqual({
        kind: "found",
        conversationId: "made",
      });
      expect(server.startConversation).toHaveBeenCalledTimes(1);
    },
  );

  it("fails without asking again when nothing was made", async () => {
    const error = lostAnswer();
    const server = setUp(error, [item("busy", { messageCount: 2 })]);
    expect(await startConversation(server, input, FIRST)).toEqual({
      kind: "failed",
      error,
    });
    expect(server.startConversation).toHaveBeenCalledTimes(1);
  });

  it("does not take a conversation that was there before for the new one", async () => {
    const error = lostAnswer();
    const server = setUp(error, [item("before")]);
    expect(
      await startConversation(server, input, {
        knownIds: ["before"],
        unsettled: false,
      }),
    ).toEqual({ kind: "failed", error });
  });

  it("leaves it unsettled when the list cannot be read either", async () => {
    const error = lostAnswer();
    const server = setUp(error, []);
    server.listLatest.mockRejectedValue(systemFailure());
    expect(await startConversation(server, input, FIRST)).toEqual({
      kind: "unsettled",
      error,
    });
  });

  describe("sending again what was left unsettled", () => {
    const AGAIN = { knownIds: [], unsettled: true };

    it("opens what was made, without making another", async () => {
      const server = setUp(null, [item("made")]);
      expect(await startConversation(server, input, AGAIN)).toEqual({
        kind: "found",
        conversationId: "made",
      });
      expect(server.startConversation).not.toHaveBeenCalled();
    });

    it("sends when nothing was made", async () => {
      const server = setUp(null, []);
      expect(await startConversation(server, input, AGAIN)).toEqual({
        kind: "started",
        conversationId: "new",
      });
    });

    it("sends nothing while the list still cannot be read", async () => {
      const error = lostAnswer();
      const server = setUp(null, []);
      server.listLatest.mockRejectedValue(error);
      expect(await startConversation(server, input, AGAIN)).toEqual({
        kind: "unsettled",
        error,
      });
      expect(server.startConversation).not.toHaveBeenCalled();
    });
  });

  const refusal = (kind: string, code: string) =>
    new AppServerError({ kind, code, message: code } as SerializedError);

  it("tells a missing memo from the rest, without reading the list", async () => {
    const missing = setUp(refusal("notFound", "ATTACHED_MEMO_NOT_FOUND"), []);
    expect(await startConversation(missing, input, FIRST)).toEqual({
      kind: "memoMissing",
    });
    const off = refusal("forbidden", "BOT_NOT_ENABLED");
    const refused = setUp(off, [item("made")]);
    expect(await startConversation(refused, input, FIRST)).toEqual({
      kind: "failed",
      error: off,
    });
    expect(refused.listLatest).not.toHaveBeenCalled();
  });
});
