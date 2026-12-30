import type {
  MessageView,
  ToolCallView,
} from "@repo/core/application/bot/view";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
import type {
  SessionActivity,
  SessionHalt,
} from "@/presentation/bot/conversationSession";
import { AgentLoopPolicy } from "@/presentation/bot/resumePoint";
import {
  displayFailure,
  isOptimisticLockFailure,
} from "@/presentation/errorDisplay";
import { ArrowText } from "./ArrowText";
import { operationOf, operationWords, providerErrorMessage } from "./labels";
import { BotBubble, BotHeading } from "./MessageList";
import { NoticeCard } from "./NoticeCard";
import type { BotOverlays } from "./useBotOverlays";

/** What the user last asked the session for, which names what failed. */
export type SessionAct =
  | "send"
  | "edit"
  | "regenerate"
  | "resume"
  | "approve"
  | "reject"
  | "compact"
  | "read";

function activityText(
  activity: Exclude<SessionActivity, { kind: "idle" }>,
  act: SessionAct | null,
): string {
  switch (activity.kind) {
    case "loading":
      return "処理中…";
    case "generating":
      return act === "regenerate" ? "再生成中…" : "返事を生成中…";
    case "compacting":
      return "会話を要約しています…";
    case "runningTools": {
      const { act: words } = operationWords(activity.tool);
      return `${words}中${
        activity.total > 1 ? `　${activity.position} / ${activity.total}` : ""
      }`;
    }
  }
}

/** What the bot is doing, under what it has said so far. */
export function RunningNotice({
  activity,
  act,
}: Readonly<{ activity: SessionActivity; act: SessionAct | null }>) {
  return (
    <>
      {activity.kind === "generating" ? (
        <div className="flex flex-col gap-md">
          <BotHeading
            provider={activity.choice.provider}
            model={activity.choice.model}
          />
          {activity.text === "" ? null : <BotBubble text={activity.text} />}
        </div>
      ) : null}
      <p
        role="status"
        className="flex items-center justify-center gap-sm text-control font-medium text-muted empty:hidden"
      >
        {activity.kind === "idle" ? null : (
          <>
            <Icon name="spinner" size="lg" />
            {activityText(activity, act)}
          </>
        )}
      </p>
    </>
  );
}

/** Whether `HaltNotice` itself offers to go on, so that nothing else does. */
export const haltOffersResume = (halt: SessionHalt | null): boolean =>
  halt?.kind === "providerError" &&
  halt.error.kind !== "invalidKey" &&
  halt.error.kind !== "quotaExceeded" &&
  halt.error.kind !== "contextTooLong";

/** Why a request to fog failed: another screen's change is named as that. */
export const requestFailureMessage = (error: unknown, whatFailed: string) =>
  isOptimisticLockFailure(error)
    ? "別の画面で会話が更新されました。"
    : displayFailure(error, whatFailed);

