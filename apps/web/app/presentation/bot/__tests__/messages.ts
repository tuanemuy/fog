import type {
  AssistantMessageView,
  MessageView,
  ToolCallStateView,
  ToolCallView,
  UserMessageView,
} from "@repo/core/application/bot/view";
import type { TurnEvent } from "../llmProviderClient";

const AT = new Date("2026-06-18T01:24:00.000Z");

export const completedWith = (
  content: string,
  truncated = false,
): ToolCallStateView => ({
  status: "completed",
  output: { content, truncated },
  settledAt: AT,
});

export const userMessage = (
  seq: number,
  text: string,
  attachment: UserMessageView["attachment"] = null,
): UserMessageView => ({
  role: "user",
  messageId: `m${seq}` as UserMessageView["messageId"],
  seq,
  text,
  attachment,
  createdAt: AT,
});

export const botMessage = (
  seq: number,
  text: string,
  toolCalls: readonly Readonly<{
    tool: string;
    input?: unknown;
    state: ToolCallStateView;
  }>[] = [],
  rest: Partial<AssistantMessageView> = {},
): AssistantMessageView => ({
  role: "assistant",
  messageId: `m${seq}` as AssistantMessageView["messageId"],
  seq,
  text,
  provider: "anthropic",
  model: "claude-sonnet-5",
  completion: "complete",
  toolCalls: toolCalls.map(
    ({ tool, input = {}, state }, index): ToolCallView => ({
      toolCallId: `t${seq}-${index}` as ToolCallView["toolCallId"],
      ordinal: index,
      tool,
      input: JSON.stringify(input),
      requestedAt: AT,
      state,
    }),
  ),
  createdAt: AT,
  ...rest,
});

export async function collect(
  events: AsyncIterable<TurnEvent>,
): Promise<readonly TurnEvent[]> {
  const collected: TurnEvent[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

export type { MessageView };
