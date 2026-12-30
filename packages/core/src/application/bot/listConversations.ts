import {
  ConversationListCursor,
  FIRST_MESSAGE_HEAD_LENGTH,
  LATEST_MESSAGE_HEAD_LENGTH,
} from "@repo/core/domain/bot/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { ListConversationsDto } from "./gateway";
import { requireLimit } from "./shared";
import type { ConversationListView } from "./view";

export const CONVERSATION_LIST_MAX_LIMIT = 50;

export type ListConversationsInput = Readonly<{
  userId: string;
  cursor?: string | null;
  limit: number;
}>;

/** S-BT-09, request side. */
export async function listConversations({
  container,
  input,
}: ServiceArgs<
  ListConversationsInput,
  Needs<"botGateway">
>): Promise<ConversationListView> {
  return container.botGateway.listConversations(input.userId, {
    cursor: input.cursor ?? null,
    limit: requireLimit(input.limit, CONVERSATION_LIST_MAX_LIMIT),
  });
}

export function listConversationsProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ListConversationsDto,
): ConversationListView {
  const page = ctx.conversationRepository.listByUpdatedAt({
    cursor:
      input.cursor === null
        ? null
        : ConversationListCursor.create(input.cursor),
    limit: input.limit,
    headLength: FIRST_MESSAGE_HEAD_LENGTH,
    latestMessageHeadLength: LATEST_MESSAGE_HEAD_LENGTH,
  });
  return {
    items: page.items.map(
      ({ conversation, firstUserMessageHead, latestMessageHead }) => ({
        conversationId: conversation.id,
        title: conversation.title,
        firstUserMessageHead,
        latestMessageHead,
        messageCount: conversation.messageCount,
        updatedAt: conversation.updatedAt,
        createdAt: conversation.createdAt,
        version: conversation.version,
      }),
    ),
    nextCursor: page.nextCursor,
  };
}
