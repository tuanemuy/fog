import { ModelName, Provider } from "@repo/core/domain/bot/valueObject";
import { isRecord } from "@/presentation/serverFnResult";

export type ModelChoice = Readonly<{ provider: Provider; model: ModelName }>;

/** The model this user last picked in this browser (`spec/domains/bot.md` ModelPreferenceStore). */
export interface ModelPreferenceStore {
  get(userId: string): Promise<ModelChoice | null>;
  put(userId: string, provider: Provider, model: ModelName): Promise<void>;
  clearUser(userId: string): Promise<void>;
}

const keyOf = (userId: string) => `fog.bot-model.${userId}`;

/** A browser that refuses storage only loses the keeping. */
export const browserModelPreferenceStore: ModelPreferenceStore = {
  get: async (userId) => {
    try {
      const raw = window.localStorage.getItem(keyOf(userId));
      const stored: unknown = raw === null ? null : JSON.parse(raw);
      return isRecord(stored) &&
        typeof stored.provider === "string" &&
        typeof stored.model === "string"
        ? {
            provider: Provider.create(stored.provider),
            model: ModelName.create(stored.model),
          }
        : null;
    } catch {
      return null;
    }
  },

  put: async (userId, provider, model) => {
    try {
      window.localStorage.setItem(
        keyOf(userId),
        JSON.stringify({ provider, model }),
      );
    } catch {
      return;
    }
  },

  clearUser: async (userId) => {
    try {
      window.localStorage.removeItem(keyOf(userId));
    } catch {
      return;
    }
  },
};
