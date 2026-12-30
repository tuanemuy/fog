import type { BotGateway } from "../../bot/gateway";

const BOT_GATEWAY_METHODS = [
  "startConversation",
  "listConversations",
  "getConversation",
  "appendUserMessage",
  "appendAssistantMessage",
  "executeBotToolCall",
  "approveBotToolCall",
  "rejectBotToolCall",
  "editUserMessage",
  "rewindConversation",
  "compactConversation",
  "renameConversation",
  "applyGeneratedTitle",
  "deleteConversation",
  "getBotSettings",
  "changeApprovalMode",
  "changeSystemPrompt",
  "resetSystemPrompt",
] as const satisfies readonly (keyof BotGateway)[];

type Exhaustive<T extends readonly (keyof BotGateway)[]> =
  Exclude<keyof BotGateway, T[number]> extends never ? T : never;
const _botGatewayRoster: Exhaustive<typeof BOT_GATEWAY_METHODS> =
  BOT_GATEWAY_METHODS;
void _botGatewayRoster;

/** Total `BotGateway` whose every entry throws through `trip` unless overridden. */
export function trippingBotGateway(
  trip: (name: keyof BotGateway) => never,
  overrides: Partial<BotGateway> = {},
): BotGateway {
  const gateway = {} as Record<keyof BotGateway, unknown>;
  for (const name of BOT_GATEWAY_METHODS) {
    gateway[name] = overrides[name] ?? (() => trip(name));
  }
  return gateway as unknown as BotGateway;
}
