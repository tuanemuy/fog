import type { AiToolDefinition } from "@repo/core/application/ai/toolDefinition";
import type {
  AssistantMessageView,
  ConversationDigestView,
  ConversationHeaderView,
  ConversationPageView,
  MessageView,
  ToolCallResultView,
  ToolCallView,
} from "@repo/core/application/bot/view";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import {
  ConversationTitle,
  type Provider,
} from "@repo/core/domain/bot/valueObject";
import {
  AppServerError,
  extractSerializedError,
} from "@/presentation/errorResponse";
import type { ApiKey } from "./apiKey";
import {
  compactionMaterial,
  estimateContext,
  isNearLimit,
  loweredLimit,
  messagesAfterDigest,
  planContext,
} from "./contextWindow";
import {
  holdsCompletedWrite,
  lastBotMessage,
  lastUserIndex,
} from "./conversationMessages";
import type {
  ConversationServer,
  ObservedConversation,
} from "./conversationServer";
import { DIGEST_INSTRUCTION, TITLE_INSTRUCTION } from "./instructions";
import type { ProviderError, TurnContent } from "./llmProviderClient";
import { recordedChoice } from "./modelChoice";
import { contextLimitOf } from "./modelFamilies";
import type { ModelChoice } from "./modelPreferenceStore";
import type { LlmProviderClients } from "./providers";
import { AgentLoopPolicy, ResumePoint } from "./resumePoint";

export type SessionActivity =
  | Readonly<{ kind: "idle" }>
  /** A write or a read that comes before anything the bot does. */
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "generating"; text: string; choice: ModelChoice }>
  | Readonly<{
      kind: "runningTools";
      tool: string;
      position: number;
      total: number;
    }>
  | Readonly<{ kind: "compacting" }>;

/** Why the bot stopped short of the user's turn or of an approval. */
export type SessionHalt =
  | Readonly<{
      kind: "providerError";
      provider: Provider;
      error: ProviderError;
      during: "reply" | "compaction";
    }>
  | Readonly<{ kind: "callLimit" }>
  | Readonly<{ kind: "requestFailed"; error: unknown }>;

export type SessionState = Readonly<{
  conversation: ConversationHeaderView;
  digest: ConversationDigestView | null;
  messages: readonly MessageView[];
  hasOlder: boolean;
  activity: SessionActivity;
  halt: SessionHalt | null;
  /** The last request to the model went without a part of the conversation. */
  omitsOlder: boolean;
  /** What is shown may be out of date, and reading it again failed. */
  reloadFailed: boolean;
  /** The conversation is gone. */
  missing: boolean;
}>;

export type SessionSettings = Readonly<{
  botEnabled: boolean;
  systemPrompt: string;
  model: ModelChoice | null;
}>;

export type SessionEnvironment = Readonly<{
  server: ConversationServer;
  clients: LlmProviderClients;
  readKey: (provider: Provider) => Promise<ApiKey | null>;
  tools: readonly AiToolDefinition[];
  /** Read at every step, so that a change on the same screen counts at once. */
  settings: () => SessionSettings;
  /** The server refused the bot; the settings shown are out of date. */
  onBotRefused: () => void;
}>;

/** A bot's reply: its first message, and whether it wrote to fog. */
export type FoundReply = Readonly<{
  firstMessageId: string;
  firstSeq: number;
  leavesWrites: boolean;
}>;

type Turn =
  | Readonly<{ kind: "aborted"; text: string }>
  | Readonly<{ kind: "failed"; error: ProviderError }>
  | Readonly<{
      kind: "finished";
      reason: "endTurn" | "toolUse" | "maxTokens";
      text: string;
      toolCalls: readonly Readonly<{ tool: string; input: unknown }>[];
    }>;

/** One thing the user started, until the bot stops. */
type Operation = {
  readonly screen: AbortSignal;
  readonly stop: AbortSignal;
  readonly signal: AbortSignal;
  /** The operation "always allow" was chosen for in this run. */
  alwaysAllowed: string | null;
  finishedReply: boolean;
};

const UNRECORDABLE_REPLY: readonly (string | null)[] = [
  BotErrorCode.TooManyToolCalls,
  BotErrorCode.AssistantMessageTooLong,
  BotErrorCode.ToolCallInputTooLarge,
];

