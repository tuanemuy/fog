import type {
  ConversationListView,
  StartConversationView,
} from "@repo/core/application/bot/view";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { LATEST_MESSAGE_HEAD_LENGTH } from "@repo/core/domain/bot/valueObject";
import { headOfCodePoints } from "@repo/core/domain/common/text";
import { extractSerializedError } from "@/presentation/errorResponse";

export interface ConversationStartServer {
  startConversation(
    input: Readonly<{ text: string; attachedMemoId: string | null }>,
  ): Promise<StartConversationView>;
  /** The conversations changed last, newest first. */
  listLatest(): Promise<ConversationListView>;
}

export type ConversationStart =
  | Readonly<{ kind: "started"; conversationId: string }>
  /** Made, though its answer was lost: the bot has not been called for it. */
  | Readonly<{ kind: "found"; conversationId: string }>
  | Readonly<{ kind: "memoMissing" }>
  | Readonly<{ kind: "failed"; error: unknown }>
  /** The answer was lost and the list could not be read: it may have been made. */
  | Readonly<{ kind: "unsettled"; error: unknown }>;

/**
 * Starting is not idempotent, so a failure that may have come after the
 * conversation was made is settled by reading the list, never by asking again.
 */
export async function startConversation(
  server: ConversationStartServer,
  input: Readonly<{ text: string; attachedMemoId: string | null }>,
  context: Readonly<{
    /** The conversations that were there before: never the created one. */
    knownIds: readonly string[];
    /** The same words went out before and came to `unsettled`. */
    unsettled: boolean;
  }>,
): Promise<ConversationStart> {
  if (context.unsettled) {
    try {
      const made = await findCreated(server, input.text, context.knownIds);
      if (made !== undefined) return made;
    } catch (error) {
      return { kind: "unsettled", error };
    }
  }
  try {
    const { conversation } = await server.startConversation(input);
    return { kind: "started", conversationId: conversation.conversationId };
  } catch (error) {
    const serialized = extractSerializedError(error);
    if (serialized.code === BotErrorCode.AttachedMemoNotFound) {
      return { kind: "memoMissing" };
    }
    if (serialized.kind !== "system" && serialized.kind !== "unknown") {
      return { kind: "failed", error };
    }
    try {
      const made = await findCreated(server, input.text, context.knownIds);
      return made ?? { kind: "failed", error };
    } catch {
      return { kind: "unsettled", error };
    }
  }
}

/**
 * Limit: a conversation that another screen opened with the same words
 * meanwhile, and that has no answer yet, is taken for the created one.
 */
async function findCreated(
  server: ConversationStartServer,
  text: string,
  knownIds: readonly string[],
): Promise<Extract<ConversationStart, { kind: "found" }> | undefined> {
  const head = headOfCodePoints(text, LATEST_MESSAGE_HEAD_LENGTH);
  const { items } = await server.listLatest();
  const made = items.find(
    ({ conversationId, messageCount, latestMessageHead }) =>
      messageCount === 1 &&
      latestMessageHead.text === head &&
      !knownIds.includes(conversationId),
  );
  return made && { kind: "found", conversationId: made.conversationId };
}
