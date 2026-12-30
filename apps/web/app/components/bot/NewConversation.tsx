"use client";

import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { startConversation } from "@/presentation/bot/conversationStart";
import { displayFailure } from "@/presentation/errorDisplay";
import { AccessNotice } from "./AccessNotice";
import { AttachedMemoCard } from "./AttachedMemoCard";
import { BotRail } from "./BotRail";
import { Composer, isSendable } from "./Composer";
import type { LoadedBot } from "./ConversationList";
import { DefaultPromptNotice } from "./DefaultPromptNotice";
import { ModelLine } from "./ModelLine";
import { NoticeCard } from "./NoticeCard";
import { pendingStarts } from "./pendingStarts";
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
  loaded: { userId, status, conversations },
  attached,
}: Readonly<{ loaded: LoadedBot; attached: Attachment }>) {
  const router = useRouter();
  const server = useConversationStartServer();
  const bot = useBot({ userId, loaded: status, messages: [] });
  const overlays = useBotOverlays(bot, { leaveLabel: "新しい会話に戻る" });
  const [attachment, setAttachment] = useState(attached);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What went out without its being known whether a conversation was made. */
  const [unsettled, setUnsettled] = useState<string | null>(null);
  const { choice } = bot;

  const send = async () => {
    if (!choice) return;
    setSending(true);
    setError(null);
    const start = await startConversation(
      server,
      {
        text,
        attachedMemoId: attachment.kind === "memo" ? attachment.memo.id : null,
      },
      {
        knownIds: conversations.items.map(
          ({ conversationId }) => conversationId,
        ),
        unsettled: unsettled === text,
      },
    );
    switch (start.kind) {
      case "started":
        pendingStarts.add(start.conversationId);
        break;
      case "found":
        break;
      case "memoMissing":
        setAttachment({ kind: "missing" });
        setSending(false);
        return;
      case "failed":
      case "unsettled":
        setUnsettled(start.kind === "unsettled" ? text : null);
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
    await router.navigate({
      to: "/bot/$conversationId",
      params: { conversationId: start.conversationId },
      replace: true,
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
                      onClick={() => setAttachment({ kind: "none" })}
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
