import type {
  AssistantMessageView,
  MessageView,
  ToolCallView,
  UserMessageView,
} from "@repo/core/application/bot/view";
import { Link } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Markdown } from "@/components/ui/Markdown";
import { ResumePoint } from "@/presentation/bot/resumePoint";
import { renderErrorMessage } from "@/presentation/errorDisplay";
import { formatTime } from "@/presentation/time";
import { AttachedMemoCard } from "./AttachedMemoCard";
import { BotMark } from "./BotMark";
import { operationWords, providerName } from "./labels";
import { readFoundCount, readWrittenDocument } from "./proposal";

type ToolCallFailure = Extract<
  ToolCallView["state"],
  { status: "failed" }
>["error"];

const CAPTION_CLASS =
  "flex items-center gap-sm text-caption font-medium text-muted";

export type MessageListProps = Readonly<{
  messages: readonly MessageView[];
  digest: Readonly<{ coversThroughSeq: number; createdAt: Date }> | null;
  /** The message being edited, which its row says. */
  editing: string | null;
  /** Nothing can be edited or made again right now. */
  locked: boolean;
  onEdit: (message: UserMessageView) => void;
  onRegenerate: (messageId: string) => void;
  /** Drawn in the place of the calls that wait, at the end of the list. */
  approval: ReactNode;
}>;

/** What was said, oldest first, with where the summary reaches. */
export function MessageList({
  messages,
  digest,
  editing,
  locked,
  onEdit,
  onRegenerate,
  approval,
}: MessageListProps) {
  return (
    <ol className="flex flex-col gap-xl">
      {messages.map((message, index) => {
        const previous = messages[index - 1];
        const next = messages[index + 1];
        return (
          <Fragment key={message.messageId}>
            <li data-message={message.messageId}>
              {message.role === "user" ? (
                <UserMessage
                  message={message}
                  editing={editing === message.messageId}
                  locked={locked}
                  onEdit={onEdit}
                />
              ) : (
                <BotMessage
                  message={message}
                  headed={
                    previous?.role !== "assistant" ||
                    previous.provider !== message.provider ||
                    previous.model !== message.model
                  }
                  endsReply={
                    next === undefined
                      ? ResumePoint.of(message).kind === "userTurn"
                      : next.role === "user"
                  }
                  // The stopped end of the conversation offers it itself.
                  regenerable={
                    next !== undefined || message.completion !== "stopped"
                  }
                  locked={locked}
                  onRegenerate={onRegenerate}
                  approval={next === undefined ? approval : null}
                />
              )}
            </li>
            {digest?.coversThroughSeq === message.seq ? (
              <li className="self-center text-control font-medium text-muted">
                ここまでを要約しました　·　{formatTime(digest.createdAt)}
              </li>
            ) : null}
          </Fragment>
        );
      })}
    </ol>
  );
}

