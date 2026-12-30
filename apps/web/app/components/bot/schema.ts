import type {
  AppendAssistantMessageView,
  AppendUserMessageView,
  ApplyGeneratedTitleView,
  BotSettingsStatusView,
  ChangedBotSettingsView,
  CompactConversationView,
  ConversationListView,
  ConversationPageView,
  EditUserMessageView,
  RenameConversationView,
  RewindConversationView,
  StartConversationView,
  ToolCallResultView,
} from "@repo/core/application/bot/view";
import { z } from "zod";
import { isNonEmptyString, isRecord } from "@/presentation/serverFnResult";

// Transport bounds only; the value objects hold the business rules. A text
// that a person types is bounded in the words the business rule has for it.
const idSchema = z.string().min(1).max(200);
const versionSchema = z.number().int().min(0);
const observed = { conversationId: idSchema, expectedVersion: versionSchema };

const messageTextSchema = z
  .string()
  .max(80_000, "メッセージは20,000文字以内で入力してください");
const titleSchema = z
  .string()
  .max(400, "会話の名前は100文字以内で入力してください");
const generatedTextSchema = z.string().max(400_000);
const modelSchema = {
  provider: z.string().max(200),
  model: z.string().max(400),
};

export const listConversationsSchema = z.object({
  cursor: z.string().max(1_000).optional(),
});

export const getConversationSchema = z.object({
  conversationId: idSchema,
  beforeSeq: versionSchema.optional(),
});

export const startConversationSchema = z.object({
  text: messageTextSchema,
  attachedMemoId: idSchema.nullable(),
});

export const appendUserMessageSchema = z.object({
  ...observed,
  text: messageTextSchema,
});

/** Input a model wrote, of any shape: its JSON crosses as text. */
const jsonTextSchema = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: "custom", message: "input must be JSON" });
    return z.NEVER;
  }
});

export const appendAssistantMessageSchema = z.object({
  ...observed,
  ...modelSchema,
  text: generatedTextSchema,
  completion: z.enum(["complete", "stopped"]),
  toolCalls: z
    .array(z.object({ tool: z.string().max(200), input: jsonTextSchema }))
    .max(100),
});

export const toolCallSchema = z.object({ ...observed, toolCallId: idSchema });

export const approveToolCallSchema = toolCallSchema.extend({
  alwaysAllow: z.boolean(),
});

export const rejectToolCallSchema = toolCallSchema.extend({
  reason: z
    .string()
    .max(2_000, "理由は500文字以内で入力してください")
    .nullable(),
});

export const editUserMessageSchema = z.object({
  ...observed,
  messageId: idSchema,
  text: messageTextSchema,
});

export const rewindConversationSchema = z.object({
  ...observed,
  fromMessageId: idSchema,
});

export const compactConversationSchema = z.object({
  ...observed,
  ...modelSchema,
  coversThroughSeq: versionSchema,
  text: generatedTextSchema,
});

export const conversationTitleSchema = z.object({
  ...observed,
  title: titleSchema,
});

export const attachedMemoSchema = z.object({ memoId: idSchema });

export type AttachedMemo = Readonly<{
  id: string;
  body: string;
  postedAt: Date;
}>;

export const deleteConversationSchema = z.object({ conversationId: idSchema });

export const changeApprovalModeSchema = z.object({
  expectedVersion: versionSchema,
  approvalMode: z.string().max(200),
});

export const changeSystemPromptSchema = z.object({
  expectedVersion: versionSchema,
  text: z
    .string()
    .max(80_000, "システムプロンプトは20,000文字以内で入力してください"),
});

export const resetSystemPromptSchema = z.object({
  expectedVersion: versionSchema,
});

function isHeader(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNonEmptyString(value.conversationId) &&
    typeof value.version === "number"
  );
}

function isMessage(value: unknown): boolean {
  return isRecord(value) && isNonEmptyString(value.messageId);
}

function holdsConversation(
  value: unknown,
): value is Record<string, unknown> & { conversation: unknown } {
  return isRecord(value) && isHeader(value.conversation);
}

export function isConversationListResult(
  value: unknown,
): value is ConversationListView {
  return isRecord(value) && Array.isArray(value.items);
}

export function isConversationPageResult(
  value: unknown,
): value is ConversationPageView {
  return (
    holdsConversation(value) &&
    Array.isArray(value.messages) &&
    typeof value.hasOlder === "boolean"
  );
}

export function isConversationMessageResult(
  value: unknown,
): value is StartConversationView &
  AppendUserMessageView &
  AppendAssistantMessageView &
  EditUserMessageView {
  return holdsConversation(value) && isMessage(value.message);
}

export function isToolCallResult(value: unknown): value is ToolCallResultView {
  return holdsConversation(value) && isRecord(value.toolCall);
}

export function isConversationResult(
  value: unknown,
): value is RewindConversationView & RenameConversationView {
  return holdsConversation(value);
}

export function isCompactConversationResult(
  value: unknown,
): value is CompactConversationView {
  return holdsConversation(value) && isRecord(value.digest);
}

export function isApplyGeneratedTitleResult(
  value: unknown,
): value is ApplyGeneratedTitleView {
  return (
    holdsConversation(value) &&
    (value.result === "applied" || value.result === "skipped")
  );
}

export function isDeleteConversationResult(
  value: unknown,
): value is { conversationId: string } {
  return isRecord(value) && isNonEmptyString(value.conversationId);
}

export function isEnableBotResult(
  value: unknown,
): value is { result: "enabled" | "alreadyEnabled" } {
  return (
    isRecord(value) &&
    (value.result === "enabled" || value.result === "alreadyEnabled")
  );
}

export function isChangedBotSettingsResult(
  value: unknown,
): value is ChangedBotSettingsView {
  return (
    isRecord(value) &&
    isRecord(value.settings) &&
    typeof value.settings.version === "number"
  );
}

export function isBotSettingsStatusResult(
  value: unknown,
): value is BotSettingsStatusView {
  return (
    isRecord(value) &&
    typeof value.botEnabled === "boolean" &&
    isChangedBotSettingsResult(value)
  );
}
