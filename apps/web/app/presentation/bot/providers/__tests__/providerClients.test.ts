import { aiToolDefinitions } from "@repo/core/application/ai/toolDefinition";
import { ModelName, Provider } from "@repo/core/domain/bot/valueObject";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  botMessage,
  collect,
  completedWith,
  userMessage,
} from "../../__tests__/messages";
import { ApiKey } from "../../apiKey";
import type {
  ProviderErrorKind,
  StreamTurnParams,
  TurnEvent,
} from "../../llmProviderClient";
import { PROVIDER_API_ORIGINS } from "../apiOrigins";
import { LLM_PROVIDER_CLIENTS } from "../index";

const AT = new Date("2026-06-18T01:24:00.000Z");
const key = ApiKey.parse("sk-secret") as ApiKey;

type Sent = Readonly<{
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
  init: RequestInit;
}>;

const sent: Sent[] = [];

function respondWith(
  ...responses: (() => Response | Promise<Response>)[]
): void {
  sent.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({
      url,
      headers: new Headers(init.headers),
      body:
        typeof init.body === "string"
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : {},
      init,
    });
    const respond = responses[sent.length - 1];
    if (respond === undefined) throw new Error("one request too many");
    return respond();
  });
}

afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status });

const unreadable = () => {
  throw new TypeError("Failed to fetch");
};

/** Cuts the stream anywhere, multi-byte characters and line ends included. */
const raw = (text: string, size = 7) => {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) {
        controller.enqueue(bytes.slice(at, at + size));
      }
      controller.close();
    },
  });
};

const sse =
  (...events: readonly unknown[]) =>
  () =>
    new Response(
      raw(
        events
          .map((event) => `event: x\r\ndata: ${JSON.stringify(event)}\r\n\r\n`)
          .join(""),
      ),
    );

const params = (rest: Partial<StreamTurnParams> = {}): StreamTurnParams => ({
  apiKey: key,
  model: ModelName.create("model-1"),
  systemPrompt: "指示",
  digest: null,
  messages: [userMessage(1, "こんにちは")],
  omitsOlderMessages: false,
  tools: aiToolDefinitions(),
  signal: new AbortController().signal,
  ...rest,
});

const turn = (provider: Provider, rest: Partial<StreamTurnParams> = {}) =>
  collect(LLM_PROVIDER_CLIENTS[provider].streamTurn(params(rest)));

const failure = (kind: ProviderErrorKind): TurnEvent => ({
  type: "failed",
  error: { kind },
});

/** One provider's way of saying what every provider can say. */
type Dialect = Readonly<{
  text: (text: string) => readonly unknown[];
  call: (tool: string, input: unknown) => readonly unknown[];
  end: readonly unknown[];
  maxTokens: readonly unknown[];
  refusal: readonly unknown[];
  models: (ids: readonly string[]) => unknown;
}>;

const DIALECTS: Readonly<Record<Provider, Dialect>> = {
  anthropic: {
    text: (text) => [
      { type: "message_start", message: {} },
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text" },
      },
      { type: "ping" },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text },
      },
      { type: "content_block_stop", index: 0 },
    ],
    call: (name, input) => {
      const text = JSON.stringify(input);
      const delta = (partial_json: string) => ({
        type: "content_block_delta",
        index: 1,
        delta: { type: "input_json_delta", partial_json },
      });
      return [
        {
          type: "content_block_start",
          index: 1,
          content_block: { type: "tool_use", id: "toolu_1", name, input: {} },
        },
        delta(""),
        delta(text.slice(0, 5)),
        delta(text.slice(5)),
        { type: "content_block_stop", index: 1 },
      ];
    },
    end: [
      { type: "message_delta", delta: { stop_reason: "end_turn" } },
      { type: "message_stop" },
    ],
    maxTokens: [
      { type: "message_delta", delta: { stop_reason: "max_tokens" } },
      { type: "message_stop" },
    ],
    refusal: [
      { type: "message_delta", delta: { stop_reason: "refusal" } },
      { type: "message_stop" },
    ],
    models: (ids) => ({ data: ids.map((id) => ({ type: "model", id })) }),
  },
  openai: {
    text: (delta) => [
      { type: "response.created", response: {} },
      { type: "response.output_text.delta", delta },
    ],
    call: (name, input) => [
      { type: "response.function_call_arguments.delta", delta: "{" },
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          status: "completed",
          call_id: "call_1",
          name,
          arguments: JSON.stringify(input),
        },
      },
    ],
    end: [{ type: "response.completed", response: {} }],
    maxTokens: [
      {
        type: "response.incomplete",
        response: { incomplete_details: { reason: "max_output_tokens" } },
      },
    ],
    refusal: [{ type: "response.refusal.delta", delta: "できません" }],
    models: (ids) => ({ data: ids.map((id) => ({ object: "model", id })) }),
  },
  google: {
    text: (text) => [
      { candidates: [{ content: { parts: [{ text }] } }] },
      { usageMetadata: {} },
    ],
    call: (name, args) => [
      {
        candidates: [
          { content: { parts: [{ functionCall: { name, args } }] } },
        ],
      },
    ],
    end: [{ candidates: [{ content: {}, finishReason: "STOP" }] }],
    maxTokens: [{ candidates: [{ finishReason: "MAX_TOKENS" }] }],
    refusal: [{ candidates: [{ finishReason: "SAFETY" }] }],
    models: (ids) => ({
      models: ids.map((id) => ({ name: `models/${id}` })),
    }),
  },
};

