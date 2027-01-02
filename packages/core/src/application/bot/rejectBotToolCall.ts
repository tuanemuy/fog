import { ToolCallTransition } from "@repo/core/domain/bot/entity";
import { ToolCallProgress } from "@repo/core/domain/bot/service";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { RejectToolCallDto, ToolCallDto } from "./gateway";
import { requireBotConnection, requireObservedConversation } from "./shared";
import {
  notAwaitingApproval,
  recordTransition,
  replay,
  requireToolCall,
} from "./toolCall";
import type { ToolCallResultView } from "./view";

export type RejectBotToolCallInput = ToolCallDto &
  Readonly<{ userId: string; reason?: string | null }>;

/** S-BT-05. The reason goes back to the model as the call's result. */
export async function rejectBotToolCall({
  container,
  input: { userId, reason, ...input },
}: ServiceArgs<
  RejectBotToolCallInput,
  Needs<"botGateway">
>): Promise<ToolCallResultView> {
  return container.botGateway.rejectBotToolCall(userId, {
    ...input,
    reason: reason ?? null,
  });
}

export function rejectBotToolCallProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: RejectToolCallDto,
  now: Date,
): ToolCallResultView {
  requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const loaded = requireToolCall(ctx, found, input.toolCallId);
  const decision = ToolCallProgress.decideRejection(loaded.recorded.toolCall);
  if (decision.action === "replay") return replay(ctx, loaded);
  if (decision.action === "notAwaitingApproval") throw notAwaitingApproval();
  return recordTransition(
    ctx,
    loaded,
    found.entity,
    ToolCallTransition.reject(decision.current, input.reason, now),
    now,
  );
}