const INVALID_RESPONSE: ProviderError = { kind: "invalidResponse" };
const CONTEXT_TOO_LONG: ProviderError = { kind: "contextTooLong" };

const codeOf = (error: unknown) => extractSerializedError(error)?.code ?? null;

const modelKeyOf = ({ provider, model }: ModelChoice) => `${provider}/${model}`;

/**
 * One conversation on one open screen: the loop of model calls and tool
 * calls, and every write to the conversation (`spec/domains/bot.md`
 * 「ブラウザ側のエージェントループ」). The server holds no loop, so leaving the
 * screen ends it. What the server throws ends the run and reads the
 * conversation again; what a provider answers is a value.
 */
export class ConversationSession {
  #state: SessionState;
  readonly #environment: SessionEnvironment;
  readonly #listeners = new Set<() => void>();
  /**
   * Aborted on leaving. The bot does nothing more then; what was sent before is
   * still taken in, for a screen that is entered again.
   */
  #screen = new AbortController();
  #stop = new AbortController();
  /** Writes one at a time, each with the version the last one answered. */
  #writes: Promise<unknown> = Promise.resolve();
  #retryReload: (() => void) | null = null;
  /** What the route loaded last, and whether it is still to be taken. */
  #reload: Readonly<{ page: ConversationPageView; waits: boolean }>;
  #modelCalls = 0;
  readonly #limits = new Map<string, number>();
  /** By model, the estimate of the material its summary failed on as too long. */
  readonly #failedCompactions = new Map<string, number>();

  constructor(page: ConversationPageView, environment: SessionEnvironment) {
    this.#environment = environment;
    this.#reload = { page, waits: false };
    this.#state = {
      ...contentOf(page),
      activity: { kind: "idle" },
      halt: null,
      omitsOlder: false,
      reloadFailed: false,
      missing: false,
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getState = (): SessionState => this.#state;

  /** Pairs with the function it answers, called when the screen is left. */
  enter(): () => void {
    if (this.#screen.signal.aborted) this.#screen = new AbortController();
    const screen = this.#screen;
    return () => screen.abort();
  }

  stop(): void {
    this.#stop.abort();
  }

  /**
   * Resolves with whether the message is in the conversation, once that is
   * known: after a failed write, only the conversation read again tells.
   */
  async send(text: string): Promise<boolean> {
    if (this.#state.messages.at(-1)?.role === "user") return false;
    return this.#recordUserMessage(text, async (operation) => {
      const endedReply = await this.#openFirstReply();
      await this.#write(
        null,
        (observed) =>
          this.#environment.server.appendUserMessage({ ...observed, text }),
        ({ message, cancelledToolCallIds }) => ({
          messages: [
            ...cancelToolCalls(
              this.#state.messages,
              cancelledToolCallIds,
              message.createdAt,
            ),
            message,
          ],
        }),
      );
      if (endedReply !== null)
        this.#generateTitle(operation.screen, endedReply);
    });
  }

