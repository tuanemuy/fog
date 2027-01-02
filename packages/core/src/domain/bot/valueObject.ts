import {
  codePointLength,
  headOfCodePoints,
} from "@repo/core/domain/common/text";
import { BusinessRuleError, RehydrationError } from "@repo/core/domain/error";
import {
  AiOperation,
  type AiOperationName,
  type AiOperationNameOf,
} from "@repo/core/domain/identity/valueObject";
import { BotErrorCode } from "./errorCode";

declare const conversationIdBrand: unique symbol;
declare const conversationMessageIdBrand: unique symbol;
declare const toolCallIdBrand: unique symbol;
declare const messageSeqBrand: unique symbol;
declare const conversationTitleBrand: unique symbol;
declare const userMessageTextBrand: unique symbol;
declare const assistantMessageTextBrand: unique symbol;
declare const digestTextBrand: unique symbol;
declare const recordedToolNameBrand: unique symbol;
declare const recordedProviderBrand: unique symbol;
declare const modelNameBrand: unique symbol;
declare const toolCallInputBrand: unique symbol;
declare const rejectionReasonBrand: unique symbol;
declare const systemPromptTextBrand: unique symbol;
declare const conversationListCursorBrand: unique symbol;
declare const guidanceRevisionBrand: unique symbol;

function fail(code: BotErrorCode, message: string): never {
  throw new BusinessRuleError<BotErrorCode>(code, message);
}

function nonEmptyId<T>(raw: string, code: BotErrorCode, label: string): T {
  const trimmed = raw.trim();
  if (trimmed.length === 0) fail(code, `Invalid ${label}`);
  return trimmed as T;
}

function positiveInteger<T>(raw: number, code: BotErrorCode, label: string): T {
  if (!Number.isInteger(raw) || raw < 1) {
    fail(code, `Invalid ${label}: ${raw}`);
  }
  return raw as T;
}

/** Text kept as typed: `trim` decides emptiness only. */
function nonBlankText<T>(
  raw: string,
  label: string,
  max: number,
  codes: { empty: BotErrorCode; tooLong: BotErrorCode },
): T {
  if (raw.trim().length === 0) fail(codes.empty, `${label} must not be empty`);
  if (codePointLength(raw) > max) {
    fail(codes.tooLong, `${label} must be at most ${max} characters`);
  }
  return raw as T;
}

/** The longest head within `maxBytes` of UTF-8, cut on a code-point boundary. */
function headOfBytes(value: string, maxBytes: number): string {
  const { read } = new TextEncoder().encodeInto(
    value,
    new Uint8Array(maxBytes),
  );
  return value.slice(0, read);
}

export type ConversationId = string & { readonly [conversationIdBrand]: true };
export const ConversationId = {
  create: (raw: string): ConversationId =>
    nonEmptyId<ConversationId>(
      raw,
      BotErrorCode.InvalidConversationId,
      "conversation id",
    ),
};

export type ConversationMessageId = string & {
  readonly [conversationMessageIdBrand]: true;
};
export const ConversationMessageId = {
  create: (raw: string): ConversationMessageId =>
    nonEmptyId<ConversationMessageId>(
      raw,
      BotErrorCode.InvalidMessageId,
      "conversation message id",
    ),
};

export type ToolCallId = string & { readonly [toolCallIdBrand]: true };
export const ToolCallId = {
  create: (raw: string): ToolCallId =>
    nonEmptyId<ToolCallId>(raw, BotErrorCode.InvalidToolCallId, "tool call id"),
};

/** A message's place in its conversation, counted from 1 without gaps. */
export type MessageSeq = number & { readonly [messageSeqBrand]: true };
export const MessageSeq = {
  create: (raw: number): MessageSeq =>
    positiveInteger<MessageSeq>(
      raw,
      BotErrorCode.InvalidMessageSeq,
      "message seq",
    ),
  first: (): MessageSeq => 1 as MessageSeq,
};

export const CONVERSATION_TITLE_MAX_CODE_POINTS = 100;

