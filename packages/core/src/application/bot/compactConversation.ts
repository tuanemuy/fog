import { Conversation } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { CompactConversationDto } from "./gateway";
import {
  readTail,
  requireBotConnection,
  requireObservedConversation,
} from "./shared";
import {
  type CompactConversationView,
  readHeaderView,
  toDigestView,
} from "./view";

export type CompactConversationInput = CompactConversationDto &
  Readonly<{ userId: string }>;

/** S-BT-13. Records a digest the browser made; no message goes away. */
export async function compactConversation({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  CompactConversationInput,
  Needs<"botGateway">
>): Promise<CompactConversationView> {
  return container.botGateway.compactConversation(userId, input);
}

export function compactConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: CompactConversationDto,
  now: Date,
): CompactConversationView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const { id } = found.entity;
  const { conversation, digest } = Conversation.compact(
    found.entity,
    readTail(ctx, found.entity),
    ctx.conversationRepository.findDigestSummary(id),
    {
      coversThroughSeq: input.coversThroughSeq,
      text: input.text,
      provider: input.provider,
      model: input.model,
    },
    now,
  );
  ctx.conversationRepository.saveDigest(id, digest);
  ctx.conversationRepository.save(conversation, found.expectedVersion);
  return {
    conversation: readHeaderView(ctx, conversation),
    digest: toDigestView(digest),
  };
}
