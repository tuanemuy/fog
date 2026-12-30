import {
  inUserDataStorage,
  withUserDataContext,
} from "@repo/core/adapters/cloudflare/__tests__/helpers";
import {
  createTestContainer,
  registerTestUser,
} from "@repo/core/adapters/cloudflare/__tests__/testContainer";
import {
  observeTarget,
  REFERENCED_MEMO_HEAD_LENGTH,
  readReferencedItems,
} from "@repo/core/application/ai/dispatcher";
import type { AiOperationInput } from "@repo/core/application/ai/inputSchema";
import { trashDocument } from "@repo/core/application/knowledge/trashDocument";
import { updateTopic } from "@repo/core/application/knowledge/updateTopic";
import { softDeleteMemo } from "@repo/core/application/memo/softDeleteMemo";
import type { AiOperationName } from "@repo/core/domain/identity/valueObject";
import { describe, expect, it } from "vitest";
import {
  document,
  post,
  topic,
} from "../../knowledge/__tests__/knowledgeFixtures";
import { aiActor, aiCaller } from "./aiFixtures";

async function account() {
  const container = createTestContainer();
  const { userId } = await registerTestUser(container);
  const ai = aiCaller(container, await aiActor(container, userId));
  return { container, userId, ai };
}

const DATE = expect.any(Date);
const ID = expect.any(String);

