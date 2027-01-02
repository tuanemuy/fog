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
import { displayFailure } from "@/presentation/errorDisplay";
import { beganAt } from "@/presentation/madeHere";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { useChangeElsewhere } from "@/presentation/useChangeElsewhere";
import { enableBotFn, getBotSettingsFn } from "./actions";
import type { LoadedBot } from "./ConversationList";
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
  /** Whether `status.settings` may not be the last ones, and could not be read. */
  settingsInDoubt: boolean;
  doubtSettings: () => void;
  /** Reads the settings and whether the bot is enabled from the server again. */
  refreshStatus: () => Promise<BotSettingsStatusView>;
  enable: () => Promise<void>;
  /** Enabling a bot that was disabled, kept while a step hides who asked. */
  enablingAgain: Readonly<{ pending: boolean; failure: string | null }>;
  /** Answers whether it was enabled; the failure is kept in `enablingAgain`. */
  enableAgain: () => Promise<boolean>;
  /** The providers with a key in this browser; `null` until it is read. */
  providers: readonly Provider[] | null;
  /** Answers the model that is chosen where none was. */
  refreshProviders: () => Promise<ModelChoice | null>;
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

/**
 * The user's bot as one open screen sees it. What the route loads again is
 * taken like any other read.
 */
export function useBot({
  loaded,
  messages,
}: Readonly<{
  loaded: LoadedBot;
  /** The conversation's, which the model is taken from; none for a new one. */
  messages: readonly MessageView[];
}>): Bot {
  const { userId } = loaded;
  const readStatus = useServerFn(getBotSettingsFn);
  const enableBot = useServerFn(enableBotFn);
  const changeElsewhere = useChangeElsewhere();
  const [status, setStatus] = useState(loaded.status);
  const [settingsInDoubt, setSettingsInDoubt] = useState(false);
  const [enablingAgain, setEnablingAgain] = useState<Bot["enablingAgain"]>({
    pending: false,
    failure: null,
  });
  /**
   * Reads as they begin and changes as their answers come, by the browser's
   * clock and one after the other: the last there was here, those each part
   * shown is from, and when the settings came in doubt.
   */
  const order = useRef({
    last: beganAt(loaded),
    settings: beganAt(loaded),
    botEnabled: beganAt(loaded),
    doubted: Number.NEGATIVE_INFINITY,
  });
  const next = useCallback(() => {
    order.current.last = Math.max(Date.now(), order.current.last + 1);
    return order.current.last;
  }, []);
  const enabled = useRef(loaded.status.botEnabled);
  const [providers, setProviders] = useState<readonly Provider[] | null>(null);
  const [choice, setChoice] = useState<ModelChoice | null | undefined>();
  const opening = useRef(messages);

  // A key registered while no model was chosen may bring back the one the
  // conversation was held with. A chosen model is never taken away.
  const refreshProviders = useCallback(async () => {
    const [registered, initial] = await Promise.all([
      browserApiKeyStore.listProviders(userId),
      initialModelChoice({
        userId,
        messages: opening.current,
        keys: browserApiKeyStore,
        preferences: browserModelPreferenceStore,
      }),
    ]);
    setProviders(registered);
    setChoice((picked) => picked ?? initial);
    return initial;
  }, [userId]);

  useEffect(() => {
    void refreshProviders();
  }, [refreshProviders]);

  // A read may answer after a change that was answered since it began; it is
  // older then.
  const show = useCallback(
    (
      turn: number,
      { settings, botEnabled }: Partial<BotSettingsStatusView>,
    ) => {
      if (settings !== undefined && turn > order.current.settings) {
        order.current.settings = turn;
        setStatus((current) => ({ ...current, settings }));
        if (turn > order.current.doubted) setSettingsInDoubt(false);
      }
      if (botEnabled !== undefined && turn > order.current.botEnabled) {
        order.current.botEnabled = turn;
        enabled.current = botEnabled;
        setStatus((current) => ({ ...current, botEnabled }));
        if (botEnabled) {
          setEnablingAgain((current) => ({ ...current, failure: null }));
        }
      }
    },
    [],
  );

  useEffect(() => show(beganAt(loaded), loaded.status), [loaded, show]);

  const refreshStatus = useCallback(async () => {
    const turn = next();
    const read = readServerFnResult(
      await readStatus({}),
      isBotSettingsStatusResult,
      "getBotSettingsFn",
    );
    show(turn, read);
    return read;
  }, [readStatus, show, next]);

  const enable = useCallback(async () => {
    // The settings list the bot among the connected AI apps.
    await changeElsewhere(async () =>
      readServerFnResult(await enableBot({}), isEnableBotResult, "enableBotFn"),
    );
    show(next(), { botEnabled: true });
  }, [enableBot, changeElsewhere, show, next]);

  const enableAgain = useCallback(async () => {
    setEnablingAgain({ pending: true, failure: null });
    let failure: string | null = null;
    try {
      await enable();
    } catch (error) {
      failure = displayFailure(error, "bot を有効にできませんでした。");
    }
    // A read may have found it enabled by then.
    setEnablingAgain({
      pending: false,
      failure: enabled.current ? null : failure,
    });
    return failure === null;
  }, [enable]);

  const settingsChanged = useCallback(
    (settings: BotSettingsStatusView["settings"]) => show(next(), { settings }),
    [show, next],
  );
  const doubtSettings = useCallback(() => {
    order.current.doubted = next();
    setSettingsInDoubt(true);
  }, [next]);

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
    settingsInDoubt,
    doubtSettings,
    refreshStatus,
    enable,
    enablingAgain,
    enableAgain,
    providers,
    refreshProviders,
    access: accessOf(status.botEnabled, providers),
    choice,
    pick,
  };
}
