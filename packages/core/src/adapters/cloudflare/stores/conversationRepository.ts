import {
  type AssistantMessage,
  Conversation,
  type ConversationDigest,
  type ConversationMessage,
  type OpenToolCallState,
  type ToolCall,
  type ToolCallState,
} from "@repo/core/domain/bot/entity";
import type {
  ConversationListItem,
  ConversationMessageSummary,
  ConversationRepository,
} from "@repo/core/domain/bot/ports/conversationRepository";
import {
  AssistantMessageText,
  type ConversationId,
  ConversationListCursor,
  ConversationMessageId,
  DigestText,
  MessageSeq,
  ModelName,
  RecordedProvider,
  RecordedToolName,
  RejectionReason,
  type ToolCallFailureKind,
  ToolCallId,
  ToolCallInput,
  UserMessageText,
} from "@repo/core/domain/bot/valueObject";
import type {
  ExpectedVersion,
  Versioned,
} from "@repo/core/domain/common/transactionalRepository";
import { RehydrationError } from "@repo/core/domain/error";
import { MemoId } from "@repo/core/domain/memo/valueObject";
import { updateMatchedRow } from "../rowRunner";
import { decodeKeysetCursor, encodeKeysetCursor } from "./keysetCursor";
import { occConflict } from "./occ";

/**
 * How many bytes of text, inputs and outputs one page of messages may carry,
 * its first message aside: a message over the budget is a page of its own.
 */
export const MESSAGE_PAGE_MAX_BYTES = 4_000_000;

type ConversationRow = Readonly<{
  id: string;
  title: string | null;
  always_allowed_tools: string;
  message_count: number;
  version: number;
  created_at: number;
  updated_at: number;
}>;

type ListRow = ConversationRow &
  Readonly<{
    first_head: string | null;
    latest_role: "user" | "assistant" | null;
    latest_head: string | null;
  }>;

type SummaryRow = Readonly<{
  id: string;
  seq: number;
  role: "user" | "assistant";
  attachment_memo_id: string | null;
}>;

type MessageRow = SummaryRow &
  Readonly<{
    provider: string | null;
    model: string | null;
    completion: "complete" | "stopped" | null;
    created_at: number;
    text: string;
  }>;

type ToolCallStateColumns = Readonly<{
  status: ToolCallState["status"];
  observed_target_version: number | null;
  rejection_reason: string | null;
  error_kind: ToolCallFailureKind | null;
  error_code: string | null;
  error_message: string | null;
  settled_at: number | null;
}>;

type ToolCallRow = ToolCallStateColumns &
  Readonly<{
    id: string;
    message_id: string;
    ordinal: number;
    tool: string;
    requested_at: number;
    input: string;
    output_truncated: number | null;
    output_content: string | null;
  }>;

type DigestRow = Readonly<{
  covers_through_seq: number;
  provider: string;
  model: string;
  created_at: number;
  text: string;
}>;

const CONVERSATION_COLUMNS =
  "id, title, always_allowed_tools, message_count, version, created_at, updated_at";

const SUMMARY_COLUMNS = "id, seq, role, attachment_memo_id";

const TOOL_CALL_SELECT = `SELECT c.id, c.message_id, c.ordinal, c.tool, c.status,
         c.observed_target_version, c.rejection_reason, c.error_kind, c.error_code,
         c.error_message, c.requested_at, c.settled_at, c.input,
         o.truncated AS output_truncated, o.content AS output_content
       FROM conversation_tool_calls c
       LEFT JOIN conversation_tool_outputs o ON o.tool_call_id = c.id`;

/** Everything the value objects refuse in a stored row is a broken row. */
function rebuild<T>(what: string, build: () => T): T {
  try {
    return build();
  } catch (cause) {
    throw new RehydrationError(`${what} cannot be rehydrated`, cause);
  }
}

function present<T>(value: T | null, column: string): T {
  if (value === null) throw new RehydrationError(`${column} is NULL`);
  return value;
}

