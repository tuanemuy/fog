import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getAttachedMemoFn, loadBotFn } from "@/components/bot/actions";
import { BotPending } from "@/components/bot/BotPending";
import {
  type Attachment,
  NewConversation,
} from "@/components/bot/NewConversation";
import { botRouteOptions } from "@/presentation/botRoute";
import { routeHead } from "@/presentation/head";
import { begun } from "@/presentation/madeHere";

const searchSchema = z.object({
  // Anything else in its place is no memo at all.
  memo: z.string().min(1).max(200).optional().catch(undefined),
});

const TITLE = "新しい会話";

/** P-15 before the first message, about the memo in the address if any. */
export const Route = createFileRoute("/_app/bot_/new")({
  staticData: { header: { kind: "screen" }, rail: true },
  ...botRouteOptions,
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ memo: search.memo }),
  loader: async ({ deps }) => {
    const at = Date.now();
    const [bot, attached] = await Promise.all([
      loadBotFn(),
      loadAttachment(deps.memo),
    ]);
    return { bot: begun(bot, at), attached };
  },
  head: ({ match }) =>
    routeHead(match, { title: `${TITLE} — fog`, path: "/bot/new" }),
  pendingComponent: () => <BotPending title={TITLE} back="/bot" />,
  component: NewConversationPage,
});

async function loadAttachment(memoId: string | undefined): Promise<Attachment> {
  if (memoId === undefined) return { kind: "none" };
  const memo = await getAttachedMemoFn({ data: { memoId } });
  return memo === null ? { kind: "missing" } : { kind: "memo", memo };
}

function NewConversationPage() {
  const { bot, attached } = Route.useLoaderData();
  const { memo = "" } = Route.useSearch();
  return <NewConversation key={memo} loaded={bot} attached={attached} />;
}
