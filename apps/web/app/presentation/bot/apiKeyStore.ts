import { Provider } from "@repo/core/domain/bot/valueObject";
import { isRecord } from "@/presentation/serverFnResult";
import { ApiKey } from "./apiKey";

/** The user's word that their memos and documents may go to this provider. */
export type ProviderDataConsent = Readonly<{
  provider: Provider;
  consentedAt: Date;
}>;

/**
 * The keys this browser keeps, by user and provider (`spec/domains/bot.md`
 * ApiKeyStore). The separation by user holds for this interface alone:
 * whoever can read the browser's storage reads every key in it.
 */
export interface ApiKeyStore {
  get(userId: string, provider: Provider): Promise<ApiKey | null>;
  listProviders(userId: string): Promise<readonly Provider[]>;
  /** `null` when there is no key of this provider. */
  getConsent(
    userId: string,
    provider: Provider,
  ): Promise<ProviderDataConsent | null>;
  /** Rejects when the browser refuses to store it. */
  put(userId: string, key: ApiKey, consent: ProviderDataConsent): Promise<void>;
  clearUser(userId: string): Promise<void>;
}

const keyOf = (userId: string, provider: Provider) =>
  `fog.bot-key.${userId}.${provider}`;

type StoredKey = Readonly<{ key: ApiKey; consentedAt: Date }>;

/** A browser that refuses storage, or a record nobody can read, holds no key. */
function read(userId: string, provider: Provider): StoredKey | null {
  try {
    const raw = window.localStorage.getItem(keyOf(userId, provider));
    const stored: unknown = raw === null ? null : JSON.parse(raw);
    if (
      !isRecord(stored) ||
      typeof stored.key !== "string" ||
      typeof stored.consentedAt !== "string"
    ) {
      return null;
    }
    const key = ApiKey.parse(stored.key);
    const consentedAt = new Date(stored.consentedAt);
    return key === null || Number.isNaN(consentedAt.getTime())
      ? null
      : { key, consentedAt };
  } catch {
    return null;
  }
}

export const browserApiKeyStore: ApiKeyStore = {
  get: async (userId, provider) => read(userId, provider)?.key ?? null,

  listProviders: async (userId) =>
    Provider.names.filter((provider) => read(userId, provider) !== null),

  getConsent: async (userId, provider) => {
    const stored = read(userId, provider);
    return stored === null
      ? null
      : { provider, consentedAt: stored.consentedAt };
  },

  put: async (userId, key, { provider, consentedAt }) => {
    window.localStorage.setItem(
      keyOf(userId, provider),
      JSON.stringify({
        key: key.reveal(),
        consentedAt: consentedAt.toISOString(),
      }),
    );
  },

  clearUser: async (userId) => {
    for (const provider of Provider.names) {
      try {
        window.localStorage.removeItem(keyOf(userId, provider));
      } catch {
        return;
      }
    }
  },
};
