import type {
  ConversationListItemView,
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
  | Readonly<{ kind: "failed"; error: unknown }>;

/**
 * Starting is not idempotent, so a failure that may have come after the
 * conversation was made is settled by reading the list, never by asking again.
 */
export async function startConversation(
  server: ConversationStartServer,
  input: Readonly<{ text: string; attachedMemoId: string | null }>,
): Promise<ConversationStart> {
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
    const created = await findCreated(server, input.text);
    return created === undefined
      ? { kind: "failed", error }
      : { kind: "found", conversationId: created.conversationId };
  }
}

/**
 * Limit: an earlier conversation that opens with the same words and was
 * never answered is taken for the created one.
 */
async function findCreated(
  server: ConversationStartServer,
  text: string,
): Promise<ConversationListItemView | undefined> {
  const head = headOfCodePoints(text, LATEST_MESSAGE_HEAD_LENGTH);
  const { items } = await server
    .listLatest()
    .catch((): Pick<ConversationListView, "items"> => ({ items: [] }));
  return items.find(
    ({ messageCount, latestMessageHead }) =>
      messageCount === 1 && latestMessageHead.text === head,
  );
}
