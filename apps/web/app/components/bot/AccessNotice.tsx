"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { ArrowText } from "./ArrowText";
import { NoticeCard } from "./NoticeCard";
import type { Bot } from "./useBot";
import type { BotOverlays } from "./useBotOverlays";

export const READ_ONLY_TEXT =
  "これまでの会話を読んだり、名前を変更したり、削除したりできます。";

/**
 * Why the bot cannot be talked to, and what settles it: not started, not
 * enabled, no key in this browser, no model. Draws nothing once it can.
 */
export function AccessNotice({
  bot,
  overlays,
  notStarted,
  asksForModel = true,
  waiting = false,
}: Readonly<{
  bot: Bot;
  overlays: Pick<BotOverlays, "openModels" | "openKeys" | "startOnboarding">;
  /** What is said before the first key, which depends on what is shown under it. */
  notStarted: Readonly<{ title: string; text: string; action: string }>;
  /** A list needs no model. */
  asksForModel?: boolean;
  /** Operations wait for an answer, which needs a model as well. */
  waiting?: boolean;
}>) {
  switch (bot.access) {
    case "unknown":
      return null;
    case "notStarted":
      return (
        <NoticeCard
          title={notStarted.title}
          action={
            <Button variant="text-sm" onClick={overlays.startOnboarding}>
              <ArrowText>{notStarted.action}</ArrowText>
            </Button>
          }
        >
          {notStarted.text}
        </NoticeCard>
      );
    case "disabled":
      return <EnableAgain bot={bot} />;
    case "noKey":
      return (
        <NoticeCard
          title="このブラウザに API キーがありません"
          action={
            <Button variant="text-sm" onClick={() => overlays.openKeys()}>
              <ArrowText>API キーを登録</ArrowText>
            </Button>
          }
        >
          キーを登録すると、会話を続けられます。
        </NoticeCard>
      );
    case "ready":
      return asksForModel && bot.choice === null ? (
        <NoticeCard
          title="モデルが未選択です"
          action={
            <Button variant="text-sm" onClick={overlays.openModels}>
              <ArrowText>モデルを選ぶ</ArrowText>
            </Button>
          }
        >
          {waiting
            ? "操作を許可または拒否するには、モデルを選んでください。"
            : READ_ONLY_TEXT}
        </NoticeCard>
      ) : null;
  }
}

function EnableAgain({ bot }: Readonly<{ bot: Bot }>) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enable = async () => {
    setPending(true);
    setError(null);
    try {
      await bot.enable();
      toast("bot を有効にしました");
    } catch (failure) {
      setError(displayFailure(failure, "bot を有効にできませんでした。"));
      setPending(false);
    }
  };
  return (
    <>
      <NoticeCard
        title="bot は無効です"
        action={
          <Button
            variant="text-sm"
            disabled={pending}
            busy={pending}
            onClick={() => void enable()}
          >
            <ArrowText>有効にし直す</ArrowText>
          </Button>
        }
      >
        {READ_ONLY_TEXT}
      </NoticeCard>
      {error === null ? null : <InlineAlert>{error}</InlineAlert>}
    </>
  );
}
