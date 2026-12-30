import { Conversation } from "@repo/core/domain/bot/entity";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { TitleConversationDto } from "./gateway";
import { requireBotConnection, requireObservedConversation } from "./shared";
import { type ApplyGeneratedTitleView, readHeaderView } from "./view";

export type ApplyGeneratedTitleInput = TitleConversationDto &
  Readonly<{ userId: string }>;

/** S-BT-03. Never takes the place of a title that is already there. */
export async function applyGeneratedTitle({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ApplyGeneratedTitleInput,
  Needs<"botGateway">
>): Promise<ApplyGeneratedTitleView> {
  return container.botGateway.applyGeneratedTitle(userId, input);
}

export function applyGeneratedTitleProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: TitleConversationDto,
  now: Date,
): ApplyGeneratedTitleView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const titled = Conversation.applyGeneratedTitle(
    found.entity,
    input.title,
    now,
  );
  if (titled === null) {
    return {
      result: "skipped",
      conversation: readHeaderView(ctx, found.entity),
    };
  }
  ctx.conversationRepository.save(titled, found.expectedVersion);
  return { result: "applied", conversation: readHeaderView(ctx, titled) };
}