  async edit(messageId: string, text: string): Promise<boolean> {
    return this.#recordUserMessage(text, async () => {
      await this.#write(
        null,
        (observed) =>
          this.#environment.server.editUserMessage({
            ...observed,
            messageId,
            text,
          }),
        ({ message, digestDiscarded }) => ({
          messages: [...this.#messagesBefore(message.seq), message],
          ...(digestDiscarded && { digest: null }),
        }),
      );
    });
  }

  /**
   * Whether writes would be left behind by editing a message, which takes it
   * and all that follows; `null` when that could not be read.
   */
  async leavesWritesAfter(messageId: string): Promise<boolean | null> {
    const from = await this.#readFrom((messages) =>
      messages.findIndex((message) => message.messageId === messageId),
    );
    return from && holdsCompletedWrite(from);
  }

  /** The reply a bot message belongs to; `null` when it was not read. */
  async findReply(messageId: string): Promise<FoundReply | null> {
    const from = await this.#readFrom((messages) => {
      const end = messages.findIndex(
        (message) => message.messageId === messageId,
      );
      const user = lastUserIndex(messages.slice(0, Math.max(end, 0)));
      return user === -1 ? -1 : user + 1;
    });
    const first = from?.[0];
    if (!from || first?.role !== "assistant") return null;
    return {
      firstMessageId: first.messageId,
      firstSeq: first.seq,
      leavesWrites: holdsCompletedWrite(from),
    };
  }

  /**
   * The messages from where `startIn` finds it on, read back to there; none
   * when it is nowhere, and `null` when that could not be read or was stopped.
   * A reload waits on: what is found is what the user is asked about.
   */
  async #readFrom(
    startIn: (messages: readonly MessageView[]) => number,
  ): Promise<readonly MessageView[] | null> {
    const operation = this.#begin();
    if (operation === null) return null;
    const start = () => startIn(this.#state.messages);
    const { signal } = operation;
    const read = await this.#guard(operation, () =>
      this.#loadBackUntil(() => signal.aborted || start() !== -1),
    );
    this.#update({ activity: { kind: "idle" } });
    const known = read && !signal.aborted;
    if (known && start() !== -1) return this.#state.messages.slice(start());
    this.#settleReload();
    return known ? [] : null;
  }

  async regenerate({ firstMessageId, firstSeq }: FoundReply): Promise<void> {
    const operation = this.#begin();
    if (operation === null) return;
    this.#modelCalls = 0;
    await this.#run(operation, async () => {
      await this.#write(
        null,
        (observed) =>
          this.#environment.server.rewindConversation({
            ...observed,
            fromMessageId: firstMessageId,
          }),
        ({ digestDiscarded }) => ({
          messages: this.#messagesBefore(firstSeq),
          ...(digestDiscarded && { digest: null }),
        }),
      );
      await this.#loop(operation);
    });
  }

  /** The user's go-ahead for a conversation that stopped on the bot's turn. */
  async resume(): Promise<void> {
    const operation = this.#begin();
    if (operation === null) return;
    this.#modelCalls = 0;
    await this.#run(operation, () => this.#loop(operation));
  }

  async approve(toolCallId: string, alwaysAllow: boolean): Promise<void> {
    const operation = this.#begin();
    if (operation === null) return;
    await this.#run(operation, async () => {
      const approved = await this.#settle(null, toolCallId, (observed) =>
        this.#environment.server.approveToolCall({
          ...observed,
          toolCallId,
          alwaysAllow,
        }),
      );
      if (alwaysAllow) operation.alwaysAllowed = approved.tool;
      await this.#loop(operation);
    });
  }

  async reject(toolCallId: string, reason: string | null): Promise<void> {
    const operation = this.#begin();
    if (operation === null) return;
    await this.#run(operation, async () => {
      await this.#settle(null, toolCallId, (observed) =>
        this.#environment.server.rejectToolCall({
          ...observed,
          toolCallId,
          reason,
        }),
      );
      await this.#loop(operation);
    });
  }

  canCompact(): boolean {
    const { digest, messages } = this.#state;
    return compactionMaterial(digest, messages) !== null;
  }

  async compact(): Promise<void> {
    const operation = this.#begin();
    if (operation === null) return;
    await this.#run(operation, async () => {
      await this.#loadContext();
      const choice = this.#model();
      const { digest, messages } = this.#state;
      const material = compactionMaterial(digest, messages);
      if (choice === null || material === null) return;
      const outcome = await this.#summarize(operation, choice, material);
      if (outcome === "tooLong") {
        this.#haltOn(choice, CONTEXT_TOO_LONG, "compaction");
      }
    });
  }

  /** Rejects when the name was not changed. Goes on beside whatever the bot does. */
  async rename(title: string): Promise<void> {
    await this.#nameConversation(null, title, (observed) =>
      this.#environment.server.renameConversation({ ...observed, title }),
    );
  }

  async loadOlder(): Promise<void> {
    const before = this.#state.messages[0]?.seq;
    if (!this.#state.hasOlder || before === undefined) return;
    const page = await this.#environment.server.getConversation({
      conversationId: this.#state.conversation.conversationId,
      beforeSeq: before,
    });
    if (this.#state.messages[0]?.seq !== before) return;
    this.#update({
      messages: [...page.messages, ...this.#state.messages],
      hasOlder: page.hasOlder,
    });
  }

  retryReload(): void {
    this.#retryReload?.();
  }

  /**
   * The route has loaded the conversation again. While something runs, that
   * waits for its end: the loop finds at its next write what another screen
   * changed.
   */
  takeReload(page: ConversationPageView): void {
    if (page !== this.#reload.page) this.#reload = { page, waits: true };
    if (this.#state.activity.kind === "idle") this.#settleReload();
  }

  #settleReload(): void {
    const { page, waits } = this.#reload;
    if (!waits) return;
    this.#reload = { page, waits: false };
    const { conversation, messages, reloadFailed } = this.#state;
    if (reloadFailed) {
      this.retryReload();
    } else if (page.conversation.version > conversation.version) {
      this.#update({ ...contentOf(page), halt: null });
    } else if (page.conversation.version === conversation.version) {
      // The memo of a message changes without the conversation.
      const loaded = new Map(page.messages.map((one) => [one.messageId, one]));
      this.#update({
        messages: messages.map((one) => loaded.get(one.messageId) ?? one),
      });
    }
  }

  #update(change: Partial<SessionState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** The chosen model, while the bot may be called at all. */
  #model(): ModelChoice | null {
    const { botEnabled, model } = this.#environment.settings();
    return botEnabled ? model : null;
  }

  /** `null` while something runs, and while there is no model to call. */
  #begin(): Operation | null {
    const { activity, reloadFailed, missing } = this.#state;
    if (
      activity.kind !== "idle" ||
      reloadFailed ||
      missing ||
      this.#model() === null
    ) {
      return null;
    }
    this.#stop = new AbortController();
    this.#update({ activity: { kind: "loading" } });
    const screen = this.#screen.signal;
    const stop = this.#stop.signal;
    return {
      screen,
      stop,
      signal: AbortSignal.any([screen, stop]),
      alwaysAllowed: null,
      finishedReply: false,
    };
  }

  /**
   * Whether the step went through. Its failure is shown and the conversation
   * read again, unless it only stopped because the screen was left.
   */
  async #guard(
    { screen }: Operation,
    step: () => Promise<unknown>,
  ): Promise<boolean> {
    try {
      await step();
      return true;
    } catch (error) {
      if (!screen.aborted || error !== screen.reason) {
        await this.#recover(error);
      }
      return false;
    }
  }

  async #run(operation: Operation, step: () => Promise<void>): Promise<void> {
    this.#update({ halt: null });
    const completed = await this.#guard(operation, step);
    if (completed && operation.finishedReply)
      await this.#titleFirstReply(operation);
    this.#update({ activity: { kind: "idle" } });
    this.#settleReload();
  }

  async #recordUserMessage(
    text: string,
    write: (operation: Operation) => Promise<void>,
  ): Promise<boolean> {
    const operation = this.#begin();
    if (operation === null) return false;
    this.#update({ halt: null });
    const recorded = await this.#guard(operation, () => write(operation));
    if (!recorded) {
      this.#update({ activity: { kind: "idle" } });
      const last = this.#state.messages.at(-1);
      this.#settleReload();
      return (
        !this.#state.missing && last?.role === "user" && last.text === text
      );
    }
    this.#modelCalls = 0;
    void this.#run(operation, () => this.#loop(operation));
    return true;
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const queued = this.#writes.then(task);
    this.#writes = queued.catch(() => undefined);
    return queued;
  }

  /**
   * The answer is taken in before the next write starts. What the bot writes
   * goes out only while its `screen` is open; what the user asked for, with
   * `null`, goes out in any case.
   */
  #write<T extends Readonly<{ conversation: ConversationHeaderView }>>(
    screen: AbortSignal | null,
    send: (observed: ObservedConversation) => Promise<T>,
    changesOf: (result: T) => Partial<SessionState>,
  ): Promise<T> {
    return this.#enqueue(async () => {
      screen?.throwIfAborted();
      const { conversationId, version } = this.#state.conversation;
      const result = await send({ conversationId, expectedVersion: version });
      this.#update({
        conversation: result.conversation,
        ...changesOf(result),
      });
      return result;
    });
  }

  /**
   * A write that failed may still have been recorded, so the conversation
   * is read again before anything else, as often as the user asks for it.
   */
  async #recover(error: unknown): Promise<void> {
    const code = codeOf(error);
    if (code === BotErrorCode.ConversationNotFound) {
      this.#update({ missing: true });
      return;
    }
    if (code === BotErrorCode.BotNotEnabled) this.#environment.onBotRefused();
    this.#update({
      activity: { kind: "loading" },
      halt: { kind: "requestFailed", error },
    });
    for (;;) {
      try {
        const page = await this.#enqueue(() => this.#readLatest());
        this.#update({ ...contentOf(page), reloadFailed: false });
        return;
      } catch (reloadError) {
        if (codeOf(reloadError) === BotErrorCode.ConversationNotFound) {
          this.#update({ missing: true, reloadFailed: false });
          return;
        }
        const retried = new Promise<void>((resolve) => {
          this.#retryReload = resolve;
        });
        this.#update({ activity: { kind: "idle" }, reloadFailed: true });
        await retried;
        this.#update({ activity: { kind: "loading" } });
      }
    }
  }

  #readLatest(): Promise<ConversationPageView> {
    return this.#environment.server.getConversation({
      conversationId: this.#state.conversation.conversationId,
    });
  }

  #messagesBefore(end: number): readonly MessageView[] {
    return this.#state.messages.filter(({ seq }) => seq < end);
  }

  async #loadBackUntil(isLoaded: () => boolean): Promise<void> {
    const { signal } = this.#screen;
    while (!isLoaded() && this.#state.hasOlder && !signal.aborted) {
      await this.loadOlder();
    }
  }

  #loadBackToUserMessage(): Promise<void> {
    return this.#loadBackUntil(() =>
      this.#state.messages.some(({ role }) => role === "user"),
    );
  }

  /** Everything the digest does not hold, or the whole conversation without one. */
  #loadContext(): Promise<void> {
    return this.#loadBackUntil(() => {
      const { digest, messages } = this.#state;
      const first = messages[0];
      return (
        first !== undefined && first.seq <= (digest?.coversThroughSeq ?? 0) + 1
      );
    });
  }

  async #loop(operation: Operation): Promise<void> {
    while (!operation.signal.aborted) {
      const last = this.#state.messages.at(-1);
      if (last === undefined) return;
      const point = ResumePoint.of(last);
      if (point.kind === "userTurn") return;
      if (point.kind === "awaitingApproval") {
        const next =
          last.role === "assistant"
            ? last.toolCalls.find(
                ({ tool, state }) =>
                  state.status === "awaitingApproval" &&
                  tool === operation.alwaysAllowed,
              )
            : undefined;
        if (next === undefined) return;
        await this.#settle(operation.screen, next.toolCallId, (observed) =>
          this.#environment.server.approveToolCall({
            ...observed,
            toolCallId: next.toolCallId,
            alwaysAllow: true,
          }),
        );
      } else if (point.next === "executeToolCalls") {
        await this.#executeNext(operation, last);
      } else if (this.#modelCalls >= AgentLoopPolicy.MAX_MODEL_CALLS_PER_RUN) {
        this.#update({ halt: { kind: "callLimit" } });
        return;
      } else if (!(await this.#reply(operation))) {
        return;
      }
    }
  }

  async #executeNext(operation: Operation, last: MessageView): Promise<void> {
    const next =
      last.role === "assistant"
        ? last.toolCalls.find(({ state }) => state.status === "requested")
        : undefined;
    if (next === undefined) return;
    await this.#settle(operation.screen, next.toolCallId, (observed) =>
      this.#environment.server.executeToolCall({
        ...observed,
        toolCallId: next.toolCallId,
      }),
    );
  }

  /** Runs, approves or rejects one call and takes in what became of it. */
  async #settle(
    screen: AbortSignal | null,
    toolCallId: string,
    send: (observed: ObservedConversation) => Promise<ToolCallResultView>,
  ): Promise<ToolCallView> {
    const last = this.#state.messages.at(-1);
    const toolCalls = last?.role === "assistant" ? last.toolCalls : [];
    const index = toolCalls.findIndex((call) => call.toolCallId === toolCallId);
    this.#update({
      activity: {
        kind: "runningTools",
        tool: toolCalls[index]?.tool ?? "",
        position: index + 1,
        total: toolCalls.length,
      },
    });
    const { toolCall } = await this.#write(screen, send, (result) => ({
      messages: replaceToolCall(this.#state.messages, result.toolCall),
    }));
    return toolCall;
  }

  /** One round of the loop up to a recorded message; `false` when the loop ends there. */
  async #reply(operation: Operation): Promise<boolean> {
    await this.#loadContext();
    let refusedEstimate: number | null = null;
    for (;;) {
      const choice = this.#model();
      if (choice === null || operation.signal.aborted) return false;
      const goesOn = await this.#compactIfNear(operation, choice);
      if (!goesOn || operation.signal.aborted) return false;
      const plan = planContext(this.#fullContext(), this.#limitOf(choice));
      if (refusedEstimate !== null && plan.estimate >= refusedEstimate) {
        this.#haltOn(choice, CONTEXT_TOO_LONG, "reply");
        return false;
      }
      this.#update({
        activity: { kind: "generating", text: "", choice },
        omitsOlder: plan.omitsOlderMessages,
      });
      const { systemPrompt, tools } = this.#fullContext();
      const { digest, messages, omitsOlderMessages } = plan;
      const turn = await this.#streamTurn(
        operation.signal,
        choice,
        { systemPrompt, tools, digest, messages, omitsOlderMessages },
        (text) =>
          this.#update({ activity: { kind: "generating", text, choice } }),
      );
      if (turn.kind === "failed") {
        if (turn.error.kind === "contextTooLong") {
          this.#lowerLimit(choice, plan.estimate);
          if (refusedEstimate === null) {
            refusedEstimate = plan.estimate;
            continue;
          }
        }
        this.#haltOn(choice, turn.error, "reply");
        return false;
      }
      this.#modelCalls += 1;
      return this.#recordReply(operation, choice, turn);
    }
  }

  async #recordReply(
    operation: Operation,
    choice: ModelChoice,
    turn: Exclude<Turn, { kind: "failed" }>,
  ): Promise<boolean> {
    const toolCalls = turn.kind === "finished" ? turn.toolCalls : [];
    if (
      turn.kind === "finished" &&
      turn.reason === "maxTokens" &&
      toolCalls.length > 0
    ) {
      this.#haltOn(choice, INVALID_RESPONSE, "reply");
      return false;
    }
    try {
      await this.#write(
        operation.screen,
        (observed) =>
          this.#environment.server.appendAssistantMessage({
            ...observed,
            ...choice,
            text: turn.text,
            completion: turn.kind === "finished" ? "complete" : "stopped",
            toolCalls,
          }),
        ({ message }) => ({ messages: [...this.#state.messages, message] }),
      );
    } catch (error) {
      if (!UNRECORDABLE_REPLY.includes(codeOf(error))) throw error;
      this.#haltOn(choice, INVALID_RESPONSE, "reply");
      return false;
    }
    operation.finishedReply = toolCalls.length === 0;
    return true;
  }

  async #streamTurn(
    signal: AbortSignal,
    choice: ModelChoice,
    content: TurnContent,
    onText: (text: string) => void,
  ): Promise<Turn> {
    const { clients, readKey } = this.#environment;
    const apiKey = await readKey(choice.provider);
    if (apiKey === null)
      return { kind: "failed", error: { kind: "invalidKey" } };
    let text = "";
    const toolCalls: { tool: string; input: unknown }[] = [];
    const events = clients[choice.provider].streamTurn({
      ...content,
      apiKey,
      model: choice.model,
      signal,
    });
    for await (const event of events) {
      switch (event.type) {
        case "textDelta":
          text += event.text;
          onText(text);
          break;
        case "toolCall":
          toolCalls.push({ tool: event.tool, input: event.input });
          break;
        case "finished":
          return { kind: "finished", reason: event.reason, text, toolCalls };
        case "failed":
          return { kind: "failed", error: event.error };
      }
    }
    return { kind: "aborted", text };
  }

  #fullContext(): Omit<TurnContent, "omitsOlderMessages"> {
    const { digest, messages } = this.#state;
    return {
      systemPrompt: this.#environment.settings().systemPrompt,
      digest: digest?.text ?? null,
      messages: messagesAfterDigest(digest, messages),
      tools: this.#environment.tools,
    };
  }

  #limitOf(choice: ModelChoice): number {
    return (
      this.#limits.get(modelKeyOf(choice)) ??
      contextLimitOf(choice.provider, choice.model) ??
      0
    );
  }

  #lowerLimit(choice: ModelChoice, refusedEstimate: number): void {
    this.#limits.set(
      modelKeyOf(choice),
      loweredLimit(this.#limitOf(choice), refusedEstimate),
    );
  }

  /** `false` when the loop ends here. A summary that came out too long does not end it. */
  async #compactIfNear(
    operation: Operation,
    choice: ModelChoice,
  ): Promise<boolean> {
    const { digest, messages } = this.#state;
    const material = compactionMaterial(digest, messages);
    if (
      material === null ||
      !isNearLimit(estimateContext(this.#fullContext()), this.#limitOf(choice))
    ) {
      return true;
    }
    const failedOn = this.#failedCompactions.get(modelKeyOf(choice));
    if (
      failedOn !== undefined &&
      estimateContext(digestRequest(material)) >= failedOn
    ) {
      return true;
    }
    return (await this.#summarize(operation, choice, material)) !== "ended";
  }

  async #summarize(
    operation: Operation,
    choice: ModelChoice,
    material: NonNullable<ReturnType<typeof compactionMaterial>>,
  ): Promise<"recorded" | "tooLong" | "ended"> {
    this.#update({ activity: { kind: "compacting" } });
    const request = digestRequest(material);
    const tooLong = () => {
      const estimate = estimateContext(request);
      this.#lowerLimit(choice, estimate);
      this.#failedCompactions.set(modelKeyOf(choice), estimate);
      return "tooLong" as const;
    };
    const fail = (error: ProviderError) => {
      this.#haltOn(choice, error, "compaction");
      return "ended" as const;
    };
    const turn = await this.#streamTurn(
      operation.signal,
      choice,
      { ...request, omitsOlderMessages: false },
      () => undefined,
    );
    if (operation.signal.aborted || turn.kind === "aborted") return "ended";
    if (turn.kind === "failed") {
      return turn.error.kind === "contextTooLong"
        ? tooLong()
        : fail(turn.error);
    }
    if (turn.reason === "maxTokens") return tooLong();
    if (turn.toolCalls.length > 0) return fail(INVALID_RESPONSE);
    try {
      await this.#write(
        operation.screen,
        (observed) =>
          this.#environment.server.compactConversation({
            ...observed,
            ...choice,
            coversThroughSeq: material.coversThroughSeq,
            text: turn.text,
          }),
        ({ digest }) => ({ digest }),
      );
    } catch (error) {
      const code = codeOf(error);
      if (code === BotErrorCode.DigestTooLong) return tooLong();
      if (code === BotErrorCode.EmptyDigest) return fail(INVALID_RESPONSE);
      throw error;
    }
    return "recorded";
  }

  #haltOn(
    { provider }: ModelChoice,
    error: ProviderError,
    during: "reply" | "compaction",
  ): void {
    this.#update({ halt: { kind: "providerError", provider, error, during } });
  }

  /** The conversation's opening request and the reply so far, while that is all there is. */
  async #firstReply(): Promise<readonly MessageView[] | null> {
    if (this.#state.conversation.title !== null) return null;
    await this.#loadBackToUserMessage();
    const { messages } = this.#state;
    const start = lastUserIndex(messages);
    return messages[start]?.seq === 1 ? messages.slice(start) : null;
  }

  /** A first reply that the user's next message is about to end. */
  async #openFirstReply(): Promise<readonly MessageView[] | null> {
    const last = this.#state.messages.at(-1);
    return last === undefined || ResumePoint.of(last).kind === "userTurn"
      ? null
      : this.#firstReply();
  }

  async #titleFirstReply({ screen }: Operation): Promise<void> {
    try {
      const reply = await this.#firstReply();
      if (reply !== null) this.#generateTitle(screen, reply);
    } catch {
      return;
    }
  }

  /** Runs beside the loop; a failure leaves the conversation without a name. */
  #generateTitle(
    screen: AbortSignal,
    firstReply: readonly MessageView[],
  ): void {
    if (screen.aborted || !this.#environment.settings().botEnabled) return;
    const last = lastBotMessage(firstReply);
    const choice = last === undefined ? null : recordedChoice(last);
    if (last === undefined || choice === null) return;
    const generate = async () => {
      const turn = await this.#streamTurn(
        screen,
        choice,
        {
          systemPrompt: TITLE_INSTRUCTION,
          digest: null,
          messages: titleMaterial(firstReply, last),
          omitsOlderMessages: false,
          tools: [],
        },
        () => undefined,
      );
      if (turn.kind !== "finished" || turn.reason !== "endTurn") return;
      const title = ConversationTitle.create(turn.text);
      await this.#nameConversation(screen, title, (observed) =>
        this.#environment.server.applyGeneratedTitle({ ...observed, title }),
      );
    };
    generate().catch(() => undefined);
  }

  /**
   * A name that failed may have been recorded, and the next write would then
   * go out with an old version: the conversation is read again in the same
   * turn of the queue. The name it has is not written again: that change could
   * not be told from another screen's. It is read instead, and fails the same.
   */
  #nameConversation(
    screen: AbortSignal | null,
    title: string,
    send: (
      observed: ObservedConversation,
    ) => Promise<Readonly<{ conversation: ConversationHeaderView }>>,
  ): Promise<void> {
    return this.#enqueue(async () => {
      screen?.throwIfAborted();
      const { conversationId, version, title: had } = this.#state.conversation;
      if (title.trim() === had) return this.#checkUnchanged(version);
      try {
        const { conversation } = await send({
          conversationId,
          expectedVersion: version,
        });
        this.#update({ conversation });
      } catch (error) {
        const missing = await this.#rereadAfterNaming(error, title);
        if (missing) this.#update({ missing: true });
        throw error;
      }
    });
  }

  async #checkUnchanged(version: number): Promise<void> {
    let page: ConversationPageView;
    try {
      page = await this.#readLatest();
    } catch (error) {
      if (codeOf(error) === BotErrorCode.ConversationNotFound) {
        this.#update({ missing: true });
      }
      throw error;
    }
    if (page.conversation.version === version) return;
    this.#showChanged(page);
    throw new AppServerError({
      kind: "conflict",
      code: "OPTIMISTIC_LOCK_FAILURE",
      message: "The conversation was changed on another screen",
    });
  }

  /**
   * Whether the conversation is gone.
   */
  async #rereadAfterNaming(error: unknown, title: string): Promise<boolean> {
    if (codeOf(error) === BotErrorCode.ConversationNotFound) return true;
    const { version } = this.#state.conversation;
    let page: ConversationPageView;
    try {
      page = await this.#readLatest();
    } catch (reloadError) {
      return codeOf(reloadError) === BotErrorCode.ConversationNotFound;
    }
    const { conversation } = page;
    if (conversation.version === version) return false;
    if (
      conversation.version === version + 1 &&
      conversation.title === title.trim()
    ) {
      this.#update({ conversation });
    } else {
      this.#showChanged(page);
    }
    return false;
  }

  /** At once while nothing runs; a loop finds the change at its next write. */
  #showChanged(page: ConversationPageView): void {
    if (this.#state.activity.kind !== "idle") return;
    this.#update({ ...contentOf(page), halt: null });
  }
}

