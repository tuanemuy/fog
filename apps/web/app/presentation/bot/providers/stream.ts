import { ModelName } from "@repo/core/domain/bot/valueObject";
import { isBusinessRuleError } from "@repo/core/domain/error";
import { isRecord } from "@/presentation/serverFnResult";
import type {
  ListModelsResult,
  ProviderError,
  ProviderErrorKind,
  StreamTurnParams,
  TurnEvent,
} from "../llmProviderClient";

type FinishReason = Extract<TurnEvent, { type: "finished" }>["reason"];

/** What one provider event says. `null` for one that says nothing here. */
export type ProviderSignal =
  | Readonly<{ type: "textDelta"; text: string }>
  | Readonly<{ type: "toolCall"; tool: string; input: unknown }>
  | Readonly<{ type: "finished"; reason: FinishReason }>
  | Readonly<{ type: "failed"; kind: ProviderErrorKind }>;

export type ProviderRequest = Readonly<{
  url: string;
  headers: Readonly<Record<string, string>>;
  body?: unknown;
}>;

/** Thrown between the reader and `streamTurn` below, never out of a client. */
class UnreadableEvent extends Error {}

function send(
  { url, headers, body }: ProviderRequest,
  signal: AbortSignal,
): Promise<Response> {
  return fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Each `data:` payload of a server-sent event stream, parsed. */
async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];
  function* drain(final: boolean): Generator<unknown> {
    const lines = buffer.split(/\r\n|\n|\r(?!$)/);
    buffer = final ? "" : (lines.pop() ?? "");
    for (const line of final ? [...lines, ""] : lines) {
      if (line.startsWith("data:")) {
        data.push(line.slice(5).replace(/^ /, ""));
        continue;
      }
      if (line !== "" || data.length === 0) continue;
      const payload = data.join("\n");
      data = [];
      if (payload === "[DONE]") continue;
      try {
        yield JSON.parse(payload);
      } catch {
        throw new UnreadableEvent();
      }
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      yield* drain(done);
      if (done) return;
    }
  } finally {
    // A consumer that stops early leaves the provider generating otherwise.
    reader.cancel().catch(() => undefined);
  }
}

const failed = (kind: ProviderErrorKind): TurnEvent => ({
  type: "failed",
  error: { kind },
});

/**
 * One streamed model call, with what every provider shares: the failures
 * below HTTP, a call of a tool that was not offered, and how a turn ends.
 */
export async function* streamProviderTurn(
  { signal, tools }: Pick<StreamTurnParams, "signal" | "tools">,
  provider: Readonly<{
    request: ProviderRequest;
    classify: (status: number, body: unknown) => ProviderErrorKind;
    /** Reads one event; made anew for each turn, so it may keep state. */
    read: (
      event: Readonly<Record<string, unknown>>,
    ) => readonly ProviderSignal[];
    /** No response came that the browser lets a page read. */
    classifyUnreadable?: () => Promise<ProviderErrorKind>;
  }>,
): AsyncGenerator<TurnEvent> {
  let response: Response;
  try {
    response = await send(provider.request, signal);
  } catch {
    if (signal.aborted) return;
    const kind = (await provider.classifyUnreadable?.()) ?? "network";
    if (!signal.aborted) yield failed(kind);
    return;
  }
  if (!response.ok) {
    const kind = provider.classify(response.status, await readJson(response));
    if (!signal.aborted) yield failed(kind);
    return;
  }
  if (response.body === null) {
    yield failed("invalidResponse");
    return;
  }

  let called = false;
  try {
    for await (const event of readEvents(response.body)) {
      if (signal.aborted) return;
      if (!isRecord(event)) throw new UnreadableEvent();
      for (const read of provider.read(event)) {
        switch (read.type) {
          case "textDelta":
            if (read.text.length > 0) yield read;
            break;
          case "toolCall":
            if (!tools.some(({ name }) => name === read.tool)) {
              yield failed("invalidResponse");
              return;
            }
            called = true;
            yield read;
            break;
          case "failed":
            yield failed(read.kind);
            return;
          case "finished":
            yield finish(read.reason, called);
            return;
        }
        if (signal.aborted) return;
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    yield failed(
      error instanceof UnreadableEvent ? "invalidResponse" : "network",
    );
    return;
  }
  // The connection closed before the provider said the turn was over.
  if (!signal.aborted) yield failed("network");
}

function finish(reason: FinishReason, called: boolean): TurnEvent {
  if (reason === "maxTokens") return { type: "finished", reason };
  if (called) return { type: "finished", reason: "toolUse" };
  return reason === "toolUse"
    ? failed("invalidResponse")
    : { type: "finished", reason: "endTurn" };
}

/** Parses a tool call's arguments; an unfinished or malformed one fails the turn. */
export function toolCallSignal(tool: unknown, json: string): ProviderSignal {
  if (typeof tool !== "string") {
    return { type: "failed", kind: "invalidResponse" };
  }
  try {
    const input: unknown = json.trim() === "" ? {} : JSON.parse(json);
    return { type: "toolCall", tool, input };
  } catch {
    return { type: "failed", kind: "invalidResponse" };
  }
}

export async function listProviderModels(
  signal: AbortSignal,
  provider: Readonly<{
    request: ProviderRequest;
    classify: (status: number, body: unknown) => ProviderErrorKind;
    /** The model ids of a page, or `null` for a body of another shape. */
    readIds: (body: unknown) => readonly string[] | null;
  }>,
): Promise<ListModelsResult> {
  const refused = (kind: ProviderErrorKind) => ({
    ok: false as const,
    error: { kind } satisfies ProviderError,
  });
  let response: Response;
  try {
    response = await send(provider.request, signal);
  } catch {
    return refused("network");
  }
  const body = await readJson(response);
  if (!response.ok) return refused(provider.classify(response.status, body));
  const ids = provider.readIds(body);
  return ids === null
    ? refused("invalidResponse")
    : { ok: true, models: ids.flatMap(toModelNames) };
}

/** An id fog could not record is no choice, and no reason to lose the others. */
function toModelNames(id: string): readonly ModelName[] {
  try {
    return [ModelName.create(id)];
  } catch (error) {
    if (isBusinessRuleError(error)) return [];
    throw error;
  }
}

/** The strings under `key` in a list of records. */
export function idsIn(list: unknown, key: string): readonly string[] | null {
  if (!Array.isArray(list)) return null;
  return list.flatMap((item: unknown) => {
    const id = isRecord(item) ? item[key] : undefined;
    return typeof id === "string" ? [id] : [];
  });
}

export function recordIn(
  value: unknown,
  key: string,
): Readonly<Record<string, unknown>> | null {
  const child = isRecord(value) ? value[key] : undefined;
  return isRecord(child) ? child : null;
}
