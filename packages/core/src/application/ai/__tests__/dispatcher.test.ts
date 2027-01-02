import { readFileSync } from "node:fs";
import { ToolCallInput } from "@repo/core/domain/bot/valueObject";
import { isBusinessRuleError } from "@repo/core/domain/error";
import { AiOperation } from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import type { UserDataUnitOfWorkContext } from "../../execution/unitOfWork";
import { AI_OPERATION_DESCRIPTIONS } from "../description";
import { decodeRecordedInput, dispatchAiOperation } from "../dispatcher";
import {
  AI_OPERATION_INPUT_SCHEMAS,
  aiOperationInputJsonSchema,
} from "../inputSchema";

/** The modules that hold the eleven operations' bodies, and nothing beside them. */
const OPERATION_MODULES = [
  "../knowledge/createDocument",
  "../knowledge/createTopic",
  "../knowledge/editDocumentByAi",
  "../knowledge/getDocument",
  "../knowledge/listTopics",
  "../knowledge/shared",
  "../knowledge/trashDocument",
  "../knowledge/trashTopic",
  "../knowledge/updateTopic",
  "../knowledge/view",
  "../memo/editMemo",
  "../memo/getMemo",
  "../memo/postMemo",
  "../memo/recentMemos",
  "../memo/softDeleteMemo",
  "../memo/updateMemoByAi",
  "../search/search",
];

// The asymmetry of requirements 4.5: history, rollback, the trash and the
// human-only edits are not refused to an AI, they are not wired at all.
describe("what an AI operation can reach", () => {
  const source = readFileSync(
    new URL("../dispatcher.ts", import.meta.url),
    "utf8",
  );

  it("is the bodies of the catalogued operations only", () => {
    const usecases = [...source.matchAll(/from\s+"(\.\.\/[^"]+)"/g)]
      .map((m) => m[1] ?? "")
      .filter((path) =>
        /^\.\.\/(memo|knowledge|search|trash|export|identity|bot)\//.test(path),
      )
      .filter((path) => path !== "../identity/actorDto");
    expect(usecases).toEqual(OPERATION_MODULES);
    // `editMemo` also holds the human edit; only its error comes from there.
    expect(source).toMatch(
      /import \{ memoNotFound \} from "\.\.\/memo\/editMemo"/,
    );
    expect(source).not.toMatch(
      /Revision[s]?Procedure|rollback|restore|hardDelete|emptyTrash|IncludingTrashed|TrashQuery/,
    );
  });
});

describe("the operations' shared definitions", () => {
  it("name exactly the catalogue, in its order", () => {
    expect(Object.keys(AI_OPERATION_INPUT_SCHEMAS)).toEqual([
      ...AiOperation.names,
    ]);
    expect(Object.keys(AI_OPERATION_DESCRIPTIONS)).toEqual([
      ...AiOperation.names,
    ]);
  });

  it("publish an object schema per operation", () => {
    for (const name of AiOperation.names) {
      expect(aiOperationInputJsonSchema(name).type).toBe("object");
    }
    expect(aiOperationInputJsonSchema("get")).toMatchObject({
      required: ["type", "id"],
    });
    expect(aiOperationInputJsonSchema("edit_document")).toMatchObject({
      required: ["id", "changeReason"],
    });
  });

  it("describe what an AI has to know before a write", () => {
    expect(AI_OPERATION_DESCRIPTIONS.edit_document).toContain("replaceAll");
    expect(AI_OPERATION_DESCRIPTIONS.update_memo).toContain("全文");
    expect(AI_OPERATION_DESCRIPTIONS.delete).toContain(
      "完全な削除は存在しない",
    );
  });
});

describe("decodeRecordedInput", () => {
  const recorded = (value: unknown) =>
    ToolCallInput.create(JSON.stringify(value));

  it("restores the input the schema defines, defaults included", () => {
    expect(decodeRecordedInput("recent_memos", recorded({}))).toEqual({
      conformance: "conforms",
      input: { limit: 20 },
    });
    expect(
      decodeRecordedInput("get", recorded({ type: "memo", id: "m", extra: 1 })),
    ).toEqual({ conformance: "conforms", input: { type: "memo", id: "m" } });
  });

  it("answers what is wrong instead of throwing", () => {
    const decoded = decodeRecordedInput(
      "create_document",
      recorded({ topicId: "t", title: 1, body: "b", sourceMemoIds: ["a", 2] }),
    );
    expect(decoded.conformance).toBe("violates");
    if (decoded.conformance !== "violates") return;
    expect(decoded.violation).toMatch(/^title: .+; sourceMemoIds\.1: .+$/);
    expect(decodeRecordedInput("update_topic", recorded({ id: "t" }))).toEqual({
      conformance: "violates",
      violation: "name, description or archived is required",
    });
    expect(
      decodeRecordedInput("list_topics", recorded("not an object")).conformance,
    ).toBe("violates");
  });
});

describe("recent_memos", () => {
  // The schema bounds it too; a caller that skipped it is still refused.
  it("refuses a limit outside 1..100 before it reads anything", () => {
    for (const limit of [0, 101, 2.5]) {
      let caught: unknown = null;
      try {
        dispatchAiOperation(
          {} as UserDataUnitOfWorkContext,
          "recent_memos",
          { limit },
          {
            userId: "u",
            actor: {
              kind: "aiClient",
              userId: "u",
              connectionId: "c",
              clientName: "n",
            },
            now: new Date(0),
            nextId: () => "id",
          },
        );
      } catch (error) {
        caught = error;
      }
      expect(isBusinessRuleError(caught)).toBe(false);
      expect(caught).toMatchObject({ code: "INVALID_LIMIT" });
    }
  });
});
