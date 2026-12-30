import type { AiToolDefinition } from "@repo/core/application/ai/toolDefinition";
import { ModelName, type Provider } from "@repo/core/domain/bot/valueObject";
import { ApiKey } from "../apiKey";
import {
  ConversationSession,
  type SessionSettings,
} from "../conversationSession";
import type {
  ListModelsResult,
  LlmProviderClient,
  ProviderErrorKind,
  StreamTurnParams,
  TurnEvent,
} from "../llmProviderClient";
import type { ModelChoice } from "../modelPreferenceStore";
import type { LlmProviderClients } from "../providers";
import type { FakeConversationServer } from "./fakeConversationServer";

export const TOOLS: readonly AiToolDefinition[] = [
  { name: "search", description: "探す", inputSchema: { type: "object" } },
];

export const says = (text: string): readonly TurnEvent[] => [
  { type: "textDelta", text },
  { type: "finished", reason: "endTurn" },
];

export const calls = (...tools: readonly string[]): readonly TurnEvent[] => [
  ...tools.map(
    (tool): TurnEvent => ({ type: "toolCall", tool, input: { tool } }),
  ),
  { type: "finished", reason: "toolUse" },
];

export const fails = (kind: ProviderErrorKind): readonly TurnEvent[] => [
  { type: "failed", error: { kind } },
];

/** Streams its events, then stays open until the turn is aborted. */
export type OpenTurn = Readonly<{ open: readonly TurnEvent[] }>;
export type ScriptedTurn = readonly TurnEvent[] | OpenTurn;

const isOpenTurn = (turn: ScriptedTurn): turn is OpenTurn => "open" in turn;

/**
 * Providers that answer from a script. Turns with tools and turns without
 * them (summaries, titles) are scripted apart; the last entry repeats.
 */
export class ScriptedProviders {
  replies: ScriptedTurn[] = [says("返事")];
  helpers: ScriptedTurn[] = [fails("network")];
  /** What the summaries and titles asked for from here on wait for. */
  helpersReady: Promise<void> = Promise.resolve();
  models: ListModelsResult = { ok: true, models: [] };
  readonly turns: StreamTurnParams[] = [];
  listed = 0;

  get replyTurns() {
    return this.turns.filter(({ tools }) => tools.length > 0);
  }

  get helperTurns() {
    return this.turns.filter(({ tools }) => tools.length === 0);
  }

  client(provider: Provider): LlmProviderClient {
    return {
      provider,
      apiOrigin: `https://${provider}.example`,
      listModels: async () => {
        this.listed += 1;
        return this.models;
      },
      streamTurn: (params) => this.#stream(params),
    };
  }

  get clients(): LlmProviderClients {
    return {
      anthropic: this.client("anthropic"),
      openai: this.client("openai"),
      google: this.client("google"),
    };
  }

  async *#stream(params: StreamTurnParams): AsyncIterable<TurnEvent> {
    this.turns.push(params);
    const script = params.tools.length > 0 ? this.replies : this.helpers;
    const turn = (script.length > 1 ? script.shift() : script[0]) ?? says("");
    if (script === this.helpers) await this.helpersReady;
    for (const event of isOpenTurn(turn) ? turn.open : turn) {
      await Promise.resolve();
      if (params.signal.aborted) return;
      yield event;
    }
    if (isOpenTurn(turn)) {
      await new Promise<void>((resolve) => {
        if (params.signal.aborted) resolve();
        params.signal.addEventListener("abort", () => resolve());
      });
    }
  }
}

export const choiceOf = (provider: Provider, model: string): ModelChoice => ({
  provider,
  model: ModelName.create(model),
});

export const M1 = choiceOf("anthropic", "claude-sonnet-5");
export const M2 = choiceOf("openai", "gpt-5.5");
/** The one with the smallest context limit, 200,000 tokens. */
export const SMALL = choiceOf("anthropic", "claude-haiku-4-5");

const key = ApiKey.parse("sk-test");

/** A conversation open on a screen, as its page opens it. */
export function openScreen(
  server: FakeConversationServer,
  providers: ScriptedProviders,
  initial: Partial<SessionSettings> = {},
) {
  const settings = {
    botEnabled: true,
    systemPrompt: "指示",
    model: M1,
    ...initial,
  } as { -readonly [K in keyof SessionSettings]: SessionSettings[K] };
  let refusals = 0;
  const session = new ConversationSession(server.page(), {
    server,
    clients: providers.clients,
    readKey: async () => key,
    tools: TOOLS,
    settings: () => settings,
    onBotRefused: () => {
      refusals += 1;
    },
  });
  const leave = session.enter();
  return {
    session,
    settings,
    leave,
    refusals: () => refusals,
    state: () => session.getState(),
    async until(reached: () => boolean) {
      while (!reached()) await new Promise((next) => setTimeout(next, 0));
    },
    idle() {
      return this.until(() => session.getState().activity.kind === "idle");
    },
  };
}
