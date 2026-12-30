/**
 * Codes the bot domain owns. A failure of an AI operation is told apart from
 * one of the conversation around it by membership in this set alone, so no
 * AI operation may throw a code listed here, and a new error on the
 * conversation's side has to be added here (`spec/domains/bot.md`).
 */
export const BotErrorCode = {
  InvalidConversationId: "INVALID_CONVERSATION_ID",
  InvalidMessageId: "INVALID_MESSAGE_ID",
  InvalidToolCallId: "INVALID_TOOL_CALL_ID",
  InvalidMessageSeq: "INVALID_MESSAGE_SEQ",
  EmptyConversationTitle: "EMPTY_CONVERSATION_TITLE",
  ConversationTitleMultiline: "CONVERSATION_TITLE_MULTILINE",
  ConversationTitleTooLong: "CONVERSATION_TITLE_TOO_LONG",
  EmptyUserMessage: "EMPTY_USER_MESSAGE",
  UserMessageTooLong: "USER_MESSAGE_TOO_LONG",
  AssistantMessageTooLong: "ASSISTANT_MESSAGE_TOO_LONG",
  EmptyDigest: "EMPTY_DIGEST",
  DigestTooLong: "DIGEST_TOO_LONG",
  DigestRangeOutOfBounds: "DIGEST_RANGE_OUT_OF_BOUNDS",
  DigestCoversOpenToolCalls: "DIGEST_COVERS_OPEN_TOOL_CALLS",
  UnsupportedProvider: "UNSUPPORTED_PROVIDER",
  InvalidModelName: "INVALID_MODEL_NAME",
  InvalidToolCallInput: "INVALID_TOOL_CALL_INPUT",
  ToolCallInputTooLarge: "TOOL_CALL_INPUT_TOO_LARGE",
  TooManyToolCalls: "TOO_MANY_TOOL_CALLS",
  RejectionReasonTooLong: "REJECTION_REASON_TOO_LONG",
  UnsupportedApprovalMode: "UNSUPPORTED_APPROVAL_MODE",
  EmptySystemPrompt: "EMPTY_SYSTEM_PROMPT",
  SystemPromptTooLong: "SYSTEM_PROMPT_TOO_LONG",
  InvalidGuidanceRevision: "INVALID_GUIDANCE_REVISION",
  UnexpectedUserMessage: "UNEXPECTED_USER_MESSAGE",
  UnexpectedAssistantMessage: "UNEXPECTED_ASSISTANT_MESSAGE",
  PendingToolCalls: "PENDING_TOOL_CALLS",
  // Carried by the application layer's errors, never by a BusinessRuleError.
  ConversationNotFound: "CONVERSATION_NOT_FOUND",
  MessageNotFound: "MESSAGE_NOT_FOUND",
  ToolCallNotFound: "TOOL_CALL_NOT_FOUND",
  AttachedMemoNotFound: "ATTACHED_MEMO_NOT_FOUND",
  NotAUserMessage: "NOT_A_USER_MESSAGE",
  NotAnAssistantMessage: "NOT_AN_ASSISTANT_MESSAGE",
  ToolCallNotAwaitingApproval: "TOOL_CALL_NOT_AWAITING_APPROVAL",
  BotNotEnabled: "BOT_NOT_ENABLED",
} as const;

export type BotErrorCode = (typeof BotErrorCode)[keyof typeof BotErrorCode];
