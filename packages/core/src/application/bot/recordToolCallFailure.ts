import { Conversation, ToolCallTransition } from "@repo/core/domain/bot/entity";
import type { ToolCallError } from "@repo/core/domain/bot/valueObject";
import { ConversationId, ToolCallId } from "@repo/core/domain/bot/valueObject";
import { SystemError, SystemErrorCode } from "../errors";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import { requireBotConnection } from "./shared";
import { recordTransition } from "./toolCall";
import type { ToolCallResultView } from "./view";

export type RecordToolCallFailureInput = Readonly<{
  conversationId: string;
  toolCallId: string;
  error: ToolCallError;
  /** What the rolled back approval asked for; it stays even though the operation failed. */
  alwaysAllow: boolean;
}>;

/**
 * S-BT-05. Only the Durable Object's RPC entry calls this, right after the
 * scope that ran the operation rolled back and with nothing in between, so
 * the call is still as that scope found it: anything else is a caller's bug.
 */
export function recordToolCallFailureProcedure(
  ctx: UserDataUnitOfWorkContext,
  {
    conversationId,
    toolCallId,
    error,
    alwaysAllow,
  }: RecordToolCallFailureInput,
  now: Date,
): ToolCallResultView {
  const connection = requireBotConnection(ctx);
  const found = ctx.conversationRepository.findById(
    ConversationId.create(conversationId),
  );
  const recorded =
    found &&
    ctx.conversationRepository.findToolCall(
      found.entity.id,
      ToolCallId.create(toolCallId),
    );
  const state = recorded?.toolCall.state;
  if (
    !found ||
    !recorded ||
    !state ||
    (state.status !== "requested" && state.status !== "awaitingApproval")
  ) {
    throw new SystemError(
      SystemErrorCode.DataIntegrityError,
      "The tool call whose failure is recorded is not open",
    );
  }
  const result = recordTransition(
    ctx,
    { found, recorded },
    alwaysAllow
      ? Conversation.allowAlways(found.entity, recorded.toolCall.tool, now)
      : found.entity,
    ToolCallTransition.fail(state, error, now),
    now,
  );
  ctx.aiClientConnectionRepository.recordUsage(connection.id, now);
  return result;
}
