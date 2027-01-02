import {
  isBusinessRuleError,
  isRehydrationError,
} from "@repo/core/domain/error";
import { IdentityErrorCode } from "@repo/core/domain/identity/errorCode";
import { AiOperation } from "@repo/core/domain/identity/valueObject";
import { MemoErrorCode } from "@repo/core/domain/memo/errorCode";
import { describe, expect, it } from "vitest";
import {
  type AssistantMessage,
  Conversation,
  type ConversationTail,
  type FirstUserMessage,
  type FollowingUserMessage,
  type OpenToolCallState,
  type ToolCallDraft,
} from "../entity";
import { BotErrorCode } from "../errorCode";
import type {
  ConversationDigestSummary,
  ConversationMessageSummary,
} from "../ports/conversationRepository";
import {
  ApprovableAiOperationName,
  ConversationMessageId,
  MessageSeq,
  RecordedToolName,
  ToolCallId,
} from "../valueObject";

const NOW = new Date("2026-09-08T00:00:00.000Z");
const LATER = new Date("2026-09-08T01:00:00.000Z");

function businessCodeOf(fn: () => unknown): string | null {
  try {
    fn();
  } catch (error) {
    if (isBusinessRuleError(error)) return error.code;
    throw error;
  }
  return null;
}

function start(attachedMemoId: string | null = null) {
  return Conversation.start(
    {
      id: "conv-1",
      userId: "user-1",
      firstMessageId: "m-1",
      text: "読書メモを整理したい",
      attachedMemoId,
    },
    NOW,
  );
}

function conversationOf(
  overrides: Partial<Pick<Conversation, "messageCount" | "version">> = {},
): Conversation {
  return { ...start().conversation, ...overrides };
}

const AFTER_USER: ConversationTail = { lastRole: "user" };

function afterAssistant(
  toolCallCount: number,
  open: readonly OpenToolCallState[] = [],
): ConversationTail {
  return {
    lastRole: "assistant",
    toolCallCount,
    openToolCalls: open.map((state, index) => ({
      id: ToolCallId.create(`open-${index}`),
      state,
    })),
  };
}

const OPEN_STATES: readonly OpenToolCallState[] = [
  { status: "requested" },
  { status: "awaitingApproval", observedTargetVersion: null },
];

function digestThrough(seq: number): ConversationDigestSummary {
  return { coversThroughSeq: MessageSeq.create(seq) };
}

/** Every transition's mark on the root, beside what the transition is about. */
function advanced(
  conversation: Conversation,
  changes: Partial<Conversation> = {},
): Conversation {
  return {
    ...conversation,
    ...changes,
    version: conversation.version + 1,
    updatedAt: LATER,
  };
}

