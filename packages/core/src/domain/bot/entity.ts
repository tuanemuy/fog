import { BusinessRuleError, RehydrationError } from "@repo/core/domain/error";
import { AiOperation, UserId } from "@repo/core/domain/identity/valueObject";
import { MemoId } from "@repo/core/domain/memo/valueObject";
import { BotErrorCode } from "./errorCode";
import type {
  ConversationDigestSummary,
  ConversationMessageSummary,
  OpenToolCallSummary,
} from "./ports/conversationRepository";
import {
  ApprovableAiOperationName,
  ApprovalMode,
  AssistantMessageText,
  ConversationId,
  ConversationMessageId,
  ConversationTitle,
  DigestText,
  GuidanceRevision,
  MessageSeq,
  ModelName,
  Provider,
  RecordedProvider,
  RecordedToolName,
  RejectionReason,
  SystemPromptText,
  TOOL_CALL_INPUTS_TOTAL_MAX_BYTES,
  ToolCallError,
  ToolCallId,
  ToolCallInput,
  type ToolCallOutput,
  UserMessageText,
} from "./valueObject";

function refuse(code: BotErrorCode, message: string): never {
  throw new BusinessRuleError<BotErrorCode>(code, message);
}

/**
 * The aggregate root. Its messages, tool calls, outputs and digest are not
 * loaded with it; writing any of them goes through a transition here, whose
 * `version` serialises the whole conversation.
 */
export type Conversation = Readonly<{
  id: ConversationId;
  /** The identity of the Durable Object the conversation lives in; never a row filter. */
  userId: UserId;
  /** `null` while unnamed. */
  title: ConversationTitle | null;
  alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName>;
  /** At least 1; the messages' `seq` runs from 1 to it without gaps. */
  messageCount: number;
  version: number;
  createdAt: Date;
  /** Every transition moves it, renaming and compaction included. */
  updatedAt: Date;
}>;

type MessageBase = Readonly<{
  id: ConversationMessageId;
  conversationId: ConversationId;
  seq: MessageSeq;
  createdAt: Date;
}>;

/** By id only: the memo may be in the trash or gone by the time it is read. */
export type MemoAttachment = Readonly<{ kind: "memo"; memoId: MemoId }>;

/** The message at seq 1, the only one that can carry an attachment. */
export type FirstUserMessage = MessageBase &
  Readonly<{
    role: "user";
    position: "first";
    text: UserMessageText;
    attachment: MemoAttachment | null;
  }>;

export type FollowingUserMessage = MessageBase &
  Readonly<{
    role: "user";
    position: "following";
    text: UserMessageText;
  }>;

export type UserMessage = FirstUserMessage | FollowingUserMessage;

/** Bot output, in no provider's own shape. */
export type AssistantMessage = MessageBase &
  Readonly<{
    role: "assistant";
    text: AssistantMessageText;
    provider: RecordedProvider;
    model: ModelName;
  }> &
  (
    | Readonly<{ completion: "complete"; toolCalls: readonly ToolCall[] }>
    | Readonly<{ completion: "stopped"; toolCalls: readonly [] }>
  );

/** Appended and removed, never rewritten. */
export type ConversationMessage = UserMessage | AssistantMessage;

/** Stands in for the messages up to `coversThroughSeq` when a model is called. */
export type ConversationDigest = Readonly<{
  text: DigestText;
  coversThroughSeq: MessageSeq;
  provider: RecordedProvider;
  model: ModelName;
  createdAt: Date;
}>;

export type ToolCallState =
  | Readonly<{ status: "requested" }>
  | Readonly<{
      status: "awaitingApproval";
      /** The target's `version` when the wait began; `null` for an operation without one. */
      observedTargetVersion: number | null;
    }>
  | Readonly<{ status: "completed"; output: ToolCallOutput; settledAt: Date }>
  | Readonly<{ status: "failed"; error: ToolCallError; settledAt: Date }>
  | Readonly<{
      status: "rejected";
      reason: RejectionReason | null;
      settledAt: Date;
    }>
  | Readonly<{ status: "cancelled"; settledAt: Date }>;

export type RequestedState = Extract<ToolCallState, { status: "requested" }>;
export type AwaitingApprovalState = Extract<
  ToolCallState,
  { status: "awaitingApproval" }
>;
export type CompletedState = Extract<ToolCallState, { status: "completed" }>;
export type FailedState = Extract<ToolCallState, { status: "failed" }>;
export type RejectedState = Extract<ToolCallState, { status: "rejected" }>;
export type CancelledState = Extract<ToolCallState, { status: "cancelled" }>;

