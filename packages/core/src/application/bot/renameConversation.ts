import { Conversation } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { TitleConversationDto } from "./gateway";
import { requireObservedConversation } from "./shared";
import { type RenameConversationView, readHeaderView } from "./view";

export type RenameConversationInput = TitleConversationDto &
  Readonly<{ userId: string }>;

/** S-BT-09. Works while the bot is disabled. */
export async function renameConversation({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  RenameConversationInput,
  Needs<"botGateway">
>): Promise<RenameConversationView> {
  return container.botGateway.renameConversation(userId, input);
}

export function renameConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: TitleConversationDto,
  now: Date,
): RenameConversationView {
  const found = requireObservedConversation(ctx, input);
  const renamed = Conversation.rename(found.entity, input.title, now);
  ctx.conversationRepository.save(renamed, found.expectedVersion);
  return { conversation: readHeaderView(ctx, renamed) };
}
