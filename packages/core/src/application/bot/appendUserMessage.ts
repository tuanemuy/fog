import { Conversation } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { AppendUserMessageDto } from "./gateway";
import {
  readTail,
  requireBotConnection,
  requireObservedConversation,
} from "./shared";
import {
  type AppendUserMessageView,
  readHeaderView,
  readUserMessageView,
} from "./view";

export type AppendUserMessageInput = AppendUserMessageDto &
  Readonly<{ userId: string }>;

/** S-BT-03. Whatever the last bot message left open is cancelled with it. */
export async function appendUserMessage({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  AppendUserMessageInput,
  Needs<"botGateway">
>): Promise<AppendUserMessageView> {
  return container.botGateway.appendUserMessage(userId, input);
}

export function appendUserMessageProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: AppendUserMessageDto,
  messageId: string,
  now: Date,
): AppendUserMessageView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const { conversation, message, cancelled } = Conversation.appendUserMessage(
    found.entity,
    readTail(ctx, found.entity),
    { messageId, text: input.text },
    now,
  );
  ctx.conversationRepository.insertMessage(message);
  for (const { id, state } of cancelled) {
    ctx.conversationRepository.saveToolCallState(id, state);
  }
  ctx.conversationRepository.save(conversation, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, conversation),
    message: readUserMessageView(ctx, message),
    cancelledToolCallIds: cancelled.map(({ id }) => id),
  };
}
