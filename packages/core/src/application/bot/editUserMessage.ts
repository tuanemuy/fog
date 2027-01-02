import { Conversation } from "@repo/core/domain/bot/entity";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { ValidationError } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { EditUserMessageDto } from "./gateway";
import {
  requireBotConnection,
  requireMessage,
  requireObservedConversation,
} from "./shared";
import {
  type EditUserMessageView,
  readHeaderView,
  readUserMessageView,
} from "./view";

export type EditUserMessageInput = EditUserMessageDto &
  Readonly<{ userId: string }>;

/** S-BT-07. Drops the message and all that follows; what the bot wrote to fog stays. */
export async function editUserMessage({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  EditUserMessageInput,
  Needs<"botGateway">
>): Promise<EditUserMessageView> {
  return container.botGateway.editUserMessage(userId, input);
}

export function editUserMessageProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: EditUserMessageDto,
  newMessageId: string,
  now: Date,
): EditUserMessageView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const { id } = found.entity;
  const target = requireMessage(ctx, found.entity, input.messageId);
  if (target.role !== "user") {
    throw new ValidationError(
      BotErrorCode.NotAUserMessage,
      "Only a message of the user can be edited",
    );
  }
  const { conversation, message, removeFromSeq, discardDigest } =
    Conversation.editUserMessage(
      found.entity,
      target,
      ctx.conversationRepository.findDigestSummary(id),
      { messageId: newMessageId, text: input.text },
      now,
    );
  ctx.conversationRepository.removeMessagesFrom(id, removeFromSeq);
  ctx.conversationRepository.insertMessage(message);
  if (discardDigest) ctx.conversationRepository.removeDigest(id);
  ctx.conversationRepository.save(conversation, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, conversation),
    message: readUserMessageView(ctx, message),
    digestDiscarded: discardDigest,
  };
}
