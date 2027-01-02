"use client";

import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { startConversation } from "@/presentation/bot/conversationStart";
import { displayFailure } from "@/presentation/errorDisplay";
import { beganAt } from "@/presentation/madeHere";
import { AccessNotice } from "./AccessNotice";
import { AttachedMemoCard } from "./AttachedMemoCard";
import { BotRail } from "./BotRail";
import { Composer, isSendable } from "./Composer";
import type { LoadedBot } from "./ConversationList";
import { DefaultPromptNotice } from "./DefaultPromptNotice";
import { ModelLine } from "./ModelLine";
import { NoticeCard } from "./NoticeCard";
import { conversationScreen, followStart, screenAt } from "./pendingStarts";
import type { AttachedMemo } from "./schema";
import { useBot } from "./useBot";
import { useBotOverlays } from "./useBotOverlays";
import { useConversationStartServer } from "./useConversationServer";

/** What the address asked to attach: nothing, a memo, or one that is gone. */
export type Attachment =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "memo"; memo: AttachedMemo }>
  | Readonly<{ kind: "missing" }>;

/**
 * P-15 before the first message, at `/bot/new`. The conversation is made by
 * sending, and what was written stays until it is.
 */
export function NewConversation({
  loaded,
  attached,
}: Readonly<{ loaded: LoadedBot; attached: Attachment }>) {
  const { conversations } = loaded;
  const router = useRouter();
  const server = useConversationStartServer();
  const bot = useBot({ loaded, messages: [] });
  const overlays = useBotOverlays(bot, { leaveLabel: "新しい会話に戻る" });
  /** When sending found the memo gone. What was loaded from before may still have it. */
  const [missedAt, setMissedAt] = useState<number | null>(null);
  const [detached, setDetached] = useState(false);
  const attachment: Attachment = detached
    ? { kind: "none" }
    : missedAt !== null && beganAt(loaded) <= missedAt
      ? { kind: "missing" }
      : attached;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * What went out without its being known whether a conversation was made, with
   * the conversations there were before: by now the made one may be among the
   * loaded.
   */
  const unsettled = useRef(new Map<string, readonly string[]>());
  const { choice } = bot;
  const here = useRouterState({ select: ({ location }) => screenAt(location) });
  /** Opened from where it was sent, not over where the user has moved to since. */
  const [made, setMade] = useState<Readonly<{
    conversationId: string;
    sentFrom: string;
  }> | null>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (made === null) opened.current = false;
    if (made === null || made.sentFrom !== here || opened.current) return;
    opened.current = true;
    const screen = conversationScreen(made.conversationId);
    const stop = router.subscribe("onBeforeLoad", ({ toLocation }) => {
      if (screenAt(toLocation) === screen) return;
      stop();
      // Who comes back before it was shown has a new one to write.
      setMade(null);
      setText("");
      setSending(false);
    });
    void router.navigate({
      to: "/bot/$conversationId",
      params: { conversationId: made.conversationId },
      replace: true,
    });
  }, [made, here, router]);

  const send = async () => {
    if (!choice) return;
    const sentFrom = screenAt(router.latestLocation);
    const begin = followStart(router);
    setSending(true);
    setError(null);
    const before = unsettled.current.get(text);
    const knownIds =
      before ?? conversations.items.map(({ conversationId }) => conversationId);
    const start = await startConversation(
      server,
      {
        text,
        attachedMemoId: attachment.kind === "memo" ? attachment.memo.id : null,
      },
      { knownIds, unsettled: before !== undefined },
    );
    switch (start.kind) {
      case "started":
        begin(start.conversationId);
        break;
      case "found":
        break;
      case "memoMissing":
        setMissedAt(Date.now());
        setSending(false);
        return;
      case "failed":
      case "unsettled":
        if (start.kind === "unsettled") unsettled.current.set(text, knownIds);
        setError(
          displayFailure(
            start.error,
            start.kind === "unsettled"
              ? "会話を作成できたか確かめられませんでした。下書きは残っています。"
              : "会話を作成できませんでした。下書きは残っています。",
          ),
        );
        setSending(false);
        void bot.refreshStatus().catch(() => {});
        return;
    }
    setMade({
      conversationId: start.conversationId,
      sentFrom,
    });
  };

  const missing = attachment.kind === "missing";
  const canSend = bot.access === "ready" && !!choice && !missing;
  return (
    <>
      <BotRail recent={conversations.items} bot={bot} overlays={overlays} />
      {overlays.step ?? (
        <>
          <ScreenHeader title="新しい会話" back="/bot" />
          <div className="flex flex-1 flex-col gap-xl pt-md font-base lg:pt-xs">
            {attachment.kind === "memo" ? (
              <section className="flex flex-col gap-md">
                <SectionHeading>相談するメモ</SectionHeading>
                <AttachedMemoCard
                  title="メモ"
                  memoId={attachment.memo.id}
                  memo={attachment.memo}
                />
              </section>
            ) : null}
            {missing ? (
              <NoticeCard
                title="メモが見つかりません"
                action={
                  <>
                    <Button
                      variant="primary-sm"
                      onClick={() => setDetached(true)}
                    >
                      添付なしで始める
                    </Button>
                    <ButtonLink variant="text" to="/">
                      タイムラインに戻る
                    </ButtonLink>
                  </>
                }
              >
                添付せずに会話を始めることもできます。
              </NoticeCard>
            ) : null}
            <DefaultPromptNotice bot={bot} overlays={overlays} />
            <AccessNotice
              bot={bot}
              overlays={overlays}
              notStarted={{
                title: "bot を使い始める",
                text: "入力したメッセージはそのまま残ります。",
                action: "キーを登録して有効化",
              }}
            />
            {attachment.kind === "none" && bot.access === "ready" ? (
              <p className="text-body font-medium text-muted">
                メモを探したり、集めたアイデアを文章にまとめたりできます。
              </p>
            ) : null}
            <Composer
              text={text}
              onChange={setText}
              onSend={() => void send()}
              sendLabel="送信"
              disabled={!canSend}
              pending={sending}
              model={<ModelLine bot={bot} onOpen={overlays.openModels} />}
              above={
                error === null ? null : (
                  <InlineAlert
                    retry={
                      canSend && isSendable(text)
                        ? { label: "再送信", onRetry: () => void send() }
                        : undefined
                    }
                  >
                    {error}
                  </InlineAlert>
                )
              }
            />
          </div>
        </>
      )}
      {overlays.sheet}
    </>
  );
}
