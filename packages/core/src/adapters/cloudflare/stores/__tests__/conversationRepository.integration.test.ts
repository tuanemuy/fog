import {
  isConflictError,
  isSystemError,
  isValidationError,
  SystemErrorCode,
} from "@repo/core/application/errors";
import {
  type AssistantMessage,
  BotSettings,
  Conversation,
  type ConversationMessage,
  type ConversationTail,
  type ToolCallDraft,
  ToolCallTransition,
} from "@repo/core/domain/bot/entity";
import type { ConversationRepository } from "@repo/core/domain/bot/ports/conversationRepository";
import {
  ConversationId,
  ConversationListCursor,
  ConversationMessageId,
  GuidanceRevision,
  MessageSeq,
  ToolCallError,
  ToolCallId,
  ToolCallOutput,
} from "@repo/core/domain/bot/valueObject";
import type { ExpectedVersion } from "@repo/core/domain/common/transactionalRepository";
import { isCodedError } from "@repo/core/lib/error";
import { describe, expect, it } from "vitest";
import {
  inUserDataStorage,
  withUserDataContext,
} from "../../__tests__/helpers";
import {
  expectIndexSeek,
  expectOrderedIndexWalk,
  queryPlan,
} from "../../__tests__/planAssertions";
import {
  createTestContainer,
  registerTestUser,
} from "../../__tests__/testContainer";
import {
  CONVERSATION_STATEMENTS,
  MESSAGE_PAGE_MAX_BYTES,
} from "../conversationRepository";

const T0 = Date.parse("2026-12-01T00:00:00.000Z");
const at = (seconds: number) => new Date(T0 + seconds * 1000);
const token = (version: number) => version as ExpectedVersion<Conversation>;

const newUser = async (): Promise<string> =>
  (await registerTestUser(createTestContainer())).userId;

const inRepository = <T>(
  userId: string,
  fn: (
    repository: ConversationRepository,
  ) => T extends Promise<unknown> ? never : T,
) => withUserDataContext<T>(userId, (ctx) => fn(ctx.conversationRepository));

function codeOf(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    if (isCodedError(error)) return error.code;
    throw error;
  }
  return null;
}

function start(
  repository: ConversationRepository,
  userId: string,
  id: string,
  params: { text?: string; memoId?: string; now?: Date } = {},
): Conversation {
  const { conversation, firstMessage } = Conversation.start(
    {
      id,
      userId,
      firstMessageId: `${id}-m1`,
      text: params.text ?? `hello from ${id}`,
      attachedMemoId: params.memoId ?? null,
    },
    params.now ?? at(0),
  );
  repository.insert(conversation);
  repository.insertMessage(firstMessage);
  return conversation;
}

const AFTER_USER: ConversationTail = { lastRole: "user" };
const AFTER_SETTLED: ConversationTail = {
  lastRole: "assistant",
  toolCallCount: 1,
  openToolCalls: [],
};

const draft = (
  id: string,
  overrides: Partial<{ tool: string; input: string }> = {},
): ToolCallDraft => ({
  id,
  tool: overrides.tool ?? "get",
  input: overrides.input ?? '{"id":"x"}',
  conformance: "conforms",
});

function reply(
  repository: ConversationRepository,
  conversation: Conversation,
  params: {
    text?: string;
    toolCalls?: readonly ToolCallDraft[];
    stopped?: boolean;
    tail?: ConversationTail;
  } = {},
): { conversation: Conversation; message: AssistantMessage } {
  const next = Conversation.appendAssistantMessage(
    conversation,
    params.tail ?? AFTER_USER,
    {
      messageId: `${conversation.id}-m${conversation.messageCount + 1}`,
      provider: "anthropic",
      model: "claude-x",
      text: params.text ?? "an answer",
      body: params.stopped
        ? { completion: "stopped" }
        : { completion: "complete", toolCalls: params.toolCalls ?? [] },
    },
    at(conversation.messageCount),
  );
  repository.save(next.conversation, token(conversation.version));
  repository.insertMessage(next.message);
  return next;
}

const CHILD_TABLES = [
  "conversation_messages",
  "conversation_tool_calls",
  "conversation_tool_outputs",
  "conversation_digests",
] as const;

