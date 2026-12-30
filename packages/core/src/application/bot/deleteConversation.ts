import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import { requireConversation } from "./shared";

export type DeleteConversationInput = Readonly<{
  userId: string;
  conversationId: string;
}>;

/** S-BT-10. Deletes and writes nothing else, so that a full Durable Object can still be emptied. */
export async function deleteConversation({
  container,
  input,
}: ServiceArgs<DeleteConversationInput, Needs<"botGateway">>): Promise<void> {
  await container.botGateway.deleteConversation(
    input.userId,
    input.conversationId,
  );
}

export function deleteConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  conversationId: string,
): void {
  const { entity, expectedVersion } = requireConversation(ctx, conversationId);
  ctx.conversationRepository.delete(entity.id, expectedVersion);
}
