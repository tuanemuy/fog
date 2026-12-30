import type { ToolCallInput } from "@repo/core/domain/bot/valueObject";
import { headOfCodePoints } from "@repo/core/domain/common/text";
import type { Versioned } from "@repo/core/domain/common/transactionalRepository";
import { isBusinessRuleError } from "@repo/core/domain/error";
import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import type {
  ActiveDocument,
  LiveTopic,
} from "@repo/core/domain/knowledge/entity";
import { DocumentId, TopicId } from "@repo/core/domain/knowledge/valueObject";
import type { ActiveMemo } from "@repo/core/domain/memo/entity";
import { MemoId } from "@repo/core/domain/memo/valueObject";
import type { UserDataUnitOfWorkContext } from "../execution/unitOfWork";
import type { AiClientActorDto } from "../identity/actorDto";
import {
  createDocumentProcedure,
  requireTopicAndSources,
} from "../knowledge/createDocument";
import { createTopicProcedure } from "../knowledge/createTopic";
import { editDocumentByAiProcedure } from "../knowledge/editDocumentByAi";
import { getDocumentProcedure } from "../knowledge/getDocument";
import { listTopicsProcedure } from "../knowledge/listTopics";
import {
  blankToNull,
  documentNotFound,
  topicNotFound,
} from "../knowledge/shared";
import { trashDocumentProcedure } from "../knowledge/trashDocument";
import { trashTopicProcedure } from "../knowledge/trashTopic";
import { updateTopicProcedure } from "../knowledge/updateTopic";
import type { TopicView } from "../knowledge/view";
import { memoNotFound } from "../memo/editMemo";
import { getMemoProcedure } from "../memo/getMemo";
import { postMemoProcedure } from "../memo/postMemo";
import { recentMemosProcedure } from "../memo/recentMemos";
import { softDeleteMemoProcedure } from "../memo/softDeleteMemo";
import { updateMemoByAiProcedure } from "../memo/updateMemoByAi";
import { searchProcedure } from "../search/search";
import {
  AI_OPERATION_INPUT_SCHEMAS,
  type AiOperationInput,
} from "./inputSchema";

/** What the entry resolved before it opened the unit of work. */
export type AiOperationCall = Readonly<{
  userId: string;
  /** Never a `UserActorDto`: the human-only procedures refuse this type. */
  actor: AiClientActorDto;
  now: Date;
  nextId: () => string;
}>;

type ItemRef = Readonly<{ type: "memo" | "document" | "topic"; id: string }>;

type Operation<N extends AiOperationName> = Readonly<{
  run(
    ctx: UserDataUnitOfWorkContext,
    input: AiOperationInput<N>,
    call: AiOperationCall,
  ): unknown;
  /**
   * The items the input points at, looked up as `run` looks them up and
   * throwing what it throws; the answer is the `version` of the one an
   * approval is checked against.
   */
  observe?(
    ctx: UserDataUnitOfWorkContext,
    input: AiOperationInput<N>,
  ): number | null;
  /** The same items by id, in the input's order. */
  references?(input: AiOperationInput<N>): readonly ItemRef[];
}>;

function requireMemo(
  ctx: UserDataUnitOfWorkContext,
  id: string,
): Versioned<ActiveMemo> {
  const found = ctx.memoRepository.findById(MemoId.create(id));
  if (found === null) throw memoNotFound();
  return found;
}

function requireDocument(
  ctx: UserDataUnitOfWorkContext,
  id: string,
): Versioned<ActiveDocument> {
  const found = ctx.documentRepository.findById(DocumentId.create(id));
  if (found === null) throw documentNotFound();
  return found;
}

function requireTopic(
  ctx: UserDataUnitOfWorkContext,
  id: string,
): Versioned<LiveTopic> {
  const found = ctx.topicRepository.findById(TopicId.create(id));
  if (found === null) throw topicNotFound();
  return found;
}

function topicOutput(topic: TopicView) {
  return {
    id: topic.id,
    name: topic.name,
    description: topic.description,
    status: topic.status,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
  };
}

