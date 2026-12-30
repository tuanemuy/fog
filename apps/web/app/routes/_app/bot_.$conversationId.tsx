import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { createFileRoute } from "@tanstack/react-router";
import { getConversationFn, loadBotFn } from "@/components/bot/actions";
import { BotPending } from "@/components/bot/BotPending";
import { Conversation } from "@/components/bot/Conversation";
import { ConversationMissing } from "@/components/bot/ConversationMissing";
import { RouteError } from "@/components/ui/RouteError";
import { botRouteOptions } from "@/presentation/botRoute";
import { extractSerializedError } from "@/presentation/errorResponse";
import { routeHead } from "@/presentation/head";
import { begun } from "@/presentation/madeHere";

/** P-15, one conversation. */
export const Route = createFileRoute("/_app/bot_/$conversationId")({
  staticData: { header: { kind: "screen" }, rail: true },
  ...botRouteOptions,
  loader: async ({ params: { conversationId } }) => {
    const at = Date.now();
    const [bot, page] = await Promise.all([
      loadBotFn(),
      loadConversation(conversationId),
    ]);
    return { bot: begun(bot, at), page };
  },
  head: ({ match, params }) =>
    routeHead(match, {
      title: "会話 — fog",
      path: `/bot/${params.conversationId}`,
    }),
  pendingComponent: () => <BotPending title="会話" back="/bot" />,
  errorComponent: () => <RouteError title="会話を読み込めませんでした" />,
  component: ConversationPage,
});

/** `null` for one that is not there; an address no id fits is one of them. */
async function loadConversation(conversationId: string) {
  try {
    return await getConversationFn({ data: { conversationId } });
  } catch (error) {
    const serialized = extractSerializedError(error);
    if (
      serialized.kind === "validation" ||
      (serialized.kind === "notFound" &&
        serialized.code === BotErrorCode.ConversationNotFound)
    ) {
      return null;
    }
    throw error;
  }
}

function ConversationPage() {
  const { bot, page } = Route.useLoaderData();
  if (page === null) return <ConversationMissing />;
  return (
    <Conversation
      key={page.conversation.conversationId}
      loaded={bot}
      page={page}
    />
  );
}
