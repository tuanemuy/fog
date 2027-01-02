import type { AiToolDefinition } from "@repo/core/application/ai/toolDefinition";
import type {
  AssistantMessageView,
  ConversationDigestView,
  MessageView,
  ToolCallStateView,
  ToolCallView,
} from "@repo/core/application/bot/view";
import type { TurnContent } from "./llmProviderClient";

/** The share of a context limit from which a conversation is summarized first. */
const NEAR_LIMIT = 0.8;
/** What a limit falls to, of the estimate that turned out too long. */
const LOWERED_LIMIT = 0.8;

const ASCII_TOKENS = 1 / 3;
const OTHER_TOKENS = 1.2;
/** The wrapping of a message, a call or a result. */
const ELEMENT_TOKENS = 12;

const codePointTokens = (codePoint: number) =>
  codePoint < 0x80 ? ASCII_TOKENS : OTHER_TOKENS;

/** Without a provider's tokenizer; errs on the high side for prose and JSON. */
export function estimateTokens(text: string): number {
  let ascii = 0;
  let others = 0;
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) < 0x80) ascii += 1;
    else others += 1;
  }
  return Math.ceil(ascii * ASCII_TOKENS + others * OTHER_TOKENS);
}

function headOfTokens(text: string, max: number): string {
  let tokens = 0;
  let end = 0;
  for (const char of text) {
    tokens += codePointTokens(char.codePointAt(0) ?? 0);
    if (tokens > max) return text.slice(0, end);
    end += char.length;
  }
  return text;
}

const outputOf = (state: ToolCallStateView) =>
  state.status === "completed" ? state.output.content : null;

function toolCallTokens({ tool, input, state }: ToolCallView): number {
  return (
    2 * ELEMENT_TOKENS +
    estimateTokens(tool) +
    estimateTokens(input) +
    estimateTokens(outputOf(state) ?? JSON.stringify(state))
  );
}

function messageTokens(message: MessageView): number {
  const attached =
    message.role === "user" ? (message.attachment?.memo?.body ?? "") : "";
  const toolCalls = message.role === "assistant" ? message.toolCalls : [];
  return toolCalls.reduce(
    (sum, toolCall) => sum + toolCallTokens(toolCall),
    2 * ELEMENT_TOKENS +
      estimateTokens(message.text) +
      estimateTokens(attached),
  );
}

const digestTokens = (digest: string | null) =>
  digest === null ? 0 : ELEMENT_TOKENS + estimateTokens(digest);

const toolTokens = (tools: readonly AiToolDefinition[]) =>
  tools.length === 0 ? 0 : estimateTokens(JSON.stringify(tools));

export function estimateContext({
  systemPrompt,
  digest,
  messages,
  tools,
}: Omit<TurnContent, "omitsOlderMessages">): number {
  return (
    estimateTokens(systemPrompt) +
    toolTokens(tools) +
    digestTokens(digest) +
    messages.reduce((sum, message) => sum + messageTokens(message), 0)
  );
}

export const isNearLimit = (estimate: number, limit: number) =>
  estimate >= limit * NEAR_LIMIT;

/** The limit to go by after a context of this estimate was refused as too long. */
export const loweredLimit = (limit: number, refusedEstimate: number) =>
  Math.floor(Math.min(limit, refusedEstimate) * LOWERED_LIMIT);

/** The messages a digest does not hold. */
export const messagesAfterDigest = (
  digest: ConversationDigestView | null,
  messages: readonly MessageView[],
) => messages.filter(({ seq }) => seq > (digest?.coversThroughSeq ?? 0));

/**
 * What a digest made now would be made from and how far it would reach;
 * `null` when it would reach no further than the one there is. An open tool
 * call may not be covered, and a request still unanswered has to reach the
 * model in its own words.
 */
export function compactionMaterial(
  digest: ConversationDigestView | null,
  messages: readonly MessageView[],
): Readonly<{
  digest: string | null;
  messages: readonly MessageView[];
  coversThroughSeq: number;
}> | null {
  const last = messages.at(-1);
  if (last === undefined) return null;
  const isOpen =
    last.role === "user" ||
    last.toolCalls.some(
      ({ state }) =>
        state.status === "requested" || state.status === "awaitingApproval",
    );
  const covered = messagesAfterDigest(
    digest,
    isOpen ? messages.slice(0, -1) : messages,
  );
  const end = covered.at(-1);
  return end === undefined
    ? null
    : {
        digest: digest?.text ?? null,
        messages: covered,
        coversThroughSeq: end.seq,
      };
}

export type PlannedContext = Pick<
  TurnContent,
  "digest" | "messages" | "omitsOlderMessages"
> &
  Readonly<{ estimate: number }>;

/**
 * What of a conversation goes to the model within its limit. Left out from
 * the old end: the messages after the digest first, then the digest. The
 * last message always goes, its tool outputs cut when it alone is too long.
 */
export function planContext(
  {
    systemPrompt,
    digest,
    messages,
    tools,
  }: Omit<TurnContent, "omitsOlderMessages">,
  limit: number,
): PlannedContext {
  const fixed = estimateTokens(systemPrompt) + toolTokens(tools);
  const sizes = messages.map(messageTokens);
  let total =
    fixed + digestTokens(digest) + sizes.reduce((sum, size) => sum + size, 0);
  let omitted = 0;
  while (total > limit && omitted < messages.length - 1) {
    total -= sizes[omitted] ?? 0;
    omitted += 1;
  }
  const kept = messages.slice(omitted);
  const last = kept.at(-1);
  const dropsDigest = total > limit && digest !== null && last !== undefined;
  if (dropsDigest) total -= digestTokens(digest);
  const planned = {
    digest: dropsDigest ? null : digest,
    omitsOlderMessages: omitted > 0 || dropsDigest,
  };
  if (total <= limit || last?.role !== "assistant") {
    return { ...planned, messages: kept, estimate: total };
  }
  const cut = cutOutputs(last, limit - (total - messageTokens(last)));
  return {
    ...planned,
    messages: [cut],
    estimate: total - messageTokens(last) + messageTokens(cut),
  };
}

/** Cuts the longest outputs down to one length, so that the message fits `room`. */
function cutOutputs(
  message: AssistantMessageView,
  room: number,
): AssistantMessageView {
  const outputs = message.toolCalls.map(({ state }) =>
    estimateTokens(outputOf(state) ?? ""),
  );
  const total = outputs.reduce((sum, size) => sum + size, 0);
  let toFree = messageTokens(message) - room;
  let cap = 0;
  if (toFree < total) {
    const descending = [...outputs].sort((a, b) => b - a);
    for (const [index, size] of descending.entries()) {
      const next = descending[index + 1] ?? 0;
      const count = index + 1;
      cap = size - toFree / count;
      if (cap >= next) break;
      toFree -= (size - next) * count;
    }
  }
  return {
    ...message,
    toolCalls: message.toolCalls.map((toolCall, index) =>
      toolCall.state.status !== "completed" || (outputs[index] ?? 0) <= cap
        ? toolCall
        : {
            ...toolCall,
            state: {
              ...toolCall.state,
              output: {
                content: headOfTokens(
                  toolCall.state.output.content,
                  Math.floor(cap),
                ),
                truncated: true,
              },
            },
          },
    ),
  };
}
