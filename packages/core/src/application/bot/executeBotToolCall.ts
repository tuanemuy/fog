import { BotSettings, ToolCallTransition } from "@repo/core/domain/bot/entity";
import { ToolCallProgress } from "@repo/core/domain/bot/service";
import { ToolCallError } from "@repo/core/domain/bot/valueObject";
import { decodeRecordedInput, observeTarget } from "../ai/dispatcher";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { Needs, ServiceArgs } from "../types";
import type { ToolCallDto } from "./gateway";
import { requireBotConnection, requireObservedConversation } from "./shared";
import {
  executeToolCall,
  failToolCall,
  recordTransition,
  replay,
  requireToolCall,
  type ToolCallRun,
} from "./toolCall";
import type { ToolCallResultView } from "./view";

export type ExecuteBotToolCallInput = ToolCallDto &
  Readonly<{ userId: string }>;

/** S-BT-05. Runs the call, or leaves it awaiting approval. */
export async function executeBotToolCall({
  container,
  input: { userId, ...input },
}: ServiceArgs<
  ExecuteBotToolCallInput,
  Needs<"botGateway">
>): Promise<ToolCallResultView> {
  return container.botGateway.executeBotToolCall(userId, input);
}

/** An operation's own failure is thrown; the DO's RPC entry records it in a scope of its own. */
export function executeBotToolCallProcedure(
  ctx: UserDataUnitOfWorkContext,
  input: ToolCallDto,
  run: ToolCallRun,
): ToolCallResultView {
  const { now } = run;
  const connection = requireBotConnection(ctx);
  const found = requireObservedConversation(ctx, input);
  const conversation = found.entity;
  const loaded = requireToolCall(ctx, found, input.toolCallId);
  const { toolCall } = loaded.recorded;
  const settings =
    ctx.botSettingsRepository.find()?.entity ?? BotSettings.initial(now);
  const decision = ToolCallProgress.decide(toolCall, {
    mode: settings.approvalMode,
    alwaysAllowedTools: conversation.alwaysAllowedTools,
  });
  if (decision.action === "replay") return replay(ctx, loaded);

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
  if (decision.action === "awaitApproval") {
    return recordTransition(
      ctx,
      loaded,
      conversation,
      ToolCallTransition.awaitApproval(
        current,
        observeTarget(ctx, operation, decoded.input),
      ),
      now,
    );
  }
  return executeToolCall(
    ctx,
    loaded,
    conversation,
    { connection, current, operation, input: decoded.input },
    run,
  );
}
