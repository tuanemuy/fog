import { useServerFn } from "@tanstack/react-start";
import { useMemo } from "react";
import { isCompletedWrite } from "@/presentation/bot/conversationMessages";
import type { ConversationServer } from "@/presentation/bot/conversationServer";
import type { ConversationStartServer } from "@/presentation/bot/conversationStart";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { useChangeElsewhere } from "@/presentation/useChangeElsewhere";
import {
  appendAssistantMessageFn,
  appendUserMessageFn,
  applyGeneratedTitleFn,
  approveToolCallFn,
  compactConversationFn,
  editUserMessageFn,
  executeToolCallFn,
  getConversationFn,
  listConversationsFn,
  rejectToolCallFn,
  renameConversationFn,
  rewindConversationFn,
  startConversationFn,
} from "./actions";
import {
  isApplyGeneratedTitleResult,
  isCompactConversationResult,
  isConversationListResult,
  isConversationMessageResult,
  isConversationPageResult,
  isConversationResult,
  isToolCallResult,
} from "./schema";

/** The agent loop's port over the server functions. */
export function useConversationServer(): ConversationServer {
  const changeElsewhere = useChangeElsewhere();
  const getConversation = useServerFn(getConversationFn);
  const appendUserMessage = useServerFn(appendUserMessageFn);
  const appendAssistantMessage = useServerFn(appendAssistantMessageFn);
  const executeToolCall = useServerFn(executeToolCallFn);
  const approveToolCall = useServerFn(approveToolCallFn);
  const rejectToolCall = useServerFn(rejectToolCallFn);
  const editUserMessage = useServerFn(editUserMessageFn);
  const rewindConversation = useServerFn(rewindConversationFn);
  const compactConversation = useServerFn(compactConversationFn);
  const renameConversation = useServerFn(renameConversationFn);
  const applyGeneratedTitle = useServerFn(applyGeneratedTitleFn);

  return useMemo(
    () => ({
      getConversation: async (data) =>
        readServerFnResult(
          await getConversation({ data }),
          isConversationPageResult,
          "getConversationFn",
        ),
      appendUserMessage: async (data) =>
        readServerFnResult(
          await appendUserMessage({ data }),
          isConversationMessageResult,
          "appendUserMessageFn",
        ),
      appendAssistantMessage: async ({ toolCalls, ...rest }) =>
        readServerFnResult(
          await appendAssistantMessage({
            data: {
              ...rest,
              toolCalls: toolCalls.map(({ tool, input }) => ({
                tool,
                input: JSON.stringify(input ?? null),
              })),
            },
          }),
          isConversationMessageResult,
          "appendAssistantMessageFn",
        ),
      executeToolCall: (data) =>
        changeElsewhere(
          async () =>
            readServerFnResult(
              await executeToolCall({ data }),
              isToolCallResult,
              "executeToolCallFn",
            ),
          ({ toolCall }) => isCompletedWrite(toolCall),
        ),
      approveToolCall: (data) =>
        changeElsewhere(
          async () =>
            readServerFnResult(
              await approveToolCall({ data }),
              isToolCallResult,
              "approveToolCallFn",
            ),
          ({ toolCall }) => isCompletedWrite(toolCall),
        ),
      rejectToolCall: async (data) =>
        readServerFnResult(
          await rejectToolCall({ data }),
          isToolCallResult,
          "rejectToolCallFn",
        ),
      editUserMessage: async (data) =>
        readServerFnResult(
          await editUserMessage({ data }),
          isConversationMessageResult,
          "editUserMessageFn",
        ),
      rewindConversation: async (data) =>
        readServerFnResult(
          await rewindConversation({ data }),
          isConversationResult,
          "rewindConversationFn",
        ),
      compactConversation: async (data) =>
        readServerFnResult(
          await compactConversation({ data }),
          isCompactConversationResult,
          "compactConversationFn",
        ),
      renameConversation: async (data) =>
        readServerFnResult(
          await renameConversation({ data }),
          isConversationResult,
          "renameConversationFn",
        ),
      applyGeneratedTitle: async (data) =>
        readServerFnResult(
          await applyGeneratedTitle({ data }),
          isApplyGeneratedTitleResult,
          "applyGeneratedTitleFn",
        ),
    }),
    [
      changeElsewhere,
      getConversation,
      appendUserMessage,
      appendAssistantMessage,
      executeToolCall,
      approveToolCall,
      rejectToolCall,
      editUserMessage,
      rewindConversation,
      compactConversation,
      renameConversation,
      applyGeneratedTitle,
    ],
  );
}

export function useConversationStartServer(): ConversationStartServer {
  const startConversation = useServerFn(startConversationFn);
  const listConversations = useServerFn(listConversationsFn);

  return useMemo(
    () => ({
      startConversation: async (data) =>
        readServerFnResult(
          await startConversation({ data }),
          isConversationMessageResult,
          "startConversationFn",
        ),
      listLatest: async () =>
        readServerFnResult(
          await listConversations({ data: {} }),
          isConversationListResult,
          "listConversationsFn",
        ),
    }),
    [startConversation, listConversations],
  );
}
