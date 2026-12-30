import type { Provider } from "@repo/core/domain/bot/valueObject";
import { ApiKey } from "./apiKey";
import type { ApiKeyStore, ProviderDataConsent } from "./apiKeyStore";
import type {
  ListModelsResult,
  LlmProviderClient,
  ProviderError,
} from "./llmProviderClient";
import { isAllowedModel } from "./modelFamilies";

/** The models of the key that a conversation may use. */
export async function listUsableModels(
  client: LlmProviderClient,
  key: ApiKey,
  signal: AbortSignal,
): Promise<ListModelsResult> {
  const listed = await client.listModels(key, signal);
  return listed.ok
    ? {
        ok: true,
        models: listed.models.filter((model) =>
          isAllowedModel(client.provider, model),
        ),
      }
    : listed;
}

export type KeyRegistration =
  | Readonly<{ ok: true }>
  | Readonly<{
      ok: false;
      reason:
        | Readonly<{ kind: "invalidInput" }>
        | Readonly<{ kind: "notConsented" }>
        | Readonly<{ kind: "provider"; error: ProviderError }>
        | Readonly<{ kind: "noUsableModel" }>
        | Readonly<{ kind: "notStored" }>;
    }>;

/**
 * Stores a key once the provider has answered for it with a model that a
 * conversation may use. The user is asked for consent only when none is
 * kept with a key of this provider.
 */
export async function registerApiKey({
  userId,
  rawKey,
  client,
  store,
  askConsent,
  signal,
}: Readonly<{
  userId: string;
  rawKey: string;
  client: LlmProviderClient;
  store: ApiKeyStore;
  askConsent: (provider: Provider) => Promise<ProviderDataConsent | null>;
  signal: AbortSignal;
}>): Promise<KeyRegistration> {
  const key = ApiKey.parse(rawKey);
  if (key === null) return { ok: false, reason: { kind: "invalidInput" } };
  const { provider } = client;
  const consent =
    (await store.getConsent(userId, provider)) ?? (await askConsent(provider));
  if (consent === null) return { ok: false, reason: { kind: "notConsented" } };
  const usable = await listUsableModels(client, key, signal);
  if (!usable.ok) {
    return { ok: false, reason: { kind: "provider", error: usable.error } };
  }
  if (usable.models.length === 0) {
    return { ok: false, reason: { kind: "noUsableModel" } };
  }
  try {
    await store.put(userId, key, consent);
  } catch {
    return { ok: false, reason: { kind: "notStored" } };
  }
  return { ok: true };
}