/** Absence (an unnamed conversation) is the entity's `null`, never a value here. */
export type ConversationTitle = string & {
  readonly [conversationTitleBrand]: true;
};
export const ConversationTitle = {
  create: (raw: string): ConversationTitle => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      fail(
        BotErrorCode.EmptyConversationTitle,
        "Conversation title must not be empty",
      );
    }
    if (/[\r\n]/.test(trimmed)) {
      fail(
        BotErrorCode.ConversationTitleMultiline,
        "Conversation title must be a single line",
      );
    }
    if (codePointLength(trimmed) > CONVERSATION_TITLE_MAX_CODE_POINTS) {
      fail(
        BotErrorCode.ConversationTitleTooLong,
        `Conversation title must be at most ${CONVERSATION_TITLE_MAX_CODE_POINTS} characters`,
      );
    }
    return trimmed as ConversationTitle;
  },
};

export const USER_MESSAGE_MAX_CODE_POINTS = 20_000;
export type UserMessageText = string & {
  readonly [userMessageTextBrand]: true;
};
export const UserMessageText = {
  create: (raw: string): UserMessageText =>
    nonBlankText<UserMessageText>(
      raw,
      "User message",
      USER_MESSAGE_MAX_CODE_POINTS,
      {
        empty: BotErrorCode.EmptyUserMessage,
        tooLong: BotErrorCode.UserMessageTooLong,
      },
    ),
};

export const ASSISTANT_MESSAGE_MAX_CODE_POINTS = 100_000;

/** Empty is legitimate: a message may consist of tool calls alone. */
export type AssistantMessageText = string & {
  readonly [assistantMessageTextBrand]: true;
};
export const AssistantMessageText = {
  create: (raw: string): AssistantMessageText => {
    if (codePointLength(raw) > ASSISTANT_MESSAGE_MAX_CODE_POINTS) {
      fail(
        BotErrorCode.AssistantMessageTooLong,
        `Assistant message must be at most ${ASSISTANT_MESSAGE_MAX_CODE_POINTS} characters`,
      );
    }
    return raw as AssistantMessageText;
  },
};

export const DIGEST_MAX_CODE_POINTS = 100_000;
export type DigestText = string & { readonly [digestTextBrand]: true };
export const DigestText = {
  create: (raw: string): DigestText =>
    nonBlankText<DigestText>(raw, "Digest", DIGEST_MAX_CODE_POINTS, {
      empty: BotErrorCode.EmptyDigest,
      tooLong: BotErrorCode.DigestTooLong,
    }),
};

/**
 * How much of a message's head a conversation is listed with: the first user
 * message stands in for a missing title, the latest message is the excerpt.
 */
export const FIRST_MESSAGE_HEAD_LENGTH = 100;
export const LATEST_MESSAGE_HEAD_LENGTH = 100;

export type Provider = "anthropic" | "openai" | "google";
const PROVIDER_DISPLAY_NAMES: Readonly<Record<Provider, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
};

function isProvider(raw: string): raw is Provider {
  return Object.hasOwn(PROVIDER_DISPLAY_NAMES, raw);
}

export const Provider = {
  names: Object.keys(PROVIDER_DISPLAY_NAMES) as readonly Provider[],

  create: (raw: string): Provider => {
    if (!isProvider(raw)) {
      return fail(BotErrorCode.UnsupportedProvider, "Unsupported provider");
    }
    return raw;
  },

  displayName: (provider: Provider): string => PROVIDER_DISPLAY_NAMES[provider],
};

function recordedText<T>(raw: string, label: string): T {
  if (raw.trim().length === 0) {
    throw new RehydrationError(`Recorded ${label} is blank`);
  }
  return raw as T;
}

/**
 * The AI operation a tool call was recorded under. Checked against the
 * catalogue when written (`of`) and never again: a name the catalogue has
 * dropped since still reads, so past conversations stay readable. Only
 * `resolve` leads back to a name that can be executed.
 */
