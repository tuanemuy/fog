import { isRecord } from "@/presentation/serverFnResult";
import type { ApiKey } from "../apiKey";
import type {
  LlmProviderClient,
  ProviderErrorKind,
  StreamTurnParams,
} from "../llmProviderClient";
import { GOOGLE_API_ORIGIN } from "./apiOrigins";
import {
  idsIn,
  listProviderModels,
  type ProviderSignal,
  recordIn,
  streamProviderTurn,
} from "./stream";
import { type Turn, toolCallArguments, toTurns } from "./turns";

const headersOf = (apiKey: ApiKey) => ({ "x-goog-api-key": apiKey.reveal() });

function classify(status: number, body: unknown): ProviderErrorKind {
  const error = recordIn(body, "error");
  const details = recordsIn(error?.details);
  const message = typeof error?.message === "string" ? error.message : "";
  if (
    status === 401 ||
    status === 403 ||
    details.some(({ reason }) => reason === "API_KEY_INVALID")
  ) {
    return "invalidKey";
  }
  if (status === 429) {
    // Waiting a minute lifts a rate; a day's quota or a spending cap it does not.
    const quotaIds = details.flatMap(({ violations }) =>
      recordsIn(violations).map(({ quotaId }) => String(quotaId)),
    );
    return quotaIds.some((id) => /PerDay|Daily/.test(id)) ||
      /spending cap/i.test(message)
      ? "quotaExceeded"
      : "rateLimited";
  }
  // An oversized prompt has no code of its own, only this wording.
  if (/token count.*exceeds/is.test(message)) return "contextTooLong";
  return "providerUnavailable";
}

const recordsIn = (list: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(list) ? list.filter(isRecord) : [];

const INVALID: ProviderSignal = { type: "failed", kind: "invalidResponse" };

function read(event: Readonly<Record<string, unknown>>): ProviderSignal[] {
  const error = recordIn(event, "error");
  if (error !== null) {
    const status = error.code;
    return [
      {
        type: "failed",
        kind: classify(typeof status === "number" ? status : 0, event),
      },
    ];
  }
  if (recordIn(event, "promptFeedback")?.blockReason !== undefined) {
    return [INVALID];
  }
  const candidates = event.candidates;
  const candidate: unknown = Array.isArray(candidates) ? candidates[0] : null;
  if (!isRecord(candidate)) return [];
  const parts = recordIn(candidate, "content")?.parts;
  const signals: ProviderSignal[] = Array.isArray(parts)
    ? parts.flatMap(readPart)
    : [];
  const reason = candidate.finishReason;
  if (reason === undefined) return signals;
  signals.push(
    reason === "STOP"
      ? { type: "finished", reason: "endTurn" }
      : reason === "MAX_TOKENS"
        ? { type: "finished", reason: "maxTokens" }
        : INVALID,
  );
  return signals;
}

function readPart(part: unknown): ProviderSignal[] {
  if (!isRecord(part) || part.thought === true) return [];
  const call = recordIn(part, "functionCall");
  if (call !== null) {
    return typeof call.name === "string"
      ? [{ type: "toolCall", tool: call.name, input: call.args ?? {} }]
      : [INVALID];
  }
  return typeof part.text === "string"
    ? [{ type: "textDelta", text: part.text }]
    : [];
}

function toContent(turn: Turn) {
  if (turn.role === "user") {
    return {
      role: "user",
      parts: [
        ...turn.toolResults.map(({ tool, content, isError }) => ({
          functionResponse: {
            name: tool,
            response: isError ? { error: content } : { output: content },
          },
        })),
        ...turn.texts.map((text) => ({ text })),
      ],
    };
  }
  return {
    role: "model",
    parts: [
      ...(turn.text.trim() === "" ? [] : [{ text: turn.text }]),
      ...turn.toolCalls.map(({ tool, input }) => ({
        functionCall: { name: tool, args: toolCallArguments(input) },
      })),
    ],
  };
}

function toRequestBody(params: StreamTurnParams) {
  return {
    systemInstruction: { parts: [{ text: params.systemPrompt }] },
    contents: toTurns(params).map(toContent),
    ...(params.tools.length === 0
      ? {}
      : {
          tools: [
            {
              functionDeclarations: params.tools.map(
                ({ name, description, inputSchema }) => ({
                  name,
                  description,
                  parametersJsonSchema: inputSchema,
                }),
              ),
            },
          ],
        }),
  };
}

export const googleClient: LlmProviderClient = {
  provider: "google",
  apiOrigin: GOOGLE_API_ORIGIN,

  listModels: (apiKey, signal) =>
    listProviderModels(signal, {
      request: {
        url: `${GOOGLE_API_ORIGIN}/v1beta/models?pageSize=1000`,
        headers: headersOf(apiKey),
      },
      classify,
      readIds: (body) =>
        isRecord(body)
          ? (idsIn(body.models, "name")?.map((name) =>
              name.replace(/^models\//, ""),
            ) ?? null)
          : null,
    }),

  streamTurn: (params) =>
    streamProviderTurn(params, {
      request: {
        url: `${GOOGLE_API_ORIGIN}/v1beta/models/${encodeURIComponent(params.model)}:streamGenerateContent?alt=sse`,
        headers: headersOf(params.apiKey),
        body: toRequestBody(params),
      },
      classify,
      read,
    }),
};