const contentOf = ({
  conversation,
  digest,
  messages,
  hasOlder,
}: ConversationPageView) => ({ conversation, digest, messages, hasOlder });

const digestRequest = ({
  digest,
  messages,
}: Pick<TurnContent, "digest" | "messages">) => ({
  systemPrompt: DIGEST_INSTRUCTION,
  digest,
  messages,
  tools: [],
});

/** What was asked and what it came to; the calls between add length, not meaning. */
const titleMaterial = (
  firstReply: readonly MessageView[],
  last: AssistantMessageView,
): readonly MessageView[] => [
  ...firstReply.filter(({ role }) => role === "user"),
  ...(last.text.trim().length === 0 ? [] : [{ ...last, toolCalls: [] }]),
];

const mapToolCalls = (
  messages: readonly MessageView[],
  change: (toolCall: ToolCallView) => ToolCallView,
): readonly MessageView[] =>
  messages.map((message) =>
    message.role === "assistant" && message.toolCalls.length > 0
      ? { ...message, toolCalls: message.toolCalls.map(change) }
      : message,
  );

const replaceToolCall = (
  messages: readonly MessageView[],
  settled: ToolCallView,
) =>
  mapToolCalls(messages, (toolCall) =>
    toolCall.toolCallId === settled.toolCallId ? settled : toolCall,
  );

const cancelToolCalls = (
  messages: readonly MessageView[],
  cancelledIds: readonly string[],
  settledAt: Date,
) =>
  cancelledIds.length === 0
    ? messages
    : mapToolCalls(messages, (toolCall) =>
        cancelledIds.includes(toolCall.toolCallId)
          ? { ...toolCall, state: { status: "cancelled", settledAt } }
          : toolCall,
      );