describe("Conversation.start", () => {
  it("is born unnamed at version 0 with the one message at seq 1", () => {
    const { conversation, firstMessage } = start();

    expect(conversation).toEqual({
      id: "conv-1",
      userId: "user-1",
      title: null,
      alwaysAllowedTools: new Set(),
      messageCount: 1,
      version: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(firstMessage).toEqual({
      id: "m-1",
      conversationId: "conv-1",
      seq: 1,
      createdAt: NOW,
      role: "user",
      position: "first",
      text: "読書メモを整理したい",
      attachment: null,
    });
  });

  it("attaches a memo by id", () => {
    expect(start("memo-1").firstMessage.attachment).toEqual({
      kind: "memo",
      memoId: "memo-1",
    });
  });

  it("validates each raw value", () => {
    const params = {
      id: "conv-1",
      userId: "user-1",
      firstMessageId: "m-1",
      text: "a",
      attachedMemoId: null,
    };
    const codeFor = (overrides: Partial<Record<keyof typeof params, string>>) =>
      businessCodeOf(() =>
        Conversation.start({ ...params, ...overrides }, NOW),
      );

    expect(codeFor({ id: "" })).toBe(BotErrorCode.InvalidConversationId);
    expect(codeFor({ userId: "" })).toBe(IdentityErrorCode.InvalidUserId);
    expect(codeFor({ firstMessageId: "" })).toBe(BotErrorCode.InvalidMessageId);
    expect(codeFor({ text: "  " })).toBe(BotErrorCode.EmptyUserMessage);
    expect(codeFor({ text: "x".repeat(20_001) })).toBe(
      BotErrorCode.UserMessageTooLong,
    );
    expect(codeFor({ attachedMemoId: " " })).toBe(MemoErrorCode.InvalidId);
  });
});

describe("Conversation.appendUserMessage", () => {
  const append = (
    conversation: Conversation,
    tail: ConversationTail,
    text = "続けて",
  ) =>
    Conversation.appendUserMessage(
      conversation,
      tail,
      { messageId: "m-3", text },
      LATER,
    );

  it("follows a bot message without tool calls, with nothing to cancel", () => {
    const conversation = conversationOf({ messageCount: 2, version: 3 });
    const result = append(conversation, afterAssistant(0));

    expect(result.conversation).toEqual(
      advanced(conversation, { messageCount: 3 }),
    );
    expect(result.message).toEqual({
      id: "m-3",
      conversationId: "conv-1",
      seq: 3,
      createdAt: LATER,
      role: "user",
      position: "following",
      text: "続けて",
    });
    expect(result.cancelled).toEqual([]);
  });

  it("cancels every tool call left open, requested and awaiting alike", () => {
    const result = append(
      conversationOf({ messageCount: 2 }),
      afterAssistant(3, OPEN_STATES),
    );
    expect(result.cancelled).toEqual([
      { id: "open-0", state: { status: "cancelled", settledAt: LATER } },
      { id: "open-1", state: { status: "cancelled", settledAt: LATER } },
    ]);
  });

  it("refuses to follow a user message", () => {
    expect(businessCodeOf(() => append(conversationOf(), AFTER_USER))).toBe(
      BotErrorCode.UnexpectedUserMessage,
    );
  });

  it("validates the text and the id", () => {
    const conversation = conversationOf({ messageCount: 2 });
    const tail = afterAssistant(0);
    expect(businessCodeOf(() => append(conversation, tail, ""))).toBe(
      BotErrorCode.EmptyUserMessage,
    );
    expect(
      businessCodeOf(() => append(conversation, tail, "x".repeat(20_001))),
    ).toBe(BotErrorCode.UserMessageTooLong);
    expect(
      businessCodeOf(() =>
        Conversation.appendUserMessage(
          conversation,
          tail,
          { messageId: " ", text: "a" },
          LATER,
        ),
      ),
    ).toBe(BotErrorCode.InvalidMessageId);
  });
});

describe("Conversation.appendAssistantMessage", () => {
  const BASE = {
    messageId: "m-2",
    provider: "anthropic",
    model: "claude-sonnet-4-5",
    text: "",
    body: { completion: "complete", toolCalls: [] },
  } as const;
  type Params = Parameters<typeof Conversation.appendAssistantMessage>[2];
  const append = (
    conversation: Conversation,
    tail: ConversationTail,
    overrides: Partial<Params> = {},
  ) =>
    Conversation.appendAssistantMessage(
      conversation,
      tail,
      { ...BASE, ...overrides },
      LATER,
    );
  const drafts = (count: number): readonly ToolCallDraft[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `tc-${index}`,
      tool: "search",
      input: "{}",
      conformance: "conforms",
    }));

  it("records a reply's tool calls in order, none of them executed", () => {
    const conversation = conversationOf({ version: 1 });
    const { conversation: next, message } = append(conversation, AFTER_USER, {
      body: {
        completion: "complete",
        toolCalls: [
          {
            id: "tc-a",
            tool: "search",
            input: '{"keyword":"本"}',
            conformance: "conforms",
          },
          {
            id: "tc-b",
            tool: "post_memo",
            input: '{"body":"x"}',
            conformance: "conforms",
          },
        ],
      },
    });

    expect(next).toEqual(advanced(conversation, { messageCount: 2 }));
    expect(message).toEqual({
      id: "m-2",
      conversationId: "conv-1",
      seq: 2,
      createdAt: LATER,
      role: "assistant",
      text: "",
      provider: "anthropic",
      model: "claude-sonnet-4-5",
      completion: "complete",
      toolCalls: [
        {
          id: "tc-a",
          messageId: "m-2",
          ordinal: 0,
          tool: "search",
          input: '{"keyword":"本"}',
          requestedAt: LATER,
          state: { status: "requested" },
        },
        {
          id: "tc-b",
          messageId: "m-2",
          ordinal: 1,
          tool: "post_memo",
          input: '{"body":"x"}',
          requestedAt: LATER,
          state: { status: "requested" },
        },
      ],
    });
  });

  it("fails a nonconforming tool call alone; the message and its neighbours stand", () => {
    const { message } = append(conversationOf(), AFTER_USER, {
      body: {
        completion: "complete",
        toolCalls: [
          ...drafts(1),
          {
            id: "tc-x",
            tool: "update_memo",
            input: '{"foo":1}',
            conformance: "violates",
            violation: "body: required",
          },
        ],
      },
    });
    expect(
      message.toolCalls.map(({ ordinal, state }) => ({ ordinal, state })),
    ).toEqual([
      { ordinal: 0, state: { status: "requested" } },
      {
        ordinal: 1,
        state: {
          status: "failed",
          error: {
            kind: "validation",
            code: "TOOL_INPUT_SCHEMA_VIOLATION",
            message: "body: required",
          },
          settledAt: LATER,
        },
      },
    ]);
  });

  it("keeps a stopped message's text and no tool call", () => {
    const { message } = append(conversationOf(), AFTER_USER, {
      text: "途中まで",
      body: { completion: "stopped" },
    });
    expect(message).toMatchObject({
      completion: "stopped",
      text: "途中まで",
      toolCalls: [],
    });
  });

  it("continues from a bot message whose tool calls have all settled", () => {
    const conversation = conversationOf({ messageCount: 2 });
    expect(append(conversation, afterAssistant(2)).message.seq).toBe(3);
  });

  it.each(OPEN_STATES)(
    "refuses to follow a tool call still $status",
    (state) => {
      expect(
        businessCodeOf(() =>
          append(
            conversationOf({ messageCount: 2 }),
            afterAssistant(2, [state]),
          ),
        ),
      ).toBe(BotErrorCode.PendingToolCalls);
    },
  );

  it("refuses to follow a bot message without tool calls", () => {
    expect(
      businessCodeOf(() =>
        append(conversationOf({ messageCount: 2 }), afterAssistant(0)),
      ),
    ).toBe(BotErrorCode.UnexpectedAssistantMessage);
  });

  it("takes 16 tool calls, numbered 0 to 15, and refuses 17", () => {
    const withCalls = (count: number) =>
      append(conversationOf(), AFTER_USER, {
        body: { completion: "complete", toolCalls: drafts(count) },
      });
    expect(
      withCalls(16).message.toolCalls.map((toolCall) => toolCall.ordinal),
    ).toEqual(Array.from({ length: 16 }, (_, index) => index));
    expect(businessCodeOf(() => withCalls(17))).toBe(
      BotErrorCode.TooManyToolCalls,
    );
  });

  it("bounds the inputs of one message together, in bytes", () => {
    const withInputs = (...bytes: number[]) =>
      append(conversationOf(), AFTER_USER, {
        body: {
          completion: "complete",
          toolCalls: bytes.map((size, index) => ({
            id: `t${index}`,
            tool: "get",
            input: `"${"a".repeat(size - 2)}"`,
            conformance: "conforms",
          })),
        },
      });
    expect(
      withInputs(1_800_000, 1_800_000, 400_000).message.toolCalls,
    ).toHaveLength(3);
    expect(
      businessCodeOf(() => withInputs(1_800_000, 1_800_000, 400_001)),
    ).toBe(BotErrorCode.ToolCallInputTooLarge);
  });

  it("validates each raw value", () => {
    const codeFor = (overrides: Partial<Params>) =>
      businessCodeOf(() => append(conversationOf(), AFTER_USER, overrides));

    expect(codeFor({ messageId: "" })).toBe(BotErrorCode.InvalidMessageId);
    expect(codeFor({ provider: "mistral" })).toBe(
      BotErrorCode.UnsupportedProvider,
    );
    expect(codeFor({ model: "" })).toBe(BotErrorCode.InvalidModelName);
    expect(codeFor({ text: "x".repeat(100_001) })).toBe(
      BotErrorCode.AssistantMessageTooLong,
    );
    expect(
      codeFor({
        body: {
          completion: "complete",
          toolCalls: [
            { id: "t", tool: "purge", input: "{}", conformance: "conforms" },
          ],
        },
      }),
    ).toBe(IdentityErrorCode.UnknownAiOperation);
  });
});

