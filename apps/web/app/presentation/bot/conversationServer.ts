import type {
  AppendAssistantMessageView,
  AppendUserMessageView,
  ApplyGeneratedTitleView,
  CompactConversationView,
  ConversationPageView,
  EditUserMessageView,
  RenameConversationView,
  RewindConversationView,
  ToolCallResultView,
} from "@repo/core/application/bot/view";
import type { ModelName, Provider } from "@repo/core/domain/bot/valueObject";

export type ObservedConversation = Readonly<{
  conversationId: string;
  expectedVersion: number;
}>;

/** The server functions a conversation's screen writes and reads through. */
export interface ConversationServer {
  getConversation(
    input: Readonly<{ conversationId: string; beforeSeq?: number }>,
  ): Promise<ConversationPageView>;
  appendUserMessage(
    input: ObservedConversation & Readonly<{ text: string }>,
  ): Promise<AppendUserMessageView>;
  appendAssistantMessage(
    input: ObservedConversation &
      Readonly<{
        provider: Provider;
        model: ModelName;
        text: string;
        completion: "complete" | "stopped";
        toolCalls: readonly Readonly<{ tool: string; input: unknown }>[];
      }>,
  ): Promise<AppendAssistantMessageView>;
  executeToolCall(
    input: ObservedConversation & Readonly<{ toolCallId: string }>,
  ): Promise<ToolCallResultView>;
  approveToolCall(
    input: ObservedConversation &
      Readonly<{ toolCallId: string; alwaysAllow: boolean }>,
  ): Promise<ToolCallResultView>;
  rejectToolCall(
    input: ObservedConversation &
      Readonly<{ toolCallId: string; reason: string | null }>,
  ): Promise<ToolCallResultView>;
  editUserMessage(
    input: ObservedConversation & Readonly<{ messageId: string; text: string }>,
  ): Promise<EditUserMessageView>;
  rewindConversation(
    input: ObservedConversation & Readonly<{ fromMessageId: string }>,
  ): Promise<RewindConversationView>;
  compactConversation(
    input: ObservedConversation &
      Readonly<{
        coversThroughSeq: number;
        text: string;
        provider: Provider;
        model: ModelName;
      }>,
  ): Promise<CompactConversationView>;
  renameConversation(
    input: ObservedConversation & Readonly<{ title: string }>,
  ): Promise<RenameConversationView>;
  applyGeneratedTitle(
    input: ObservedConversation & Readonly<{ title: string }>,
  ): Promise<ApplyGeneratedTitleView>;
}
