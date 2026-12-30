import {
  type AwaitingApprovalState,
  Conversation,
  type RequestedState,
  type ToolCallState,
  ToolCallTransition,
} from "@repo/core/domain/bot/entity";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import type { RecordedToolCall } from "@repo/core/domain/bot/ports/conversationRepository";
import { BotActor } from "@repo/core/domain/bot/service";
import {
  type ToolCallError,
  ToolCallId,
  ToolCallOutput,
} from "@repo/core/domain/bot/valueObject";
import type { Versioned } from "@repo/core/domain/common/transactionalRepository";
import type { ActiveBotConnection } from "@repo/core/domain/identity/entity";
import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import { dispatchAiOperation } from "../ai/dispatcher";
import type { AiOperationInput } from "../ai/inputSchema";
import { ConflictError, NotFoundError } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { toActorDto } from "../identity/actorDto";
import { idOrNull } from "../idOrNull";
import {
  readHeaderView,
  readToolCallView,
  type ToolCallResultView,
} from "./view";

/** What the entry resolved before it opened the unit of work. */
export type ToolCallRun = Readonly<{
  userId: string;
  now: Date;
  nextId: () => string;
}>;

/** A tool call in the scope that is about to move it, with its conversation. */
export type LoadedToolCall = Readonly<{
  found: Versioned<Conversation>;
  recorded: RecordedToolCall;
}>;

export function requireToolCall(
  ctx: UserDataUnitOfWorkContext,
  found: Versioned<Conversation>,
  rawId: string,
): LoadedToolCall {
  const id = idOrNull(ToolCallId.create, rawId);
  const recorded =
    id && ctx.conversationRepository.findToolCall(found.entity.id, id);
  if (!recorded) {
    throw new NotFoundError(
      BotErrorCode.ToolCallNotFound,
      "The tool call was not found",
    );
  }
  return { found, recorded };
}

export function notAwaitingApproval(): ConflictError {
  return new ConflictError(
    BotErrorCode.ToolCallNotAwaitingApproval,
    "The tool call is not awaiting approval",
  );
}

/** The recorded state, with nothing written. */
export function replay(
  ctx: UserDataUnitOfWorkContext,
  { found, recorded }: LoadedToolCall,
): ToolCallResultView {
  return {
    conversation: readHeaderView(ctx, found.entity),
    toolCall: readToolCallView(ctx, recorded.toolCall),
    replayed: true,
  };
}

/** Writes a transition and the root it advances. `conversation` may already carry another change. */
export function recordTransition(
  ctx: UserDataUnitOfWorkContext,
  { found, recorded }: LoadedToolCall,
  conversation: Conversation,
  state: Exclude<ToolCallState, RequestedState>,
  now: Date,
): ToolCallResultView {
  const { toolCall } = recorded;
  const advanced = Conversation.recordToolCallProgress(conversation, now);
  ctx.conversationRepository.saveToolCallState(toolCall.id, state);
  ctx.conversationRepository.save(advanced, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, advanced),
    toolCall: readToolCallView(ctx, { ...toolCall, state }),
    replayed: false,
  };
}

/** The operation's writes and the record of its output share the scope; what it throws leaves neither. */
export function executeToolCall<N extends AiOperationName>(
  ctx: UserDataUnitOfWorkContext,
  loaded: LoadedToolCall,
  conversation: Conversation,
  execution: Readonly<{
    connection: ActiveBotConnection;
    current: RequestedState | AwaitingApprovalState;
    operation: N;
    input: AiOperationInput<N>;
  }>,
  { userId, now, nextId }: ToolCallRun,
): ToolCallResultView {
  const { connection, current, operation, input } = execution;
  const output = dispatchAiOperation(ctx, operation, input, {
    userId,
    actor: toActorDto(
      BotActor.forToolCall(connection, loaded.recorded.issuedBy),
    ),
    now,
    nextId,
  });
  const result = recordTransition(
    ctx,
    loaded,
    conversation,
    ToolCallTransition.complete(
      current,
      ToolCallOutput.fromSerialized(JSON.stringify(output)),
      now,
    ),
    now,
  );
  ctx.aiClientConnectionRepository.recordUsage(connection.id, now);
  return result;
}

/** A failure settled without calling the operation, so the connection was not used. */
export function failToolCall(
  ctx: UserDataUnitOfWorkContext,
  loaded: LoadedToolCall,
  conversation: Conversation,
  current: RequestedState | AwaitingApprovalState,
  error: ToolCallError,
  now: Date,
): ToolCallResultView {
  return recordTransition(
    ctx,
    loaded,
    conversation,
    ToolCallTransition.fail(current, error, now),
    now,
  );
}