function assistantAt(
  seq: number,
): ConversationMessageSummary & { role: "assistant" } {
  return {
    id: ConversationMessageId.create(`m-${seq}`),
    seq: MessageSeq.create(seq),
    role: "assistant",
  };
}

describe("Conversation.rewind", () => {
  it("drops the target and what follows, leaving the count just before it", () => {
    const conversation = conversationOf({ messageCount: 4, version: 6 });
    expect(
      Conversation.rewind(conversation, assistantAt(2), null, LATER),
    ).toEqual({
      conversation: advanced(conversation, { messageCount: 1 }),
      removeFromSeq: 2,
      discardDigest: false,
    });
  });

  it("frees the target's seq for the regenerated message", () => {
    const { conversation } = Conversation.rewind(
      conversationOf({ messageCount: 4 }),
      assistantAt(4),
      null,
      LATER,
    );
    const { message } = Conversation.appendAssistantMessage(
      conversation,
      AFTER_USER,
      {
        messageId: "m-4b",
        provider: "openai",
        model: "gpt",
        text: "a",
        body: { completion: "complete", toolCalls: [] },
      },
      LATER,
    );
    expect(message.seq).toBe(4);
  });

  it.each([
    [3, false],
    [4, true],
    [5, true],
  ])(
    "from seq 4, a digest through seq %i is discarded: %s",
    (through, discardDigest) => {
      expect(
        Conversation.rewind(
          conversationOf({ messageCount: 6 }),
          assistantAt(4),
          digestThrough(through),
          LATER,
        ).discardDigest,
      ).toBe(discardDigest);
    },
  );
});

