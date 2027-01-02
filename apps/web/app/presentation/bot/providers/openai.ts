import { isRecord } from "@/presentation/serverFnResult";
import type { ApiKey } from "../apiKey";
import type {
  LlmProviderClient,
  ProviderErrorKind,
  StreamTurnParams,
} from "../llmProviderClient";
import { OPENAI_API_ORIGIN } from "./apiOrigins";
import {
  idsIn,
  listProviderModels,
  type ProviderSignal,
  recordIn,
  streamProviderTurn,
  toolCallSignal,
} from "./stream";
import { type Turn, toTurns } from "./turns";

const headersOf = (apiKey: ApiKey) => ({
  authorization: `Bearer ${apiKey.reveal()}`,
});

const QUOTA_CODE =
  /^(insufficient_quota|billing_not_active|credit_balance_exhausted|.*(spend|usage)_limit_exceeded)$/;

function classifyCode(code: unknown, status: number | null): ProviderErrorKind {
  const known = typeof code === "string" ? code : "";
  if (status === 401 || status === 403 || known === "invalid_api_key") {
    return "invalidKey";
  }
  if (QUOTA_CODE.test(known)) return "quotaExceeded";
  if (known === "context_length_exceeded") return "contextTooLong";
  if (status === 429 || known === "rate_limit_exceeded") return "rateLimited";
  return "providerUnavailable";
}

const classify = (status: number, body: unknown): ProviderErrorKind =>
  classifyCode(recordIn(body, "error")?.code, status);

const INVALID: readonly ProviderSignal[] = [
  { type: "failed", kind: "invalidResponse" },
];

function read(
  event: Readonly<Record<string, unknown>>,
): readonly ProviderSignal[] {
  switch (event.type) {
    case "response.output_text.delta":
      return typeof event.delta === "string"
        ? [{ type: "textDelta", text: event.delta }]
        : INVALID;
    case "response.output_item.done": {
      const item = recordIn(event, "item");
      if (item?.type !== "function_call") return [];
      // Cut off by the output limit, or arguments of another shape.
      return item.status === "incomplete" || typeof item.arguments !== "string"
        ? INVALID
        : [toolCallSignal(item.name, item.arguments)];
    }
    case "response.refusal.delta":
    case "response.refusal.done":
      return INVALID;
    case "response.completed":
      return [{ type: "finished", reason: "endTurn" }];
    case "response.incomplete": {
      const details = recordIn(
        recordIn(event, "response"),
        "incomplete_details",
      );
      return details?.reason === "max_output_tokens"
        ? [{ type: "finished", reason: "maxTokens" }]
        : INVALID;
    }
    case "response.failed": {
      const error = recordIn(recordIn(event, "response"), "error");
      return [{ type: "failed", kind: classifyCode(error?.code, null) }];
    }
    case "error": {
      const error = recordIn(event, "error") ?? event;
      return [{ type: "failed", kind: classifyCode(error.code, null) }];
    }
    default:
      return [];
  }
}

function toInputItems(turn: Turn): readonly unknown[] {
  if (turn.role === "user") {
    return [
      ...turn.toolResults.map(({ callId, content }) => ({
        type: "function_call_output",
        call_id: callId,
        output: content,
      })),
      ...(turn.texts.length === 0
        ? []
        : [{ role: "user", content: turn.texts.join("\n\n") }]),
    ];
  }
  return [
    ...(turn.text.trim() === ""
      ? []
      : [{ role: "assistant", content: turn.text }]),
    ...turn.toolCalls.map(({ callId, tool, input }) => ({
      type: "function_call",
      call_id: callId,
      name: tool,
      arguments: input,
    })),
  ];
}

function toRequestBody(params: StreamTurnParams) {
  return {
    model: params.model,
    stream: true,
    // Otherwise OpenAI keeps the conversation for later retrieval.
    store: false,
    instructions: params.systemPrompt,
    input: toTurns(params).flatMap(toInputItems),
    ...(params.tools.length === 0
      ? {}
      : {
          tools: params.tools.map(({ name, description, inputSchema }) => ({
            type: "function",
            name,
            description,
            parameters: inputSchema,
            strict: false,
          })),
        }),
  };
}

export const openaiClient: LlmProviderClient = {
  provider: "openai",
  apiOrigin: OPENAI_API_ORIGIN,

  listModels: (apiKey, signal) =>
    listProviderModels(signal, {
      request: {
        url: `${OPENAI_API_ORIGIN}/v1/models`,
        headers: headersOf(apiKey),
      },
      classify,
      readIds: (body) => (isRecord(body) ? idsIn(body.data, "id") : null),
    }),

  streamTurn: (params) =>
    streamProviderTurn(params, {
      request: {
        url: `${OPENAI_API_ORIGIN}/v1/responses`,
        headers: headersOf(params.apiKey),
        body: toRequestBody(params),
      },
      classify,
      read,
      // A refused key's response carries no CORS header here, so the page
      // sees no more than a network failure; the model list does say.
      classifyUnreadable: async () => {
        const listed = await openaiClient.listModels(
          params.apiKey,
          params.signal,
        );
        return listed.ok ? "network" : listed.error.kind;
      },
    }),
};
