import type {
  AssistantMessage,
  BotSettings,
  Conversation,
  ConversationDigest,
  ConversationMessage,
  FirstUserMessage,
  ToolCall,
  UserMessage,
} from "@repo/core/domain/bot/entity";
import { ToolCallProgress } from "@repo/core/domain/bot/service";
import {
  type ApprovalMode,
  FIRST_MESSAGE_HEAD_LENGTH,
  type ToolCallFailureKind,
} from "@repo/core/domain/bot/valueObject";
import {
  decodeRecordedInput,
  type ReferencedItem,
  readReferencedItems,
} from "../ai/dispatcher";
import type { AiGuidanceRevision } from "../ai/guidance";
import { SystemError, SystemErrorCode } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";

export type ConversationHeaderView = Readonly<{
  conversationId: string;
  /** `null` while unnamed; the screens show `firstUserMessageHead` then. */
  title: string | null;
  firstUserMessageHead: string;
  alwaysAllowedTools: readonly string[];
  messageCount: number;
  updatedAt: Date;
  createdAt: Date;
  version: number;
}>;

export type ConversationListItemView = Omit<
  ConversationHeaderView,
  "alwaysAllowedTools"
> &
  Readonly<{
    /** Empty text for a bot message of tool calls alone. */
    latestMessageHead: Readonly<{ role: "user" | "assistant"; text: string }>;
  }>;

export type ConversationDigestView = Readonly<{
  text: string;
  coversThroughSeq: number;
  provider: string;
  model: string;
  createdAt: Date;
}>;

/** `memo` is `null` once the memo is in the trash or gone. */
export type AttachmentView = Readonly<{
  memoId: string;
  memo: Readonly<{ body: string; postedAt: Date }> | null;
}>;

export type ToolCallStateView =
  | Readonly<{ status: "requested" }>
  | Readonly<{
      status: "awaitingApproval";
      referencedItems: readonly ReferencedItem[];
    }>
  | Readonly<{
      status: "completed";
      output: Readonly<{ content: string; truncated: boolean }>;
      settledAt: Date;
    }>
  | Readonly<{
      status: "failed";
      error: Readonly<{
        kind: ToolCallFailureKind;
        code: string;
        message: string;
      }>;
      settledAt: Date;
    }>
  | Readonly<{ status: "rejected"; reason: string | null; settledAt: Date }>
  | Readonly<{ status: "cancelled"; settledAt: Date }>;

export type ToolCallView = Readonly<{
  toolCallId: string;
  ordinal: number;
  tool: string;
  /** The recorded JSON. */
  input: string;
  requestedAt: Date;
  state: ToolCallStateView;
}>;

export type UserMessageView = Readonly<{
  role: "user";
  messageId: string;
  seq: number;
  text: string;
  attachment: AttachmentView | null;
  createdAt: Date;
}>;

export type AssistantMessageView = Readonly<{
  role: "assistant";
  messageId: string;
  seq: number;
  text: string;
  provider: string;
  model: string;
  completion: "complete" | "stopped";
  toolCalls: readonly ToolCallView[];
  createdAt: Date;
}>;

export type MessageView = UserMessageView | AssistantMessageView;

export type StartConversationView = Readonly<{
  conversation: ConversationHeaderView;
  message: UserMessageView;
}>;

export type ConversationListView = Readonly<{
  items: readonly ConversationListItemView[];
  nextCursor: string | null;
}>;

export type ConversationPageView = Readonly<{
  conversation: ConversationHeaderView;
  digest: ConversationDigestView | null;
  /** `seq` ascending. */
  messages: readonly MessageView[];
  hasOlder: boolean;
}>;

export type AppendUserMessageView = Readonly<{
  conversation: ConversationHeaderView;
  message: UserMessageView;
  cancelledToolCallIds: readonly string[];
}>;

export type AppendAssistantMessageView = Readonly<{
  conversation: ConversationHeaderView;
  message: AssistantMessageView;
}>;

/** `replayed`: the recorded state came back and nothing was written. */
export type ToolCallResultView = Readonly<{
  conversation: ConversationHeaderView;
  toolCall: ToolCallView;
  replayed: boolean;
}>;

export type EditUserMessageView = Readonly<{
  conversation: ConversationHeaderView;
  message: UserMessageView;
  digestDiscarded: boolean;
}>;

export type RewindConversationView = Readonly<{
  conversation: ConversationHeaderView;
  digestDiscarded: boolean;
}>;

export type CompactConversationView = Readonly<{
  conversation: ConversationHeaderView;
  digest: ConversationDigestView;
}>;

export type RenameConversationView = Readonly<{
  conversation: ConversationHeaderView;
}>;

/** `skipped`: the conversation had a title already. */
export type ApplyGeneratedTitleView = Readonly<{
  result: "applied" | "skipped";
  conversation: ConversationHeaderView;
}>;

export type GuidanceView = Readonly<{ revision: number; text: string }>;

export type BotSettingsView = Readonly<{
  approvalMode: ApprovalMode;
  systemPrompt:
    | Readonly<{ kind: "default" }>
    | Readonly<{
        kind: "custom";
        text: string;
        basedOnGuidanceRevision: number;
      }>;
  /** What the default system prompt is now. */
  guidance: GuidanceView;
  /** 0 until the first change. */
  version: number;
}> &
  (
    | Readonly<{ defaultUpdated: false; previousGuidance: null }>
    /** `previousGuidance` is the revision the custom text was made from. */
    | Readonly<{ defaultUpdated: true; previousGuidance: GuidanceView }>
  );