export type OpenToolCallState = RequestedState | AwaitingApprovalState;
export type SettledToolCallState = Exclude<ToolCallState, OpenToolCallState>;

export type ToolCall = Readonly<{
  id: ToolCallId;
  messageId: ConversationMessageId;
  /** Position within the message, from 0. */
  ordinal: number;
  tool: RecordedToolName;
  input: ToolCallInput;
  requestedAt: Date;
  state: ToolCallState;
}>;

export type OpenToolCall = ToolCall & Readonly<{ state: OpenToolCallState }>;

type NewToolCallParams = Readonly<{
  id: string;
  messageId: ConversationMessageId;
  ordinal: number;
  tool: string;
  input: string;
}>;

function newToolCall(
  params: NewToolCallParams,
  now: Date,
): Omit<ToolCall, "state"> {
  return {
    id: ToolCallId.create(params.id),
    messageId: params.messageId,
    ordinal: params.ordinal,
    tool: RecordedToolName.of(AiOperation.create(params.tool)),
    input: ToolCallInput.create(params.input),
    requestedAt: now,
  };
}

export const ToolCall = {
  request: (
    params: NewToolCallParams,
    now: Date,
  ): ToolCall & Readonly<{ state: RequestedState }> => ({
    ...newToolCall(params, now),
    state: { status: "requested" },
  }),

  /** An input that missed the operation's schema is born failed; the message stands. */
  recordInvalidInput: (
    params: NewToolCallParams & Readonly<{ violation: string }>,
    now: Date,
  ): ToolCall & Readonly<{ state: FailedState }> => ({
    ...newToolCall(params, now),
    state: {
      status: "failed",
      error: ToolCallError.invalidInput(params.violation),
      settledAt: now,
    },
  }),
};

/**
 * The arrows out of the open states. A settled state is accepted by none of
 * them; what a request against one means is `ToolCallProgress`'s to decide.
 */
export const ToolCallTransition = {
  awaitApproval: (
    _current: RequestedState,
    observedTargetVersion: number | null,
  ): AwaitingApprovalState => ({
    status: "awaitingApproval",
    observedTargetVersion,
  }),

  complete: (
    _current: OpenToolCallState,
    output: ToolCallOutput,
    now: Date,
  ): CompletedState => ({ status: "completed", output, settledAt: now }),

  fail: (
    _current: OpenToolCallState,
    error: ToolCallError,
    now: Date,
  ): FailedState => ({ status: "failed", error, settledAt: now }),

  reject: (
    _current: AwaitingApprovalState,
    reason: string | null,
    now: Date,
  ): RejectedState => ({
    status: "rejected",
    reason: RejectionReason.create(reason),
    settledAt: now,
  }),

  cancel: (_current: OpenToolCallState, now: Date): CancelledState => ({
    status: "cancelled",
    settledAt: now,
  }),
};

/** The last message, as far as deciding what may follow it needs. */
export type ConversationTail =
  | Readonly<{ lastRole: "user" }>
  | Readonly<{
      lastRole: "assistant";
      toolCallCount: number;
      openToolCalls: readonly OpenToolCallSummary[];
    }>;

/** A tool call as the transport boundary sorted it by its input schema. */
export type ToolCallDraft = Readonly<{
  id: string;
  tool: string;
  input: string;
}> &
  (
    | Readonly<{ conformance: "conforms" }>
    | Readonly<{ conformance: "violates"; violation: string }>
  );

export const MAX_TOOL_CALLS_PER_MESSAGE = 16;

function draftToToolCall(
  draft: ToolCallDraft,
  messageId: ConversationMessageId,
  ordinal: number,
  now: Date,
): ToolCall {
  const { id, tool, input } = draft;
  const params = { id, messageId, ordinal, tool, input };
  return draft.conformance === "conforms"
    ? ToolCall.request(params, now)
    : ToolCall.recordInvalidInput(
        { ...params, violation: draft.violation },
        now,
      );
}

/** @throws BusinessRuleError `TooManyToolCalls` / `ToolCallInputTooLarge` for the message as a whole. */
function draftsToToolCalls(
  drafts: readonly ToolCallDraft[],
  messageId: ConversationMessageId,
  now: Date,
): readonly ToolCall[] {
  if (drafts.length > MAX_TOOL_CALLS_PER_MESSAGE) {
    refuse(
      BotErrorCode.TooManyToolCalls,
      `A bot message carries at most ${MAX_TOOL_CALLS_PER_MESSAGE} tool calls`,
    );
  }
  const toolCalls = drafts.map((draft, ordinal) =>
    draftToToolCall(draft, messageId, ordinal, now),
  );
  const totalBytes = toolCalls.reduce(
    (total, { input }) => total + ToolCallInput.byteLength(input),
    0,
  );
  if (totalBytes > TOOL_CALL_INPUTS_TOTAL_MAX_BYTES) {
    refuse(
      BotErrorCode.ToolCallInputTooLarge,
      `The tool call inputs of a bot message must be at most ${TOOL_CALL_INPUTS_TOTAL_MAX_BYTES} bytes together`,
    );
  }
  return toolCalls;
}

