"use client";

import type { Provider } from "@repo/core/domain/bot/valueObject";
import { type ReactNode, useCallback, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { BotSettingsStep } from "./BotSettingsStep";
import { KeySheet } from "./KeySheet";
import { ModelSheet } from "./ModelSheet";
import { Onboarding } from "./Onboarding";
import type { Bot } from "./useBot";

type Overlay =
  | Readonly<{ kind: "models" }>
  | Readonly<{ kind: "keys"; provider?: Provider | undefined }>
  | Readonly<{ kind: "settings" }>
  | Readonly<{ kind: "onboarding" }>;

export type BotOverlays = Readonly<{
  openModels: () => void;
  openKeys: (provider?: Provider) => void;
  openSettings: () => void;
  startOnboarding: () => void;
  /** Whether a step waits for an answer it has to show; nothing else opens. */
  busy: boolean;
  /** In place of the screen's own content while a step is taken; else `null`. */
  step: ReactNode;
  /** Over the screen. */
  sheet: ReactNode;
}>;

/**
 * What any bot screen can open: the models, the keys, the settings and the
 * way to begin. The screen stays mounted under a step, with what was typed.
 */
export function useBotOverlays(
  bot: Bot,
  {
    leaveLabel,
    onOnboarded,
    onOnboardingLeft,
    initial = null,
  }: Readonly<{
    leaveLabel: string;
    onOnboarded?: () => void;
    onOnboardingLeft?: () => void;
    initial?: "onboarding" | null;
  }>,
): BotOverlays {
  const toast = useToast();
  const [overlay, setOverlay] = useState<Overlay | null>(
    initial === null ? null : { kind: initial },
  );
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setOverlay(null), []);
  const openModels = useCallback(() => setOverlay({ kind: "models" }), []);
  const openKeys = useCallback(
    (provider?: Provider) => setOverlay({ kind: "keys", provider }),
    [],
  );
  const openSettings = useCallback(() => setOverlay({ kind: "settings" }), []);
  const startOnboarding = useCallback(
    () => setOverlay({ kind: "onboarding" }),
    [],
  );

  // Without a model a key alone does not let the user go on.
  const goOn = async () => {
    const initial = await bot.refreshProviders();
    if (bot.choice ?? initial) close();
    else openModels();
  };

  let step: ReactNode = null;
  let sheet: ReactNode = null;
  switch (overlay?.kind) {
    case "onboarding":
      step = (
        <Onboarding
          bot={bot}
          leaveLabel={leaveLabel}
          onBusy={setBusy}
          onFinish={() => {
            if (onOnboarded === undefined) {
              void goOn();
            } else {
              close();
              onOnboarded();
            }
          }}
          onLeave={() => {
            close();
            onOnboardingLeft?.();
          }}
        />
      );
      break;
    case "settings":
      step = <BotSettingsStep bot={bot} onBusy={setBusy} onClose={close} />;
      break;
    case "models":
      sheet = (
        <ModelSheet
          userId={bot.userId}
          providers={bot.providers ?? []}
          choice={bot.choice ?? null}
          onPick={(choice) => {
            bot.pick(choice);
            close();
          }}
          onManageKeys={openKeys}
          onClose={close}
        />
      );
      break;
    case "keys":
      sheet = (
        <KeySheet
          userId={bot.userId}
          registered={bot.providers ?? []}
          provider={overlay.provider}
          onRegistered={() => {
            toast("API キーを登録しました");
            void goOn();
          }}
          onClose={close}
        />
      );
      break;
  }

  return {
    openModels,
    openKeys,
    openSettings,
    startOnboarding,
    busy,
    step,
    sheet,
  };
}
