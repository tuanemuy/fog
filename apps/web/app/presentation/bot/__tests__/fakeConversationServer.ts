import type {
  AssistantMessageView,
  ConversationHeaderView,
  ConversationPageView,
  MessageView,
  ToolCallStateView,
  ToolCallView,
} from "@repo/core/application/bot/view";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import type { ApprovalMode } from "@repo/core/domain/bot/valueObject";
import {
  AppServerError,
  type SerializedError,
} from "@/presentation/errorResponse";
import type {
  ConversationServer,
  ObservedConversation,
} from "../conversationServer";
import { botMessage, completedWith, userMessage } from "./messages";

type Method = keyof ConversationServer;

const AT = new Date("2026-06-18T01:24:00.000Z");
const READS = ["search", "get", "list_topics", "recent_memos"];

const refusal = (kind: "business" | "notFound" | "conflict", code: string) =>
  new AppServerError({ kind, code, message: code } as SerializedError);

/**
 * One conversation as the server keeps it, down to what a screen can tell:
 * versions, approvals, and answers that get lost. The rules themselves are
 * tested where they live, in the core.
 */
export class FakeConversationServer implements ConversationServer {
  title: string | null = "名前のある会話";
  digest: ConversationPageView["digest"] = null;
  messages: MessageView[];
  mode: ApprovalMode = "neverAsk";
  alwaysAllowed: string[] = [];
  version = 1;
  deleted = false;
  pageSize = 100;
  readonly calls: Readonly<{ method: Method; input: unknown }>[] = [];
  readonly outputs = new Map<string, string>();
  readonly #failures: {
    method: Method;
    error: unknown;
    recorded: boolean;
  }[] = [];
  readonly #gates = new Map<Method, Promise<void>>();

  constructor(messages: readonly MessageView[]) {
    this.messages = [...messages];
  }

  /** `recorded`: the write went through and only its answer was lost. */
  fail(
    method: Method,
    { error, recorded = false }: { error: unknown; recorded?: boolean },
  ): void {
    this.#failures.push({ method, error, recorded });
  }

  /** Holds the answers of a method back until the returned function is called. */
  hold(method: Method): () => void {
    let resolve = () => {};
    this.#gates.set(
      method,
      new Promise<void>((release) => {
        resolve = release;
      }),
    );
    return () => {
      this.#gates.delete(method);
      resolve();
    };
  }

  count(method: Method): number {
    return this.calls.filter((call) => call.method === method).length;
  }

  inputsOf(method: Method): readonly unknown[] {
    return this.calls
      .filter((call) => call.method === method)
      .map(({ input }) => input);
  }

  get writes(): readonly Method[] {
    return this.calls
      .map(({ method }) => method)
      .filter((method) => method !== "getConversation");
  }

  page(beforeSeq = Number.POSITIVE_INFINITY): ConversationPageView {
    const before = this.messages.filter(({ seq }) => seq < beforeSeq);
    return {
      conversation: this.#header(),
      digest: this.digest,
      messages: before.slice(-this.pageSize),
      hasOlder: before.length > this.pageSize,
    };
  }

  /** A change made on another screen. */
  changeElsewhere(change: () => void): void {
    change();
    this.version += 1;
  }

  getConversation: ConversationServer["getConversation"] = (input) =>
    this.#answer("getConversation", input, () => this.page(input.beforeSeq));

  appendUserMessage: ConversationServer["appendUserMessage"] = (input) =>
    this.#write("appendUserMessage", input, () => {
      const last = this.messages.at(-1);
      if (last?.role === "user") {
        throw refusal("business", BotErrorCode.UnexpectedUserMessage);
      }
      const cancelled = last === undefined ? [] : openCallsOf(last);
      for (const { toolCallId } of cancelled) {
        this.#settle(toolCallId, { status: "cancelled", settledAt: AT });
      }
      const message = userMessage(this.messages.length + 1, input.text);
      this.messages.push(message);
      return {
        message,
        cancelledToolCallIds: cancelled.map(({ toolCallId }) => toolCallId),
      };
    });

  appendAssistantMessage: ConversationServer["appendAssistantMessage"] = (
    input,
  ) =>
    this.#write("appendAssistantMessage", input, () => {
      if (input.toolCalls.length > 16) {
        throw refusal("business", BotErrorCode.TooManyToolCalls);
      }
      const message = botMessage(
        this.messages.length + 1,
        input.text,
        input.toolCalls.map((toolCall) => ({
          ...toolCall,
          state: { status: "requested" },
        })),
        {
          provider: input.provider,
          model: input.model,
          completion: input.completion,
        },
      );
      this.messages.push(message);
      return { message };
    });

  executeToolCall: ConversationServer["executeToolCall"] = (input) =>
    this.#write("executeToolCall", input, () => {
      const toolCall = this.#findCall(input.toolCallId);
      return this.#settled(
        input.toolCallId,
        this.#needsApproval(toolCall.tool)
          ? { status: "awaitingApproval", referencedItems: [] }
          : this.#run(toolCall),
      );
    });

  approveToolCall: ConversationServer["approveToolCall"] = (input) =>
    this.#write("approveToolCall", input, () => {
      const toolCall = this.#findCall(input.toolCallId);
      if (input.alwaysAllow) this.alwaysAllowed.push(toolCall.tool);
      return this.#settled(input.toolCallId, this.#run(toolCall));
    });

  rejectToolCall: ConversationServer["rejectToolCall"] = (input) =>
    this.#write("rejectToolCall", input, () =>
      this.#settled(input.toolCallId, {
        status: "rejected",
        reason: input.reason,
        settledAt: AT,
      }),
    );

  editUserMessage: ConversationServer["editUserMessage"] = (input) =>
    this.#write("editUserMessage", input, () => {
      const digestDiscarded = this.#rewindTo(input.messageId);
      const message = userMessage(this.messages.length + 1, input.text);
      this.messages.push(message);
      return { message, digestDiscarded };
    });

  rewindConversation: ConversationServer["rewindConversation"] = (input) =>
    this.#write("rewindConversation", input, () => ({
      digestDiscarded: this.#rewindTo(input.fromMessageId),
    }));

  compactConversation: ConversationServer["compactConversation"] = (input) =>
    this.#write("compactConversation", input, () => {
      if ([...input.text].length > 100_000) {
        throw refusal("business", BotErrorCode.DigestTooLong);
      }
      if (input.text.trim() === "") {
        throw refusal("business", BotErrorCode.EmptyDigest);
      }
      this.digest = {
        text: input.text,
        coversThroughSeq: input.coversThroughSeq,
        provider: input.provider,
        model: input.model,
        createdAt: AT,
      };
      return { digest: this.digest };
    });

  renameConversation: ConversationServer["renameConversation"] = (input) =>
    this.#write("renameConversation", input, () => {
      this.title = input.title.trim();
      return {};
    });

  applyGeneratedTitle: ConversationServer["applyGeneratedTitle"] = (input) =>
    this.#write("applyGeneratedTitle", input, () => {
      if (this.title !== null) return { result: "skipped" as const };
      this.title = input.title;
      return { result: "applied" as const };
    });

  #header(): ConversationHeaderView {
    return {
      conversationId: "c1",
      title: this.title,
      firstUserMessageHead: this.messages[0]?.text.slice(0, 100) ?? "",
      alwaysAllowedTools: [...this.alwaysAllowed],
      messageCount: this.messages.length,
      updatedAt: AT,
      createdAt: AT,
      version: this.version,
    };
  }

  async #answer<T>(method: Method, input: unknown, act: () => T): Promise<T> {
    this.calls.push({ method, input });
    await this.#gates.get(method);
    const index = this.#failures.findIndex(
      (failure) => failure.method === method,
    );
    const [failure] = index === -1 ? [] : this.#failures.splice(index, 1);
    if (failure !== undefined && !failure.recorded) throw failure.error;
    if (this.deleted) {
      throw refusal("notFound", BotErrorCode.ConversationNotFound);
    }
    const result = act();
    if (failure !== undefined) throw failure.error;
    return result;
  }

  #write<T extends object>(
    method: Method,
    input: ObservedConversation,
    act: () => T,
  ): Promise<T & { conversation: ConversationHeaderView }> {
    return this.#answer(method, input, () => {
      if (input.expectedVersion !== this.version) {
        throw refusal("conflict", "OPTIMISTIC_LOCK_FAILURE");
      }
      const result = act();
      this.version += 1;
      return { ...result, conversation: this.#header() };
    });
  }

  #needsApproval(tool: string): boolean {
    if (READS.includes(tool) || this.alwaysAllowed.includes(tool)) return false;
    return (
      this.mode === "askEveryWrite" ||
      (this.mode === "askDeletesOnly" && tool === "delete")
    );
  }

  #run({ tool }: ToolCallView): ToolCallStateView {
    return completedWith(this.outputs.get(tool) ?? `${tool} の結果`);
  }

  #findCall(toolCallId: string): ToolCallView {
    const found = this.messages
      .flatMap((message) =>
        message.role === "assistant" ? message.toolCalls : [],
      )
      .find((toolCall) => toolCall.toolCallId === toolCallId);
    if (found === undefined) {
      throw refusal("notFound", BotErrorCode.ToolCallNotFound);
    }
    return found;
  }

  #settled(toolCallId: string, state: ToolCallStateView) {
    this.#settle(toolCallId, state);
    return { toolCall: this.#findCall(toolCallId), replayed: false };
  }

  #settle(toolCallId: string, state: ToolCallStateView): void {
    this.messages = this.messages.map((message) =>
      message.role === "assistant"
        ? withState(message, toolCallId, state)
        : message,
    );
  }

  #rewindTo(messageId: string): boolean {
    const index = this.messages.findIndex(
      (message) => message.messageId === messageId,
    );
    this.messages = this.messages.slice(0, index);
    const discarded =
      this.digest !== null && this.digest.coversThroughSeq > index;
    if (discarded) this.digest = null;
    return discarded;
  }
}

const openCallsOf = (message: MessageView): readonly ToolCallView[] =>
  message.role === "assistant"
    ? message.toolCalls.filter(
        ({ state }) =>
          state.status === "requested" || state.status === "awaitingApproval",
      )
    : [];

const withState = (
  message: AssistantMessageView,
  toolCallId: string,
  state: ToolCallStateView,
): AssistantMessageView => ({
  ...message,
  toolCalls: message.toolCalls.map((toolCall) =>
    toolCall.toolCallId === toolCallId ? { ...toolCall, state } : toolCall,
  ),
});

export const lostAnswer = () => new TypeError("Failed to fetch");
export const systemFailure = () =>
  new AppServerError({
    kind: "system",
    code: null,
    message: "Internal Server Error",
  } as SerializedError);
