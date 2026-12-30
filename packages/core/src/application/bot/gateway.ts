import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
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
} from "./view";

export type StartConversationDto = Readonly<{
  text: string;
  attachedMemoId: string | null;
}>;

export type ListConversationsDto = Readonly<{
  cursor: string | null;
  limit: number;
}>;

export type GetConversationDto = Readonly<{
  conversationId: string;
  beforeSeq: number | null;
  limit: number;
}>;

/** A conversation at the `version` the screen last read. */
export type ObservedConversationDto = Readonly<{
  conversationId: string;
  expectedVersion: number;
}>;

export type AppendUserMessageDto = ObservedConversationDto &
  Readonly<{ text: string }>;

/** A tool call the transport boundary has held against its operation's input schema; `input` is JSON. */
export type CheckedToolCallDto = Readonly<{
  tool: AiOperationName;
  input: string;
}> &
  (
    | Readonly<{ conformance: "conforms" }>
    | Readonly<{ conformance: "violates"; violation: string }>
  );

export type AssistantMessageBodyDto =
  | Readonly<{
      completion: "complete";
      toolCalls: readonly CheckedToolCallDto[];
    }>
  | Readonly<{ completion: "stopped" }>;

export type AppendAssistantMessageDto = ObservedConversationDto &
  Readonly<{
    provider: string;
    model: string;
    text: string;
    body: AssistantMessageBodyDto;
  }>;

export type ToolCallDto = ObservedConversationDto &
  Readonly<{ toolCallId: string }>;

export type ApproveToolCallDto = ToolCallDto &
  Readonly<{ alwaysAllow: boolean }>;

export type RejectToolCallDto = ToolCallDto &
  Readonly<{ reason: string | null }>;

export type EditUserMessageDto = ObservedConversationDto &
  Readonly<{ messageId: string; text: string }>;

export type RewindConversationDto = ObservedConversationDto &
  Readonly<{ fromMessageId: string }>;

export type CompactConversationDto = ObservedConversationDto &
  Readonly<{
    coversThroughSeq: number;
    text: string;
    provider: string;
    model: string;
  }>;

export type TitleConversationDto = ObservedConversationDto &
  Readonly<{ title: string }>;

/** `expectedVersion` here is the settings' own; 0 while nothing was ever changed. */
export type ChangeApprovalModeDto = Readonly<{
  approvalMode: string;
  expectedVersion: number;
}>;

export type ChangeSystemPromptDto = Readonly<{
  text: string;
  expectedVersion: number;
}>;

export type ResetSystemPromptDto = Readonly<{ expectedVersion: number }>;

/** The request Worker's entry to the conversations and bot settings of the User Data DO. */
export interface BotGateway {
  startConversation(
    userId: string,
    input: StartConversationDto,
  ): Promise<StartConversationView>;
  listConversations(
    userId: string,
    input: ListConversationsDto,
  ): Promise<ConversationListView>;
  getConversation(
    userId: string,
    input: GetConversationDto,
  ): Promise<ConversationPageView>;
  appendUserMessage(
    userId: string,
    input: AppendUserMessageDto,
  ): Promise<AppendUserMessageView>;
  appendAssistantMessage(
    userId: string,
    input: AppendAssistantMessageDto,
  ): Promise<AppendAssistantMessageView>;
  executeBotToolCall(
    userId: string,
    input: ToolCallDto,
  ): Promise<ToolCallResultView>;
  approveBotToolCall(
    userId: string,
    input: ApproveToolCallDto,
  ): Promise<ToolCallResultView>;
  rejectBotToolCall(
    userId: string,
    input: RejectToolCallDto,
  ): Promise<ToolCallResultView>;
  editUserMessage(
    userId: string,
    input: EditUserMessageDto,
  ): Promise<EditUserMessageView>;
  rewindConversation(
    userId: string,
    input: RewindConversationDto,
  ): Promise<RewindConversationView>;
  compactConversation(
    userId: string,
    input: CompactConversationDto,
  ): Promise<CompactConversationView>;
  renameConversation(
    userId: string,
    input: TitleConversationDto,
  ): Promise<RenameConversationView>;
  applyGeneratedTitle(
    userId: string,
    input: TitleConversationDto,
  ): Promise<ApplyGeneratedTitleView>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
  getBotSettings(userId: string): Promise<BotSettingsStatusView>;
  changeApprovalMode(
    userId: string,
    input: ChangeApprovalModeDto,
  ): Promise<ChangedBotSettingsView>;
  changeSystemPrompt(
    userId: string,
    input: ChangeSystemPromptDto,
  ): Promise<ChangedBotSettingsView>;
  resetSystemPrompt(
    userId: string,
    input: ResetSystemPromptDto,
  ): Promise<ChangedBotSettingsView>;
}
