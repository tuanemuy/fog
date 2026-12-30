import { createServerFn } from "@tanstack/react-start";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { noStoreMiddleware } from "@/presentation/noStoreMiddleware";
import { loadServerDeps } from "@/presentation/serverAction";
import { validateInput } from "@/presentation/validator";
import {
  appendAssistantMessageSchema,
  appendUserMessageSchema,
  approveToolCallSchema,
  changeApprovalModeSchema,
  changeSystemPromptSchema,
  compactConversationSchema,
  conversationTitleSchema,
  deleteConversationSchema,
  editUserMessageSchema,
  getConversationSchema,
  listConversationsSchema,
  rejectToolCallSchema,
  resetSystemPromptSchema,
  rewindConversationSchema,
  startConversationSchema,
  toolCallSchema,
} from "./schema";

const CONVERSATION_LIST_LIMIT = 30;
const MESSAGE_PAGE_LIMIT = 50;

export const listConversationsFn = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(listConversationsSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/listConversations"),
    );
    return module.listConversations({
      container,
      input: {
        userId,
        cursor: data.cursor ?? null,
        limit: CONVERSATION_LIST_LIMIT,
      },
    });
  });

export const getConversationFn = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(getConversationSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/getConversation"),
    );
    return module.getConversation({
      container,
      input: {
        userId,
        conversationId: data.conversationId,
        beforeSeq: data.beforeSeq ?? null,
        limit: MESSAGE_PAGE_LIMIT,
      },
    });
  });

export const getBotSettingsFn = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .handler(async () => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/getBotSettings"),
    );
    return module.getBotSettings({ container, input: { userId } });
  });

export const enableBotFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .handler(async () => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/identity/enableBot"),
    );
    return module.enableBot({ container, input: { userId } });
  });

export const startConversationFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(startConversationSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/startConversation"),
    );
    return module.startConversation({ container, input: { userId, ...data } });
  });

export const appendUserMessageFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(appendUserMessageSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/appendUserMessage"),
    );
    return module.appendUserMessage({ container, input: { userId, ...data } });
  });

export const appendAssistantMessageFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(appendAssistantMessageSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { checkAssistantMessageBody } = await import(
      "@repo/core/application/bot/assistantMessageBody"
    );
    const { completion, toolCalls, ...rest } = data;
    const body = checkAssistantMessageBody({ completion, toolCalls });
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/appendAssistantMessage"),
    );
    return module.appendAssistantMessage({
      container,
      input: { userId, ...rest, body },
    });
  });

export const executeToolCallFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(toolCallSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/executeBotToolCall"),
    );
    return module.executeBotToolCall({ container, input: { userId, ...data } });
  });

export const approveToolCallFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(approveToolCallSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/approveBotToolCall"),
    );
    return module.approveBotToolCall({ container, input: { userId, ...data } });
  });

export const rejectToolCallFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(rejectToolCallSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/rejectBotToolCall"),
    );
    return module.rejectBotToolCall({ container, input: { userId, ...data } });
  });

export const editUserMessageFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(editUserMessageSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/editUserMessage"),
    );
    return module.editUserMessage({ container, input: { userId, ...data } });
  });

export const rewindConversationFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(rewindConversationSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/rewindConversation"),
    );
    return module.rewindConversation({ container, input: { userId, ...data } });
  });

export const compactConversationFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(compactConversationSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/compactConversation"),
    );
    return module.compactConversation({
      container,
      input: { userId, ...data },
    });
  });

export const renameConversationFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(conversationTitleSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/renameConversation"),
    );
    return module.renameConversation({ container, input: { userId, ...data } });
  });

export const applyGeneratedTitleFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(conversationTitleSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/applyGeneratedTitle"),
    );
    return module.applyGeneratedTitle({
      container,
      input: { userId, ...data },
    });
  });

export const deleteConversationFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(deleteConversationSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/deleteConversation"),
    );
    await module.deleteConversation({ container, input: { userId, ...data } });
    return { conversationId: data.conversationId };
  });

export const changeApprovalModeFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(changeApprovalModeSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/changeApprovalMode"),
    );
    return module.changeApprovalMode({ container, input: { userId, ...data } });
  });

export const changeSystemPromptFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(changeSystemPromptSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/changeSystemPrompt"),
    );
    return module.changeSystemPrompt({ container, input: { userId, ...data } });
  });

export const resetSystemPromptFn = createServerFn({ method: "POST" })
  .middleware([errorResponseMiddleware, noStoreMiddleware])
  .inputValidator(validateInput(resetSystemPromptSchema))
  .handler(async ({ data }) => {
    const { requireUserId } = await import("@/presentation/currentUser");
    const userId = await requireUserId();
    const { container, module } = await loadServerDeps(
      () => import("@repo/core/application/bot/resetSystemPrompt"),
    );
    return module.resetSystemPrompt({ container, input: { userId, ...data } });
  });
