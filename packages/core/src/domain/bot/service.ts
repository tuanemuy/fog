import {
  type ActiveBotConnection,
  BOT_CLIENT_NAME,
} from "@repo/core/domain/identity/entity";
import {
  Actor,
  type AiClientActor,
  AiOperation,
  type AiOperationName,
  ClientName,
} from "@repo/core/domain/identity/valueObject";
import type {
  AssistantMessage,
  AwaitingApprovalState,
  RequestedState,
  ToolCall,
} from "./entity";
import {
  ApprovableAiOperationName,
  type ApprovalMode,
  RecordedProvider,
  RecordedToolName,
} from "./valueObject";

/** Asked at the time of execution, with the approval mode of that time. */
export function requiresApproval(
  tool: AiOperationName,
  approvalMode: ApprovalMode,
  alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName>,
): boolean {
  const approvable = ApprovableAiOperationName.narrow(tool);
  if (approvable === null || alwaysAllowedTools.has(approvable)) return false;
  switch (approvalMode) {
    case "neverAsk":
      return false;
    case "askDeletesOnly":
      return AiOperation.kindOf(approvable) === "delete";
    case "askEveryWrite":
      return true;
  }
}

export type ExecutionDecision =
  | Readonly<{ action: "replay" }>
  | Readonly<{ action: "unknownOperation"; current: RequestedState }>
  | Readonly<{
      action: "awaitApproval";
      current: RequestedState;
      operation: AiOperationName;
    }>
  | Readonly<{
      action: "execute";
      current: RequestedState;
      operation: AiOperationName;
    }>;

export type ApprovalDecision =
  | Readonly<{ action: "replay" }>
  | Readonly<{ action: "notAwaitingApproval" }>
  | Readonly<{ action: "unknownOperation"; current: AwaitingApprovalState }>
  | Readonly<{
      action: "approve";
      current: AwaitingApprovalState;
      operation: AiOperationName;
    }>;

export type RejectionDecision =
  | Readonly<{ action: "replay" }>
  | Readonly<{ action: "notAwaitingApproval" }>
  | Readonly<{ action: "reject"; current: AwaitingApprovalState }>;

/**
 * What a request against a tool call means in its current state. `replay` —
 * answer the recorded state and write nothing — is what makes executing,
 * approving and rejecting idempotent on the tool call's id.
 */
export const ToolCallProgress = {
  /** A call already awaiting approval is replayed: the mode is not consulted again. */
  decide: (
    toolCall: ToolCall,
    approval: Readonly<{
      mode: ApprovalMode;
      alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName>;
    }>,
  ): ExecutionDecision => {
    const current = toolCall.state;
    if (current.status !== "requested") return { action: "replay" };
    const operation = RecordedToolName.resolve(toolCall.tool);
    if (operation === null) return { action: "unknownOperation", current };
    return {
      action: requiresApproval(
        operation,
        approval.mode,
        approval.alwaysAllowedTools,
      )
        ? "awaitApproval"
        : "execute",
      current,
      operation,
    };
  },

  decideApproval: (toolCall: ToolCall): ApprovalDecision => {
    const current = toolCall.state;
    if (current.status === "requested") {
      return { action: "notAwaitingApproval" };
    }
    if (current.status !== "awaitingApproval") return { action: "replay" };
    const operation = RecordedToolName.resolve(toolCall.tool);
    return operation === null
      ? { action: "unknownOperation", current }
      : { action: "approve", current, operation };
  },

  /** The operation whose referenced items an approval card shows, if any. */
  awaitingOperation: (toolCall: ToolCall): AiOperationName | null =>
    toolCall.state.status === "awaitingApproval"
      ? RecordedToolName.resolve(toolCall.tool)
      : null,

  /** Needs no operation: a call whose name left the catalogue can still be rejected. */
  decideRejection: (toolCall: ToolCall): RejectionDecision => {
    const current = toolCall.state;
    if (current.status === "requested") {
      return { action: "notAwaitingApproval" };
    }
    if (current.status !== "awaitingApproval") return { action: "replay" };
    return { action: "reject", current };
  },

  /** Right before an approved execution; `null` for an operation without a target. */
  checkObservedTarget: (
    current: AwaitingApprovalState,
    currentVersion: number | null,
  ): "unchanged" | "changed" =>
    current.observedTargetVersion === currentVersion ? "unchanged" : "changed",
};

const MAX_CONVERSATIONS = 200;

/** Which conversations go is the caller's to read: the least recently updated ones. */
export const ConversationQuota = {
  MAX_CONVERSATIONS,

  evictionCountBeforeStart: (existingCount: number): number =>
    Math.max(0, existingCount + 1 - MAX_CONVERSATIONS),
};

/**
 * The actor of the bot's tool calls. The name is a snapshot taken from the
 * message that issued the call, so the revision history keeps the provider
 * and the model; the connection's own name is the fixed `fog bot`.
 */
export const BotActor = {
  forToolCall: (
    connection: ActiveBotConnection,
    issuedBy: Pick<AssistantMessage, "provider" | "model">,
  ): AiClientActor =>
    Actor.aiClient(
      connection.userId,
      connection.id,
      ClientName.create(
        `${BOT_CLIENT_NAME} · ${RecordedProvider.displayName(issuedBy.provider)} · ${issuedBy.model}`,
      ),
    ),
};
