import { describe, expect, it } from "vitest";
import {
  hardDeleteTrashItemSchema,
  isRestoreDocumentResult,
  isTrashList,
  listTrashSchema,
  restoreDocumentSchema,
} from "../schema";

const AT = new Date("2026-09-08T00:00:00Z");

describe("trash schemas", () => {
  it("bounds the listing and the kinds, and accepts both destination shapes", () => {
    expect(listTrashSchema.safeParse({ page: 1, limit: 100 }).success).toBe(
      true,
    );
    expect(listTrashSchema.safeParse({ page: 0, limit: 1 }).success).toBe(
      false,
    );
    expect(listTrashSchema.safeParse({ page: 1, limit: 101 }).success).toBe(
      false,
    );
    expect(
      hardDeleteTrashItemSchema.safeParse({ kind: "user", id: "x" }).success,
    ).toBe(false);
    expect(
      hardDeleteTrashItemSchema.safeParse({ kind: "topic", id: "" }).success,
    ).toBe(false);
    expect(restoreDocumentSchema.safeParse({ documentId: "d" }).success).toBe(
      true,
    );
    expect(
      restoreDocumentSchema.safeParse({
        documentId: "d",
        confirmSetRestore: true,
      }).success,
    ).toBe(true);
    expect(
      restoreDocumentSchema.safeParse({
        documentId: "d",
        destination: { kind: "existing", topicId: "t" },
      }).success,
    ).toBe(true);
    expect(
      restoreDocumentSchema.safeParse({
        documentId: "d",
        destination: { kind: "new", name: "n", description: null },
      }).success,
    ).toBe(true);
    expect(
      restoreDocumentSchema.safeParse({
        documentId: "d",
        destination: { kind: "new", name: "", description: null },
      }).success,
    ).toBe(false);
    expect(
      restoreDocumentSchema.safeParse({
        documentId: "d",
        destination: { kind: "other" },
      }).success,
    ).toBe(false);
  });

  it.each([
    [{ state: "live", name: "n" }, true],
    [{ state: "gone" }, true],
    [{ state: "trashed" }, false],
    [{ state: "other", name: "n" }, false],
    [undefined, false],
  ])("takes a document whose topic is %j: %s", (topic, taken) => {
    const document = {
      kind: "document",
      id: "d",
      title: "t",
      topicId: "t1",
      topic,
      deletedWithTopic: false,
      trashedAt: AT,
      expiresAt: AT,
    };
    expect(
      isTrashList({
        items: [document],
        totalCount: 1,
        retentionDays: 30,
        page: 1,
        limit: 1,
      }),
    ).toBe(taken);
  });

  it("recognises the result shapes", () => {
    expect(
      isTrashList({
        items: [
          { kind: "memo", id: "m", excerpt: "e", trashedAt: AT, expiresAt: AT },
          {
            kind: "document",
            id: "d",
            title: "t",
            topicId: "t1",
            topic: { state: "trashed", name: "n" },
            deletedWithTopic: true,
            trashedAt: AT,
            expiresAt: AT,
          },
          {
            kind: "topic",
            id: "t1",
            name: "n",
            setDocumentIds: ["d"],
            firstSetDocumentTitle: "t",
            trashedAt: AT,
            expiresAt: AT,
          },
        ],
        totalCount: 3,
        retentionDays: 30,
        page: 1,
        limit: 100,
      }),
    ).toBe(true);
    expect(
      isTrashList({
        items: [{ kind: "memo", id: "m" }],
        totalCount: 1,
        retentionDays: 30,
        page: 1,
        limit: 1,
      }),
    ).toBe(false);
    expect(isTrashList({ items: [], totalCount: 0, page: 1, limit: 1 })).toBe(
      false,
    );
    expect(
      isRestoreDocumentResult({
        result: "restored",
        documentId: "d",
        restoredTopicId: null,
      }),
    ).toBe(true);
    expect(
      isRestoreDocumentResult({
        result: "setRestoreConfirmationRequired",
        documentId: "d",
        topicId: "t",
        topicName: "n",
      }),
    ).toBe(true);
    expect(
      isRestoreDocumentResult({
        result: "destinationSelectionRequired",
        documentId: "d",
      }),
    ).toBe(true);
    expect(isRestoreDocumentResult({ result: "nope", documentId: "d" })).toBe(
      false,
    );
  });
});
