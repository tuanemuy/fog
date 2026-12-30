import type {
  AssistantMessageView,
  MessageView,
  ToolCallView,
  UserMessageView,
} from "@repo/core/application/bot/view";
import { isRecord } from "@/presentation/serverFnResult";
import type { TurnContent } from "../llmProviderClient";

export type TurnToolCall = Readonly<{
  callId: string;
  tool: string;
  /** The recorded JSON. */
  input: string;
}>;

export type TurnToolResult = Readonly<{
  callId: string;
  tool: string;
  content: string;
  isError: boolean;
}>;

/** The conversation as every provider takes it: alternating turns, a user's first and last. */
export type Turn =
  | Readonly<{
      role: "user";
      toolResults: readonly TurnToolResult[];
      texts: readonly string[];
    }>
  | Readonly<{
      role: "assistant";
      text: string;
      toolCalls: readonly TurnToolCall[];
    }>;

type UserTurn = Extract<Turn, { role: "user" }>;

const OMITTED_MARK =
  "（ここより前の会話の一部は、長さの上限のため省いています。）";
const TRUNCATED_MARK = "（出力が長いため、ここで切り詰めています。）";
/** An empty text is refused by the providers, and a stopped reply may hold none. */
const EMPTY_REPLY_MARK = "（本文が届く前に、利用者が返事を止めました。）";
/** A model answers a user's turn only, and a summary's material may end on the bot's. */
const CLOSING_REQUEST =
  "ここまでの会話について、システムの指示どおりの文章だけを書いてください。";

export function toTurns({
  digest,
  messages,
  omitsOlderMessages,
  tools,
}: Omit<TurnContent, "systemPrompt">): readonly Turn[] {
  const turns: Turn[] = [];
  const opening = [
    ...(digest === null ? [] : [`これまでの会話の要約:\n${digest}`]),
    ...(omitsOlderMessages ? [OMITTED_MARK] : []),
  ];
  if (opening.length > 0) pushUserTurn(turns, { texts: opening });
  for (const message of messages) {
    if (tools.length > 0) pushMessage(turns, message);
    else pushMessageAsText(turns, message);
  }
  if (turns.at(-1)?.role !== "user") {
    pushUserTurn(turns, { texts: [CLOSING_REQUEST] });
  }
  return turns;
}

function pushUserTurn(
  turns: Turn[],
  added: Partial<Pick<UserTurn, "texts" | "toolResults">>,
): void {
  const last = turns.at(-1);
  const base = last?.role === "user" ? last : null;
  if (base !== null) turns.pop();
  turns.push({
    role: "user",
    toolResults: [...(base?.toolResults ?? []), ...(added.toolResults ?? [])],
    texts: [...(base?.texts ?? []), ...(added.texts ?? [])],
  });
}

function pushMessage(turns: Turn[], message: MessageView): void {
  if (message.role === "user") {
    pushUserTurn(turns, { texts: [userText(message)] });
    return;
  }
  turns.push({
    role: "assistant",
    text: assistantText(message),
    toolCalls: message.toolCalls.map(({ toolCallId, tool, input }) => ({
      callId: toolCallId,
      tool,
      input,
    })),
  });
  if (message.toolCalls.length > 0) {
    pushUserTurn(turns, { toolResults: message.toolCalls.map(toToolResult) });
  }
}

function pushMessageAsText(turns: Turn[], message: MessageView): void {
  if (message.role === "user") {
    pushMessage(turns, message);
    return;
  }
  const text = [
    ...[assistantText(message)].filter((body) => body.length > 0),
    ...message.toolCalls.map(
      (toolCall) =>
        `［操作］${toolCall.tool} ${toolCall.input}\n［結果］${toToolResult(toolCall).content}`,
    ),
  ].join("\n\n");
  const last = turns.at(-1);
  if (last?.role === "assistant") {
    turns.pop();
    turns.push({ ...last, text: `${last.text}\n\n${text}` });
  } else {
    turns.push({ role: "assistant", text, toolCalls: [] });
  }
}

function userText({ text, attachment }: UserMessageView): string {
  if (attachment === null) return text;
  const { memoId, memo } = attachment;
  return memo === null
    ? `${text}\n\n［添付したメモ］削除されたメモ（ID: ${memoId}）`
    : `${text}\n\n［添付したメモ］ID: ${memoId}、投稿日時: ${memo.postedAt.toISOString()}\n${memo.body}`;
}

function assistantText({ text, toolCalls }: AssistantMessageView): string {
  return text.trim().length === 0 && toolCalls.length === 0
    ? EMPTY_REPLY_MARK
    : text;
}

function toToolResult({
  toolCallId,
  tool,
  state,
}: ToolCallView): TurnToolResult {
  const result = (content: string, isError: boolean): TurnToolResult => ({
    callId: toolCallId,
    tool,
    content,
    isError,
  });
  switch (state.status) {
    case "completed":
      return result(
        state.output.truncated
          ? `${state.output.content}\n${TRUNCATED_MARK}`
          : state.output.content,
        false,
      );
    case "failed":
      return result(JSON.stringify({ error: state.error }), true);
    case "rejected":
      return result(
        state.reason === null
          ? "利用者がこの操作を拒否しました。実行していません。"
          : `利用者がこの操作を拒否しました。実行していません。理由: ${state.reason}`,
        true,
      );
    case "cancelled":
      return result(
        "この操作は、利用者が次のメッセージを送ったため取り消しました。実行していません。",
        true,
      );
    // Neither is ever sent by the loop; a call without a result is refused.
    case "requested":
    case "awaitingApproval":
      return result("この操作はまだ実行していません。", true);
  }
}

/** The providers take an object only; a call that sent anything else failed its schema. */
export function toolCallArguments(input: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(input);
  return isRecord(parsed) ? parsed : {};
}
