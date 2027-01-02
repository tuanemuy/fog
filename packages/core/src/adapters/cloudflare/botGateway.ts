import type { BotGateway } from "@repo/core/application/bot/gateway";
import {
  callDurableObject,
  type DurableObjectBindings,
  userDataStub,
} from "./doStubs";
import type { UserDataDurableObject } from "./userDataDurableObject";

export function createBotGateway(bindings: DurableObjectBindings): BotGateway {
  const userData = (userId: string) =>
    userDataStub(
      bindings.USER_DATA,
      userId,
    ) as unknown as UserDataDurableObject;
  return {
    startConversation(userId, input) {
      return callDurableObject(() => userData(userId).startConversation(input));
    },
    listConversations(userId, input) {
      return callDurableObject(() => userData(userId).listConversations(input));
    },
    getConversation(userId, input) {
      return callDurableObject(() => userData(userId).getConversation(input));
    },
    appendUserMessage(userId, input) {
      return callDurableObject(() => userData(userId).appendUserMessage(input));
    },
    appendAssistantMessage(userId, input) {
      return callDurableObject(() =>
        userData(userId).appendAssistantMessage(input),
      );
    },
    executeBotToolCall(userId, input) {
      return callDurableObject(() =>
        userData(userId).executeBotToolCall(input),
      );
    },
    approveBotToolCall(userId, input) {
      return callDurableObject(() =>
        userData(userId).approveBotToolCall(input),
      );
    },
    rejectBotToolCall(userId, input) {
      return callDurableObject(() => userData(userId).rejectBotToolCall(input));
    },
    editUserMessage(userId, input) {
      return callDurableObject(() => userData(userId).editUserMessage(input));
    },
    rewindConversation(userId, input) {
      return callDurableObject(() =>
        userData(userId).rewindConversation(input),
      );
    },
    compactConversation(userId, input) {
      return callDurableObject(() =>
        userData(userId).compactConversation(input),
      );
    },
    renameConversation(userId, input) {
      return callDurableObject(() =>
        userData(userId).renameConversation(input),
      );
    },
    applyGeneratedTitle(userId, input) {
      return callDurableObject(() =>
        userData(userId).applyGeneratedTitle(input),
      );
    },
    deleteConversation(userId, conversationId) {
      return callDurableObject(() =>
        userData(userId).deleteConversation(conversationId),
      );
    },
    getBotSettings(userId) {
      return callDurableObject(() => userData(userId).getBotSettings());
    },
    changeApprovalMode(userId, input) {
      return callDurableObject(() =>
        userData(userId).changeApprovalMode(input),
      );
    },
    changeSystemPrompt(userId, input) {
      return callDurableObject(() =>
        userData(userId).changeSystemPrompt(input),
      );
    },
    resetSystemPrompt(userId, input) {
      return callDurableObject(() => userData(userId).resetSystemPrompt(input));
    },
  };
}