describe.each(Provider.names)("%s", (provider) => {
  const { text, call, end, maxTokens, refusal, models } = DIALECTS[provider];

  it("streams a reply's text as it comes", async () => {
    respondWith(sse(...text("こん"), ...text("にちは🌫"), ...end));

    expect(await turn(provider)).toEqual([
      { type: "textDelta", text: "こん" },
      { type: "textDelta", text: "にちは🌫" },
      { type: "finished", reason: "endTurn" },
    ]);
  });

  it("gives a call whole, and ends the turn for tool use", async () => {
    respondWith(
      sse(...text("探します"), ...call("search", { keyword: "散歩" }), ...end),
    );

    expect(await turn(provider)).toEqual([
      { type: "textDelta", text: "探します" },
      { type: "toolCall", tool: "search", input: { keyword: "散歩" } },
      { type: "finished", reason: "toolUse" },
    ]);
  });

  it("passes no empty text on", async () => {
    respondWith(sse(...text(""), ...text("はい"), ...end));

    expect(await turn(provider)).toEqual([
      { type: "textDelta", text: "はい" },
      { type: "finished", reason: "endTurn" },
    ]);
  });

  it("says when the output limit ended the turn", async () => {
    respondWith(sse(...text("途中"), ...maxTokens));

    expect((await turn(provider)).at(-1)).toEqual({
      type: "finished",
      reason: "maxTokens",
    });
  });

  it("fails a turn that ends in a refusal", async () => {
    respondWith(sse(...text("途中"), ...refusal));

    expect(await turn(provider)).toEqual([
      { type: "textDelta", text: "途中" },
      failure("invalidResponse"),
    ]);
  });

  it("fails a call of a tool it did not offer", async () => {
    respondWith(sse(...call("format_disk", {}), ...end));

    expect(await turn(provider)).toEqual([failure("invalidResponse")]);
  });

  it("fails an event it cannot read", async () => {
    respondWith(() => new Response(raw('data: {"type": \n\n')));

    expect(await turn(provider)).toEqual([failure("invalidResponse")]);
  });

  it("fails as a network failure when the stream breaks off", async () => {
    respondWith(sse(...text("途中")));

    expect(await turn(provider)).toEqual([
      { type: "textDelta", text: "途中" },
      failure("network"),
    ]);
  });

  it("fails as a network failure when reading the stream fails", async () => {
    respondWith(
      () =>
        new Response(
          new ReadableStream({
            pull: (controller) => controller.error(new TypeError("reset")),
          }),
        ),
    );

    expect(await turn(provider)).toEqual([failure("network")]);
  });

  it.each<[ProviderErrorKind, number]>([
    ["invalidKey", 401],
    ["invalidKey", 403],
    ["rateLimited", 429],
    ["providerUnavailable", 400],
    ["providerUnavailable", 404],
    ["providerUnavailable", 500],
    ["providerUnavailable", 503],
  ])("reads as %s a refusal with status %i", async (kind, status) => {
    respondWith(json(status, { error: { message: "x" } }));
    expect(await turn(provider)).toEqual([failure(kind)]);

    respondWith(json(status, { error: { message: "x" } }));
    expect(
      await LLM_PROVIDER_CLIENTS[provider].listModels(
        key,
        new AbortController().signal,
      ),
    ).toEqual({ ok: false, error: { kind } });
  });

  it("reads a failure whose body is no JSON by its status", async () => {
    respondWith(() => new Response("<html>", { status: 502 }));

    expect(await turn(provider)).toEqual([failure("providerUnavailable")]);
  });

  it("ends without a failure when aborted before a response", async () => {
    const controller = new AbortController();
    respondWith(() => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });

    expect(await turn(provider, { signal: controller.signal })).toEqual([]);
    // Nothing is asked why it failed: it did not.
    expect(sent).toHaveLength(1);
  });

  it("ends without a failure when aborted midway, and stops reading", async () => {
    const controller = new AbortController();
    const cancelled = vi.fn();
    respondWith(
      () =>
        new Response(
          new ReadableStream({
            start(stream) {
              const events = text("途中")
                .map((event) => `data: ${JSON.stringify(event)}\n\n`)
                .join("");
              stream.enqueue(new TextEncoder().encode(events));
              stream.enqueue(new TextEncoder().encode(events));
            },
            cancel: cancelled,
          }),
        ),
    );

    const events: TurnEvent[] = [];
    for await (const event of LLM_PROVIDER_CLIENTS[provider].streamTurn(
      params({ signal: controller.signal }),
    )) {
      events.push(event);
      controller.abort();
    }

    expect(events).toEqual([{ type: "textDelta", text: "途中" }]);
    expect(cancelled).toHaveBeenCalled();
  });

  it("lists the models by id, leaving out one that fog cannot record", async () => {
    respondWith(json(200, models(["model-1", "x".repeat(65), "model-2"])));

    expect(
      await LLM_PROVIDER_CLIENTS[provider].listModels(
        key,
        new AbortController().signal,
      ),
    ).toEqual({ ok: true, models: ["model-1", "model-2"] });
  });

  it("fails a model list of another shape", async () => {
    respondWith(json(200, { items: [] }));

    expect(
      await LLM_PROVIDER_CLIENTS[provider].listModels(
        key,
        new AbortController().signal,
      ),
    ).toEqual({ ok: false, error: { kind: "invalidResponse" } });
  });

  it("reports an unreachable model list as a network failure", async () => {
    respondWith(unreadable);

    expect(
      await LLM_PROVIDER_CLIENTS[provider].listModels(
        key,
        new AbortController().signal,
      ),
    ).toEqual({ ok: false, error: { kind: "network" } });
  });

  it("sends the key in a header alone, to the origin the CSP allows", async () => {
    const { apiOrigin, listModels } = LLM_PROVIDER_CLIENTS[provider];
    respondWith(json(200, models([])), sse(...end));
    await listModels(key, new AbortController().signal);
    await turn(provider);

    expect(apiOrigin).toBe(PROVIDER_API_ORIGINS[provider]);
    expect(sent).toHaveLength(2);
    for (const { url, headers, body, init } of sent) {
      expect(new URL(url).origin).toBe(apiOrigin);
      expect(url).not.toContain("sk-secret");
      expect(JSON.stringify(body)).not.toContain("sk-secret");
      expect([...headers.values()].join()).toContain("sk-secret");
      expect(init).toMatchObject({
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    }
  });

  it("sends neither tools nor calls when it is offered none", async () => {
    respondWith(sse(...end));
    await turn(provider, {
      tools: [],
      messages: [
        userMessage(1, "探して"),
        botMessage(2, "", [
          {
            tool: "search",
            input: { keyword: "散歩" },
            state: completedWith("見つかった2件"),
          },
        ]),
      ],
    });

    const body = JSON.stringify(sent[0]?.body);
    expect(body).toContain("見つかった2件");
    expect(body).toContain("散歩");
    expect(body).not.toMatch(
      /"tools"|tool_use|tool_result|function_call|functionCall|functionResponse|functionDeclarations/,
    );
  });
});

const conversation = [
  userMessage(1, "消して"),
  botMessage(2, "確認します", [
    {
      tool: "delete",
      input: { type: "memo", id: "a" },
      state: completedWith("ok"),
    },
    {
      tool: "delete",
      input: ["not", "an object"],
      state: { status: "rejected", reason: "まだ消さない", settledAt: AT },
    },
  ]),
];

const deleteTool = aiToolDefinitions().filter(({ name }) => name === "delete");

describe("anthropic requests", () => {
  it("carries the conversation, its results and the tools", async () => {
    respondWith(sse(...DIALECTS.anthropic.end));
    await turn("anthropic", { messages: conversation, tools: deleteTool });

    expect(sent[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(sent[0]?.body).toMatchObject({
      model: "model-1",
      stream: true,
      system: "指示",
      tools: [
        {
          name: "delete",
          description: deleteTool[0]?.description,
          input_schema: deleteTool[0]?.inputSchema,
        },
      ],
    });
    expect(sent[0]?.body.messages).toEqual([
      { role: "user", content: [{ type: "text", text: "消して" }] },
      {
        role: "assistant",
        content: [
          { type: "text", text: "確認します" },
          {
            type: "tool_use",
            id: "t2-0",
            name: "delete",
            input: { type: "memo", id: "a" },
          },
          { type: "tool_use", id: "t2-1", name: "delete", input: {} },
        ],
      },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "t2-0", content: "ok" },
          {
            type: "tool_result",
            tool_use_id: "t2-1",
            content: expect.stringContaining("まだ消さない"),
            is_error: true,
          },
        ],
      },
    ]);
  });

  it("asks for direct browser access on every request", async () => {
    respondWith(json(200, { data: [] }), sse(...DIALECTS.anthropic.end));
    await LLM_PROVIDER_CLIENTS.anthropic.listModels(
      key,
      new AbortController().signal,
    );
    await turn("anthropic");

    expect(
      sent.map(({ headers }) =>
        headers.get("anthropic-dangerous-direct-browser-access"),
      ),
    ).toEqual(["true", "true"]);
  });

  it.each<[ProviderErrorKind, number, unknown]>([
    ["quotaExceeded", 402, { type: "billing_error" }],
    ["quotaExceeded", 402, {}],
    [
      "quotaExceeded",
      429,
      {
        type: "rate_limit_error",
        details: { error_code: "enforced_spend_limit_reached" },
      },
    ],
    ["contextTooLong", 413, { type: "request_too_large" }],
    ["contextTooLong", 413, {}],
    [
      "contextTooLong",
      400,
      {
        type: "invalid_request_error",
        message: "prompt is too long: 210000 tokens > 200000 maximum",
      },
    ],
  ])(
    "reads as %s status %i with its own error",
    async (kind, status, error) => {
      respondWith(json(status, { type: "error", error }));

      expect(await turn("anthropic")).toEqual([failure(kind)]);
    },
  );

  it.each<[ProviderErrorKind, string]>([
    ["providerUnavailable", "overloaded_error"],
    ["rateLimited", "rate_limit_error"],
    ["invalidKey", "authentication_error"],
    ["invalidKey", "permission_error"],
    ["quotaExceeded", "billing_error"],
  ])("reads as %s an %s in the stream", async (kind, type) => {
    respondWith(
      sse(...DIALECTS.anthropic.text("途中"), {
        type: "error",
        error: { type },
      }),
    );

    expect((await turn("anthropic")).at(-1)).toEqual(failure(kind));
  });

  it("reads a full context window as the output limit", async () => {
    respondWith(
      sse(
        {
          type: "message_delta",
          delta: { stop_reason: "model_context_window_exceeded" },
        },
        { type: "message_stop" },
      ),
    );

    expect(await turn("anthropic")).toEqual([
      { type: "finished", reason: "maxTokens" },
    ]);
  });

  it("fails a call that the output limit cut off", async () => {
    respondWith(
      sse(
        ...DIALECTS.anthropic.call("search", { keyword: "散歩" }).slice(0, 3),
        ...DIALECTS.anthropic.maxTokens,
      ),
    );

    expect(await turn("anthropic")).toEqual([failure("invalidResponse")]);
  });
});

