import type { ConversationHeaderView } from "@repo/core/application/bot/view";

/** A conversation goes by its first message until it has a name. */
export const conversationName = ({
  title,
  firstUserMessageHead,
}: Pick<ConversationHeaderView, "title" | "firstUserMessageHead">): string =>
  title ?? firstUserMessageHead;
