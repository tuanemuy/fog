import type {
  AssistantMessageView,
  MessageView,
  ToolCallView,
} from "@repo/core/application/bot/view";
import { AiOperation } from "@repo/core/domain/identity/valueObject";

/** An operation this version does not know counts as one that writes. */
const isKnownRead = (tool: string) =>
  AiOperation.names.some(
    (name) => name === tool && AiOperation.kindOf(name) === "read",
  );

/** Whether the bot wrote to fog with this call. */
export const isCompletedWrite = ({ tool, state }: ToolCallView) =>
  state.status === "completed" && !isKnownRead(tool);

/** Whether something the bot wrote to fog would stay behind without its message. */
export const holdsCompletedWrite = (messages: readonly MessageView[]) =>
  messages.some(
    (message) =>
      message.role === "assistant" && message.toolCalls.some(isCompletedWrite),
  );

export function lastBotMessage(
  messages: readonly MessageView[],
): AssistantMessageView | undefined {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message?.role === "assistant") return message;
  }
  return undefined;
}

/** -1 without one. The bot's last reply is what follows it. */
export function lastUserIndex(messages: readonly MessageView[]): number {
  return messages.map(({ role }) => role).lastIndexOf("user");
}