function rehydrateConversation(
  row: ConversationRow,
  userId: string,
): Conversation {
  return rebuild(`conversation ${row.id}`, () =>
    Conversation.reconstruct({
      id: row.id,
      userId,
      title: row.title,
      alwaysAllowedTools: JSON.parse(row.always_allowed_tools) as string[],
      messageCount: row.message_count,
      version: row.version,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }),
  );
}

function rehydrateSummary(row: SummaryRow): ConversationMessageSummary {
  return rebuild(`conversation message ${row.id}`, () => {
    const id = ConversationMessageId.create(row.id);
    const seq = MessageSeq.create(row.seq);
    if (row.role === "assistant") return { id, seq, role: "assistant" };
    return seq === MessageSeq.first()
      ? {
          id,
          seq,
          role: "user",
          position: "first",
          attachment: toAttachment(row),
        }
      : { id, seq, role: "user", position: "following" };
  });
}

function toAttachment({ attachment_memo_id }: SummaryRow) {
  return attachment_memo_id === null
    ? null
    : ({ kind: "memo", memoId: MemoId.create(attachment_memo_id) } as const);
}

function toToolCallState(row: ToolCallRow): ToolCallState {
  const settledAt = () => new Date(present(row.settled_at, "settled_at"));
  switch (row.status) {
    case "requested":
      return { status: "requested" };
    case "awaitingApproval":
      return {
        status: "awaitingApproval",
        observedTargetVersion: row.observed_target_version,
      };
    case "completed":
      return {
        status: "completed",
        output: {
          content: present(row.output_content, "content"),
          truncated: row.output_truncated === 1,
        },
        settledAt: settledAt(),
      };
    case "failed":
      return {
        status: "failed",
        error: {
          kind: present(row.error_kind, "error_kind"),
          code: present(row.error_code, "error_code"),
          message: present(row.error_message, "error_message"),
        },
        settledAt: settledAt(),
      };
    case "rejected":
      return {
        status: "rejected",
        reason: RejectionReason.create(row.rejection_reason),
        settledAt: settledAt(),
      };
    case "cancelled":
      return { status: "cancelled", settledAt: settledAt() };
  }
}

function rehydrateToolCall(row: ToolCallRow): ToolCall {
  return rebuild(`conversation tool call ${row.id}`, () => ({
    id: ToolCallId.create(row.id),
    messageId: ConversationMessageId.create(row.message_id),
    ordinal: row.ordinal,
    tool: RecordedToolName.reconstruct(row.tool),
    input: ToolCallInput.create(row.input),
    requestedAt: new Date(row.requested_at),
    state: toToolCallState(row),
  }));
}

function rehydrateMessage(
  row: MessageRow,
  conversationId: ConversationId,
  toolCalls: readonly ToolCall[],
): ConversationMessage {
  return rebuild(`conversation message ${row.id}`, () => {
    const base = {
      id: ConversationMessageId.create(row.id),
      conversationId,
      seq: MessageSeq.create(row.seq),
      createdAt: new Date(row.created_at),
    };
    if (row.role === "user") {
      const text = UserMessageText.create(row.text);
      return base.seq === MessageSeq.first()
        ? {
            ...base,
            role: "user",
            position: "first",
            text,
            attachment: toAttachment(row),
          }
        : { ...base, role: "user", position: "following", text };
    }
    const assistant = {
      ...base,
      role: "assistant",
      text: AssistantMessageText.create(row.text),
      provider: RecordedProvider.reconstruct(present(row.provider, "provider")),
      model: ModelName.create(present(row.model, "model")),
    } as const;
    return row.completion === "stopped"
      ? { ...assistant, completion: "stopped", toolCalls: [] }
      : { ...assistant, completion: "complete", toolCalls };
  });
}

