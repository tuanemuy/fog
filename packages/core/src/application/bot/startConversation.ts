import { Conversation } from "@repo/core/domain/bot/entity";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { ConversationQuota } from "@repo/core/domain/bot/service";
import { MemoId } from "@repo/core/domain/memo/valueObject";
import { NotFoundError } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { idOrNull } from "../idOrNull";
import type { Needs, ServiceArgs } from "../types";
import type { StartConversationDto } from "./gateway";
import { requireBotConnection } from "./shared";
import {
  readHeaderView,
  readUserMessageView,
  type StartConversationView,
} from "./view";

export type StartConversationInput = Readonly<{
  userId: string;
  text: string;
  attachedMemoId?: string | null;
}>;

/** S-BT-03 / S-BT-04. Not idempotent: a caller that lost the answer reads the list first. */
export async function startConversation({
  container,
  input,
}: ServiceArgs<
  StartConversationInput,
  Needs<"botGateway">
>): Promise<StartConversationView> {
  return container.botGateway.startConversation(input.userId, {
    text: input.text,
    attachedMemoId: input.attachedMemoId ?? null,
  });
}

export function startConversationProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: StartConversationDto & Readonly<{ userId: string }>,
  ids: Readonly<{ conversationId: string; messageId: string }>,
  now: Date,
): StartConversationView {
  requireBotConnection(ctx);
  if (input.attachedMemoId !== null) {
    requireAttachable(ctx, input.attachedMemoId);
  }
  const { conversation, firstMessage } = Conversation.start(
    {
      id: ids.conversationId,
      userId: input.userId,
      firstMessageId: ids.messageId,
      text: input.text,
      attachedMemoId: input.attachedMemoId,
    },
    now,
  );
  evictBeforeStart(ctx);
  ctx.conversationRepository.insert(conversation);
  ctx.conversationRepository.insertMessage(firstMessage);
  return {
    conversation: readHeaderView(ctx, conversation),
    message: readUserMessageView(ctx, firstMessage),
  };
}

function requireAttachable(
  ctx: UserDataUnitOfWorkContext,
  rawMemoId: string,
): void {
  const memoId = idOrNull(MemoId.create, rawMemoId);
  if (memoId === null || ctx.memoRepository.findById(memoId) === null) {
    throw new NotFoundError(
      BotErrorCode.AttachedMemoNotFound,
      "The attached memo was not found",
    );
  }
}

function evictBeforeStart(ctx: UserDataUnitOfWorkContext): void {
  const count = ConversationQuota.evictionCountBeforeStart(
    ctx.conversationRepository.count(),
  );
  if (count === 0) return;
  for (const oldest of ctx.conversationRepository.listOldestByUpdatedAt(
    count,
  )) {
    ctx.conversationRepository.delete(oldest.entity.id, oldest.expectedVersion);
  }
}
