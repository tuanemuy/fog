import type {
  BotSettingsStatusView,
  BotSettingsView,
  ConversationListItemView,
  MessageView,
} from "@repo/core/application/bot/view";
import type { Provider } from "@repo/core/domain/bot/valueObject";
import { ModelName } from "@repo/core/domain/bot/valueObject";
import { FakeConversationServer } from "@/presentation/bot/__tests__/fakeConversationServer";
import { userMessage } from "@/presentation/bot/__tests__/messages";
import {
  M1,
  ScriptedProviders,
} from "@/presentation/bot/__tests__/sessionScreen";
import { ApiKey } from "@/presentation/bot/apiKey";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import type { ConversationServer } from "@/presentation/bot/conversationServer";
import type { LlmProviderClients } from "@/presentation/bot/providers";
import { AppServerError } from "@/presentation/errorResponse";
import type { LoadedBot } from "../ConversationList";

export const USER = "user-1";
export const RAW_KEY = "sk-ant-secret";
const AT = new Date("2026-06-18T01:24:00.000Z");

export const listItem = (
  id: string,
  rest: Partial<ConversationListItemView> = {},
): ConversationListItemView => ({
  conversationId: id,
  title: `会話 ${id}`,
  firstUserMessageHead: "最初のメッセージ",
  messageCount: 2,
  updatedAt: AT,
  createdAt: AT,
  version: 1,
  latestMessageHead: { role: "assistant", text: "最新の返事" },
  ...rest,
});

const DEFAULT_SETTINGS = {
  approvalMode: "askEveryWrite",
  systemPrompt: { kind: "default" },
  guidance: { revision: 2, text: "標準の指示の本文" },
  version: 4,
  defaultUpdated: false,
  previousGuidance: { revision: 1, text: "前の標準の指示" },
} as unknown as BotSettingsView;

/** The user's own instructions, written on the default before the last one. */
export const ON_OLD_DEFAULT = {
  systemPrompt: {
    kind: "custom",
    text: "自分の指示",
    basedOnGuidanceRevision: 1,
  },
  defaultUpdated: true,
} as Partial<BotSettingsView>;

