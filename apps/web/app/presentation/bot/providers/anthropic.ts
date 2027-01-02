import { isRecord } from "@/presentation/serverFnResult";
import type { ApiKey } from "../apiKey";
import type {
  LlmProviderClient,
  ProviderErrorKind,
  StreamTurnParams,
} from "../llmProviderClient";
import { ANTHROPIC_API_ORIGIN } from "./apiOrigins";
import {
  idsIn,
  listProviderModels,
  type ProviderSignal,
  recordIn,
  streamProviderTurn,
  toolCallSignal,
} from "./stream";
import { type Turn, toolCallArguments, toTurns } from "./turns";

const API_VERSION = "2026-10-21";
/** Every family fog allows accepts this much output. */
const MAX_OUTPUT_TOKENS = 64_000;

const headersOf = (apiKey: ApiKey) => ({
  "x-api-key": apiKey.reveal(),
  "anthropic-version": API_VERSION,
  "anthropic-dangerous-direct-browser-access": "true",
});

function classify(status: number, body: unknown): ProviderErrorKind {
  return classifyError(recordIn(body, "error"), status);
}

function classifyError(
  error: Readonly<Record<string, unknown>> | null,
  status: number | null,
): ProviderErrorKind {
  const type = error?.type;
  if (
    status === 401 ||
    status === 403 ||
    type === "authentication_error" ||
    type === "permission_error"
  ) {
    return "invalidKey";
  }
  if (status === 402 || type === "billing_error") return "quotaExceeded";
  if (status === 429 || type === "rate_limit_error") {
    return recordIn(error, "details")?.error_code ===
      "enforced_spend_limit_reached"
      ? "quotaExceeded"
      : "rateLimited";
  }
  // An oversized prompt has no code of its own, only this wording.
  if (
    status === 413 ||
    type === "request_too_large" ||
    (typeof error?.message === "string" &&
      /prompt is too long/i.test(error.message))
  ) {
    return "contextTooLong";
  }
  return "providerUnavailable";
}

const FINISH_REASONS: Readonly<
  Record<string, "endTurn" | "toolUse" | "maxTokens">
> = {
  end_turn: "endTurn",
  stop_sequence: "endTurn",
  tool_use: "toolUse",
  max_tokens: "maxTokens",
  model_context_window_exceeded: "maxTokens",
};

function createReader() {
  let stopReason: string | null = null;
  const openCalls = new Map<unknown, { tool: unknown; json: string }>();
  return (event: Readonly<Record<string, unknown>>): ProviderSignal[] => {
    switch (event.type) {
      case "content_block_start": {
        const block = recordIn(event, "content_block");
        if (block?.type === "tool_use") {
          openCalls.set(event.index, { tool: block.name, json: "" });
        }
        return [];
      }
      case "content_block_delta": {
        const delta = recordIn(event, "delta");
        if (delta?.type === "text_delta" && typeof delta.text === "string") {
          return [{ type: "textDelta", text: delta.text }];
        }
        const call = openCalls.get(event.index);
        if (
          call !== undefined &&
          delta?.type === "input_json_delta" &&
          typeof delta.partial_json === "string"
        ) {
          call.json += delta.partial_json;
        }
        return [];
      }
      case "content_block_stop": {
        const call = openCalls.get(event.index);
        if (call === undefined) return [];
        openCalls.delete(event.index);
        return [toolCallSignal(call.tool, call.json)];
      }
      case "message_delta": {
        const reason = recordIn(event, "delta")?.stop_reason;
        if (typeof reason === "string") stopReason = reason;
        return [];
      }
      case "message_stop": {
        const reason =
          stopReason !== null && Object.hasOwn(FINISH_REASONS, stopReason)
            ? FINISH_REASONS[stopReason]
            : undefined;
        return reason === undefined || openCalls.size > 0
          ? [{ type: "failed", kind: "invalidResponse" }]
          : [{ type: "finished", reason }];
      }
      case "error":
        return [
          {
            type: "failed",
            kind: classifyError(recordIn(event, "error"), null),
          },
        ];
      default:
        return [];
    }
  };
}

function toMessage(turn: Turn) {
  if (turn.role === "user") {
    return {
      role: "user",
      content: [
        ...turn.toolResults.map(({ callId, content, isError }) => ({
          type: "tool_result",
          tool_use_id: callId,
          content,
          ...(isError ? { is_error: true } : {}),
        })),
        ...turn.texts.map((text) => ({ type: "text", text })),
      ],
    };
  }
  return {
    role: "assistant",
    content: [
      ...(turn.text.trim() === "" ? [] : [{ type: "text", text: turn.text }]),
      ...turn.toolCalls.map(({ callId, tool, input }) => ({
        type: "tool_use",
        id: callId,
        name: tool,
        input: toolCallArguments(input),
      })),
    ],
  };
}

function toRequestBody(params: StreamTurnParams) {
  return {
    model: params.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    stream: true,
    system: params.systemPrompt,
    messages: toTurns(params).map(toMessage),
    ...(params.tools.length === 0
      ? {}
      : {
          tools: params.tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            input_schema: inputSchema,
          })),
          // The loop sends the conversation again with every tool result.
          cache_control: { type: "ephemeral" },
        }),
  };
}

export const anthropicClient: LlmProviderClient = {
  provider: "anthropic",
  apiOrigin: ANTHROPIC_API_ORIGIN,

  listModels: (apiKey, signal) =>
    listProviderModels(signal, {
      request: {
        url: `${ANTHROPIC_API_ORIGIN}/v1/models?limit=1000`,
        headers: headersOf(apiKey),
      },
      classify,
      readIds: (body) => (isRecord(body) ? idsIn(body.data, "id") : null),
    }),

  streamTurn: (params) =>
    streamProviderTurn(params, {
      request: {
        url: `${ANTHROPIC_API_ORIGIN}/v1/messages`,
        headers: headersOf(params.apiKey),
        body: toRequestBody(params),
      },
      classify,
      read: createReader(),
    }),
};
