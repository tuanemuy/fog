import {
  inUserDataStorage,
  withUserDataContext,
} from "@repo/core/adapters/cloudflare/__tests__/helpers";
import {
  createTestContainer,
  registerTestUser,
} from "@repo/core/adapters/cloudflare/__tests__/testContainer";
import type { RequestContainer } from "@repo/core/application/di/types";
import type { UserDataUnitOfWorkContext } from "@repo/core/application/execution/unitOfWork";
import { enableBot } from "@repo/core/application/identity/enableBot";
import { listAiClientConnections } from "@repo/core/application/identity/listAiClientConnections";
import { revokeAiClientConnection } from "@repo/core/application/identity/revokeAiClientConnection";
import type { ApprovalMode } from "@repo/core/domain/bot/valueObject";
import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import { expect } from "vitest";
import { appendAssistantMessage } from "../appendAssistantMessage";
import { appendUserMessage } from "../appendUserMessage";
import { applyGeneratedTitle } from "../applyGeneratedTitle";
import { approveBotToolCall } from "../approveBotToolCall";
import {
  checkAssistantMessageBody,
  type ProposedToolCall,
} from "../assistantMessageBody";
import { changeApprovalMode } from "../changeApprovalMode";
import { compactConversation } from "../compactConversation";
import { deleteConversation } from "../deleteConversation";
import { editUserMessage } from "../editUserMessage";
import { executeBotToolCall } from "../executeBotToolCall";
import { getBotSettings } from "../getBotSettings";
import { getConversation } from "../getConversation";
import { rejectBotToolCall } from "../rejectBotToolCall";
import { renameConversation } from "../renameConversation";
import { rewindConversation } from "../rewindConversation";
import { startConversation } from "../startConversation";
import type { ToolCallRun } from "../toolCall";
import type {
  AssistantMessageView,
  ConversationHeaderView,
  ConversationPageView,
  ToolCallView,
} from "../view";

export const ANTHROPIC = {
  provider: "anthropic",
  model: "claude-sonnet-4-5",
} as const;

export type ToolCallTuple = readonly [tool: AiOperationName, input: unknown];

export type BotUser = Readonly<{
  container: RequestContainer;
  userId: string;
  /** The bot connection made with the user. */
  connectionId: string;
}>;

export async function botUser(mode?: ApprovalMode): Promise<BotUser> {
  const container = createTestContainer();
  const { userId } = await registerTestUser(container);
  const { connectionId } = await enableBot({ container, input: { userId } });
  const user = { container, userId, connectionId };
  if (mode !== undefined) await setApprovalMode(user, mode);
  return user;
}

export async function setApprovalMode(
  { container, userId }: BotUser,
  approvalMode: ApprovalMode,
): Promise<void> {
  const { settings } = await getBotSettings({ container, input: { userId } });
  await changeApprovalMode({
    container,
    input: { userId, approvalMode, expectedVersion: settings.version },
  });
}

export async function revokeBot({
  container,
  userId,
  connectionId,
}: BotUser): Promise<void> {
  await revokeAiClientConnection({
    container,
    input: { userId, connectionId },
  });
}

export async function botLastUsedAt({
  container,
  userId,
  connectionId,
}: BotUser): Promise<Date | null> {
  const { connections } = await listAiClientConnections({
    container,
    input: { userId },
  });
  const found = connections.find((row) => row.connectionId === connectionId);
  if (found === undefined) throw new Error("the bot connection is missing");
  return found.lastUsedAt;
}

/** One conversation as one screen drives it: every call sends the version the last one answered. */
export class Chat {
  private constructor(
    readonly user: BotUser,
    public header: ConversationHeaderView,
  ) {}

  static async start(
    user: BotUser,
    text = "相談",
    attachedMemoId: string | null = null,
  ): Promise<Chat> {
    const { conversation } = await startConversation({
      container: user.container,
      input: { userId: user.userId, text, attachedMemoId },
    });
    return new Chat(user, conversation);
  }

  get id(): string {
    return this.header.conversationId;
  }

  get version(): number {
    return this.header.version;
  }

  /** What every write of this screen sends. */
  get observed() {
    return {
      userId: this.user.userId,
      conversationId: this.id,
      expectedVersion: this.version,
    };
  }

  private async follow<T extends { conversation: ConversationHeaderView }>(
    answer: Promise<T>,
  ): Promise<T> {
    const result = await answer;
    this.header = result.conversation;
    return result;
  }

  say(text = "続けて") {
    return this.follow(
      appendUserMessage({
        container: this.user.container,
        input: { ...this.observed, text },
      }),
    );
  }

  answer(
    toolCalls: readonly ProposedToolCall[] = [],
    overrides: Partial<{
      text: string;
      provider: string;
      model: string;
      completion: "complete" | "stopped";
    }> = {},
  ) {
    const { completion = "complete", ...message } = overrides;
    return this.follow(
      appendAssistantMessage({
        container: this.user.container,
        input: {
          ...this.observed,
          ...ANTHROPIC,
          text: "返事",
          ...message,
          body: checkAssistantMessageBody({ completion, toolCalls }),
        },
      }),
    );
  }

