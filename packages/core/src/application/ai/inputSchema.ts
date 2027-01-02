import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import { z } from "zod";

// Transport bounds only (DoS); the business rules live in the value objects.
const id = z.string().min(1).max(128);

/** The one definition of what each AI operation takes; MCP, REST and the bot share it (`spec/usecases/ai-operations.md`). */
export const AI_OPERATION_INPUT_SCHEMAS = {
  search: z.object({
    keyword: z.string().min(1).max(500),
    topicId: id.optional(),
    cursor: z.string().min(1).max(20_000).optional(),
    limit: z.number().int().min(1).max(100).default(20),
  }),
  get: z.object({ type: z.enum(["memo", "document"]), id }),
  list_topics: z.object({}),
  recent_memos: z.object({
    limit: z.number().int().min(1).max(100).default(20),
  }),
  post_memo: z.object({ body: z.string().max(40_000) }),
  update_memo: z.object({ id, body: z.string().max(40_000) }),
  create_topic: z.object({
    name: z.string().max(1_000),
    description: z.string().max(4_000).nullable().optional(),
  }),
  update_topic: z
    .object({
      id,
      name: z.string().max(1_000).optional(),
      description: z.string().max(4_000).nullable().optional(),
      archived: z.boolean().optional(),
    })
    .refine(
      (v) =>
        v.name !== undefined ||
        v.description !== undefined ||
        v.archived !== undefined,
      { message: "name, description or archived is required" },
    ),
  create_document: z.object({
    topicId: id,
    title: z.string().max(1_000),
    body: z.string().max(800_000),
    sourceMemoIds: z.array(id).max(200).default([]),
    changeReason: z.string().max(1_000).optional(),
  }),
  edit_document: z
    .object({
      id,
      changeReason: z.string().min(1).max(1_000),
      mode: z.enum(["patch", "replaceAll"]).default("patch"),
      patches: z
        .array(
          z.object({
            oldText: z.string().max(800_000),
            newText: z.string().max(800_000),
          }),
        )
        .max(200)
        .optional(),
      body: z.string().max(800_000).optional(),
    })
    .refine(
      (v) =>
        v.mode === "patch" ? v.patches !== undefined : v.body !== undefined,
      {
        message:
          'mode "patch" requires patches; mode "replaceAll" requires body',
      },
    ),
  delete: z.object({ type: z.enum(["memo", "document", "topic"]), id }),
} as const satisfies Record<AiOperationName, z.ZodType>;

export type AiOperationInput<N extends AiOperationName> = z.output<
  (typeof AI_OPERATION_INPUT_SCHEMAS)[N]
>;

export type CheckedAiOperationInput<N extends AiOperationName> =
  | Readonly<{ conformance: "conforms"; input: AiOperationInput<N> }>
  | Readonly<{ conformance: "violates"; violation: string }>;

/** For a caller that records a violation, summarised, instead of refusing it. */
export function checkAiOperationInput<N extends AiOperationName>(
  name: N,
  value: unknown,
): CheckedAiOperationInput<N> {
  const parsed = AI_OPERATION_INPUT_SCHEMAS[name].safeParse(value);
  if (parsed.success) {
    return {
      conformance: "conforms",
      input: parsed.data as AiOperationInput<N>,
    };
  }
  return {
    conformance: "violates",
    violation: parsed.error.issues
      .map(({ path, message }) =>
        path.length === 0 ? message : `${path.join(".")}: ${message}`,
      )
      .join("; "),
  };
}

/** The JSON Schema an AI client or a model is shown. */
export function aiOperationInputJsonSchema(
  name: AiOperationName,
): Record<string, unknown> {
  return z.toJSONSchema(AI_OPERATION_INPUT_SCHEMAS[name], {
    target: "draft-7",
    io: "input",
  }) as Record<string, unknown>;
}