function UserMessage({
  message,
  editing,
  locked,
  onEdit,
}: Readonly<{
  message: UserMessageView;
  editing: boolean;
  locked: boolean;
  onEdit: (message: UserMessageView) => void;
}>) {
  const { attachment } = message;
  return (
    <article aria-label="自分のメッセージ" className="flex flex-col gap-xl">
      {attachment === null ? null : (
        <AttachedMemoCard
          title="相談したメモ"
          memoId={attachment.memoId}
          memo={attachment.memo}
        />
      )}
      <div className="flex flex-col items-end gap-sm">
        <p className="max-w-bubble whitespace-pre-wrap rounded-lg rounded-br-tail bg-ink px-lg py-md text-body font-medium text-surface wrap-anywhere">
          {message.text}
        </p>
        <div className={CAPTION_CLASS}>
          <time dateTime={message.createdAt.toISOString()}>
            {formatTime(message.createdAt)}
          </time>
          <span aria-hidden="true">·</span>
          {editing ? (
            "編集中"
          ) : (
            <Button
              variant="text-sm-muted"
              aria-label="このメッセージを編集"
              disabled={locked}
              onClick={() => onEdit(message)}
            >
              編集
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/** Whose words follow: the bot, on a provider's model. */
export function BotHeading({
  provider,
  model,
}: Readonly<{ provider: string; model: string }>) {
  return (
    <p className="flex items-center gap-md text-control font-regular text-muted wrap-anywhere">
      <BotMark />
      <span>
        {providerName(provider)}　/　{model}
      </span>
    </p>
  );
}

/** The bot's words. They are Markdown, as a memo is. */
export function BotBubble({ text }: Readonly<{ text: string }>) {
  return (
    <div className="max-w-full self-start rounded-lg rounded-bl-tail bg-surface px-lg py-md">
      <Markdown body={text} variant="memo" />
    </div>
  );
}

function BotMessage({
  message,
  headed,
  endsReply,
  regenerable,
  locked,
  onRegenerate,
  approval,
}: Readonly<{
  message: AssistantMessageView;
  headed: boolean;
  endsReply: boolean;
  regenerable: boolean;
  locked: boolean;
  onRegenerate: (messageId: string) => void;
  approval: ReactNode;
}>) {
  const { toolCalls } = message;
  const documents = toolCalls.flatMap((call) => {
    const written = readWrittenDocument(call);
    return written === null
      ? []
      : [
          {
            key: call.toolCallId,
            words: operationWords(call.tool),
            ...written,
          },
        ];
  });
  return (
    <article aria-label="bot の返事" className="flex flex-col gap-md">
      {headed ? (
        <BotHeading provider={message.provider} model={message.model} />
      ) : null}
      {message.text === "" ? null : <BotBubble text={message.text} />}
      <DoneCalls calls={toolCalls} />
      {documents.map((document) => (
        <Link
          key={document.key}
          to="/documents/$documentId"
          params={{ documentId: document.id }}
          className="flex items-center gap-md rounded-lg bg-surface p-xl text-ink transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span className="flex min-w-[0] flex-1 flex-col gap-2xs">
            <span className="text-label font-medium wrap-anywhere">
              {document.title}
            </span>
            {document.sourceCount === 0 ? null : (
              <span className="text-control font-medium text-muted">
                元になったメモ {document.sourceCount}件
              </span>
            )}
          </span>
          <Icon name="arrow" size="lg" />
        </Link>
      ))}
      {toolCalls.map((call) => (
        <UnfinishedCall key={call.toolCallId} call={call} />
      ))}
      {approval}
      {message.completion === "stopped" ? (
        <p className="text-control font-medium text-muted">
          ここで生成を停止しました
        </p>
      ) : null}
      {endsReply ? (
        <div className={`${CAPTION_CLASS} justify-between`}>
          <time dateTime={message.createdAt.toISOString()}>
            {formatTime(message.createdAt)}
          </time>
          {regenerable ? (
            <Button
              variant="text-sm-muted"
              aria-label="この返事を再生成"
              disabled={locked}
              onClick={() => onRegenerate(message.messageId)}
            >
              再生成
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function doneText(call: ToolCallView): string {
  const { act } = operationWords(call.tool);
  const found = readFoundCount(call);
  // 「メモを検索」 with its count is 「メモを2件検索」.
  return found === null ? act : act.replace("を", `を${found}件`);
}

/** The operations that went through, in one line. */
function DoneCalls({ calls }: Readonly<{ calls: readonly ToolCallView[] }>) {
  const done = calls.filter(({ state }) => state.status === "completed");
  if (done.length === 0) return null;
  return (
    <p className="flex items-center gap-md text-control font-medium text-muted">
      <span className="flex size-icon-lg shrink-0 items-center justify-center rounded-full bg-done text-ink">
        <Icon name="check" size="sm" />
      </span>
      <span>{done.map(doneText).join("　·　")}</span>
    </p>
  );
}

function endOf({ state }: ToolCallView): string | null {
  switch (state.status) {
    case "requested":
      return "まだ実行していません";
    case "rejected":
      return state.reason === null || state.reason === ""
        ? "拒否"
        : `拒否　·　${state.reason}`;
    case "cancelled":
      return "取消　·　新しいメッセージを受信";
    case "failed":
      return `失敗　·　${failureText(state.error)}`;
    case "awaitingApproval":
    case "completed":
      return null;
  }
}

function failureText({ kind, code, message }: ToolCallFailure): string {
  switch (kind) {
    case "notFound":
      return "対象が見つかりません";
    case "conflict":
      return code === "TARGET_CHANGED_WHILE_AWAITING"
        ? "確認待ちの間に対象が更新されました"
        : renderErrorMessage({ kind, code, message });
    case "business":
      return renderErrorMessage({ kind, code, message });
    // Written for the model, in its terms.
    case "validation":
      return "操作の内容が正しくありません";
  }
}

/** An operation that did not run, and why. */
function UnfinishedCall({ call }: Readonly<{ call: ToolCallView }>) {
  const end = endOf(call);
  if (end === null) return null;
  return (
    <div className="rounded-lg bg-surface p-xl">
      <p className="text-label font-medium text-ink">
        {operationWords(call.tool).noun}
      </p>
      <p className="mt-2xs text-body font-medium text-muted wrap-anywhere">
        {end}
      </p>
    </div>
  );
}