  /** A bot message of `calls` alone, and the ids the server gave them. */
  async call(...calls: readonly ToolCallTuple[]): Promise<string[]> {
    const { message } = await this.answer(
      calls.map(([tool, input]) => ({ tool, input })),
    );
    return idsOf(message);
  }

  execute(toolCallId: string) {
    return this.follow(
      executeBotToolCall({
        container: this.user.container,
        input: { ...this.observed, toolCallId },
      }),
    );
  }

  approve(toolCallId: string, alwaysAllow = false) {
    return this.follow(
      approveBotToolCall({
        container: this.user.container,
        input: { ...this.observed, toolCallId, alwaysAllow },
      }),
    );
  }

  reject(toolCallId: string, reason: string | null = null) {
    return this.follow(
      rejectBotToolCall({
        container: this.user.container,
        input: { ...this.observed, toolCallId, reason },
      }),
    );
  }

  compact(coversThroughSeq: number, text = "要約") {
    return this.follow(
      compactConversation({
        container: this.user.container,
        input: { ...this.observed, ...ANTHROPIC, coversThroughSeq, text },
      }),
    );
  }

  edit(messageId: string, text: string) {
    return this.follow(
      editUserMessage({
        container: this.user.container,
        input: { ...this.observed, messageId, text },
      }),
    );
  }

  rewind(fromMessageId: string) {
    return this.follow(
      rewindConversation({
        container: this.user.container,
        input: { ...this.observed, fromMessageId },
      }),
    );
  }

  rename(title: string) {
    return this.follow(
      renameConversation({
        container: this.user.container,
        input: { ...this.observed, title },
      }),
    );
  }

  applyTitle(title: string) {
    return this.follow(
      applyGeneratedTitle({
        container: this.user.container,
        input: { ...this.observed, title },
      }),
    );
  }

  delete() {
    return deleteConversation({
      container: this.user.container,
      input: { userId: this.user.userId, conversationId: this.id },
    });
  }

  read(
    page: Readonly<{ beforeSeq?: number; limit?: number }> = {},
  ): Promise<ConversationPageView> {
    return getConversation({
      container: this.user.container,
      input: {
        userId: this.user.userId,
        conversationId: this.id,
        limit: 100,
        ...page,
      },
    });
  }

  /** A second screen that has read what this one has. */
  otherScreen(): Chat {
    return new Chat(this.user, this.header);
  }

  /** The ids of the messages, `seq` ascending. */
  async messageIds(): Promise<string[]> {
    const { messages } = await this.read();
    return messages.map(({ messageId }) => messageId);
  }

  async toolCall(toolCallId: string): Promise<ToolCallView> {
    const { messages } = await this.read();
    const found = messages
      .flatMap((message) =>
        message.role === "assistant" ? message.toolCalls : [],
      )
      .find((toolCall) => toolCall.toolCallId === toolCallId);
    if (found === undefined) throw new Error("the tool call is missing");
    return found;
  }
}

function idsOf(message: AssistantMessageView): string[] {
  return message.toolCalls.map(({ toolCallId }) => toolCallId);
}

/** `[first]` without the undefined of an index access. */
export function only<T>([value]: readonly T[]): T {
  if (value === undefined) throw new Error("expected one");
  return value;
}

const JOB_TABLES = new Set(["jobs", "outbox_events", "_meta"]);

/** Every row but the job rows, which the alarm moves by itself. */
export function snapshot(userId: string): Promise<unknown> {
  return inUserDataStorage(userId, (sql) =>
    Object.fromEntries(
      sql
        .exec<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%\\_fts%' ESCAPE '\\' AND name NOT LIKE '\\_cf%' ESCAPE '\\'",
        )
        .toArray()
        .filter(({ name }) => !JOB_TABLES.has(name))
        .map(({ name }) => [
          name,
          sql.exec(`SELECT * FROM "${name}"`).toArray(),
        ]),
    ),
  );
}

/** The refusals the use cases answer themselves; the others are the domain's. */
const ERROR_OF: Readonly<Record<string, string>> = {
  ATTACHED_MEMO_NOT_FOUND: "NotFoundError",
  BOT_NOT_ENABLED: "ForbiddenError",
  CONVERSATION_NOT_FOUND: "NotFoundError",
  MESSAGE_NOT_FOUND: "NotFoundError",
  NOT_A_USER_MESSAGE: "ValidationError",
  NOT_AN_ASSISTANT_MESSAGE: "ValidationError",
  OPTIMISTIC_LOCK_FAILURE: "ConflictError",
  TARGET_CHANGED_WHILE_AWAITING: "ConflictError",
  TOOL_CALL_NOT_AWAITING_APPROVAL: "ConflictError",
  TOOL_CALL_NOT_FOUND: "NotFoundError",
};