export type BotSettingsStatusView = Readonly<{
  settings: BotSettingsView;
  botEnabled: boolean;
}>;

export type ChangedBotSettingsView = Readonly<{ settings: BotSettingsView }>;

/** Inside the unit of work, after the writes: the head may have just been edited. */
export function readHeaderView(
  ctx: UserDataUnitOfWorkContext,
  conversation: Conversation,
): ConversationHeaderView {
  const firstUserMessageHead =
    ctx.conversationRepository.findFirstUserMessageHead(
      conversation.id,
      FIRST_MESSAGE_HEAD_LENGTH,
    );
  if (firstUserMessageHead === null) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The conversation's first message is missing",
    );
  }
  return {
    conversationId: conversation.id,
    title: conversation.title,
    firstUserMessageHead,
    alwaysAllowedTools: [...conversation.alwaysAllowedTools],
    messageCount: conversation.messageCount,
    updatedAt: conversation.updatedAt,
    createdAt: conversation.createdAt,
    version: conversation.version,
  };
}

export function toDigestView(
  digest: ConversationDigest,
): ConversationDigestView {
  return {
    text: digest.text,
    coversThroughSeq: digest.coversThroughSeq,
    provider: digest.provider,
    model: digest.model,
    createdAt: digest.createdAt,
  };
}

function readAttachmentView(
  ctx: UserDataUnitOfWorkContext,
  { memoId }: NonNullable<FirstUserMessage["attachment"]>,
): AttachmentView {
  const memo = ctx.memoRepository.findById(memoId)?.entity;
  return {
    memoId,
    memo: memo ? { body: memo.body, postedAt: memo.postedAt } : null,
  };
}

export function readUserMessageView(
  ctx: UserDataUnitOfWorkContext,
  message: UserMessage,
): UserMessageView {
  return {
    role: "user",
    messageId: message.id,
    seq: message.seq,
    text: message.text,
    attachment:
      message.position === "first" && message.attachment !== null
        ? readAttachmentView(ctx, message.attachment)
        : null,
    createdAt: message.createdAt,
  };
}

export function readAssistantMessageView(
  ctx: UserDataUnitOfWorkContext,
  message: AssistantMessage,
): AssistantMessageView {
  return {
    role: "assistant",
    messageId: message.id,
    seq: message.seq,
    text: message.text,
    provider: message.provider,
    model: message.model,
    completion: message.completion,
    toolCalls: message.toolCalls.map((toolCall) =>
      readToolCallView(ctx, toolCall),
    ),
    createdAt: message.createdAt,
  };
}

export function readMessageView(
  ctx: UserDataUnitOfWorkContext,
  message: ConversationMessage,
): MessageView {
  return message.role === "user"
    ? readUserMessageView(ctx, message)
    : readAssistantMessageView(ctx, message);
}

/** Empty when the call's operation or input can no longer be read as they were recorded. */
function readAwaitingItems(
  ctx: UserDataUnitOfWorkContext,
  toolCall: ToolCall,
): readonly ReferencedItem[] {
  const operation = ToolCallProgress.awaitingOperation(toolCall);
  if (operation === null) return [];
  const decoded = decodeRecordedInput(operation, toolCall.input);
  return decoded.conformance === "conforms"
    ? readReferencedItems(ctx, operation, decoded.input)
    : [];
}

function readToolCallStateView(
  ctx: UserDataUnitOfWorkContext,
  toolCall: ToolCall,
): ToolCallStateView {
  const { state } = toolCall;
  switch (state.status) {
    case "requested":
      return { status: "requested" };
    case "awaitingApproval":
      return {
        status: "awaitingApproval",
        referencedItems: readAwaitingItems(ctx, toolCall),
      };
    case "completed":
      return {
        status: "completed",
        output: {
          content: state.output.content,
          truncated: state.output.truncated,
        },
        settledAt: state.settledAt,
      };
    case "failed":
      return {
        status: "failed",
        error: {
          kind: state.error.kind,
          code: state.error.code,
          message: state.error.message,
        },
        settledAt: state.settledAt,
      };
    case "rejected":
      return {
        status: "rejected",
        reason: state.reason,
        settledAt: state.settledAt,
      };
    case "cancelled":
      return { status: "cancelled", settledAt: state.settledAt };
  }
}

export function readToolCallView(
  ctx: UserDataUnitOfWorkContext,
  toolCall: ToolCall,
): ToolCallView {
  return {
    toolCallId: toolCall.id,
    ordinal: toolCall.ordinal,
    tool: toolCall.tool,
    input: toolCall.input,
    requestedAt: toolCall.requestedAt,
    state: readToolCallStateView(ctx, toolCall),
  };
}

function toGuidanceView({ revision, text }: AiGuidanceRevision): GuidanceView {
  return { revision, text };
}

export function toBotSettingsView(
  settings: BotSettings,
  guidance: AiGuidanceRevision,
  /** The revision the custom text was made from, where the default has moved on since. */
  previousGuidance: AiGuidanceRevision | null,
): BotSettingsView {
  const { systemPrompt } = settings;
  return {
    approvalMode: settings.approvalMode,
    systemPrompt:
      systemPrompt.kind === "default"
        ? { kind: "default" }
        : {
            kind: "custom",
            text: systemPrompt.text,
            basedOnGuidanceRevision: systemPrompt.basedOnGuidanceRevision,
          },
    guidance: toGuidanceView(guidance),
    version: settings.version,
    ...(previousGuidance === null
      ? { defaultUpdated: false, previousGuidance: null }
      : {
          defaultUpdated: true,
          previousGuidance: toGuidanceView(previousGuidance),
        }),
  };
}