function advance(
  conversation: Conversation,
  changes: Partial<
    Pick<Conversation, "title" | "alwaysAllowedTools" | "messageCount">
  >,
  now: Date,
): Conversation {
  return {
    ...conversation,
    ...changes,
    version: conversation.version + 1,
    updatedAt: now,
  };
}

function nextSeq(conversation: Conversation): MessageSeq {
  return MessageSeq.create(conversation.messageCount + 1);
}

function discardsDigest(
  digest: ConversationDigestSummary | null,
  removeFromSeq: MessageSeq,
): boolean {
  return digest !== null && removeFromSeq <= digest.coversThroughSeq;
}

export const Conversation = {
  /** That the attached memo is active is the caller's check, in the same unit of work. */
  start: (
    params: {
      id: string;
      userId: string;
      firstMessageId: string;
      text: string;
      attachedMemoId: string | null;
    },
    now: Date,
  ): { conversation: Conversation; firstMessage: FirstUserMessage } => {
    const id = ConversationId.create(params.id);
    return {
      conversation: {
        id,
        userId: UserId.create(params.userId),
        title: null,
        alwaysAllowedTools: new Set(),
        messageCount: 1,
        version: 0,
        createdAt: now,
        updatedAt: now,
      },
      firstMessage: {
        id: ConversationMessageId.create(params.firstMessageId),
        conversationId: id,
        seq: MessageSeq.first(),
        createdAt: now,
        role: "user",
        position: "first",
        text: UserMessageText.create(params.text),
        attachment:
          params.attachedMemoId === null
            ? null
            : { kind: "memo", memoId: MemoId.create(params.attachedMemoId) },
      },
    };
  },

  /** Follows a bot message only, and cancels whatever that message left open. */
  appendUserMessage: (
    conversation: Conversation,
    tail: ConversationTail,
    params: { messageId: string; text: string },
    now: Date,
  ): {
    conversation: Conversation;
    message: FollowingUserMessage;
    cancelled: readonly Readonly<{ id: ToolCallId; state: CancelledState }>[];
  } => {
    if (tail.lastRole !== "assistant") {
      return refuse(
        BotErrorCode.UnexpectedUserMessage,
        "A user message must follow a bot message",
      );
    }
    const seq = nextSeq(conversation);
    return {
      conversation: advance(conversation, { messageCount: seq }, now),
      message: {
        id: ConversationMessageId.create(params.messageId),
        conversationId: conversation.id,
        seq,
        createdAt: now,
        role: "user",
        position: "following",
        text: UserMessageText.create(params.text),
      },
      cancelled: tail.openToolCalls.map((toolCall) => ({
        id: toolCall.id,
        state: ToolCallTransition.cancel(toolCall.state, now),
      })),
    };
  },

  /** Follows a user message, or a bot message whose tool calls have all settled. */
  appendAssistantMessage: (
    conversation: Conversation,
    tail: ConversationTail,
    params: {
      messageId: string;
      provider: string;
      model: string;
      text: string;
      body:
        | { completion: "complete"; toolCalls: readonly ToolCallDraft[] }
        | { completion: "stopped" };
    },
    now: Date,
  ): { conversation: Conversation; message: AssistantMessage } => {
    if (tail.lastRole === "assistant") {
      if (tail.openToolCalls.length > 0) {
        refuse(
          BotErrorCode.PendingToolCalls,
          "The last bot message still has tool calls to settle",
        );
      }
      if (tail.toolCallCount === 0) {
        refuse(
          BotErrorCode.UnexpectedAssistantMessage,
          "The last bot message has no tool call to continue from",
        );
      }
    }
    const { body } = params;
    const id = ConversationMessageId.create(params.messageId);
    const seq = nextSeq(conversation);
    const base = {
      id,
      conversationId: conversation.id,
      seq,
      createdAt: now,
      role: "assistant",
      text: AssistantMessageText.create(params.text),
      provider: RecordedProvider.of(Provider.create(params.provider)),
      model: ModelName.create(params.model),
    } as const;
    return {
      conversation: advance(conversation, { messageCount: seq }, now),
      message:
        body.completion === "stopped"
          ? { ...base, completion: "stopped", toolCalls: [] }
          : {
              ...base,
              completion: "complete",
              toolCalls: draftsToToolCalls(body.toolCalls, id, now),
            },
    };
  },

  /**
   * Regeneration: drops `target` and everything after it. What the dropped
   * tool calls wrote to fog stays.
   */
  rewind: (
    conversation: Conversation,
    target: ConversationMessageSummary & { role: "assistant" },
    digest: ConversationDigestSummary | null,
    now: Date,
  ): {
    conversation: Conversation;
    removeFromSeq: MessageSeq;
    discardDigest: boolean;
  } => ({
    conversation: advance(conversation, { messageCount: target.seq - 1 }, now),
    removeFromSeq: target.seq,
    discardDigest: discardsDigest(digest, target.seq),
  }),

  /** The new message takes the target's `seq`, and at seq 1 its attachment. */
  editUserMessage: (
    conversation: Conversation,
    target: ConversationMessageSummary & { role: "user" },
    digest: ConversationDigestSummary | null,
    params: { messageId: string; text: string },
    now: Date,
  ): {
    conversation: Conversation;
    removeFromSeq: MessageSeq;
    message: UserMessage;
    discardDigest: boolean;
  } => {
    const base = {
      id: ConversationMessageId.create(params.messageId),
      conversationId: conversation.id,
      seq: target.seq,
      createdAt: now,
      role: "user",
      text: UserMessageText.create(params.text),
    } as const;
    return {
      conversation: advance(conversation, { messageCount: target.seq }, now),
      removeFromSeq: target.seq,
      message:
        target.position === "first"
          ? { ...base, position: "first", attachment: target.attachment }
          : { ...base, position: "following" },
      discardDigest: discardsDigest(digest, target.seq),
    };
  },

  /**
   * Records the summary of seq 1 through `coversThroughSeq`, which only ever
   * moves forward. An open tool call stays outside it: once summarised, the
   * call its result answers would be gone from the context.
   */
  compact: (
    conversation: Conversation,
    tail: ConversationTail,
    current: ConversationDigestSummary | null,
    params: {
      coversThroughSeq: number;
      text: string;
      provider: string;
      model: string;
    },
    now: Date,
  ): { conversation: Conversation; digest: ConversationDigest } => {
    const { coversThroughSeq } = params;
    if (
      coversThroughSeq <= (current?.coversThroughSeq ?? 0) ||
      coversThroughSeq > conversation.messageCount
    ) {
      refuse(
        BotErrorCode.DigestRangeOutOfBounds,
        "The digest must reach past the current one and no further than the last message",
      );
    }
    if (
      coversThroughSeq === conversation.messageCount &&
      tail.lastRole === "assistant" &&
      tail.openToolCalls.length > 0
    ) {
      refuse(
        BotErrorCode.DigestCoversOpenToolCalls,
        "The digest must not cover a tool call that has not settled",
      );
    }
    return {
      conversation: advance(conversation, {}, now),
      digest: {
        text: DigestText.create(params.text),
        coversThroughSeq: MessageSeq.create(coversThroughSeq),
        provider: RecordedProvider.of(Provider.create(params.provider)),
        model: ModelName.create(params.model),
        createdAt: now,
      },
    };
  },

  /** The root's share of a tool call's transition. */
  recordToolCallProgress: (
    conversation: Conversation,
    now: Date,
  ): Conversation => advance(conversation, {}, now),

  /**
   * 「この会話ではこの操作を常に許可」. The same conversation comes back, with
   * no version bump, for a name already allowed and for one the catalogue no
   * longer holds as a write or a delete.
   */
  allowAlways: (
    conversation: Conversation,
    tool: RecordedToolName,
    now: Date,
  ): Conversation => {
    const operation = RecordedToolName.resolve(tool);
    const approvable =
      operation === null ? null : ApprovableAiOperationName.narrow(operation);
    if (
      approvable === null ||
      conversation.alwaysAllowedTools.has(approvable)
    ) {
      return conversation;
    }
    return advance(
      conversation,
      {
        alwaysAllowedTools: new Set([
          ...conversation.alwaysAllowedTools,
          approvable,
        ]),
      },
      now,
    );
  },

  /** The user's own naming; overwrites whatever is there. */
  rename: (
    conversation: Conversation,
    title: string,
    now: Date,
  ): Conversation =>
    advance(conversation, { title: ConversationTitle.create(title) }, now),

  /** `null` — nothing to write — once the conversation has a title. */
  applyGeneratedTitle: (
    conversation: Conversation,
    title: string,
    now: Date,
  ): Conversation | null =>
    conversation.title === null
      ? advance(conversation, { title: ConversationTitle.create(title) }, now)
      : null,

  /**
   * Rebuilds a persisted root. Always-allowed names the catalogue no longer
   * holds as a write or a delete are dropped rather than refused: the set
   * decides what happens next, it is not a record of what happened.
   */
  reconstruct: (
    params: Readonly<{
      id: string;
      userId: string;
      title: string | null;
      alwaysAllowedTools: readonly string[];
      messageCount: number;
      version: number;
      createdAt: Date;
      updatedAt: Date;
    }>,
  ): Conversation => {
    if (!Number.isInteger(params.messageCount) || params.messageCount < 1) {
      throw new RehydrationError(
        `conversation ${params.id}: invalid message count`,
      );
    }
    return {
      id: ConversationId.create(params.id),
      userId: UserId.create(params.userId),
      title:
        params.title === null ? null : ConversationTitle.create(params.title),
      alwaysAllowedTools: new Set(
        AiOperation.names
          .filter((name) => params.alwaysAllowedTools.includes(name))
          .flatMap((name) => ApprovableAiOperationName.narrow(name) ?? []),
      ),
      messageCount: params.messageCount,
      version: params.version,
      createdAt: params.createdAt,
      updatedAt: params.updatedAt,
    };
  },
};

