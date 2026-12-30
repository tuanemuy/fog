import { Conversation } from "@repo/core/domain/bot/entity";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { ValidationError } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { RewindConversationDto } from "./gateway";
import {
  requireBotConnection,
  requireMessage,
  requireObservedConversation,
} from "./shared";
import { type RewindConversationView, readHeaderView } from "./view";

export type RewindConversationInput = RewindConversationDto &
  Readonly<{ userId: string }>;

/** S-BT-07, before a regeneration. What the bot wrote to fog stays. */
export async function rewindConversation({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  RewindConversationInput,
  Needs<"botGateway">
>): Promise<RewindConversationView> {
  return container.botGateway.rewindConversation(userId, input);
}

export function rewindConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: RewindConversationDto,
  now: Date,
): RewindConversationView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const { id } = found.entity;
  const target = requireMessage(ctx, found.entity, input.fromMessageId);
  if (target.role !== "assistant") {
    throw new ValidationError(
      BotErrorCode.NotAnAssistantMessage,
      "Only a message of the bot can be regenerated",
    );
  }
  const { conversation, removeFromSeq, discardDigest } = Conversation.rewind(
    found.entity,
    target,
    ctx.conversationRepository.findDigestSummary(id),
    now,
  );
  ctx.conversationRepository.removeMessagesFrom(id, removeFromSeq);
  if (discardDigest) ctx.conversationRepository.removeDigest(id);
  ctx.conversationRepository.save(conversation, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, conversation),
    digestDiscarded: discardDigest,
  };
}