describe("Conversation.editUserMessage", () => {
  const followingAt3: ConversationMessageSummary & { role: "user" } = {
    id: ConversationMessageId.create("m-3"),
    seq: MessageSeq.create(3),
    role: "user",
    position: "following",
  };
  const edit = (
    target: ConversationMessageSummary & { role: "user" },
    digest: ConversationDigestSummary | null = null,
    text = "言い直し",
  ) =>
    Conversation.editUserMessage(
      conversationOf({ messageCount: 4, version: 8 }),
      target,
      digest,
      { messageId: "m-3b", text },
      LATER,
    );

  it("puts a new message at the target's seq and drops the rest", () => {
    expect(edit(followingAt3)).toEqual({
      conversation: advanced(conversationOf({ messageCount: 4, version: 8 }), {
        messageCount: 3,
      }),
      removeFromSeq: 3,
      message: {
        id: "m-3b",
        conversationId: "conv-1",
        seq: 3,
        createdAt: LATER,
        role: "user",
        position: "following",
        text: "言い直し",
      },
      discardDigest: false,
    });
  });

  it.each(["memo-1", null])(
    "hands the first message's attachment (%s) on",
    (attachedMemoId) => {
      const { firstMessage } = start(attachedMemoId);
      const result = edit(firstMessage);

      expect(result.conversation.messageCount).toBe(1);
      expect(result.removeFromSeq).toBe(1);
      expect(result.message).toEqual({
        ...firstMessage,
        id: "m-3b",
        text: "言い直し",
        createdAt: LATER,
      });
    },
  );

  it.each([
    [2, false],
    [3, true],
    [4, true],
  ])(
    "from seq 3, a digest through seq %i is discarded: %s",
    (through, discardDigest) => {
      expect(edit(followingAt3, digestThrough(through)).discardDigest).toBe(
        discardDigest,
      );
    },
  );

  it("validates the new text", () => {
    expect(businessCodeOf(() => edit(followingAt3, null, " "))).toBe(
      BotErrorCode.EmptyUserMessage,
    );
    expect(
      businessCodeOf(() => edit(followingAt3, null, "x".repeat(20_001))),
    ).toBe(BotErrorCode.UserMessageTooLong);
  });
});

