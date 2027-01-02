import { Conversation } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { AppendAssistantMessageDto } from "./gateway";
import {
  readTail,
  requireBotConnection,
  requireObservedConversation,
} from "./shared";
import {
  type AppendAssistantMessageView,
  readAssistantMessageView,
  readHeaderView,
} from "./view";

export type AppendAssistantMessageInput = AppendAssistantMessageDto &
  Readonly<{ userId: string }>;

/** S-BT-03 / S-BT-05 / S-BT-06. Records what the browser's model call answered; runs none of it. */
export async function appendAssistantMessage({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  AppendAssistantMessageInput,
  Needs<"botGateway">
>): Promise<AppendAssistantMessageView> {
  return container.botGateway.appendAssistantMessage(userId, input);
}

export function appendAssistantMessageProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: AppendAssistantMessageDto,
  nextId: () => string,
  now: Date,
): AppendAssistantMessageView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const { conversation, message } = Conversation.appendAssistantMessage(
    found.entity,
    readTail(ctx, found.entity),
    {
      messageId: nextId(),
      provider: input.provider,
      model: input.model,
      text: input.text,
      body:
        input.body.completion === "stopped"
          ? { completion: "stopped" }
          : {
              completion: "complete",
              toolCalls: input.body.toolCalls.map((toolCall) => ({
                ...toolCall,
                id: nextId(),
              })),
            },
    },
    now,
  );
  ctx.conversationRepository.insertMessage(message);
  ctx.conversationRepository.save(conversation, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, conversation),
    message: readAssistantMessageView(ctx, message),
  };
}
