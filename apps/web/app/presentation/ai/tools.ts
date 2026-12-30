import { AI_OPERATION_DESCRIPTIONS } from "@repo/core/application/ai/description";
import { executeAiOperation } from "@repo/core/application/ai/executeAiOperation";
import {
  AI_OPERATION_INPUT_SCHEMAS,
  type AiOperationInput,
  aiOperationInputJsonSchema,
} from "@repo/core/application/ai/inputSchema";
import type { AiToolContainer } from "@repo/core/application/di/aiToolContainer";
import type { AiClientActorDto } from "@repo/core/application/identity/actorDto";
import {
  AiOperation,
  type AiOperationName,
} from "@repo/core/domain/identity/valueObject";

/**
 * The allow-list of the AI API: the operations of the catalogue
 * (`spec/domains/identity.md` AiOperationCatalog) and nothing else. An AI
 * token reaches the User Data object by an operation's name only, and the
 * actor it hands over is an `AiClientActorDto`, which no human-only usecase
 * accepts.
 */
export const AI_TOOL_NAMES = AiOperation.names;

export type AiToolName = AiOperationName;

export type AiToolContext = Readonly<{
  container: AiToolContainer;
  userId: string;
  /** Never a `UserActor`: the human-only usecases refuse this at the type level. */
  actor: AiClientActorDto;
}>;

type AiToolAnnotations = Readonly<{
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
}>;

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
};
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};
const WRITE_IDEMPOTENT = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
};
const DELETE = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
};

const ANNOTATIONS: Readonly<Record<AiToolName, AiToolAnnotations>> = {
  search: READ,
  get: READ,
  list_topics: READ,
  recent_memos: READ,
  post_memo: WRITE,
  update_memo: WRITE_IDEMPOTENT,
  create_topic: WRITE,
  update_topic: WRITE_IDEMPOTENT,
  create_document: WRITE,
  edit_document: WRITE,
  delete: DELETE,
};

export function isAiToolName(value: string): value is AiToolName {
  return (AI_TOOL_NAMES as readonly string[]).includes(value);
}

/** What `tools/list` and `GET /api/ai` publish of one tool. */
export function describeTool(name: AiToolName) {
  return {
    name,
    description: AI_OPERATION_DESCRIPTIONS[name],
    inputSchema: aiOperationInputJsonSchema(name),
    annotations: ANNOTATIONS[name],
  };
}

export function parseToolInput(name: AiToolName, raw: unknown) {
  return AI_OPERATION_INPUT_SCHEMAS[name].safeParse(raw);
}

export function runTool<N extends AiToolName>(
  { container, userId, actor }: AiToolContext,
  name: N,
  input: AiOperationInput<N>,
): Promise<unknown> {
  return executeAiOperation({
    container,
    input: { userId, name, input, actor },
  });
}