describe("Conversation.compact", () => {
  const SIX = conversationOf({ messageCount: 6, version: 10 });
  const compact = (
    overrides: Partial<Parameters<typeof Conversation.compact>[3]> = {},
    current: ConversationDigestSummary | null = null,
    tail: ConversationTail = afterAssistant(0),
  ) =>
    Conversation.compact(
      SIX,
      tail,
      current,
      {
        coversThroughSeq: 4,
        text: "これまでの相談の要約",
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        ...overrides,
      },
      LATER,
    );

  it("records the digest and leaves the messages counted as they were", () => {
    expect(compact()).toEqual({
      conversation: advanced(SIX),
      digest: {
        text: "これまでの相談の要約",
        coversThroughSeq: 4,
        provider: "anthropic",
        model: "claude-sonnet-4-5",
        createdAt: LATER,
      },
    });
  });

  it.each([1, 6])("covers from seq 1 through %i", (coversThroughSeq) => {
    expect(compact({ coversThroughSeq }).digest.coversThroughSeq).toBe(
      coversThroughSeq,
    );
  });

  it.each([0, -1, 7])("refuses a range through %i", (coversThroughSeq) => {
    expect(businessCodeOf(() => compact({ coversThroughSeq }))).toBe(
      BotErrorCode.DigestRangeOutOfBounds,
    );
  });

  it.each([1.5, Number.NaN])("refuses %d as a seq", (coversThroughSeq) => {
    expect(businessCodeOf(() => compact({ coversThroughSeq }))).toBe(
      BotErrorCode.InvalidMessageSeq,
    );
  });

  it("only moves an existing digest forward", () => {
    const current = digestThrough(4);
    expect(
      compact({ coversThroughSeq: 5 }, current).digest.coversThroughSeq,
    ).toBe(5);
    for (const coversThroughSeq of [4, 3]) {
      expect(businessCodeOf(() => compact({ coversThroughSeq }, current))).toBe(
        BotErrorCode.DigestRangeOutOfBounds,
      );
    }
  });

  it.each(OPEN_STATES)(
    "stops short of a last message with a tool call still $status",
    (state) => {
      const tail = afterAssistant(2, [state]);
      expect(
        businessCodeOf(() => compact({ coversThroughSeq: 6 }, null, tail)),
      ).toBe(BotErrorCode.DigestCoversOpenToolCalls);
      expect(
        compact({ coversThroughSeq: 5 }, null, tail).digest.coversThroughSeq,
      ).toBe(5);
    },
  );

  it("covers a last message that is the user's, or whose tool calls settled", () => {
    for (const tail of [AFTER_USER, afterAssistant(2)]) {
      expect(
        compact({ coversThroughSeq: 6 }, null, tail).digest.coversThroughSeq,
      ).toBe(6);
    }
  });

  it("validates each raw value", () => {
    expect(businessCodeOf(() => compact({ text: "  " }))).toBe(
      BotErrorCode.EmptyDigest,
    );
    expect(businessCodeOf(() => compact({ text: "x".repeat(100_001) }))).toBe(
      BotErrorCode.DigestTooLong,
    );
    expect(businessCodeOf(() => compact({ provider: "mistral" }))).toBe(
      BotErrorCode.UnsupportedProvider,
    );
    expect(businessCodeOf(() => compact({ model: " " }))).toBe(
      BotErrorCode.InvalidModelName,
    );
  });
});

it("Conversation.recordToolCallProgress moves the version and updatedAt alone", () => {
  const conversation = conversationOf({ messageCount: 2, version: 5 });
  expect(Conversation.recordToolCallProgress(conversation, LATER)).toEqual(
    advanced(conversation),
  );
});

describe("Conversation.allowAlways", () => {
  it.each(AiOperation.names)(
    "adds %s exactly when it is not a read",
    (name) => {
      const conversation = conversationOf();
      const next = Conversation.allowAlways(
        conversation,
        RecordedToolName.of(name),
        LATER,
      );
      const approvable = ApprovableAiOperationName.narrow(name);
      if (approvable === null) {
        expect(next).toBe(conversation);
      } else {
        expect(next).toEqual(
          advanced(conversation, { alwaysAllowedTools: new Set([approvable]) }),
        );
      }
    },
  );

  it("adds to the names already there, on a set of its own", () => {
    const first = Conversation.allowAlways(
      conversationOf(),
      RecordedToolName.of("post_memo"),
      NOW,
    );
    const second = Conversation.allowAlways(
      first,
      RecordedToolName.of("delete"),
      LATER,
    );
    expect(second.alwaysAllowedTools).toEqual(new Set(["post_memo", "delete"]));
    expect(first.alwaysAllowedTools).toEqual(new Set(["post_memo"]));
  });

  it("returns the same conversation for a name already allowed", () => {
    const allowed = Conversation.allowAlways(
      conversationOf(),
      RecordedToolName.of("post_memo"),
      NOW,
    );
    expect(
      Conversation.allowAlways(
        allowed,
        RecordedToolName.of("post_memo"),
        LATER,
      ),
    ).toBe(allowed);
  });

  it("returns the same conversation for a name the catalogue dropped", () => {
    const conversation = conversationOf();
    expect(
      Conversation.allowAlways(
        conversation,
        RecordedToolName.reconstruct("archive_memo"),
        LATER,
      ),
    ).toBe(conversation);
  });
});