export type RecordedToolName = string & {
  readonly [recordedToolNameBrand]: true;
};
export const RecordedToolName = {
  of: (name: AiOperationName): RecordedToolName =>
    name as string as RecordedToolName,

  resolve: (name: RecordedToolName): AiOperationName | null =>
    AiOperation.names.find((known) => known === name) ?? null,

  /** Persisted rows only. */
  reconstruct: (raw: string): RecordedToolName =>
    recordedText<RecordedToolName>(raw, "tool name"),
};

/** A snapshot for display and the actor's name, on `RecordedToolName`'s terms. */
export type RecordedProvider = string & {
  readonly [recordedProviderBrand]: true;
};
export const RecordedProvider = {
  of: (provider: Provider): RecordedProvider =>
    provider as string as RecordedProvider,

  displayName: (provider: RecordedProvider): string => {
    const raw: string = provider;
    return isProvider(raw) ? Provider.displayName(raw) : raw;
  },

  /** Persisted rows only. */
  reconstruct: (raw: string): RecordedProvider =>
    recordedText<RecordedProvider>(raw, "provider"),
};

/** Bounded so that the bot's actor name fits `ClientName` (see `BotActor`). */
export const MODEL_NAME_MAX_CODE_POINTS = 64;

/** The browser's own claim: only the form is checked, not that the model exists. */
export type ModelName = string & { readonly [modelNameBrand]: true };
export const ModelName = {
  create: (raw: string): ModelName => {
    const trimmed = raw.trim();
    if (
      trimmed.length === 0 ||
      codePointLength(trimmed) > MODEL_NAME_MAX_CODE_POINTS ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(trimmed)
    ) {
      fail(BotErrorCode.InvalidModelName, "Invalid model name");
    }
    return trimmed as ModelName;
  },
};

/** The operations an approval can be asked for, derived from the catalogue. */
export type ApprovableAiOperationName = AiOperationNameOf<"write" | "delete">;
export const ApprovableAiOperationName = {
  narrow: (name: AiOperationName): ApprovableAiOperationName | null =>
    AiOperation.narrow(name, ["write", "delete"]),
};

export const TOOL_CALL_INPUT_MAX_BYTES = 1_800_000;

/**
 * All the inputs of one bot message together. With every output at its cap
 * the message still crosses one Durable Object RPC (32 MiB, where a string
 * outside Latin-1 takes two bytes a character).
 */
export const TOOL_CALL_INPUTS_TOTAL_MAX_BYTES = 4_000_000;

/** Serialized JSON. Conformance to the operation's input schema is not checked here. */
export type ToolCallInput = string & { readonly [toolCallInputBrand]: true };
export const ToolCallInput = {
  create: (raw: string): ToolCallInput => {
    if (headOfBytes(raw, TOOL_CALL_INPUT_MAX_BYTES).length < raw.length) {
      fail(
        BotErrorCode.ToolCallInputTooLarge,
        `Tool call input must be at most ${TOOL_CALL_INPUT_MAX_BYTES} bytes`,
      );
    }
    try {
      JSON.parse(raw);
    } catch {
      fail(BotErrorCode.InvalidToolCallInput, "Tool call input must be JSON");
    }
    return raw as ToolCallInput;
  },

  byteLength: (input: ToolCallInput): number =>
    new TextEncoder().encode(input).byteLength,
};

const TOOL_CALL_OUTPUT_MAX_BYTES = 500_000;

export type ToolCallOutput = Readonly<{ content: string; truncated: boolean }>;
export const ToolCallOutput = {
  MAX_BYTES: TOOL_CALL_OUTPUT_MAX_BYTES,

  fromSerialized: (serialized: string): ToolCallOutput => {
    const content = headOfBytes(serialized, TOOL_CALL_OUTPUT_MAX_BYTES);
    return { content, truncated: content.length < serialized.length };
  },
};

export type ToolCallFailureKind =
  | "business"
  | "notFound"
  | "conflict"
  | "validation";

export type ToolCallError = Readonly<{
  kind: ToolCallFailureKind;
  code: string;
  message: string;
}>;

export const TOOL_CALL_ERROR_CODE_MAX_CODE_POINTS = 64;
export const TOOL_CALL_ERROR_MESSAGE_MAX_CODE_POINTS = 1_000;