/** The one table from an operation's name to what runs it (`spec/usecases/ai-operations.md`). */
const OPERATIONS: Readonly<{ [N in AiOperationName]: Operation<N> }> = {
  search: {
    run(ctx, input) {
      const page = searchProcedure(ctx, {
        keyword: input.keyword,
        topicId: input.topicId ?? null,
        cursor: input.cursor ?? null,
        limit: input.limit,
      });
      // `topicName` is the human screen's convenience; the AI gets the id.
      return {
        items: page.items.map((item) =>
          item.type === "memo"
            ? {
                type: "memo",
                id: item.id,
                snippet: item.snippet,
                timestamp: item.timestamp,
                sourceOfDocumentIds: item.sourceOfDocumentIds,
              }
            : {
                type: "document",
                id: item.id,
                snippet: item.snippet,
                timestamp: item.timestamp,
                topicId: item.topicId,
                sourceMemoIds: item.sourceMemoIds,
              },
        ),
        count: page.count,
        nextCursor: page.nextCursor,
      };
    },
  },

  get: {
    run(ctx, input) {
      if (input.type === "memo") {
        const memo = getMemoProcedure(ctx, input.id);
        return {
          type: "memo",
          id: memo.id,
          body: memo.body,
          postedAt: memo.postedAt,
          updatedAt: memo.updatedAt,
          latestRevisionNumber: memo.latestRevisionNumber,
        };
      }
      const document = getDocumentProcedure(ctx, input.id);
      return {
        type: "document",
        id: document.id,
        topicId: document.topicId,
        title: document.title,
        body: document.body,
        latestRevision: document.latestRevision,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      };
    },
  },

  list_topics: {
    run(ctx) {
      // Archived topics stay discoverable: `update_topic` un-archives by id.
      const { topics } = listTopicsProcedure(ctx, { includeArchived: true });
      return {
        topics: topics.map((topic) => ({
          ...topicOutput(topic),
          documents: topic.documents,
        })),
      };
    },
  },

  recent_memos: {
    run: (ctx, input) => recentMemosProcedure(ctx, { limit: input.limit }),
  },

  post_memo: {
    run(ctx, input, { actor, userId, nextId, now }) {
      const memo = postMemoProcedure(
        ctx,
        { body: input.body, actor, userId },
        nextId(),
        now,
      );
      return {
        memo: { id: memo.id, body: memo.body, postedAt: memo.postedAt },
      };
    },
  },

  update_memo: {
    run: (ctx, input, { actor, now }) =>
      updateMemoByAiProcedure(
        ctx,
        { memoId: input.id, body: input.body, actor },
        now,
      ),
    observe: (ctx, input) => requireMemo(ctx, input.id).entity.version,
    references: (input) => [{ type: "memo", id: input.id }],
  },

  create_topic: {
    run: (ctx, input, { userId, nextId, now }) =>
      topicOutput(
        createTopicProcedure(
          ctx,
          { name: input.name, description: input.description ?? null, userId },
          nextId(),
          now,
        ),
      ),
  },

  update_topic: {
    run: (ctx, input, { now }) =>
      topicOutput(
        updateTopicProcedure(
          ctx,
          {
            topicId: input.id,
            ...(input.name !== undefined && { name: input.name }),
            ...(input.description !== undefined && {
              description: input.description,
            }),
            ...(input.archived !== undefined && { archived: input.archived }),
          },
          now,
        ),
      ),
    observe: (ctx, input) => requireTopic(ctx, input.id).entity.version,
    references: (input) => [{ type: "topic", id: input.id }],
  },

  create_document: {
    run(ctx, input, { actor, userId, nextId, now }) {
      const document = createDocumentProcedure(
        ctx,
        {
          actor,
          topicId: input.topicId,
          title: input.title,
          body: input.body,
          sourceMemoIds: input.sourceMemoIds,
          changeReason: blankToNull(input.changeReason),
          userId,
        },
        { documentId: nextId(), revisionId: nextId() },
        now,
      );
      return {
        id: document.id,
        topicId: document.topicId,
        title: document.title,
        body: document.body,
        latestRevision: document.latestRevision,
        sourceMemoIds: document.sourceMemoIds,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      };
    },
    observe(ctx, input) {
      requireTopicAndSources(ctx, input);
      return null;
    },
    references: (input) => [
      { type: "topic", id: input.topicId },
      ...[...new Set(input.sourceMemoIds)].map(
        (id) => ({ type: "memo", id }) as const,
      ),
    ],
  },

  edit_document: {
    run: (ctx, input, { actor, nextId, now }) =>
      editDocumentByAiProcedure(
        ctx,
        {
          actor,
          documentId: input.id,
          edit:
            input.mode === "replaceAll"
              ? { mode: "replaceAll", body: input.body ?? "" }
              : { mode: "patch", patches: input.patches ?? [] },
          changeReason: input.changeReason,
        },
        nextId(),
        now,
      ),
    observe: (ctx, input) => requireDocument(ctx, input.id).entity.version,
    references: (input) => [{ type: "document", id: input.id }],
  },

  delete: {
    run(ctx, { type, id }, { now }) {
      switch (type) {
        case "memo":
          softDeleteMemoProcedure(ctx, id, now);
          return { type, id, trashed: true };
        case "document":
          trashDocumentProcedure(ctx, id, now);
          return { type, id, trashed: true };
        case "topic": {
          const { trashedDocumentIds } = trashTopicProcedure(ctx, id, now);
          return { type, id, trashed: true, trashedDocumentIds };
        }
      }
    },
    observe(ctx, { type, id }) {
      switch (type) {
        case "memo":
          return requireMemo(ctx, id).entity.version;
        case "document":
          return requireDocument(ctx, id).entity.version;
        case "topic":
          return requireTopic(ctx, id).entity.version;
      }
    },
    references: (input) => [input],
  },
};

