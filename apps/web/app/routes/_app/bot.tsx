import { createFileRoute } from "@tanstack/react-router";
import { loadBotFn } from "@/components/bot/actions";
import { BotPending } from "@/components/bot/BotPending";
import { ConversationList } from "@/components/bot/ConversationList";
import { botRouteOptions } from "@/presentation/botRoute";
import { routeHead } from "@/presentation/head";

/** P-15, the conversations. */
export const Route = createFileRoute("/_app/bot")({
  staticData: { header: { kind: "screen" }, rail: true },
  ...botRouteOptions,
  loader: () => loadBotFn(),
  head: ({ match }) => routeHead(match, { title: "bot — fog", path: "/bot" }),
  pendingComponent: () => <BotPending title="チャット" wideTitle="bot" />,
  component: BotPage,
});

function BotPage() {
  return <ConversationList loaded={Route.useLoaderData()} />;
}