describe("anthropic requests that hold little", () => {
  it("sends no empty text beside a call, and asks for the prefix to be cached", async () => {
    respondWith(sse(...DIALECTS.anthropic.end));
    await turn("anthropic", {
      messages: [
        userMessage(1, "探して"),
        botMessage(2, "", [{ tool: "search", state: completedWith("[]") }]),
      ],
    });

    expect(sent[0]?.body).toMatchObject({
      cache_control: { type: "ephemeral" },
      messages: [
        {},
        {
          role: "assistant",
          content: [{ type: "tool_use", id: "t2-0", name: "search" }],
        },
        {},
      ],
    });
  });

  it("reads a call whose input never came as one without arguments", async () => {
    const [start, , , , stop] = DIALECTS.anthropic.call("list_topics", {});
    respondWith(sse(start, stop, ...DIALECTS.anthropic.end));

    expect(await turn("anthropic")).toEqual([
      { type: "toolCall", tool: "list_topics", input: {} },
      { type: "finished", reason: "toolUse" },
    ]);
  });

  it("fails a turn that ends for a call that never came", async () => {
    respondWith(
      sse(
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
        { type: "message_stop" },
      ),
    );

    expect(await turn("anthropic")).toEqual([failure("invalidResponse")]);
  });
});

describe("openai requests", () => {
  it("carries the conversation, its results and the tools", async () => {
    respondWith(sse(...DIALECTS.openai.end));
    await turn("openai", { messages: conversation, tools: deleteTool });

    expect(sent[0]?.url).toBe("https://api.openai.com/v1/responses");
    expect(sent[0]?.headers.get("authorization")).toBe("Bearer sk-secret");
    expect(sent[0]?.body).toEqual({
      model: "model-1",
      stream: true,
      store: false,
      instructions: "指示",
      input: [
        { role: "user", content: "消して" },
        { role: "assistant", content: "確認します" },
        {
          type: "function_call",
          call_id: "t2-0",
          name: "delete",
          arguments: '{"type":"memo","id":"a"}',
        },
        {
          type: "function_call",
          call_id: "t2-1",
          name: "delete",
          arguments: '["not","an object"]',
        },
        { type: "function_call_output", call_id: "t2-0", output: "ok" },
        {
          type: "function_call_output",
          call_id: "t2-1",
          output: expect.stringContaining("まだ消さない"),
        },
      ],
      tools: [
        {
          type: "function",
          name: "delete",
          description: deleteTool[0]?.description,
          parameters: deleteTool[0]?.inputSchema,
          strict: false,
        },
      ],
    });
  });

  it("asks the model list why, when the browser may not read a failure", async () => {
    respondWith(unreadable, json(401, { error: {} }));
    expect(await turn("openai")).toEqual([failure("invalidKey")]);
    expect(sent[1]?.url).toBe("https://api.openai.com/v1/models");
  });

  it("calls an unreadable failure the network's when the model list answers", async () => {
    respondWith(unreadable, json(200, { data: [] }));
    expect(await turn("openai")).toEqual([failure("network")]);
  });

  it("calls it the network's when the model list is unreadable too", async () => {
    respondWith(unreadable, unreadable);
    expect(await turn("openai")).toEqual([failure("network")]);
  });

  it.each<[ProviderErrorKind, number, string]>([
    ["quotaExceeded", 429, "insufficient_quota"],
    ["quotaExceeded", 429, "project_spend_limit_exceeded"],
    ["quotaExceeded", 429, "billing_not_active"],
    ["rateLimited", 429, "rate_limit_exceeded"],
    ["contextTooLong", 400, "context_length_exceeded"],
    ["invalidKey", 400, "invalid_api_key"],
  ])("reads as %s status %i with the code %s", async (kind, status, code) => {
    respondWith(json(status, { error: { code } }));
    expect(await turn("openai")).toEqual([failure(kind)]);
  });

  it.each<[ProviderErrorKind, unknown]>([
    [
      "contextTooLong",
      {
        type: "response.failed",
        response: { error: { code: "context_length_exceeded" } },
      },
    ],
    [
      "providerUnavailable",
      {
        type: "response.failed",
        response: { error: { code: "server_error" } },
      },
    ],
    ["rateLimited", { type: "error", code: "rate_limit_exceeded" }],
    ["quotaExceeded", { type: "error", error: { code: "insufficient_quota" } }],
    [
      "invalidResponse",
      {
        type: "response.incomplete",
        response: { incomplete_details: { reason: "content_filter" } },
      },
    ],
  ])("reads as %s a failure in the stream", async (kind, event) => {
    respondWith(sse(event));
    expect(await turn("openai")).toEqual([failure(kind)]);
  });

  it("fails a call that the output limit cut off", async () => {
    respondWith(
      sse(
        {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            status: "incomplete",
            name: "search",
            arguments: "{}",
          },
        },
        ...DIALECTS.openai.maxTokens,
      ),
    );
    expect(await turn("openai")).toEqual([failure("invalidResponse")]);
  });
});

