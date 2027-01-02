import type { MessageView } from "@repo/core/application/bot/view";
import { ModelName, Provider } from "@repo/core/domain/bot/valueObject";
import type { ApiKeyStore } from "./apiKeyStore";
import { lastBotMessage } from "./conversationMessages";
import { isAllowedModel } from "./modelFamilies";
import type { ModelChoice, ModelPreferenceStore } from "./modelPreferenceStore";

/** The model a recorded message was made with; `null` when this version cannot name it. */
export function recordedChoice(
  message: Readonly<{ provider: string; model: string }>,
): ModelChoice | null {
  try {
    return {
      provider: Provider.create(message.provider),
      model: ModelName.create(message.model),
    };
  } catch {
    return null;
  }
}

/**
 * The model a conversation starts out with: the one its last bot message was
 * made with, or, before there is one, the one last picked in this browser.
 * None when it is off the list or its provider has no key here; the user
 * picks then. Asks no provider.
 */
export async function initialModelChoice({
  userId,
  messages,
  keys,
  preferences,
}: Readonly<{
  userId: string;
  messages: readonly MessageView[];
  keys: ApiKeyStore;
  preferences: ModelPreferenceStore;
}>): Promise<ModelChoice | null> {
  const last = lastBotMessage(messages);
  const choice =
    last === undefined ? await preferences.get(userId) : recordedChoice(last);
  if (choice === null || !isAllowedModel(choice.provider, choice.model)) {
    return null;
  }
  return (await keys.get(userId, choice.provider)) === null ? null : choice;
}