const countRows = (userId: string) =>
  inUserDataStorage(userId, (sql) =>
    Object.fromEntries(
      ["conversations", ...CHILD_TABLES].map((table) => [
        table,
        sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).one().n,
      ]),
    ),
  );

const readAll = (repository: ConversationRepository, id: string) =>
  repository.listMessagePage(ConversationId.create(id), {
    beforeSeq: null,
    limit: 100,
  }).items;

describe("ConversationRepository", () => {
  it("round-trips the root, its always-allowed names included", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      const started = start(repository, userId, "c1");
      const renamed = Conversation.rename(started, "週末の予定", at(5));
      const next: Conversation = {
        ...renamed,
        alwaysAllowedTools: new Set(["post_memo", "delete"]),
      };
      repository.save(next, token(0));

      expect(repository.findById(ConversationId.create("c1"))).toEqual({
        entity: next,
        expectedVersion: 1,
      });
      expect(repository.findById(ConversationId.create("c2"))).toBeNull();
      expect(repository.count()).toBe(1);
    });
  });

  it("refuses a stale token on save and delete, leaving everything in place", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      const started = start(repository, userId, "c1");
      repository.save(Conversation.rename(started, "a", at(1)), token(0));
    });

    for (const write of [
      (repository: ConversationRepository) =>
        repository.save(
          Conversation.rename(start(repository, userId, "other"), "b", at(2)),
          token(9),
        ),
      (repository: ConversationRepository) =>
        repository.delete(ConversationId.create("c1"), token(0)),
    ]) {
      const error = await inRepository(userId, write).then(
        () => null,
        (thrown: unknown) => thrown,
      );
      expect(isConflictError(error)).toBe(true);
    }
    expect(await countRows(userId)).toMatchObject({
      conversations: 1,
      conversation_messages: 1,
    });
  });

  it("round-trips every kind of message and every state of a tool call", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      const started = start(repository, userId, "c1", { memoId: "memo-1" });
      const { conversation, message } = reply(repository, started, {
        toolCalls: [
          draft("t-requested"),
          draft("t-waiting", { tool: "update_memo" }),
          draft("t-waiting-no-target", { tool: "post_memo" }),
          draft("t-completed"),
          draft("t-failed"),
          draft("t-rejected", { tool: "delete" }),
          draft("t-rejected-plain", { tool: "delete" }),
          draft("t-cancelled"),
          {
            id: "t-invalid",
            tool: "get",
            input: "{}",
            conformance: "violates",
            violation: "id: Required",
          },
        ],
      });
      const requested = { status: "requested" } as const;
      const waiting = ToolCallTransition.awaitApproval(requested, 3);
      const states = {
        "t-waiting": waiting,
        "t-waiting-no-target": ToolCallTransition.awaitApproval(
          requested,
          null,
        ),
        "t-completed": ToolCallTransition.complete(
          requested,
          { content: '{"a":1', truncated: true },
          at(10),
        ),
        "t-failed": ToolCallTransition.fail(
          waiting,
          ToolCallError.of({ kind: "notFound", code: null, message: "gone" }),
          at(11),
        ),
        "t-rejected": ToolCallTransition.reject(waiting, "だめ", at(12)),
        "t-rejected-plain": ToolCallTransition.reject(waiting, null, at(12)),
        "t-cancelled": ToolCallTransition.cancel(waiting, at(13)),
      };
      for (const [id, state] of Object.entries(states)) {
        repository.saveToolCallState(ToolCallId.create(id), waiting);
        repository.saveToolCallState(ToolCallId.create(id), state);
      }
      const settled: AssistantMessage = {
        ...message,
        completion: "complete",
        toolCalls: message.toolCalls.map((toolCall) => ({
          ...toolCall,
          state:
            (states as Record<string, (typeof toolCall)["state"]>)[
              toolCall.id
            ] ?? toolCall.state,
        })),
      };

      const appended = Conversation.appendUserMessage(
        conversation,
        AFTER_SETTLED,
        { messageId: "c1-m3", text: "続けて" },
        at(20),
      );
      repository.save(appended.conversation, token(conversation.version));
      repository.insertMessage(appended.message);
      const { message: stopped } = reply(repository, appended.conversation, {
        stopped: true,
        text: "",
      });

      expect(readAll(repository, "c1")).toEqual<ConversationMessage[]>([
        {
          id: ConversationMessageId.create("c1-m1"),
          conversationId: ConversationId.create("c1"),
          seq: MessageSeq.first(),
          createdAt: at(0),
          role: "user",
          position: "first",
          text: "hello from c1",
          attachment: { kind: "memo", memoId: "memo-1" },
        } as ConversationMessage,
        settled,
        appended.message,
        stopped,
      ]);

      const c1 = ConversationId.create("c1");
      expect(
        repository.findToolCall(c1, ToolCallId.create("t-completed")),
      ).toEqual({
        toolCall: settled.toolCalls[3],
        issuedBy: {
          id: "c1-m2",
          seq: 2,
          provider: "anthropic",
          model: "claude-x",
        },
      });
      expect(repository.listOpenToolCallSummaries(c1)).toEqual([
        { id: "t-requested", state: requested },
        { id: "t-waiting", state: waiting },
        {
          id: "t-waiting-no-target",
          state: { status: "awaitingApproval", observedTargetVersion: null },
        },
      ]);
      expect(
        repository.countToolCalls(c1, ConversationMessageId.create("c1-m2")),
      ).toBe(9);
      expect(
        repository.countToolCalls(c1, ConversationMessageId.create("c1-m1")),
      ).toBe(0);
    });
  });

  it("reads names that have since left the catalogue and the providers", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      reply(repository, start(repository, userId, "c1"), {
        toolCalls: [draft("t1")],
      });
    });
    await inUserDataStorage(userId, (sql) => {
      sql.exec("UPDATE conversation_tool_calls SET tool = 'old_tool'");
      sql.exec(
        "UPDATE conversation_messages SET provider = 'mistral' WHERE seq = 2",
      );
      sql.exec(
        `UPDATE conversations SET always_allowed_tools = '["old_tool","get","delete"]'`,
      );
    });
    await inRepository(userId, (repository) => {
      const [, message] = readAll(repository, "c1");
      expect(message).toMatchObject({
        provider: "mistral",
        toolCalls: [{ tool: "old_tool" }],
      });
      expect(
        repository.findById(ConversationId.create("c1"))?.entity
          .alwaysAllowedTools,
      ).toEqual(new Set(["delete"]));
    });
  });

  it("reports a row the value objects refuse as a data integrity failure", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      reply(repository, start(repository, userId, "c1"), {
        toolCalls: [draft("t1")],
      });
    });
    const integrityFailure = async (
      corrupt: string,
      read: (repository: ConversationRepository) => unknown,
    ) => {
      await inUserDataStorage(userId, (sql) => {
        sql.exec(corrupt);
      });
      const error = await inRepository(userId, (repository) => {
        read(repository);
      }).then(
        () => null,
        (thrown: unknown) => thrown,
      );
      expect(isSystemError(error) && error.code).toBe(
        SystemErrorCode.DataIntegrityError,
      );
    };

    await integrityFailure(
      "UPDATE conversations SET always_allowed_tools = 'nope'",
      (repository) => repository.findById(ConversationId.create("c1")),
    );
    await integrityFailure(
      "UPDATE conversation_tool_calls SET status = 'completed', settled_at = 1",
      (repository) =>
        repository.findToolCall(
          ConversationId.create("c1"),
          ToolCallId.create("t1"),
        ),
    );
  });

  it("answers nothing for an id of another conversation", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      reply(repository, start(repository, userId, "c1"), {
        toolCalls: [draft("t1")],
      });
      start(repository, userId, "c2");
      const c2 = ConversationId.create("c2");
      const m2 = ConversationMessageId.create("c1-m2");
      expect(repository.findMessageSummary(c2, m2)).toBeNull();
      expect(repository.countToolCalls(c2, m2)).toBe(0);
      expect(repository.findToolCall(c2, ToolCallId.create("t1"))).toBeNull();
      expect(repository.listOpenToolCallSummaries(c2)).toEqual([]);

      const absent = ConversationId.create("absent");
      expect(repository.findLastMessageSummary(absent)).toBeNull();
      expect(repository.findFirstUserMessageHead(absent, 10)).toBeNull();
      expect(readAll(repository, "absent")).toEqual([]);
    });
  });

  it("summarises a message by role and position", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      const started = start(repository, userId, "c1", { memoId: "memo-1" });
      const c1 = ConversationId.create("c1");
      const first = {
        id: "c1-m1",
        seq: 1,
        role: "user",
        position: "first",
        attachment: { kind: "memo", memoId: "memo-1" },
      };
      expect(repository.findLastMessageSummary(c1)).toEqual(first);
      const answered = reply(repository, started, { toolCalls: [draft("t")] });
      expect(repository.findLastMessageSummary(c1)).toEqual({
        id: "c1-m2",
        seq: 2,
        role: "assistant",
      });
      const { message } = Conversation.appendUserMessage(
        answered.conversation,
        AFTER_SETTLED,
        { messageId: "c1-m3", text: "x" },
        at(3),
      );
      repository.insertMessage(message);
      expect(repository.findLastMessageSummary(c1)).toEqual({
        id: "c1-m3",
        seq: 3,
        role: "user",
        position: "following",
      });
      expect(
        repository.findMessageSummary(
          c1,
          ConversationMessageId.create("c1-m1"),
        ),
      ).toEqual(first);
    });
  });

  describe("removal", () => {
    const populate = (userId: string) =>
      inRepository(userId, (repository) => {
        for (const id of ["c1", "c2"]) {
          let { conversation } = reply(
            repository,
            start(repository, userId, id),
            { toolCalls: [draft(`${id}-t2`)] },
          );
          ({ conversation } = reply(repository, conversation, {
            toolCalls: [draft(`${id}-t3`)],
            tail: AFTER_SETTLED,
          }));
          for (const seq of [2, 3]) {
            repository.saveToolCallState(
              ToolCallId.create(`${id}-t${seq}`),
              ToolCallTransition.complete(
                { status: "requested" },
                ToolCallOutput.fromSerialized("{}"),
                at(9),
              ),
            );
          }
          const { digest } = Conversation.compact(
            conversation,
            AFTER_SETTLED,
            null,
            {
              coversThroughSeq: 1,
              text: "summary",
              provider: "openai",
              model: "gpt-x",
            },
            at(9),
          );
          repository.saveDigest(ConversationId.create(id), digest);
        }
      });

    it("removes messages from a seq on with their calls and outputs, not the digest", async () => {
      const userId = await newUser();
      await populate(userId);
      await inRepository(userId, (repository) => {
        const c1 = ConversationId.create("c1");
        repository.removeMessagesFrom(c1, MessageSeq.create(3));
        repository.removeMessagesFrom(c1, MessageSeq.create(9));
        expect(readAll(repository, "c1").map(({ seq }) => seq)).toEqual([1, 2]);
        expect(repository.findDigestSummary(c1)).toEqual({
          coversThroughSeq: 1,
        });
      });
      expect(await countRows(userId)).toEqual({
        conversations: 2,
        conversation_messages: 5,
        conversation_tool_calls: 3,
        conversation_tool_outputs: 3,
        conversation_digests: 2,
      });
    });

    it("deletes a conversation with everything in it and nothing of another", async () => {
      const userId = await newUser();
      await populate(userId);
      await inRepository(userId, (repository) => {
        repository.delete(ConversationId.create("c1"), token(2));
      });
      expect(await countRows(userId)).toEqual({
        conversations: 1,
        conversation_messages: 3,
        conversation_tool_calls: 2,
        conversation_tool_outputs: 2,
        conversation_digests: 1,
      });
    });
  });

  it("keeps one digest per conversation, replacing it whole", async () => {
    const userId = await newUser();
    await inRepository(userId, (repository) => {
      const { conversation } = reply(
        repository,
        start(repository, userId, "c1"),
      );
      const c1 = conversation.id;
      expect(repository.findDigest(c1)).toBeNull();
      expect(repository.findDigestSummary(c1)).toBeNull();
      const digestOf = (
        coversThroughSeq: number,
        text: string,
        provider: string,
      ) =>
        Conversation.compact(
          conversation,
          AFTER_SETTLED,
          null,
          { coversThroughSeq, text, provider, model: `${provider}-model` },
          at(coversThroughSeq),
        ).digest;
      repository.saveDigest(c1, digestOf(1, "first", "openai"));
      const second = digestOf(2, "second", "google");
      repository.saveDigest(c1, second);
      expect(repository.findDigest(c1)).toEqual(second);
      expect(repository.findDigestSummary(c1)).toEqual({ coversThroughSeq: 2 });
      repository.removeDigest(c1);
      repository.removeDigest(c1);
      expect(repository.findDigest(c1)).toBeNull();
    });
  });

  describe("listByUpdatedAt / listOldestByUpdatedAt", () => {
    it("pages newest first, ties by id, each with its heads", async () => {
      const userId = await newUser();
      await inRepository(userId, (repository) => {
        start(repository, userId, "a", { now: at(1) });
        start(repository, userId, "b", { now: at(3), text: "𠮷野家の話" });
        start(repository, userId, "c", { now: at(3) });
        const answered = start(repository, userId, "d", { now: at(0) });
        const { conversation } = reply(repository, answered, {
          text: "𠮷返事です",
        });
        repository.save(
          { ...conversation, version: 2, updatedAt: at(2) },
          token(1),
        );

        const page = (cursor: ConversationListCursor | null) =>
          repository.listByUpdatedAt({
            cursor,
            limit: 2,
            headLength: 3,
            latestMessageHeadLength: 2,
          });
        const first = page(null);
        expect(first.items.map((item) => item.conversation.id)).toEqual([
          "c",
          "b",
        ]);
        expect(first.items[1]).toMatchObject({
          firstUserMessageHead: "𠮷野家",
          latestMessageHead: { role: "user", text: "𠮷野" },
        });
        const second = page(first.nextCursor);
        expect(second.items.map((item) => item.conversation.id)).toEqual([
          "d",
          "a",
        ]);
        expect(second.items[0]).toMatchObject({
          firstUserMessageHead: "hel",
          latestMessageHead: { role: "assistant", text: "𠮷返" },
        });
        expect(second.nextCursor).toBeNull();
        expect(
          repository.findFirstUserMessageHead(ConversationId.create("b"), 3),
        ).toBe("𠮷野家");

        expect(
          repository
            .listOldestByUpdatedAt(3)
            .map(({ entity, expectedVersion }) => [entity.id, expectedVersion]),
        ).toEqual([
          ["a", 0],
          ["d", 2],
          ["b", 0],
        ]);
      });
    });

    it("refuses an undecodable cursor as the caller's bad input", async () => {
      const userId = await newUser();
      await inRepository(userId, (repository) => {
        for (const raw of ["", "!!!", "e30"]) {
          let caught: unknown = null;
          try {
            repository.listByUpdatedAt({
              cursor: ConversationListCursor.create(raw),
              limit: 1,
              headLength: 1,
              latestMessageHeadLength: 1,
            });
          } catch (error) {
            caught = error;
          }
          expect(isValidationError(caught)).toBe(true);
        }
      });
    });
  });

  describe("listMessagePage", () => {
    it("takes the newest below beforeSeq and returns them oldest first", async () => {
      const userId = await newUser();
      await inRepository(userId, (repository) => {
        let conversation = start(repository, userId, "c1");
        for (let i = 0; i < 4; i += 1) {
          ({ conversation } = reply(repository, conversation, {
            tail: AFTER_SETTLED,
          }));
        }
        const page = (beforeSeq: number | null, limit: number) => {
          const { items, hasOlder } = repository.listMessagePage(
            conversation.id,
            {
              beforeSeq:
                beforeSeq === null ? null : MessageSeq.create(beforeSeq),
              limit,
            },
          );
          return [items.map(({ seq }) => seq), hasOlder];
        };
        expect(page(null, 2)).toEqual([[4, 5], true]);
        expect(page(4, 2)).toEqual([[2, 3], true]);
        expect(page(2, 2)).toEqual([[1], false]);
        expect(page(4, 3)).toEqual([[1, 2, 3], false]);
        expect(page(1, 2)).toEqual([[], false]);
      });
    });

    it("cuts past the byte budget, counting text, inputs and outputs, but always returns one", async () => {
      const userId = await newUser();
      const input = `"${"あ".repeat(500_000)}"`; // 1,500,002 bytes
      const output = ToolCallOutput.fromSerialized("x".repeat(499_998));
      await inRepository(userId, (repository) => {
        const seqs = (id: ConversationId) => {
          const { items, hasOlder } = repository.listMessagePage(id, {
            beforeSeq: null,
            limit: 100,
          });
          return [items.map(({ seq }) => seq), hasOlder];
        };
        const populate = (id: string, text: string): Conversation => {
          let conversation = start(repository, userId, id);
          for (const toolCallId of [`${id}-t2`, `${id}-t3`]) {
            ({ conversation } = reply(repository, conversation, {
              tail: AFTER_SETTLED,
              text,
              toolCalls: [draft(toolCallId, { input })],
            }));
            repository.saveToolCallState(
              ToolCallId.create(toolCallId),
              ToolCallTransition.complete(
                { status: "requested" },
                output,
                at(9),
              ),
            );
          }
          return conversation;
        };

        expect(MESSAGE_PAGE_MAX_BYTES).toBe(2 * (1_500_002 + 499_998));
        const exact = populate("c1", "");
        expect(seqs(exact.id)).toEqual([[2, 3], true]);
        expect(seqs(populate("c2", "z").id)).toEqual([[3], true]);

        const { conversation } = reply(repository, exact, {
          tail: AFTER_SETTLED,
          toolCalls: ["t4", "t5"].map((id) => draft(id, { input })),
        });
        repository.saveToolCallState(
          ToolCallId.create("t4"),
          ToolCallTransition.complete({ status: "requested" }, output, at(9)),
        );
        repository.saveToolCallState(
          ToolCallId.create("t5"),
          ToolCallTransition.complete(
            { status: "requested" },
            ToolCallOutput.fromSerialized("x".repeat(500_000)),
            at(9),
          ),
        );
        expect(seqs(conversation.id)).toEqual([[4], true]);
      });
    });
  });

  it("refuses a second message at one seq", async () => {
    const userId = await newUser();
    const error = await inRepository(userId, (repository) => {
      start(repository, userId, "c1");
      const { firstMessage } = Conversation.start(
        {
          id: "c1",
          userId,
          firstMessageId: "again",
          text: "x",
          attachedMemoId: null,
        },
        at(0),
      );
      repository.insertMessage(firstMessage);
    }).then(
      () => null,
      (thrown: unknown) => thrown,
    );
    expect(isSystemError(error) && error.code).toBe(
      SystemErrorCode.DatabaseError,
    );
  });

  it("reads through the indexes spec/database declares", async () => {
    const userId = await newUser();
    await inUserDataStorage(userId, (sql) => {
      const plan = (statement: string) => queryPlan(sql, statement);
      expectOrderedIndexWalk(
        plan(CONVERSATION_STATEMENTS.oldest),
        "conv_updated_idx",
      );
      expectIndexSeek(
        plan(CONVERSATION_STATEMENTS.list(true)),
        "conv_updated_idx",
      );
      expectOrderedIndexWalk(
        plan(CONVERSATION_STATEMENTS.list(false)),
        "conv_updated_idx",
      );
      expectIndexSeek(
        plan(CONVERSATION_STATEMENTS.messageWeights(true)),
        "conv_msgs_seq_uq",
      );
      expectIndexSeek(
        plan(CONVERSATION_STATEMENTS.toolCallsBetween),
        "conv_tc_msg_ord_uq",
      );
      expectIndexSeek(
        plan(CONVERSATION_STATEMENTS.openToolCalls),
        "conv_tc_open_idx",
      );
    });
  });
});

describe("BotSettingsRepository", () => {
  it("holds one row: inserted once, saved on its version alone", async () => {
    const userId = await newUser();
    await withUserDataContext(userId, ({ botSettingsRepository: settings }) => {
      expect(settings.find()).toBeNull();
      const first = BotSettings.customizeSystemPrompt(
        BotSettings.initial(at(0)),
        "丁寧に",
        GuidanceRevision.create(2),
        at(1),
      );
      settings.insert(first);
      expect(settings.find()).toEqual({ entity: first, expectedVersion: 1 });
      expect(codeOf(() => settings.insert(first))).toBe(
        SystemErrorCode.DatabaseError,
      );

      const second = BotSettings.resetSystemPrompt(
        BotSettings.changeApprovalMode(first, "neverAsk", at(2)),
        at(3),
      );
      settings.save(second, 1 as ExpectedVersion<BotSettings>);
      expect(settings.find()).toEqual({ entity: second, expectedVersion: 3 });
      expect(
        codeOf(() => settings.save(second, 1 as ExpectedVersion<BotSettings>)),
      ).toBe("OPTIMISTIC_LOCK_FAILURE");
    });
  });
});
