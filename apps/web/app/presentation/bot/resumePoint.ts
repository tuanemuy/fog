import type { MessageView } from "@repo/core/application/bot/view";

export const AgentLoopPolicy = {
  /** Model calls the loop makes for one send, before it asks to go on. */
  MAX_MODEL_CALLS_PER_RUN: 20,
} as const;

/** What comes next in a conversation, read from its last message alone. */
export type ResumePoint =
  | Readonly<{ kind: "userTurn" }>
  | Readonly<{ kind: "awaitingApproval" }>
  | Readonly<{ kind: "botTurn"; next: "executeToolCalls" | "callModel" }>;

export const ResumePoint = {
  of: (last: MessageView): ResumePoint => {
    if (last.role === "user") return { kind: "botTurn", next: "callModel" };
    if (last.toolCalls.some(({ state }) => state.status === "requested")) {
      return { kind: "botTurn", next: "executeToolCalls" };
    }
    if (
      last.toolCalls.some(({ state }) => state.status === "awaitingApproval")
    ) {
      return { kind: "awaitingApproval" };
    }
    return last.completion === "complete" && last.toolCalls.length > 0
      ? { kind: "botTurn", next: "callModel" }
      : { kind: "userTurn" };
  },
};