/** Every column a state decides, in `ToolCallStateColumns` order. */
function stateBindings(state: ToolCallState): SqlStorageValue[] {
  const settledAt = "settledAt" in state ? state.settledAt.getTime() : null;
  const error = state.status === "failed" ? state.error : null;
  return [
    state.status,
    state.status === "awaitingApproval" ? state.observedTargetVersion : null,
    state.status === "rejected" ? state.reason : null,
    error?.kind ?? null,
    error?.code ?? null,
    error?.message ?? null,
    settledAt,
  ];
}

/** Exported so the plan test reads the statements the repository runs. */
export const CONVERSATION_STATEMENTS = {
  /** The heads are read through the messages' own `(conversation_id, seq)` index. */
  list: (positioned: boolean) =>
    `SELECT ${CONVERSATION_COLUMNS.split(", ")
      .map((column) => `c.${column}`)
      .join(", ")},
         substr(f.text, 1, ?) AS first_head,
         l.role AS latest_role, substr(l.text, 1, ?) AS latest_head
       FROM conversations c
       LEFT JOIN conversation_messages f ON f.conversation_id = c.id AND f.seq = 1
       LEFT JOIN conversation_messages l ON l.conversation_id = c.id AND l.seq = c.message_count
       ${positioned ? "WHERE (c.updated_at, c.id) < (?, ?)" : ""}
       ORDER BY c.updated_at DESC, c.id DESC LIMIT ?`,

  oldest: `SELECT ${CONVERSATION_COLUMNS} FROM conversations ORDER BY updated_at ASC, id ASC LIMIT ?`,

  /** What each message weighs, without reading any of it. */
  messageWeights: (positioned: boolean) =>
    `SELECT m.seq, octet_length(m.text) + COALESCE((
         SELECT SUM(octet_length(c.input) + COALESCE((
           SELECT octet_length(o.content) FROM conversation_tool_outputs o WHERE o.tool_call_id = c.id), 0))
         FROM conversation_tool_calls c WHERE c.message_id = m.id), 0) AS bytes
       FROM conversation_messages m
       WHERE m.conversation_id = ?${positioned ? " AND m.seq < ?" : ""}
       ORDER BY m.seq DESC LIMIT ?`,

  messagesBetween: `SELECT ${SUMMARY_COLUMNS}, provider, model, completion, created_at, text
       FROM conversation_messages
       WHERE conversation_id = ? AND seq BETWEEN ? AND ? ORDER BY seq ASC`,

  toolCallsBetween: `${TOOL_CALL_SELECT}
       WHERE c.message_id IN (
         SELECT id FROM conversation_messages WHERE conversation_id = ? AND seq BETWEEN ? AND ?)
       ORDER BY c.message_id, c.ordinal`,

  openToolCalls: `SELECT id, status, observed_target_version FROM conversation_tool_calls
       WHERE conversation_id = ? AND status IN ('requested','awaitingApproval') ORDER BY ordinal`,
} as const;

/** How many of the newest messages fit the page: always the first, then up to the byte budget. */
function countWithinBudget(weights: readonly { bytes: number }[]): number {
  let total = 0;
  for (const [index, { bytes }] of weights.entries()) {
    total += bytes;
    if (index > 0 && total > MESSAGE_PAGE_MAX_BYTES) return index;
  }
  return weights.length;
}

/**
 * `conversations` and its children (`spec/database/index.md`). `userId` is
 * the object's own identity, never a row predicate.
 */