// `toStrictEqual` throughout: an extra field of the human views (`version`,
// `topicName`) must not leak into what an AI reads.
describe("each operation's output is the published one", () => {
  it("search, get and list_topics", async () => {
    const { container, userId, ai } = await account();
    const memo = await post(container, userId, "quokka のメモ");
    const t = await topic(container, userId, "動物", "有袋類");
    const doc = await document(container, userId, t.id, {
      title: "まとめ",
      body: "quokka について",
      sourceMemoIds: [memo.id],
    });
    await updateTopic({
      container,
      input: { userId, topicId: t.id, archived: true },
    });

    const found = await ai("search", { keyword: "quokka" });
    expect(found).toStrictEqual({
      items: expect.any(Array),
      count: found.count,
      nextCursor: null,
    });
    expect(found.items).toHaveLength(2);
    expect(found.items).toEqual(
      expect.arrayContaining([
        {
          type: "memo",
          id: memo.id,
          snippet: ID,
          timestamp: DATE,
          sourceOfDocumentIds: [doc.id],
        },
        {
          type: "document",
          id: doc.id,
          snippet: ID,
          timestamp: DATE,
          topicId: t.id,
          sourceMemoIds: [memo.id],
        },
      ]),
    );
    for (const item of found.items)
      expect(item).not.toHaveProperty("topicName");
    const first = await ai("search", { keyword: "quokka", limit: 1 });
    expect(first.items).toHaveLength(1);
    const second = await ai("search", {
      keyword: "quokka",
      limit: 1,
      cursor: first.nextCursor,
    });
    expect(
      [...first.items, ...second.items].map((item) => item.id).sort(),
    ).toEqual([memo.id, doc.id].sort());

    const unrelated = await post(container, userId, "quokka とは無関係な話");
    const ids = async (input: object) =>
      (await ai("search", input)).items
        .map((item: { id: string }) => item.id)
        .sort();
    expect(await ids({ keyword: "quokka" })).toContain(unrelated.id);
    expect(await ids({ keyword: "quokka", topicId: t.id })).toEqual(
      [memo.id, doc.id].sort(),
    );

    expect(await ai("get", { type: "memo", id: memo.id })).toStrictEqual({
      type: "memo",
      id: memo.id,
      body: "quokka のメモ",
      postedAt: memo.postedAt,
      updatedAt: memo.updatedAt,
      latestRevisionNumber: 1,
    });
    expect(await ai("get", { type: "document", id: doc.id })).toStrictEqual({
      type: "document",
      id: doc.id,
      topicId: t.id,
      title: "まとめ",
      body: "quokka について",
      latestRevision: 1,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
    // An archived topic stays discoverable, or `update_topic` could not un-archive it.
    const listed = await ai("list_topics", {});
    expect(listed).toStrictEqual({
      topics: [
        {
          id: t.id,
          name: "動物",
          description: "有袋類",
          status: "archived",
          createdAt: t.createdAt,
          updatedAt: DATE,
          documents: [expect.objectContaining({ id: doc.id })],
        },
      ],
    });
  });

  it("post_memo, update_memo and recent_memos", async () => {
    const { ai } = await account();
    const posted = await ai("post_memo", { body: "hello" });
    expect(posted).toStrictEqual({
      memo: { id: ID, body: "hello", postedAt: DATE },
    });
    const { id, postedAt } = posted.memo;
    expect(await ai("recent_memos", {})).toStrictEqual({
      items: [{ id, body: "hello", postedAt }],
    });
    expect(await ai("update_memo", { id, body: "bye" })).toStrictEqual({
      result: "saved",
      memo: { id, body: "bye", postedAt, latestRevisionNumber: 2 },
    });
  });

  it("create_topic and update_topic change only what was handed over", async () => {
    const { ai } = await account();
    const made = await ai("create_topic", { name: "T", description: "D" });
    expect(made).toStrictEqual({
      id: ID,
      name: "T",
      description: "D",
      status: "active",
      createdAt: DATE,
      updatedAt: DATE,
    });
    expect((await ai("create_topic", { name: "U" })).description).toBeNull();
    for (const [change, after] of [
      [{ archived: true }, { name: "T", description: "D", status: "archived" }],
      [{ name: "T2" }, { name: "T2", description: "D", status: "archived" }],
      [
        { description: null, archived: false },
        { name: "T2", description: null, status: "active" },
      ],
    ] as const) {
      expect(
        await ai("update_topic", { id: made.id, ...change }),
      ).toStrictEqual({
        id: made.id,
        createdAt: made.createdAt,
        updatedAt: DATE,
        ...after,
      });
    }
  });

  it("create_document and edit_document", async () => {
    const { container, userId, ai } = await account();
    const t = await topic(container, userId);
    const memo = await post(container, userId, "source");
    const made = await ai("create_document", {
      topicId: t.id,
      title: "題",
      body: "本文",
      sourceMemoIds: [memo.id, memo.id],
      changeReason: "  整理 ",
    });
    expect(made).toStrictEqual({
      id: ID,
      topicId: t.id,
      title: "題",
      body: "本文",
      latestRevision: 1,
      sourceMemoIds: [memo.id],
      createdAt: DATE,
      updatedAt: DATE,
    });
    await ai("create_document", {
      topicId: t.id,
      title: "理由なし",
      body: "本文",
      changeReason: "  ",
    });
    expect(
      await inUserDataStorage(userId, (sql) =>
        sql
          .exec<{ change_reason: string; actor_client_name: string }>(
            "SELECT change_reason, actor_client_name FROM document_revisions ORDER BY rowid",
          )
          .toArray(),
      ),
    ).toEqual([
      { change_reason: "整理", actor_client_name: "Claude" },
      { change_reason: "作成", actor_client_name: "Claude" },
    ]);
    expect(
      await ai("edit_document", {
        id: made.id,
        changeReason: "直し",
        patches: [{ oldText: "本文", newText: "新しい本文" }],
      }),
    ).toStrictEqual({ changed: true, latestRevision: 2, updatedAt: DATE });
  });

  it("delete, by type", async () => {
    const { container, userId, ai } = await account();
    const memo = await post(container, userId, "m");
    const t = await topic(container, userId);
    const doc = await document(container, userId, t.id);
    const under = await document(container, userId, t.id);
    expect(await ai("delete", { type: "memo", id: memo.id })).toStrictEqual({
      type: "memo",
      id: memo.id,
      trashed: true,
    });
    expect(await ai("delete", { type: "document", id: doc.id })).toStrictEqual({
      type: "document",
      id: doc.id,
      trashed: true,
    });
    expect(await ai("delete", { type: "topic", id: t.id })).toStrictEqual({
      type: "topic",
      id: t.id,
      trashed: true,
      trashedDocumentIds: [under.id],
    });
  });
});

describe("observeTarget", () => {
  it("reads the version of the item a write is checked against, and null for the rest", async () => {
    const { container, userId, ai } = await account();
    const memo = await post(container, userId, "m");
    const t = await topic(container, userId);
    const doc = await document(container, userId, t.id);
    await ai("update_memo", { id: memo.id, body: "m2" });
    await ai("edit_document", {
      id: doc.id,
      mode: "replaceAll",
      body: "x",
      changeReason: "r",
    });
    const versions = await inUserDataStorage(userId, (sql) => {
      const version = (table: string, id: string) =>
        sql
          .exec<{ version: number }>(
            `SELECT version FROM ${table} WHERE id = ?`,
            id,
          )
          .one().version;
      return {
        memo: version("memos", memo.id),
        topic: version("topics", t.id),
        document: version("documents", doc.id),
      };
    });
    // Three different numbers, so an operation that reads another table shows.
    expect(versions).toEqual({
      memo: 1,
      topic: expect.any(Number),
      document: 1,
    });

    const observe = <N extends AiOperationName>(
      name: N,
      input: AiOperationInput<N>,
    ) => withUserDataContext(userId, (ctx) => observeTarget(ctx, name, input));
    expect(await observe("update_memo", { id: memo.id, body: "" })).toBe(
      versions.memo,
    );
    expect(await observe("update_topic", { id: t.id, name: "x" })).toBe(
      versions.topic,
    );
    expect(
      await observe("edit_document", {
        id: doc.id,
        changeReason: "r",
        mode: "patch",
      }),
    ).toBe(versions.document);
    for (const [type, id] of [
      ["memo", memo.id],
      ["topic", t.id],
      ["document", doc.id],
    ] as const) {
      expect(await observe("delete", { type, id })).toBe(versions[type]);
    }
    expect(
      await observe("create_document", {
        topicId: t.id,
        title: "t",
        body: "b",
        sourceMemoIds: [memo.id],
      }),
    ).toBeNull();
    expect(await observe("post_memo", { body: "x" })).toBeNull();
    expect(await observe("create_topic", { name: "x" })).toBeNull();
  });

  it("throws what the operation throws where an item is missing, trashed or not an id", async () => {
    const { container, userId, ai } = await account();
    const memo = await post(container, userId, "m");
    const t = await topic(container, userId);
    const doc = await document(container, userId, t.id);
    await softDeleteMemo({ container, input: { userId, memoId: memo.id } });
    await trashDocument({ container, input: { userId, documentId: doc.id } });

    const cases: readonly [AiOperationName, AiOperationInput<never>, string][] =
      (
        [
          ["update_memo", { id: memo.id, body: "x" }, "MEMO_NOT_FOUND"],
          ["update_topic", { id: "none", name: "x" }, "TOPIC_NOT_FOUND"],
          [
            "edit_document",
            { id: doc.id, mode: "replaceAll", body: "x", changeReason: "r" },
            "DOCUMENT_NOT_FOUND",
          ],
          ["delete", { type: "memo", id: memo.id }, "MEMO_NOT_FOUND"],
          ["delete", { type: "document", id: doc.id }, "DOCUMENT_NOT_FOUND"],
          ["delete", { type: "topic", id: "none" }, "TOPIC_NOT_FOUND"],
          [
            "create_document",
            { topicId: "none", title: "t", body: "b", sourceMemoIds: [] },
            "TOPIC_NOT_FOUND",
          ],
          [
            "create_document",
            { topicId: t.id, title: "t", body: "b", sourceMemoIds: [memo.id] },
            "MEMO_NOT_FOUND",
          ],
        ] as const
      ).map(([name, input, code]) => [name, input as never, code]);
    for (const [name, input, code] of cases) {
      const run = await ai(name, input).catch((error) => error);
      const observed = await withUserDataContext(userId, (ctx) => {
        try {
          return observeTarget(ctx, name, input);
        } catch (error) {
          return error;
        }
      });
      expect(run, name).toMatchObject({ code });
      expect(observed, name).toMatchObject({ code });
    }
  });
});

describe("readReferencedItems", () => {
  it("names each item the input points at, in its order, and null for one that cannot be read", async () => {
    const { container, userId } = await account();
    const long = await post(
      container,
      userId,
      "𠮷".repeat(REFERENCED_MEMO_HEAD_LENGTH + 1),
    );
    const trashed = await post(container, userId, "gone");
    await softDeleteMemo({ container, input: { userId, memoId: trashed.id } });
    const t = await topic(container, userId, "話題");
    const doc = await document(container, userId, t.id, { title: "題" });
    const read = <N extends AiOperationName>(
      name: N,
      input: AiOperationInput<N>,
    ) =>
      withUserDataContext(userId, (ctx) =>
        readReferencedItems(ctx, name, input),
      );

    expect(
      await read("create_document", {
        topicId: t.id,
        title: "t",
        body: "b",
        sourceMemoIds: [trashed.id, long.id, "", trashed.id],
      }),
    ).toEqual([
      { type: "topic", id: t.id, name: "話題" },
      { type: "memo", id: trashed.id, bodyHead: null },
      {
        type: "memo",
        id: long.id,
        bodyHead: "𠮷".repeat(REFERENCED_MEMO_HEAD_LENGTH),
      },
      { type: "memo", id: "", bodyHead: null },
    ]);
    expect(await read("update_memo", { id: trashed.id, body: "" })).toEqual([
      { type: "memo", id: trashed.id, bodyHead: null },
    ]);
    expect(await read("update_topic", { id: t.id, name: "x" })).toEqual([
      { type: "topic", id: t.id, name: "話題" },
    ]);
    expect(
      await read("edit_document", {
        id: doc.id,
        mode: "patch",
        changeReason: "r",
      }),
    ).toEqual([{ type: "document", id: doc.id, title: "題" }]);
    expect(await read("delete", { type: "document", id: "" })).toEqual([
      { type: "document", id: "", title: null },
    ]);
    expect(await read("delete", { type: "topic", id: "" })).toEqual([
      { type: "topic", id: "", name: null },
    ]);
    expect(await read("post_memo", { body: "x" })).toEqual([]);
  });
});