describe("google requests", () => {
  it("carries the conversation, its results and the tools", async () => {
    respondWith(sse(...DIALECTS.google.end));
    await turn("google", { messages: conversation, tools: deleteTool });

    expect(sent[0]?.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/model-1:streamGenerateContent?alt=sse",
    );
    expect(sent[0]?.headers.get("x-goog-api-key")).toBe("sk-secret");
    expect(sent[0]?.body).toEqual({
      systemInstruction: { parts: [{ text: "指示" }] },
      contents: [
        { role: "user", parts: [{ text: "消して" }] },
        {
          role: "model",
          parts: [
            { text: "確認します" },
            {
              functionCall: { name: "delete", args: { type: "memo", id: "a" } },
            },
            { functionCall: { name: "delete", args: {} } },
          ],
        },
        {
          role: "user",
          parts: [
            {
              functionResponse: { name: "delete", response: { output: "ok" } },
            },
            {
              functionResponse: {
                name: "delete",
                response: { error: expect.stringContaining("まだ消さない") },
              },
            },
          ],
        },
      ],
      tools: [
        {
          functionDeclarations: [
            {
              name: "delete",
              description: deleteTool[0]?.description,
              parametersJsonSchema: deleteTool[0]?.inputSchema,
            },
          ],
        },
      ],
    });
  });

  it.each<[ProviderErrorKind, number, unknown]>([
    ["invalidKey", 400, { details: [{ reason: "API_KEY_INVALID" }] }],
    [
      "quotaExceeded",
      429,
      { details: [{ violations: [{ quotaId: "RequestsPerDayPerProject" }] }] },
    ],
    [
      "rateLimited",
      429,
      { details: [{ violations: [{ quotaId: "RequestsPerMinute" }] }] },
    ],
    ["quotaExceeded", 429, { message: "exceeded its monthly spending cap" }],
    [
      "contextTooLong",
      400,
      {
        message:
          "The input token count (1100000) exceeds the maximum number of tokens allowed (1048576).",
      },
    ],
  ])(
    "reads as %s status %i with its own error",
    async (kind, status, error) => {
      respondWith(json(status, { error }));
      expect(await turn("google")).toEqual([failure(kind)]);
    },
  );

  it("fails a prompt that was blocked", async () => {
    respondWith(sse({ promptFeedback: { blockReason: "SAFETY" } }));
    expect(await turn("google")).toEqual([failure("invalidResponse")]);
  });

  it("reads an error in the stream by its code", async () => {
    respondWith(sse({ error: { code: 429, message: "slow down" } }));
    expect(await turn("google")).toEqual([failure("rateLimited")]);
  });

  it("reads a call that names no arguments", async () => {
    respondWith(
      sse(
        {
          candidates: [
            { content: { parts: [{ functionCall: { name: "list_topics" } }] } },
          ],
        },
        ...DIALECTS.google.end,
      ),
    );
    expect(await turn("google")).toEqual([
      { type: "toolCall", tool: "list_topics", input: {} },
      { type: "finished", reason: "toolUse" },
    ]);
  });

  it("leaves out the model's thoughts", async () => {
    respondWith(
      sse(
        {
          candidates: [
            { content: { parts: [{ text: "考え中", thought: true }] } },
          ],
        },
        ...DIALECTS.google.end,
      ),
    );
    expect(await turn("google")).toEqual([
      { type: "finished", reason: "endTurn" },
    ]);
  });
});
