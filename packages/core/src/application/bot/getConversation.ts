import { MessageSeq } from "@repo/core/domain/bot/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { GetConversationDto } from "./gateway";
import { requireConversation, requireLimit } from "./shared";
import {
  type ConversationPageView,
  readHeaderView,
  readMessageView,
  toDigestView,
} from "./view";

export const CONVERSATION_PAGE_MAX_LIMIT = 100;

export type GetConversationInput = Readonly<{
  userId: string;
  conversationId: string;
  beforeSeq?: number | null;
  limit: number;
}>;

/** S-BT-09, request side. Readable while the bot is disabled. */
export async function getConversation({
  container,
  input,
}: ServiceArgs<
  GetConversationInput,
  Needs<"botGateway">
>): Promise<ConversationPageView> {
  return container.botGateway.getConversation(input.userId, {
    conversationId: input.conversationId,
    beforeSeq: input.beforeSeq ?? null,
    limit: requireLimit(input.limit, CONVERSATION_PAGE_MAX_LIMIT),
  });
}

export function getConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: GetConversationDto,
): ConversationPageView {
  const { entity: conversation } = requireConversation(
    ctx,
    input.conversationId,
  );
  const digest = ctx.conversationRepository.findDigest(conversation.id);
  const page = ctx.conversationRepository.listMessagePage(conversation.id, {
    beforeSeq:
      input.beforeSeq === null ? null : MessageSeq.create(input.beforeSeq),
    limit: input.limit,
  });
  return {
    conversation: readHeaderView(ctx, conversation),
    digest: digest === null ? null : toDigestView(digest),
    messages: page.items.map((message) => readMessageView(ctx, message)),
    hasOlder: page.hasOlder,
  };
}
