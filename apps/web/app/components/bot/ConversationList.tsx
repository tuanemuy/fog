"use client";

import type {
  ConversationListItemView,
  ConversationListView,
} from "@repo/core/application/bot/view";
import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DayHeading } from "@/components/ui/DayHeading";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { LoadMore } from "@/components/ui/LoadMore";
import { ResultCard } from "@/components/ui/ResultCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToday } from "@/components/ui/Today";
import { readServerFnResult } from "@/presentation/serverFnResult";
import {
  calendarDateOf,
  formatDayHeading,
  formatTime,
} from "@/presentation/time";
import { AccessNotice } from "./AccessNotice";
import { listConversationsFn, type loadBotFn } from "./actions";
import { BotMark } from "./BotMark";
import { BotRail } from "./BotRail";
import { conversationName } from "./conversationName";
import { DefaultPromptNotice } from "./DefaultPromptNotice";
import { isConversationListResult } from "./schema";
import { useBot } from "./useBot";
import { useBotOverlays } from "./useBotOverlays";

function dayName(day: string, today: string): string {
  const { near, label } = formatDayHeading(day, today);
  return near === null ? label : `${near}　${label}`;
}

export type LoadedBot = Awaited<ReturnType<typeof loadBotFn>>;

function byDay(items: readonly ConversationListItemView[]) {
  const days = new Map<string, ConversationListItemView[]>();
  for (const item of items) {
    const day = calendarDateOf(item.updatedAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days];
}

/** P-15's list at `/bot`: every conversation, the last changed first. */
export function ConversationList({ loaded }: Readonly<{ loaded: LoadedBot }>) {
  const { conversations } = loaded;
  const router = useRouter();
  const bot = useBot({ loaded, messages: [] });
  const empty = conversations.items.length === 0;
  const overlays = useBotOverlays(bot, {
    leaveLabel: "会話一覧へ",
    // With nothing to go back to, what follows is the first conversation.
    ...(empty && {
      onOnboarded: () => void router.navigate({ to: "/bot/new" }),
    }),
  });

  return (
    <>
      <BotRail recent={[]} bot={bot} overlays={overlays} />
      {overlays.step ?? (
        <>
          <ScreenHeader
            title="チャット"
            wideTitle="bot"
            actions={
              <>
                <span className="flex lg:hidden">
                  <IconButtonLink
                    to="/search"
                    icon="search"
                    label="検索"
                    placement="round"
                  />
                </span>
                <IconButton
                  icon="settings"
                  label="bot の設定"
                  placement="round"
                  onClick={overlays.openSettings}
                />
                {empty ? null : (
                  <>
                    <span className="flex lg:hidden">
                      <ButtonLink variant="chip" to="/bot/new">
                        新規チャット
                      </ButtonLink>
                    </span>
                    <span className="hidden lg:flex">
                      <IconButtonLink
                        to="/bot/new"
                        icon="plus"
                        label="新規チャット"
                        placement="round"
                      />
                    </span>
                  </>
                )}
              </>
            }
          />
          <div className="flex flex-col gap-xl pt-md font-base lg:pt-xs">
            <DefaultPromptNotice bot={bot} overlays={overlays} />
            {empty ? (
              <ResultCard
                wide
                title="まだ会話はありません"
                description="メモについて相談してみましょう。"
                action={
                  bot.access === "notStarted" ? (
                    <Button
                      variant="primary-lg"
                      onClick={overlays.startOnboarding}
                    >
                      使い始める
                    </Button>
                  ) : (
                    <ButtonLink variant="primary-lg" to="/bot/new">
                      新しい会話
                    </ButtonLink>
                  )
                }
              />
            ) : (
              <>
                <AccessNotice
                  bot={bot}
                  overlays={overlays}
                  asksForModel={false}
                  notStarted={{
                    title: "過去の会話を表示しています",
                    text: "キーを登録すると、会話を続けられます。",
                    action: "使い始める",
                  }}
                />
                <Conversations initial={conversations} />
              </>
            )}
          </div>
        </>
      )}
      {overlays.sheet}
    </>
  );
}

/** The list as read from its first page on. */
type ReadList = Readonly<{
  initial: ConversationListView;
  items: readonly ConversationListItemView[];
  cursor: string | null;
  more: "idle" | "loading" | "failed";
}>;

const startOf = (initial: ConversationListView): ReadList => ({
  initial,
  items: initial.items,
  cursor: initial.nextCursor,
  more: "idle",
});

function Conversations({
  initial,
}: Readonly<{ initial: ConversationListView }>) {
  const today = useToday();
  const listConversations = useServerFn(listConversationsFn);
  const [read, setRead] = useState(() => startOf(initial));
  // A reload hands in a fresh first page, and the list begins anew on it.
  const { items, cursor, more } =
    read.initial === initial ? read : startOf(initial);
  const lastDay = useRef<HTMLUListElement>(null);

  const loadMore = async (after: string) => {
    const settle = (change: Partial<ReadList>) =>
      setRead((current) =>
        current.initial === initial ? { ...current, ...change } : current,
      );
    setRead({ initial, items, cursor, more: "loading" });
    try {
      const page = readServerFnResult(
        await listConversations({ data: { cursor: after } }),
        isConversationListResult,
        "listConversationsFn",
      );
      // One that was continued elsewhere since has moved up, and may come twice.
      const known = new Set(items.map((item) => item.conversationId));
      settle({
        items: [
          ...items,
          ...page.items.filter((item) => !known.has(item.conversationId)),
        ],
        cursor: page.nextCursor,
        more: "idle",
      });
    } catch {
      settle({ more: "failed" });
    }
  };

  return (
    <>
      {byDay(items).map(([day, conversations]) => (
        <section key={day} aria-label={dayName(day, today)}>
          <SectionHeading {...(day === today ? { mark: "new" } : {})}>
            <DayHeading day={day} today={today} />
          </SectionHeading>
          <ul ref={lastDay} className="mt-xs flex flex-col">
            {conversations.map((conversation) => (
              <li key={conversation.conversationId}>
                <ConversationRow conversation={conversation} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <LoadMore
        list={lastDay}
        status={cursor === null ? "done" : more}
        onLoad={() => {
          if (cursor !== null) void loadMore(cursor);
        }}
      />
    </>
  );
}

function ConversationRow({
  conversation,
}: Readonly<{ conversation: ConversationListItemView }>) {
  const { latestMessageHead } = conversation;
  return (
    <Link
      to="/bot/$conversationId"
      params={{ conversationId: conversation.conversationId }}
      preload={false}
      className="flex items-center gap-lg rounded-sm text-ink transition-colors hover:text-muted focus-visible:outline-2 focus-visible:outline-focus"
    >
      <BotMark disc />
      <span className="flex min-w-[0] flex-1 items-start gap-md border-b border-line py-lg">
        <span className="min-w-[0] flex-1">
          <span className="line-clamp-1 text-label font-medium wrap-anywhere">
            {conversationName(conversation)}
          </span>
          <span className="mt-2xs line-clamp-1 text-control font-medium text-muted wrap-anywhere">
            {latestMessageHead.text === ""
              ? "fog の操作を提案しています"
              : latestMessageHead.text}
          </span>
        </span>
        <time
          dateTime={conversation.updatedAt.toISOString()}
          className="shrink-0 pt-2xs text-caption font-medium text-muted"
        >
          {formatTime(conversation.updatedAt)}
        </time>
      </span>
    </Link>
  );
}