export type SystemPrompt =
  | Readonly<{ kind: "default" }>
  | Readonly<{
      kind: "custom";
      text: SystemPromptText;
      basedOnGuidanceRevision: GuidanceRevision;
    }>;

/** The account's one set of bot settings, whatever the browser or provider. */
export type BotSettings = Readonly<{
  approvalMode: ApprovalMode;
  systemPrompt: SystemPrompt;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}>;

function changeSettings(
  settings: BotSettings,
  changes: Partial<Pick<BotSettings, "approvalMode" | "systemPrompt">>,
  now: Date,
): BotSettings {
  return {
    ...settings,
    ...changes,
    version: settings.version + 1,
    updatedAt: now,
  };
}

/** Setting a value to what it already is still yields a next state. */
export const BotSettings = {
  /** What is read while no row exists; the first change is what gets inserted. */
  initial: (now: Date): BotSettings => ({
    approvalMode: "askEveryWrite",
    systemPrompt: { kind: "default" },
    version: 0,
    createdAt: now,
    updatedAt: now,
  }),

  changeApprovalMode: (
    settings: BotSettings,
    mode: string,
    now: Date,
  ): BotSettings =>
    changeSettings(settings, { approvalMode: ApprovalMode.create(mode) }, now),

  /** Even the same text is re-based on the current guidance. */
  customizeSystemPrompt: (
    settings: BotSettings,
    text: string,
    currentGuidanceRevision: GuidanceRevision,
    now: Date,
  ): BotSettings =>
    changeSettings(
      settings,
      {
        systemPrompt: {
          kind: "custom",
          text: SystemPromptText.create(text),
          basedOnGuidanceRevision: currentGuidanceRevision,
        },
      },
      now,
    ),

  resetSystemPrompt: (settings: BotSettings, now: Date): BotSettings =>
    changeSettings(settings, { systemPrompt: { kind: "default" } }, now),

  /** Whether the default has moved on since the custom text was saved. */
  isDefaultUpdated: (
    settings: BotSettings,
    currentGuidanceRevision: GuidanceRevision,
  ): boolean =>
    settings.systemPrompt.kind === "custom" &&
    settings.systemPrompt.basedOnGuidanceRevision < currentGuidanceRevision,

  reconstruct: (
    params: Readonly<{
      approvalMode: string;
      systemPrompt:
        | Readonly<{ kind: "default" }>
        | Readonly<{
            kind: "custom";
            text: string;
            basedOnGuidanceRevision: number;
          }>;
      version: number;
      createdAt: Date;
      updatedAt: Date;
    }>,
  ): BotSettings => ({
    approvalMode: ApprovalMode.create(params.approvalMode),
    systemPrompt:
      params.systemPrompt.kind === "default"
        ? { kind: "default" }
        : {
            kind: "custom",
            text: SystemPromptText.create(params.systemPrompt.text),
            basedOnGuidanceRevision: GuidanceRevision.create(
              params.systemPrompt.basedOnGuidanceRevision,
            ),
          },
    version: params.version,
    createdAt: params.createdAt,
    updatedAt: params.updatedAt,
  }),
};
