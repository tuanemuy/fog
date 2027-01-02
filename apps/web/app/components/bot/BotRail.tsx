"use client";

import type { ConversationListItemView } from "@repo/core/application/bot/view";
import { RailButton, RailCard, RailLink } from "@/components/layout/RailCard";
import { Rail } from "@/components/layout/ShellSlots";
import { conversationName } from "./conversationName";
import { providerName } from "./labels";
import type { Bot } from "./useBot";
import type { BotOverlays } from "./useBotOverlays";

const RECENT = 3;

/** The right rail of the bot screens: recent conversations, and the model in use. */
export function BotRail({
  recent,
  bot,
  overlays,
}: Readonly<{
  recent: readonly ConversationListItemView[];
  bot: Bot;
  overlays: BotOverlays;
}>) {
  const { choice } = bot;
  return (
    <Rail>
      <RailCard title={recent.length === 0 ? "bot" : "会話"}>
        {recent.slice(0, RECENT).map((conversation) => (
          <RailLink
            key={conversation.conversationId}
            to="/bot/$conversationId"
            params={{ conversationId: conversation.conversationId }}
          >
            <span className="line-clamp-1">
              {conversationName(conversation)}
            </span>
          </RailLink>
        ))}
        {bot.access === "notStarted" ? (
          <RailButton
            disabled={overlays.busy}
            onClick={overlays.startOnboarding}
          >
            使い始める
          </RailButton>
        ) : (
          <RailButton
            disabled={overlays.busy}
            onClick={() => overlays.openKeys()}
          >
            API キーを管理
          </RailButton>
        )}
        <RailButton disabled={overlays.busy} onClick={overlays.openSettings}>
          bot の設定
        </RailButton>
      </RailCard>
      {bot.access === "ready" && choice !== undefined ? (
        <RailCard title="使用中のモデル">
          <p className="-mt-md text-body font-regular text-muted wrap-anywhere">
            {choice === null
              ? "未選択"
              : `${providerName(choice.provider)} / ${choice.model}`}
          </p>
          <RailButton disabled={overlays.busy} onClick={overlays.openModels}>
            モデルを選択
          </RailButton>
        </RailCard>
      ) : null}
    </Rail>
  );
}