/** Runs an operation inside the entry's unit of work; it opens none itself. */
export function dispatchAiOperation<N extends AiOperationName>(
  ctx: UserDataUnitOfWorkContext,
  name: N,
  input: AiOperationInput<N>,
  call: AiOperationCall,
): unknown {
  return OPERATIONS[name].run(ctx, input, call);
}

/**
 * The `version` an approval of this call will be checked against, or `null`
 * for an operation that is checked against none. An item that is missing
 * throws what the operation itself would throw.
 */
export function observeTarget<N extends AiOperationName>(
  ctx: UserDataUnitOfWorkContext,
  name: N,
  input: AiOperationInput<N>,
): number | null {
  return OPERATIONS[name].observe?.(ctx, input) ?? null;
}

export const REFERENCED_MEMO_HEAD_LENGTH = 200;

/** `null` where the item cannot be read any more. */
export type ReferencedItem =
  | Readonly<{ type: "memo"; id: string; bodyHead: string | null }>
  | Readonly<{ type: "document"; id: string; title: string | null }>
  | Readonly<{ type: "topic"; id: string; name: string | null }>;

/** What the person approving is shown of the items the input points at; never throws for a missing one. */
export function readReferencedItems<N extends AiOperationName>(
  ctx: UserDataUnitOfWorkContext,
  name: N,
  input: AiOperationInput<N>,
): readonly ReferencedItem[] {
  const references = OPERATIONS[name].references?.(input) ?? [];
  return references.map((reference) => readItem(ctx, reference));
}

function readItem(
  ctx: UserDataUnitOfWorkContext,
  { type, id }: ItemRef,
): ReferencedItem {
  switch (type) {
    case "memo": {
      const memoId = idOrNull(MemoId.create, id);
      const found = memoId && ctx.memoRepository.findById(memoId);
      return {
        type,
        id,
        bodyHead: found
          ? headOfCodePoints(found.entity.body, REFERENCED_MEMO_HEAD_LENGTH)
          : null,
      };
    }
    case "document": {
      const documentId = idOrNull(DocumentId.create, id);
      const found = documentId && ctx.documentRepository.findById(documentId);
      return { type, id, title: found?.entity.title ?? null };
    }
    case "topic": {
      const topicId = idOrNull(TopicId.create, id);
      const found = topicId && ctx.topicRepository.findById(topicId);
      return { type, id, name: found?.entity.name ?? null };
    }
  }
}

function idOrNull<T>(create: (raw: string) => T, raw: string): T | null {
  try {
    return create(raw);
  } catch (error) {
    if (isBusinessRuleError(error)) return null;
    throw error;
  }
}

export type DecodedInput<N extends AiOperationName> =
  | Readonly<{ conformance: "conforms"; input: AiOperationInput<N> }>
  | Readonly<{ conformance: "violates"; violation: string }>;

/** A recorded tool call's input under the schema as it stands now, which may have moved since. */
export function decodeRecordedInput<N extends AiOperationName>(
  name: N,
  recorded: ToolCallInput,
): DecodedInput<N> {
  const parsed = AI_OPERATION_INPUT_SCHEMAS[name].safeParse(
    JSON.parse(recorded),
  );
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
