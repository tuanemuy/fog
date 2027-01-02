import type {
  Conversation,
  ConversationTail,
} from "@repo/core/domain/bot/entity";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import type { ConversationMessageSummary } from "@repo/core/domain/bot/ports/conversationRepository";
import {
  ConversationId,
  ConversationMessageId,
} from "@repo/core/domain/bot/valueObject";
import type { Versioned } from "@repo/core/domain/common/transactionalRepository";
import type { ActiveBotConnection } from "@repo/core/domain/identity/entity";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  SystemError,
  SystemErrorCode,
  ValidationError,
} from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { idOrNull } from "../idOrNull";
import type { ObservedConversationDto } from "./gateway";

export function requireLimit(limit: number, max: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > max) {
    throw new ValidationError(
      "INVALID_LIMIT",
      `limit must be an integer between 1 and ${max}`,
    );
  }
  return limit;
}

/**
 * First in the scope of every usecase the table in `spec/usecases/bot.md`
 * marks as needing it, so that a revocation stops the next write.
 */
export function requireBotConnection(
  ctx: UserDataUnitOfWorkContext,
): ActiveBotConnection {
  const found = ctx.aiClientConnectionRepository.findActiveBot();
  if (found === null) {
    throw new ForbiddenError(
      BotErrorCode.BotNotEnabled,
      "The bot is not enabled",
    );
  }
  return found.entity;
}

export function requireConversation(
  ctx: UserDataUnitOfWorkContext,
  rawId: string,
): Versioned<Conversation> {
  const id = idOrNull(ConversationId.create, rawId);
  const found = id && ctx.conversationRepository.findById(id);
  if (!found) {
    throw new NotFoundError(
      BotErrorCode.ConversationNotFound,
      "The conversation was not found",
    );
  }
  return found;
}

export function requireVersion(actual: number, expected: number): void {
  if (actual !== expected) {
    throw new ConflictError(
      "OPTIMISTIC_LOCK_FAILURE",
      "It was changed since it was read",
    );
  }
}

/** Every other judgement on the conversation comes after this one. */
export function requireObservedConversation(
  ctx: UserDataUnitOfWorkContext,
  observed: ObservedConversationDto,
): Versioned<Conversation> {
  const found = requireConversation(ctx, observed.conversationId);
  requireVersion(found.entity.version, observed.expectedVersion);
  return found;
}

export function requireMessage(
  ctx: UserDataUnitOfWorkContext,
  conversation: Conversation,
  rawId: string,
): ConversationMessageSummary {
  const id = idOrNull(ConversationMessageId.create, rawId);
  const found =
    id && ctx.conversationRepository.findMessageSummary(conversation.id, id);
  if (!found) {
    throw new NotFoundError(
      BotErrorCode.MessageNotFound,
      "The message was not found",
    );
  }
  return found;
}

export function readTail(
  ctx: UserDataUnitOfWorkContext,
  { id }: Conversation,
): ConversationTail {
  const last = ctx.conversationRepository.findLastMessageSummary(id);
  if (last === null) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The conversation has no message",
    );
  }
  return last.role === "user"
    ? { lastRole: "user" }
    : {
        lastRole: "assistant",
        toolCallCount: ctx.conversationRepository.countToolCalls(id, last.id),
        openToolCalls: ctx.conversationRepository.listOpenToolCallSummaries(id),
      };
}
