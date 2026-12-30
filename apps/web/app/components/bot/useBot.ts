import type {
  BotSettingsStatusView,
  MessageView,
} from "@repo/core/application/bot/view";
import type { Provider } from "@repo/core/domain/bot/valueObject";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import { initialModelChoice } from "@/presentation/bot/modelChoice";
import {
  browserModelPreferenceStore,
  type ModelChoice,
} from "@/presentation/bot/modelPreferenceStore";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { enableBotFn, getBotSettingsFn } from "./actions";
import { isBotSettingsStatusResult, isEnableBotResult } from "./schema";

/**
 * What stands between this browser and the bot.
 *
 * - `unknown` — the browser's keys have not been read yet
 * - `notStarted` — neither an enabled bot nor a key here
 * - `disabled` — a key is here, the bot is not enabled
 * - `noKey` — the bot is enabled, no key is here
 * - `ready` — both; a model may still be missing
 */
export type BotAccess =
  | "unknown"
  | "notStarted"
  | "disabled"
  | "noKey"
  | "ready";

export type Bot = Readonly<{
  userId: string;
  status: BotSettingsStatusView;
  settingsChanged: (settings: BotSettingsStatusView["settings"]) => void;
  /** Reads the settings and whether the bot is enabled from the server again. */
  refreshStatus: () => Promise<void>;
  enable: () => Promise<void>;
  /** The providers with a key in this browser; `null` until it is read. */
  providers: readonly Provider[] | null;
  refreshProviders: () => Promise<void>;
  access: BotAccess;
  /** The chosen model; `undefined` until the browser is read. */
  choice: ModelChoice | null | undefined;
  pick: (choice: ModelChoice) => void;
}>;

function accessOf(
  botEnabled: boolean,
  providers: readonly Provider[] | null,
): BotAccess {
  if (providers === null) return "unknown";
  const hasKey = providers.length > 0;
  if (botEnabled) return hasKey ? "ready" : "noKey";
  return hasKey ? "disabled" : "notStarted";
}

/** The user's bot as one open screen sees it. */
export function useBot({
  userId,
  loaded,
  messages,
}: Readonly<{
  userId: string;
  loaded: BotSettingsStatusView;
  /** The conversation's, which the model is taken from; none for a new one. */
  messages: readonly MessageView[];
}>): Bot {
  const readStatus = useServerFn(getBotSettingsFn);
  const enableBot = useServerFn(enableBotFn);
  const [status, setStatus] = useState(loaded);
  const [providers, setProviders] = useState<readonly Provider[] | null>(null);
  const [choice, setChoice] = useState<ModelChoice | null | undefined>();
  const opening = useRef(messages);

  const refreshProviders = useCallback(async () => {
    setProviders(await browserApiKeyStore.listProviders(userId));
  }, [userId]);

  useEffect(() => {
    void refreshProviders();
  }, [refreshProviders]);

  // A key registered while no model was chosen may bring back the one the
  // conversation was held with. A chosen model is never taken away.
  useEffect(() => {
    if (providers === null || choice) return;
    let current = true;
    void initialModelChoice({
      userId,
      messages: opening.current,
      keys: browserApiKeyStore,
      preferences: browserModelPreferenceStore,
    }).then((initial) => {
      if (current) setChoice((picked) => picked ?? initial);
    });
    return () => {
      current = false;
    };
  }, [providers, choice, userId]);

  const refreshStatus = useCallback(async () => {
    setStatus(
      readServerFnResult(
        await readStatus({}),
        isBotSettingsStatusResult,
        "getBotSettingsFn",
      ),
    );
  }, [readStatus]);

  const enable = useCallback(async () => {
    readServerFnResult(await enableBot({}), isEnableBotResult, "enableBotFn");
    setStatus((current) => ({ ...current, botEnabled: true }));
  }, [enableBot]);

  const settingsChanged = useCallback(
    (settings: BotSettingsStatusView["settings"]) =>
      setStatus((current) => ({ ...current, settings })),
    [],
  );

  const pick = useCallback(
    (picked: ModelChoice) => {
      setChoice(picked);
      void browserModelPreferenceStore.put(
        userId,
        picked.provider,
        picked.model,
      );
    },
    [userId],
  );

  return {
    userId,
    status,
    settingsChanged,
    refreshStatus,
    enable,
    providers,
    refreshProviders,
    access: accessOf(status.botEnabled, providers),
    choice,
    pick,
  };
}