function waitOn(waits: Map<string, Promise<void>>, name: string): () => void {
  let release = () => {};
  waits.set(
    name,
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  return () => {
    waits.delete(name);
    release();
  };
}

type Call = Readonly<{ name: string; data: unknown }>;

/**
 * What the screens reach through their server functions and the providers.
 * `sent` is everything that left for fog, in order.
 */
class Backend {
  conversation = new FakeConversationServer([]);
  providers = new ScriptedProviders();
  settings = DEFAULT_SETTINGS;
  botEnabled = true;
  conversations: ConversationListItemView[] = [];
  nextPage: ConversationListItemView[] = [];
  nextCursor: string | null = null;
  sent: Call[] = [];
  readonly #failures = new Map<string, unknown[]>();
  readonly #gates = new Map<string, Promise<void>>();
  readonly #lost = new Set<string>();
  readonly #delays = new Map<string, Promise<void>>();

  reset() {
    this.conversation = new FakeConversationServer([]);
    this.providers = new ScriptedProviders();
    this.providers.models = {
      ok: true,
      models: [M1.model, ModelName.create("not-allowed-1")],
    };
    this.settings = DEFAULT_SETTINGS;
    this.botEnabled = true;
    this.conversations = [];
    this.nextPage = [];
    this.nextCursor = null;
    this.sent = [];
    this.#failures.clear();
    this.#gates.clear();
    this.#lost.clear();
    this.#delays.clear();
  }

  /** Holds the answers of that name back until the returned function is called. */
  hold(name: string): () => void {
    return waitOn(this.#gates, name);
  }

  /** The same for the way back: what is answered is decided before the wait. */
  delay(name: string): () => void {
    return waitOn(this.#delays, name);
  }

  /** The next call of that name is carried out, and its answer never comes. */
  lose(name: string) {
    this.#lost.add(name);
  }

  /** The next call of that name fails, once per call of this. */
  fail(name: string, error: unknown) {
    this.#failures.set(name, [...(this.#failures.get(name) ?? []), error]);
  }

  inputsOf(name: string) {
    return this.sent
      .filter((call) => call.name === name)
      .map(({ data }) => data);
  }

  async answer<T>(name: string, data: unknown, act: () => T | Promise<T>) {
    this.sent.push({ name, data });
    await this.#gates.get(name);
    const failure = this.#failures.get(name)?.shift();
    if (failure !== undefined) throw failure;
    const answer = await act();
    await this.#delays.get(name);
    if (this.#lost.delete(name)) throw new TypeError("Failed to fetch");
    return answer;
  }

  get status(): BotSettingsStatusView {
    return { settings: this.settings, botEnabled: this.botEnabled };
  }

  get loaded(): LoadedBot {
    return {
      userId: USER,
      status: this.status,
      conversations: {
        items: this.conversations,
        nextCursor: this.nextCursor,
      },
    } as LoadedBot;
  }

  changeSettings(change: Partial<BotSettingsView>) {
    this.settings = {
      ...this.settings,
      ...change,
      version: this.settings.version + 1,
    } as BotSettingsView;
    return { settings: this.settings };
  }
}

export const backend = new Backend();

type Input = Readonly<{ data?: unknown }>;
type OverVersion<T = object> = T & { expectedVersion: number };

/** What an RPC answers to a version that is no longer the last one. */
const conflict = () =>
  new AppServerError({
    kind: "conflict",
    code: "OPTIMISTIC_LOCK_FAILURE",
    message: "conflict",
  } as never);

const saveSettings = (
  { expectedVersion }: OverVersion,
  change: Partial<BotSettingsView>,
) => {
  if (expectedVersion !== backend.settings.version) throw conflict();
  return backend.changeSettings(change);
};

const overConversation =
  (method: keyof ConversationServer) =>
  ({ data }: Input) =>
    backend.answer(method, data, () =>
      (backend.conversation[method] as (input: unknown) => Promise<unknown>)(
        method === "appendAssistantMessage" ? withParsedInputs(data) : data,
      ),
    );

/** The function's own schema reads each input from its JSON; so does this. */
function withParsedInputs(data: unknown) {
  const message = data as {
    toolCalls: readonly { tool: string; input: string }[];
  };
  return {
    ...message,
    toolCalls: message.toolCalls.map(({ tool, input }) => ({
      tool,
      input: JSON.parse(input),
    })),
  };
}

const act =
  (name: string, run: (data: never) => unknown) =>
  ({ data }: Input = {}) =>
    backend.answer(name, data, () => run(data as never));

/** In the place of `components/bot/actions`. */
export const fakeActions = {
  getConversationFn: overConversation("getConversation"),
  appendUserMessageFn: overConversation("appendUserMessage"),
  appendAssistantMessageFn: overConversation("appendAssistantMessage"),
  executeToolCallFn: overConversation("executeToolCall"),
  approveToolCallFn: overConversation("approveToolCall"),
  rejectToolCallFn: overConversation("rejectToolCall"),
  editUserMessageFn: overConversation("editUserMessage"),
  rewindConversationFn: overConversation("rewindConversation"),
  compactConversationFn: overConversation("compactConversation"),
  renameConversationFn: overConversation("renameConversation"),
  applyGeneratedTitleFn: overConversation("applyGeneratedTitle"),
  deleteConversationFn: act("deleteConversation", () => ({
    conversationId: "c1",
  })),
  startConversationFn: act(
    "startConversation",
    ({ text }: { text: string }) => {
      const message = userMessage(1, text);
      backend.conversation = new FakeConversationServer([message]);
      return { ...backend.conversation.page(), message };
    },
  ),
  listConversationsFn: act(
    "listConversations",
    ({ cursor }: { cursor?: string }) => ({
      items: cursor === undefined ? backend.conversations : backend.nextPage,
      nextCursor: null,
    }),
  ),
  getBotSettingsFn: act("getBotSettings", () => backend.status),
  enableBotFn: act("enableBot", () => {
    backend.botEnabled = true;
    return { result: "enabled" };
  }),
  changeApprovalModeFn: act(
    "changeApprovalMode",
    (data: OverVersion<Pick<BotSettingsView, "approvalMode">>) =>
      saveSettings(data, { approvalMode: data.approvalMode }),
  ),
  changeSystemPromptFn: act(
    "changeSystemPrompt",
    (data: OverVersion<{ text: string }>) =>
      saveSettings(data, {
        systemPrompt: {
          kind: "custom",
          text: data.text,
          basedOnGuidanceRevision: 2,
        },
        defaultUpdated: false,
      } as Partial<BotSettingsView>),
  ),
  resetSystemPromptFn: act("resetSystemPrompt", (data: OverVersion) =>
    saveSettings(data, {
      systemPrompt: { kind: "default" },
      defaultUpdated: false,
    } as Partial<BotSettingsView>),
  ),
};

/** In the place of `LLM_PROVIDER_CLIENTS`. */
export const fakeClients: LlmProviderClients = {
  get anthropic() {
    return backend.providers.client("anthropic");
  },
  get openai() {
    return backend.providers.client("openai");
  },
  get google() {
    return backend.providers.client("google");
  },
};

export async function keepKey(provider: Provider = "anthropic") {
  const key = ApiKey.parse(RAW_KEY);
  if (key === null) throw new Error("not a key");
  await browserApiKeyStore.put(USER, key, { provider, consentedAt: AT });
}

/** A conversation the fake server holds, for a screen to open. */
export function hold(...messages: readonly MessageView[]) {
  backend.conversation = new FakeConversationServer(messages);
  return backend.conversation;
}
