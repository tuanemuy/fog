import { Conversation } from "@repo/core/domain/bot/entity";
import { ToolCallProgress } from "@repo/core/domain/bot/service";
import { ToolCallError } from "@repo/core/domain/bot/valueObject";
import { decodeRecordedInput, observeTarget } from "../ai/dispatcher";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { ApproveToolCallDto } from "./gateway";
import { requireBotConnection, requireObservedConversation } from "./shared";
import {
  executeToolCall,
  failToolCall,
  notAwaitingApproval,
  replay,
  requireToolCall,
  type ToolCallRun,
} from "./toolCall";
import type { ToolCallResultView } from "./view";

export type ApproveBotToolCallInput = ApproveToolCallDto &
  Readonly<{ userId: string }>;

/** S-BT-05. `alwaysAllow` stays whether or not the operation succeeds. */
export async function approveBotToolCall({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ApproveBotToolCallInput,
  Needs<"botGateway">
>): Promise<ToolCallResultView> {
  return container.botGateway.approveBotToolCall(userId, input);
}

/** Throws an operation's own failure, as `executeBotToolCallProcedure` does. */
export function approveBotToolCallProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ApproveToolCallDto,
  run: ToolCallRun,
): ToolCallResultView {
  const { now } = run;
  const connection = requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const loaded = requireToolCall(ctx, found, input.toolCallId);
  const { toolCall } = loaded.recorded;
  const decision = ToolCallProgress.decideApproval(toolCall);
  if (decision.action === "replay") return replay(ctx, loaded);
  if (decision.action === "notAwaitingApproval") throw notAwaitingApproval();

  const conversation = input.alwaysAllow
    ? Conversation.allowAlways(found.entity, toolCall.tool, now)
    : found.entity;
  const fail = (error: ToolCallError) =>
    failToolCall(ctx, loaded, conversation, decision.current, error, now);
  if (decision.action === "unknownOperation") {
    return fail(ToolCallError.unknownOperation());
  }
  const { current, operation } = decision;
  const decoded = decodeRecordedInput(operation, toolCall.input);
  if (decoded.conformance === "violates") {
    return fail(ToolCallError.invalidInput(decoded.violation));
  }
  const target = ToolCallProgress.checkObservedTarget(
    current,
    observeTarget(ctx, operation, decoded.input),
  );
  if (target === "changed") return fail(ToolCallError.targetChanged());
  return executeToolCall(
    ctx,
    loaded,
    conversation,
    { connection, current, operation, input: decoded.input },
    run,
  );
}
