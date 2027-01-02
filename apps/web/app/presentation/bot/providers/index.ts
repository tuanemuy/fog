import type { Provider } from "@repo/core/domain/bot/valueObject";
import type { LlmProviderClient } from "../llmProviderClient";
import { anthropicClient } from "./anthropic";
import { googleClient } from "./google";
import { openaiClient } from "./openai";

export type LlmProviderClients = Readonly<Record<Provider, LlmProviderClient>>;

export const LLM_PROVIDER_CLIENTS: LlmProviderClients = {
  anthropic: anthropicClient,
  openai: openaiClient,
  google: googleClient,
};