function toolCallError(
  params: Readonly<{
    kind: ToolCallFailureKind;
    code: string | null;
    message: string;
  }>,
): ToolCallError {
  return {
    kind: params.kind,
    code: headOfCodePoints(
      params.code ?? "",
      TOOL_CALL_ERROR_CODE_MAX_CODE_POINTS,
    ),
    message: headOfCodePoints(
      params.message,
      TOOL_CALL_ERROR_MESSAGE_MAX_CODE_POINTS,
    ),
  };
}

/**
 * A failure as the model reads it. Overlong parts are cut rather than
 * refused: recording a failure must not itself fail. The codes fixed here
 * are recorded, never thrown, so they stay out of `BotErrorCode`.
 */
export const ToolCallError = {
  of: toolCallError,

  invalidInput: (violation: string): ToolCallError =>
    toolCallError({
      kind: "validation",
      code: "TOOL_INPUT_SCHEMA_VIOLATION",
      message: violation,
    }),

  unknownOperation: (): ToolCallError =>
    toolCallError({
      kind: "validation",
      code: "UNKNOWN_AI_OPERATION",
      message: "The operation is no longer available",
    }),

  targetChanged: (): ToolCallError =>
    toolCallError({
      kind: "conflict",
      code: "TARGET_CHANGED_WHILE_AWAITING",
      message:
        "The target changed while the call was awaiting approval; read it again and propose anew",
    }),
};

export const REJECTION_REASON_MAX_CODE_POINTS = 500;

/** A blank reason is no reason: `null`. */
export type RejectionReason = string & {
  readonly [rejectionReasonBrand]: true;
};
export const RejectionReason = {
  create: (raw: string | null): RejectionReason | null => {
    const trimmed = raw?.trim() ?? "";
    if (trimmed.length === 0) return null;
    if (codePointLength(trimmed) > REJECTION_REASON_MAX_CODE_POINTS) {
      fail(
        BotErrorCode.RejectionReasonTooLong,
        `Rejection reason must be at most ${REJECTION_REASON_MAX_CODE_POINTS} characters`,
      );
    }
    return trimmed as RejectionReason;
  },
};

export type ApprovalMode = "askEveryWrite" | "askDeletesOnly" | "neverAsk";
const APPROVAL_MODES: readonly ApprovalMode[] = [
  "askEveryWrite",
  "askDeletesOnly",
  "neverAsk",
];
export const ApprovalMode = {
  create: (raw: string): ApprovalMode => {
    if (!(APPROVAL_MODES as readonly string[]).includes(raw)) {
      fail(BotErrorCode.UnsupportedApprovalMode, "Unsupported approval mode");
    }
    return raw as ApprovalMode;
  },
};

export const SYSTEM_PROMPT_MAX_CODE_POINTS = 20_000;
export type SystemPromptText = string & {
  readonly [systemPromptTextBrand]: true;
};
export const SystemPromptText = {
  create: (raw: string): SystemPromptText =>
    nonBlankText<SystemPromptText>(
      raw,
      "System prompt",
      SYSTEM_PROMPT_MAX_CODE_POINTS,
      {
        empty: BotErrorCode.EmptySystemPrompt,
        tooLong: BotErrorCode.SystemPromptTooLong,
      },
    ),
};

/**
 * Opaque paging token. Its encoding is the adapter's, and so is every
 * refusal: an undecodable value, the empty one included, is the adapter's
 * `ValidationError`.
 */
export type ConversationListCursor = string & {
  readonly [conversationListCursorBrand]: true;
};
export const ConversationListCursor = {
  create: (raw: string): ConversationListCursor =>
    raw as ConversationListCursor,
};

/** Which revision of the AI guidance a text was written against. */
export type GuidanceRevision = number & {
  readonly [guidanceRevisionBrand]: true;
};
export const GuidanceRevision = {
  create: (raw: number): GuidanceRevision =>
    positiveInteger<GuidanceRevision>(
      raw,
      BotErrorCode.InvalidGuidanceRevision,
      "guidance revision",
    ),
};