/** Why the bot stopped, and the way on that fits the reason. */
export function HaltNotice({
  halt,
  act,
  onBotTurn,
  canCompact,
  overlays,
  onResume,
  onCompact,
}: Readonly<{
  halt: Exclude<SessionHalt, { kind: "callLimit" }>;
  act: SessionAct | null;
  onBotTurn: boolean;
  canCompact: boolean;
  overlays: Pick<BotOverlays, "openKeys" | "openModels">;
  onResume: () => void;
  onCompact: () => void;
}>) {
  if (halt.kind === "requestFailed") {
    return (
      <InlineAlert>
        {requestFailureMessage(
          halt.error,
          act === "read"
            ? "会話を読み込めませんでした。"
            : act === "compact"
              ? "要約を保存できませんでした。"
              : "会話を保存できませんでした。",
        )}
      </InlineAlert>
    );
  }
  const { provider, error, during } = halt;
  const summary = during === "compaction";
  if (error.kind === "contextTooLong") {
    return summary ? (
      <InlineAlert
        action={
          <ButtonLink variant="text-sm" to="/bot/new">
            新しい会話へ
          </ButtonLink>
        }
      >
        長すぎるため要約できませんでした。
      </InlineAlert>
    ) : (
      <InlineAlert
        {...(canCompact
          ? { retry: { label: "会話を要約する", onRetry: onCompact } }
          : {
              action: (
                <ButtonLink variant="text-sm" to="/bot/new">
                  新しい会話へ
                </ButtonLink>
              ),
            })}
      >
        {providerErrorMessage(provider, error)}
      </InlineAlert>
    );
  }
  const text = `${summary ? "要約を作成できませんでした。" : ""}${providerErrorMessage(provider, error)}`;
  switch (error.kind) {
    case "invalidKey":
      return (
        <InlineAlert
          retry={{
            label: "キーを再登録",
            onRetry: () => overlays.openKeys(provider),
          }}
        >
          {text}
        </InlineAlert>
      );
    case "quotaExceeded":
      return (
        <InlineAlert
          retry={{ label: "モデルを変更", onRetry: overlays.openModels }}
        >
          {text}
        </InlineAlert>
      );
    default:
      return (
        <InlineAlert
          retry={
            act === "compact"
              ? { label: "再試行", onRetry: onCompact }
              : onBotTurn
                ? { label: "続ける", onRetry: onResume }
                : undefined
          }
        >
          {text}
        </InlineAlert>
      );
  }
}

const unexecuted = (calls: readonly ToolCallView[]) =>
  calls.filter(({ state }) => state.status === "requested");

function resumeText(last: MessageView, callLimit: boolean): ReactNode {
  if (callLimit) {
    return `モデルの呼び出しが上限の${AgentLoopPolicy.MAX_MODEL_CALLS_PER_RUN}回に達しました。`;
  }
  if (last.role === "user") {
    return "返事の生成前に中断しました。続けるか、メッセージを編集してください。";
  }
  const left = unexecuted(last.toolCalls);
  if (left.length === 0) return "続きの返事を生成する前に中断しました。";
  return (
    <>
      まだ実行していない操作が{left.length}
      件あります。新しいメッセージを送ると、その操作は取り消されます。
      {left.some(({ tool }) => operationOf(tool) === "create_document")
        ? "ドキュメントはまだ保存されていません。"
        : null}
    </>
  );
}

/** A conversation that stopped on the bot's turn: nothing runs until this is pressed. */
export function ResumeCard({
  last,
  callLimit,
  disabled,
  onResume,
}: Readonly<{
  last: MessageView;
  callLimit: boolean;
  disabled: boolean;
  onResume: () => void;
}>) {
  return (
    <NoticeCard
      title="会話を再開できます"
      action={
        <Button variant="primary-sm" disabled={disabled} onClick={onResume}>
          続ける
        </Button>
      }
    >
      {resumeText(last, callLimit)}
    </NoticeCard>
  );
}

export function StoppedCard({
  empty,
  disabled,
  onRegenerate,
}: Readonly<{ empty: boolean; disabled: boolean; onRegenerate: () => void }>) {
  return (
    <NoticeCard
      title="生成を停止しました"
      action={
        <Button variant="primary-sm" disabled={disabled} onClick={onRegenerate}>
          返事を再生成
        </Button>
      }
    >
      {empty ? "" : "ここまでの返事を残しました。"}
      次のメッセージを送るか、返事を再生成できます。
    </NoticeCard>
  );
}

/** Part of the conversation no longer reaches the model. */
export function OmittedCard() {
  return (
    <NoticeCard
      title="古いメッセージの一部を省いて送信しています"
      action={
        <ButtonLink variant="text-sm" to="/bot/new">
          <ArrowText>新しい会話へ</ArrowText>
        </ButtonLink>
      }
    >
      送らなかったメッセージも会話には残ります。
    </NoticeCard>
  );
}