/** Runs `attempt`, which fails with `code`, and holds that no row changed. */
export async function expectRefused(
  userId: string,
  attempt: () => Promise<unknown>,
  code: string,
): Promise<void> {
  const before = await snapshot(userId);
  await expect(attempt()).rejects.toMatchObject({
    code,
    name: ERROR_OF[code] ?? "BusinessRuleError",
  });
  expect(await snapshot(userId)).toEqual(before);
}

/** Runs `operate` and hands back a check that a time was taken while it ran. */
export async function timed<T>(
  operate: () => Promise<T>,
): Promise<{ result: T; expectNow: (at: Date | null) => void }> {
  const from = Date.now();
  const result = await operate();
  const to = Date.now();
  return {
    result,
    expectNow: (at) => {
      expect(at?.getTime()).toBeGreaterThanOrEqual(from);
      expect(at?.getTime()).toBeLessThanOrEqual(to);
    },
  };
}

/** Calls a procedure as the scope does, without the RPC entry around it. */
export function callProcedure<T>(
  { userId }: BotUser,
  procedure: (ctx: UserDataUnitOfWorkContext, run: ToolCallRun) => T,
): Promise<T> {
  let minted = 0;
  const run: ToolCallRun = {
    userId,
    now: new Date(),
    nextId: () => `minted-${++minted}`,
  };
  return withUserDataContext(userId, ((ctx: UserDataUnitOfWorkContext) =>
    procedure(ctx, run)) as never);
}

/** The recorded call as it would stand had its operation left the catalogue since. */
export function renameRecordedTool(
  userId: string,
  toolCallId: string,
  tool: string,
): Promise<void> {
  return inUserDataStorage(userId, (sql) => {
    sql.exec(
      "UPDATE conversation_tool_calls SET tool = ? WHERE id = ?",
      tool,
      toolCallId,
    );
  });
}

/** The recorded call as it would stand had its operation's schema changed since. */
export function rewriteRecordedInput(
  userId: string,
  toolCallId: string,
  input: unknown,
): Promise<void> {
  return inUserDataStorage(userId, (sql) => {
    sql.exec(
      "UPDATE conversation_tool_calls SET input = ? WHERE id = ?",
      JSON.stringify(input),
      toolCallId,
    );
  });
}

/** Until released, every `event` on `table` runs `action` in place of the statement. */
export async function sabotage(
  userId: string,
  event: "INSERT" | "UPDATE",
  table: string,
  action: "ABORT" | "IGNORE",
): Promise<() => Promise<void>> {
  const name = `sabotage_${event}_${table}`;
  const raise = action === "ABORT" ? "RAISE(ABORT, 'full')" : "RAISE(IGNORE)";
  await inUserDataStorage(userId, (sql) => {
    sql.exec(
      `CREATE TRIGGER ${name} BEFORE ${event} ON ${table} BEGIN SELECT ${raise}; END`,
    );
  });
  return () =>
    inUserDataStorage(userId, (sql) => {
      sql.exec(`DROP TRIGGER ${name}`);
    });
}

/** Puts the conversation's last update at `at`, which the order of the list and the eviction go by. */
export function setUpdatedAt(
  { user: { userId }, id }: Chat,
  at: number,
): Promise<void> {
  return inUserDataStorage(userId, (sql) => {
    sql.exec("UPDATE conversations SET updated_at = ? WHERE id = ?", at, id);
  });
}

/** Conversations of one message each, the first of them updated at `from`. */
export function seedConversations(
  userId: string,
  count: number,
  from: number,
): Promise<void> {
  return inUserDataStorage(userId, (sql) => {
    for (let index = 0; index < count; index++) {
      const id = `seeded-${index}`;
      const at = from + index;
      sql.exec(
        "INSERT INTO conversations (id, title, always_allowed_tools, message_count, version, created_at, updated_at) VALUES (?, NULL, '[]', 1, 0, ?, ?)",
        id,
        at,
        at,
      );
      sql.exec(
        "INSERT INTO conversation_messages (id, conversation_id, seq, role, created_at, text) VALUES (?, ?, 1, 'user', ?, '相談')",
        `${id}-first`,
        id,
        at,
      );
    }
  });
}

export function countRows(userId: string, table: string): Promise<number> {
  return inUserDataStorage(userId, (sql) =>
    Number(sql.exec(`SELECT count(*) AS n FROM ${table}`).one().n),
  );
}

export function memosWith(userId: string, body: string): Promise<string[]> {
  return inUserDataStorage(userId, (sql) =>
    sql
      .exec<{ id: string }>("SELECT id FROM memos WHERE body = ?", body)
      .toArray()
      .map(({ id }) => id),
  );
}

export type RevisionActorRow = Readonly<{
  actor_type: string;
  actor_connection_id: string | null;
  actor_client_name: string | null;
}>;

export function latestRevisionActor(
  userId: string,
  memoId: string,
): Promise<RevisionActorRow> {
  return inUserDataStorage(userId, (sql) =>
    sql
      .exec<RevisionActorRow>(
        "SELECT actor_type, actor_connection_id, actor_client_name FROM memo_revisions WHERE memo_id = ? ORDER BY revision_number DESC LIMIT 1",
        memoId,
      )
      .one(),
  );
}