describe("naming", () => {
  it("rename overwrites whatever title there is", () => {
    const named = Conversation.rename(conversationOf(), "メモ整理の相談", NOW);
    const renamed = Conversation.rename(named, "本の整理", LATER);
    expect(renamed).toEqual(advanced(named, { title: renamed.title }));
    expect(renamed.title).toBe("本の整理");
  });

  it("rename validates the title", () => {
    expect(
      businessCodeOf(() => Conversation.rename(conversationOf(), " ", LATER)),
    ).toBe(BotErrorCode.EmptyConversationTitle);
  });

  it("a generated title names an unnamed conversation", () => {
    const conversation = conversationOf({ version: 2 });
    const applied = Conversation.applyGeneratedTitle(
      conversation,
      "メモ整理の相談",
      LATER,
    );
    expect(applied?.title).toBe("メモ整理の相談");
    expect(applied).toMatchObject({ version: 3, updatedAt: LATER });
  });

  it("a generated title never replaces one, and there is nothing to write", () => {
    const named = Conversation.rename(conversationOf(), "本の整理", NOW);
    expect(
      Conversation.applyGeneratedTitle(named, "メモ整理の相談", LATER),
    ).toBeNull();
  });

  it("a generated title is validated", () => {
    expect(
      businessCodeOf(() =>
        Conversation.applyGeneratedTitle(conversationOf(), "a\nb", LATER),
      ),
    ).toBe(BotErrorCode.ConversationTitleMultiline);
  });
});

describe("Conversation.reconstruct", () => {
  const ROW = {
    id: "conv-1",
    userId: "user-1",
    title: "本の整理",
    alwaysAllowedTools: ["post_memo", "delete"],
    messageCount: 4,
    version: 9,
    createdAt: NOW,
    updatedAt: LATER,
  };

  it("rebuilds the persisted root", () => {
    expect(Conversation.reconstruct(ROW)).toEqual({
      ...ROW,
      alwaysAllowedTools: new Set(["post_memo", "delete"]),
    });
    expect(Conversation.reconstruct({ ...ROW, title: null }).title).toBeNull();
  });

  it("drops always-allowed names that are unknown or read now", () => {
    expect(
      Conversation.reconstruct({
        ...ROW,
        alwaysAllowedTools: ["archive_memo", "search", "update_memo", ""],
      }).alwaysAllowedTools,
    ).toEqual(new Set(["update_memo"]));
  });

  it("re-validates the columns", () => {
    const refuses = (overrides: Partial<typeof ROW>) =>
      businessCodeOf(() => Conversation.reconstruct({ ...ROW, ...overrides }));
    expect(refuses({ id: "" })).toBe(BotErrorCode.InvalidConversationId);
    expect(refuses({ title: "x".repeat(101) })).toBe(
      BotErrorCode.ConversationTitleTooLong,
    );
  });

  it.each([0, 1.5])("reports a message count of %d as broken", (count) => {
    let caught: unknown = null;
    try {
      Conversation.reconstruct({ ...ROW, messageCount: count });
    } catch (error) {
      caught = error;
    }
    expect(isRehydrationError(caught)).toBe(true);
  });
});

it("the message types leave no room for a misplaced attachment or tool call", () => {
  type Has<T, K extends string> = K extends keyof T ? true : false;
  const attachable: [
    Has<FirstUserMessage, "attachment">,
    Has<FollowingUserMessage, "attachment">,
    Has<AssistantMessage, "attachment">,
  ] = [true, false, false];
  type StoppedCalls = Extract<
    AssistantMessage,
    { completion: "stopped" }
  >["toolCalls"];
  // @ts-expect-error a stopped message has no first tool call
  type FirstStoppedCall = StoppedCalls[0];
  const none: StoppedCalls & readonly FirstStoppedCall[] = [];
  expect([attachable, none]).toEqual([[true, false, false], []]);
});
