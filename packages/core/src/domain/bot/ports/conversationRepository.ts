import type {
  ExpectedVersion,
  Versioned,
} from "@repo/core/domain/common/transactionalRepository";
import type {
  AssistantMessage,
  Conversation,
  ConversationDigest,
  ConversationMessage,
  FirstUserMessage,
  FollowingUserMessage,
  OpenToolCall,
  RequestedState,
  ToolCall,
  ToolCallState,
} from "../entity";
import type {
  ConversationId,
  ConversationListCursor,
  ConversationMessageId,
  MessageSeq,
  ToolCallId,
} from "../valueObject";

/** What the invariants and the target of a rewind need of a message; no text. */
export type ConversationMessageSummary =
  | Pick<FirstUserMessage, "id" | "seq" | "role" | "position" | "attachment">
  | Pick<FollowingUserMessage, "id" | "seq" | "role" | "position">
  | Pick<AssistantMessage, "id" | "seq" | "role">;

/** A tool call that has not settled, without its input. */
export type OpenToolCallSummary = Pick<OpenToolCall, "id" | "state">;

/** The digest's range, without its text. */
export type ConversationDigestSummary = Pick<
  ConversationDigest,
  "coversThroughSeq"
>;

export type ConversationListItem = Readonly<{
  conversation: Conversation;
  /** The first `headLength` code points of the message at seq 1. */
  firstUserMessageHead: string;
  /**
   * The first `latestMessageHeadLength` code points of the message at the
   * greatest seq. Empty for a bot message of tool calls alone; the message at
   * seq 1 while nothing follows it.
   */
  latestMessageHead: Readonly<{
    role: ConversationMessage["role"];
    text: string;
  }>;
}>;

export type ConversationListQuery = Readonly<{
  cursor: ConversationListCursor | null;
  limit: number;
  headLength: number;
  latestMessageHeadLength: number;
}>;

export type ConversationListPage = Readonly<{
  /** `updatedAt` descending, ties broken by `id` descending. */
  items: readonly ConversationListItem[];
  nextCursor: ConversationListCursor | null;
}>;

export type ConversationMessagePage = Readonly<{
  /** Always `seq` ascending, though the page is taken from the newest side. */
  items: readonly ConversationMessage[];
  hasOlder: boolean;
}>;

export type RecordedToolCall = Readonly<{
  toolCall: ToolCall;
  issuedBy: Pick<AssistantMessage, "id" | "seq" | "provider" | "model">;
}>;

/**
 * The conversation aggregate inside the User Data DO. Synchronous throughout,
 * and `userId` is never an argument. The root follows the
 * `TransactionalRepository` OCC contract; **the methods writing messages, tool
 * calls and the digest carry no token, so every one of them has to be
 * accompanied by the root's `save` in the same unit of work** — the root's
 * `version` is what serialises them. No type holds the caller to that.
 *
 * An id of another conversation reads as absent.
 */
export interface ConversationRepository {
  insert(conversation: Conversation): void;
  save(
    conversation: Conversation,
    expectedVersion: ExpectedVersion<Conversation>,
  ): void;
  /** Takes the messages, tool calls, outputs and digest with it; writes nothing else. */
  delete(
    id: ConversationId,
    expectedVersion: ExpectedVersion<Conversation>,
  ): void;
  findById(id: ConversationId): Versioned<Conversation> | null;
  /** The same reading as `ConversationListItem.firstUserMessageHead`. */
  findFirstUserMessageHead(
    id: ConversationId,
    headLength: number,
  ): string | null;
  count(): number;
  listByUpdatedAt(query: ConversationListQuery): ConversationListPage;
  /** `updatedAt` ascending, ties broken by `id` ascending: what the quota evicts. */
  listOldestByUpdatedAt(limit: number): readonly Versioned<Conversation>[];

  /** An assistant message is written together with its tool calls. */
  insertMessage(message: ConversationMessage): void;
  /** `seq >= fromSeq`, with their tool calls and outputs. The digest is left alone. */
  removeMessagesFrom(conversationId: ConversationId, fromSeq: MessageSeq): void;
  findLastMessageSummary(
    conversationId: ConversationId,
  ): ConversationMessageSummary | null;
  findMessageSummary(
    conversationId: ConversationId,
    messageId: ConversationMessageId,
  ): ConversationMessageSummary | null;
  /** In any state; 0 for a user message. */
  countToolCalls(
    conversationId: ConversationId,
    messageId: ConversationMessageId,
  ): number;
  /**
   * The newest `limit` messages below `beforeSeq`; `null` starts at the
   * latest. Bounded by total bytes as well, so a page may be shorter than
   * `limit` with `hasOlder` true, though never empty for that reason.
   */
  listMessagePage(
    conversationId: ConversationId,
    query: Readonly<{ beforeSeq: MessageSeq | null; limit: number }>,
  ): ConversationMessagePage;

  findToolCall(
    conversationId: ConversationId,
    toolCallId: ToolCallId,
  ): RecordedToolCall | null;
  listOpenToolCallSummaries(
    conversationId: ConversationId,
  ): readonly OpenToolCallSummary[];
  /** Unconditional: the transition was decided on a state read in the same unit of work. */
  saveToolCallState(
    toolCallId: ToolCallId,
    state: Exclude<ToolCallState, RequestedState>,
  ): void;

  findDigest(conversationId: ConversationId): ConversationDigest | null;
  findDigestSummary(
    conversationId: ConversationId,
  ): ConversationDigestSummary | null;
  /** Replaces the one the conversation has, if any. */
  saveDigest(conversationId: ConversationId, digest: ConversationDigest): void;
  removeDigest(conversationId: ConversationId): void;
}