export function createConversationRepository(
  sql: SqlStorage,
  selfUserId: string,
): ConversationRepository {
  const versioned = (row: ConversationRow): Versioned<Conversation> => ({
    entity: rehydrateConversation(row, selfUserId),
    expectedVersion: row.version as ExpectedVersion<Conversation>,
  });

  /** Child first: the foreign keys' cascade is only the second line of defence. */
  const removeMessages = (id: ConversationId, fromSeq: number): void => {
    const messages =
      "SELECT id FROM conversation_messages WHERE conversation_id = ? AND seq >= ?";
    const toolCalls = `SELECT id FROM conversation_tool_calls WHERE message_id IN (${messages})`;
    sql.exec(
      `DELETE FROM conversation_tool_outputs WHERE tool_call_id IN (${toolCalls})`,
      id,
      fromSeq,
    );
    sql.exec(
      `DELETE FROM conversation_tool_calls WHERE message_id IN (${messages})`,
      id,
      fromSeq,
    );
    sql.exec(
      "DELETE FROM conversation_messages WHERE conversation_id = ? AND seq >= ?",
      id,
      fromSeq,
    );
  };

  const removeDigest = (id: ConversationId): void => {
    sql.exec("DELETE FROM conversation_digests WHERE conversation_id = ?", id);
  };

  const insertOutput = (id: ToolCallId, state: ToolCallState): void => {
    if (state.status !== "completed") return;
    sql.exec(
      "INSERT INTO conversation_tool_outputs (tool_call_id, truncated, content) VALUES (?, ?, ?)",
      id,
      state.output.truncated ? 1 : 0,
      state.output.content,
    );
  };

  const insertToolCall = (
    toolCall: ToolCall,
    conversationId: ConversationId,
  ): void => {
    sql.exec(
      `INSERT INTO conversation_tool_calls
         (status, observed_target_version, rejection_reason, error_kind, error_code, error_message,
          settled_at, id, message_id, conversation_id, ordinal, tool, requested_at, input)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...stateBindings(toolCall.state),
      toolCall.id,
      toolCall.messageId,
      conversationId,
      toolCall.ordinal,
      toolCall.tool,
      toolCall.requestedAt.getTime(),
      toolCall.input,
    );
    insertOutput(toolCall.id, toolCall.state);
  };

  const insertMessageRow = (message: ConversationMessage): void => {
    const assistant = message.role === "assistant" ? message : null;
    const memoId =
      message.role === "user" && message.position === "first"
        ? (message.attachment?.memoId ?? null)
        : null;
    sql.exec(
      `INSERT INTO conversation_messages
         (id, conversation_id, seq, role, attachment_memo_id, provider, model, completion, created_at, text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      message.id,
      message.conversationId,
      message.seq,
      message.role,
      memoId,
      assistant?.provider ?? null,
      assistant?.model ?? null,
      assistant?.completion ?? null,
      message.createdAt.getTime(),
      message.text,
    );
  };

  const toListItem = (row: ListRow): ConversationListItem => ({
    conversation: rehydrateConversation(row, selfUserId),
    ...rebuild(`conversation ${row.id}`, () => ({
      firstUserMessageHead: present(row.first_head, "first message"),
      latestMessageHead: {
        role: present(row.latest_role, "last message"),
        text: present(row.latest_head, "last message"),
      },
    })),
  });

  return {
    insert(conversation) {
      sql.exec(
        `INSERT INTO conversations (${CONVERSATION_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        conversation.id,
        conversation.title,
        JSON.stringify([...conversation.alwaysAllowedTools]),
        conversation.messageCount,
        conversation.version,
        conversation.createdAt.getTime(),
        conversation.updatedAt.getTime(),
      );
    },

    save(conversation, expectedVersion) {
      const matched = updateMatchedRow(
        sql,
        `UPDATE conversations
           SET title = ?, always_allowed_tools = ?, message_count = ?, version = ?, updated_at = ?
         WHERE id = ? AND version = ?`,
        conversation.title,
        JSON.stringify([...conversation.alwaysAllowedTools]),
        conversation.messageCount,
        conversation.version,
        conversation.updatedAt.getTime(),
        conversation.id,
        expectedVersion as number,
      );
      if (!matched) throw occConflict();
    },

    delete(id, expectedVersion) {
      removeMessages(id, 1);
      removeDigest(id);
      const matched = updateMatchedRow(
        sql,
        "DELETE FROM conversations WHERE id = ? AND version = ?",
        id,
        expectedVersion as number,
      );
      if (!matched) throw occConflict();
    },

    findById(id) {
      const row = sql
        .exec<ConversationRow>(
          `SELECT ${CONVERSATION_COLUMNS} FROM conversations WHERE id = ?`,
          id,
        )
        .toArray()[0];
      return row ? versioned(row) : null;
    },

    findFirstUserMessageHead(id, headLength) {
      return (
        sql
          .exec<{ head: string }>(
            "SELECT substr(text, 1, ?) AS head FROM conversation_messages WHERE conversation_id = ? AND seq = 1",
            headLength,
            id,
          )
          .toArray()[0]?.head ?? null
      );
    },

    count() {
      return sql
        .exec<{ n: number }>("SELECT COUNT(*) AS n FROM conversations")
        .one().n;
    },

    listByUpdatedAt({ cursor, limit, headLength, latestMessageHeadLength }) {
      const position =
        cursor === null ? null : decodeKeysetCursor(cursor, "conversation");
      const rows = sql
        .exec<ListRow>(
          CONVERSATION_STATEMENTS.list(position !== null),
          headLength,
          latestMessageHeadLength,
          ...(position === null ? [] : [position.p, position.i]),
          limit + 1,
        )
        .toArray();
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: page.map(toListItem),
        nextCursor:
          rows.length > limit && last
            ? ConversationListCursor.create(
                encodeKeysetCursor({ p: last.updated_at, i: last.id }),
              )
            : null,
      };
    },

    listOldestByUpdatedAt(limit) {
      return sql
        .exec<ConversationRow>(CONVERSATION_STATEMENTS.oldest, limit)
        .toArray()
        .map(versioned);
    },

    insertMessage(message) {
      insertMessageRow(message);
      if (message.role !== "assistant") return;
      for (const toolCall of message.toolCalls) {
        insertToolCall(toolCall, message.conversationId);
      }
    },

    removeMessagesFrom: removeMessages,

    findLastMessageSummary(conversationId) {
      const row = sql
        .exec<SummaryRow>(
          `SELECT ${SUMMARY_COLUMNS} FROM conversation_messages WHERE conversation_id = ? ORDER BY seq DESC LIMIT 1`,
          conversationId,
        )
        .toArray()[0];
      return row ? rehydrateSummary(row) : null;
    },

    findMessageSummary(conversationId, messageId) {
      const row = sql
        .exec<SummaryRow>(
          `SELECT ${SUMMARY_COLUMNS} FROM conversation_messages WHERE id = ? AND conversation_id = ?`,
          messageId,
          conversationId,
        )
        .toArray()[0];
      return row ? rehydrateSummary(row) : null;
    },

    countToolCalls(conversationId, messageId) {
      return sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM conversation_tool_calls WHERE message_id = ? AND conversation_id = ?",
          messageId,
          conversationId,
        )
        .one().n;
    },

    listMessagePage(conversationId, { beforeSeq, limit }) {
      const weights = sql
        .exec<{ seq: number; bytes: number }>(
          CONVERSATION_STATEMENTS.messageWeights(beforeSeq !== null),
          conversationId,
          ...(beforeSeq === null ? [] : [beforeSeq]),
          limit + 1,
        )
        .toArray();
      const taken = weights.slice(
        0,
        countWithinBudget(weights.slice(0, limit)),
      );
      const newest = taken[0];
      const oldest = taken.at(-1);
      if (!newest || !oldest) return { items: [], hasOlder: false };

      const range = [conversationId, oldest.seq, newest.seq] as const;
      const toolCalls = new Map<string, ToolCall[]>();
      for (const row of sql.exec<ToolCallRow>(
        CONVERSATION_STATEMENTS.toolCallsBetween,
        ...range,
      )) {
        const siblings = toolCalls.get(row.message_id) ?? [];
        siblings.push(rehydrateToolCall(row));
        toolCalls.set(row.message_id, siblings);
      }
      return {
        items: sql
          .exec<MessageRow>(CONVERSATION_STATEMENTS.messagesBetween, ...range)
          .toArray()
          .map((row) =>
            rehydrateMessage(row, conversationId, toolCalls.get(row.id) ?? []),
          ),
        hasOlder: weights.length > taken.length,
      };
    },

    findToolCall(conversationId, toolCallId) {
      const row = sql
        .exec<ToolCallRow>(
          `${TOOL_CALL_SELECT} WHERE c.id = ? AND c.conversation_id = ?`,
          toolCallId,
          conversationId,
        )
        .toArray()[0];
      if (!row) return null;
      const issuer = sql
        .exec<Pick<MessageRow, "id" | "seq" | "provider" | "model">>(
          "SELECT id, seq, provider, model FROM conversation_messages WHERE id = ?",
          row.message_id,
        )
        .one();
      return {
        toolCall: rehydrateToolCall(row),
        issuedBy: rebuild<
          Pick<AssistantMessage, "id" | "seq" | "provider" | "model">
        >(`conversation message ${issuer.id}`, () => ({
          id: ConversationMessageId.create(issuer.id),
          seq: MessageSeq.create(issuer.seq),
          provider: RecordedProvider.reconstruct(
            present(issuer.provider, "provider"),
          ),
          model: ModelName.create(present(issuer.model, "model")),
        })),
      };
    },

    listOpenToolCallSummaries(conversationId) {
      return sql
        .exec<{
          id: string;
          status: OpenToolCallState["status"];
          observed_target_version: number | null;
        }>(CONVERSATION_STATEMENTS.openToolCalls, conversationId)
        .toArray()
        .map((row) => ({
          id: ToolCallId.create(row.id),
          state:
            row.status === "requested"
              ? { status: "requested" }
              : {
                  status: "awaitingApproval",
                  observedTargetVersion: row.observed_target_version,
                },
        }));
    },

    saveToolCallState(toolCallId, state) {
      sql.exec(
        `UPDATE conversation_tool_calls
           SET status = ?, observed_target_version = ?, rejection_reason = ?,
               error_kind = ?, error_code = ?, error_message = ?, settled_at = ?
         WHERE id = ?`,
        ...stateBindings(state),
        toolCallId,
      );
      insertOutput(toolCallId, state);
    },

    findDigest(conversationId): ConversationDigest | null {
      const row = sql
        .exec<DigestRow>(
          "SELECT covers_through_seq, provider, model, created_at, text FROM conversation_digests WHERE conversation_id = ?",
          conversationId,
        )
        .toArray()[0];
      if (!row) return null;
      return rebuild(`digest of conversation ${conversationId}`, () => ({
        text: DigestText.create(row.text),
        coversThroughSeq: MessageSeq.create(row.covers_through_seq),
        provider: RecordedProvider.reconstruct(row.provider),
        model: ModelName.create(row.model),
        createdAt: new Date(row.created_at),
      }));
    },

    findDigestSummary(conversationId) {
      const row = sql
        .exec<{ covers_through_seq: number }>(
          "SELECT covers_through_seq FROM conversation_digests WHERE conversation_id = ?",
          conversationId,
        )
        .toArray()[0];
      return row
        ? { coversThroughSeq: MessageSeq.create(row.covers_through_seq) }
        : null;
    },

    saveDigest(conversationId, digest) {
      sql.exec(
        `INSERT INTO conversation_digests
           (conversation_id, covers_through_seq, provider, model, created_at, text)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (conversation_id) DO UPDATE SET
           covers_through_seq = excluded.covers_through_seq, provider = excluded.provider,
           model = excluded.model, created_at = excluded.created_at, text = excluded.text`,
        conversationId,
        digest.coversThroughSeq,
        digest.provider,
        digest.model,
        digest.createdAt.getTime(),
        digest.text,
      );
    },

    removeDigest,
  };
}
