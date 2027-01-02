import type { AiToolDefinition } from "@repo/core/application/ai/toolDefinition";
import type { MessageView } from "@repo/core/application/bot/view";
import type { ModelName, Provider } from "@repo/core/domain/bot/valueObject";
import type { ApiKey } from "./apiKey";

export type ProviderErrorKind =
  | "invalidKey"
  | "rateLimited"
  | "quotaExceeded"
  | "contextTooLong"
  | "providerUnavailable"
  | "network"
  | "invalidResponse";

export type ProviderError = Readonly<{ kind: ProviderErrorKind }>;

export type TurnEvent =
  | Readonly<{ type: "textDelta"; text: string }>
  /** `input` is as the model sent it; the recording server function checks it. */
  | Readonly<{ type: "toolCall"; tool: string; input: unknown }>
  | Readonly<{
      type: "finished";
      reason: "endTurn" | "toolUse" | "maxTokens";
    }>
  | Readonly<{ type: "failed"; error: ProviderError }>;

export type ListModelsResult =
  | Readonly<{ ok: true; models: readonly ModelName[] }>
  | Readonly<{ ok: false; error: ProviderError }>;

/** What a turn says, before any provider's format. */
export type TurnContent = Readonly<{
  systemPrompt: string;
  digest: string | null;
  messages: readonly MessageView[];
  /** Messages after the digest, or the digest itself, were left out. */
  omitsOlderMessages: boolean;
  /** Empty for a summary or a title; past calls are sent as text then. */
  tools: readonly AiToolDefinition[];
}>;

export type StreamTurnParams = TurnContent &
  Readonly<{ apiKey: ApiKey; model: ModelName; signal: AbortSignal }>;

/**
 * A provider's API, called from the user's browser with the user's own key
 * (`spec/domains/bot.md` LlmProviderClient). Failures are values. A turn
 * ends with `finished` or `failed`, except that an aborted one just ends.
 */
export interface LlmProviderClient {
  readonly provider: Provider;
  readonly apiOrigin: string;
  listModels(apiKey: ApiKey, signal: AbortSignal): Promise<ListModelsResult>;
  streamTurn(params: StreamTurnParams): AsyncIterable<TurnEvent>;
}
