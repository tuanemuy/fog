import type { ToolCallView } from "@repo/core/application/bot/view";
import { describe, expect, it } from "vitest";
import {
  botMessage,
  completedWith,
} from "@/presentation/bot/__tests__/messages";
import { operationWords } from "../labels";
import { readFoundCount, readProposal, readWrittenDocument } from "../proposal";

type Referents = Extract<
  ToolCallView["state"],
  { status: "awaitingApproval" }
>["referencedItems"];

const memo = (id: string, bodyHead: string | null) => ({
  type: "memo",
  id,
  bodyHead,
});
const topic = (name: string | null) => ({ type: "topic", id: "topic-1", name });
const document = (title: string | null) => ({
  type: "document",
  id: "document-1",
  title,
});

function callOf(
  tool: string,
  input: unknown,
  state: ToolCallView["state"],
): ToolCallView {
  const call = botMessage(2, "", [{ tool, input, state }]).toolCalls[0];
  if (call === undefined) throw new Error("no call");
  return call;
}

const proposalOf = (
  tool: string,
  input: unknown,
  referencedItems: readonly unknown[] = [],
) =>
  readProposal(
    callOf(tool, input, {
      status: "awaitingApproval",
      referencedItems: referencedItems as Referents,
    }),
  );

describe("readProposal", () => {
  it("reads only a call that waits", () => {
    for (const state of [
      { status: "requested" },
      completedWith("{}"),
    ] as const) {
      expect(readProposal(callOf("post_memo", { body: "朝" }, state))).toBe(
        null,
      );
    }
  });

  it("shows a memo to post whole", () => {
    expect(proposalOf("post_memo", { body: "朝の散歩" })).toMatchObject({
      target: null,
      body: { text: "朝の散歩", format: "memo" },
      sources: null,
      detailLabel: "全文を見る",
    });
  });

  it("names the memo an edit is about beside its new text", () => {
    const input = { id: "memo-1", body: "新しい本文" };
    expect(
      proposalOf("update_memo", input, [memo("memo-1", "前の本文")]),
    ).toMatchObject({
      target: "前の本文",
      body: { text: "新しい本文", format: "memo" },
    });
    expect(proposalOf("update_memo", input)?.target).toBe("見つかりません");
  });

  it("shows a topic to create, with its description if any", () => {
    expect(
      proposalOf("create_topic", { name: "散歩", description: "歩いた記録" }),
    ).toMatchObject({
      title: "散歩",
      body: { text: "歩いた記録", format: "plain" },
    });
    expect(proposalOf("create_topic", { name: "散歩" })).toMatchObject({
      title: "散歩",
      body: null,
    });
  });

  it.each([
    [{ name: "朝の散歩" }, [{ label: "名前", value: "朝の散歩" }]],
    [{ description: "記録" }, [{ label: "説明文", value: "記録" }]],
    [{ description: "" }, [{ label: "説明文", value: "説明文を消す" }]],
    [{ description: null }, [{ label: "説明文", value: "説明文を消す" }]],
    [{ archived: true }, [{ label: "状態", value: "完了にする" }]],
    [{ archived: false }, [{ label: "状態", value: "進行中に戻す" }]],
  ])("says only what changes of a topic: %j", (change, facts) => {
    expect(
      proposalOf("update_topic", { id: "topic-1", ...change }, [topic("散歩")]),
    ).toMatchObject({ target: "散歩", facts });
  });

  it("shows where a new document goes and the memos it is made from", () => {
    expect(
      proposalOf(
        "create_document",
        { title: "しおり", body: "# 朝", changeReason: "まとめ" },
        [topic("散歩"), memo("memo-1", "川沿い"), memo("memo-2", null)],
      ),
    ).toMatchObject({
      target: "散歩",
      title: "しおり",
      body: { text: "# 朝", format: "document" },
      facts: [
        { label: "保存先", value: "散歩" },
        { label: "変更理由", value: "まとめ" },
      ],
      sources: [
        { id: "memo-1", bodyHead: "川沿い" },
        { id: "memo-2", bodyHead: null },
      ],
    });
  });

  it("shows an edit's parts before and after, numbered when there are several", () => {
    const patches = [
      { oldText: "朝", newText: "夕方" },
      { oldText: "川", newText: "海" },
    ];
    const edit = (count: number) =>
      proposalOf(
        "edit_document",
        { mode: "patch", patches: patches.slice(0, count) },
        [document("しおり")],
      );
    expect(edit(1)).toMatchObject({
      title: "しおり",
      body: null,
      changes: [
        { label: "変更", before: { body: "朝" }, after: { body: "夕方" } },
      ],
    });
    expect(edit(2)?.changes.map(({ label }) => label)).toEqual([
      "変更 1",
      "変更 2",
    ]);
  });

  it("shows the whole text that takes a document's place", () => {
    expect(
      proposalOf("edit_document", { mode: "replaceAll", body: "全文" }, [
        document("しおり"),
      ]),
    ).toMatchObject({
      body: { text: "全文", format: "document" },
      changes: [],
    });
  });

  it.each([
    [
      "memo",
      memo("memo-1", "川沿い"),
      "メモ",
      "川沿い",
      "ゴミ箱に移動します。",
    ],
    [
      "document",
      document("しおり"),
      "ドキュメント",
      "しおり",
      "ゴミ箱に移動します。",
    ],
    [
      "topic",
      topic("散歩"),
      "トピック",
      "散歩",
      "トピックと、その中のドキュメントをゴミ箱に移動します。",
    ],
  ])(
    "says what deleting a %s takes along",
    (type, item, target, title, value) => {
      expect(proposalOf("delete", { type, id: item.id }, [item])).toMatchObject(
        {
          target,
          title,
          facts: [{ label: "削除後", value }],
        },
      );
    },
  );

  it("says so when the thing to delete is gone", () => {
    expect(proposalOf("delete", { type: "memo", id: "memo-1" })?.title).toBe(
      "見つかりません",
    );
  });

  it("is nothing for a call that is not waiting", () => {
    expect(
      readProposal(callOf("post_memo", { body: "a" }, { status: "requested" })),
    ).toBeNull();
  });

  it("claims nothing about an operation fog has dropped", () => {
    expect(proposalOf("merge_memos", { body: "a" })).toMatchObject({
      target: null,
      title: null,
      body: null,
      facts: [],
    });
    expect(operationWords("merge_memos").noun).toBe("以前の操作");
  });
});

describe("what a finished call left behind", () => {
  const written = (tool: string, output: string) =>
    readWrittenDocument(callOf(tool, {}, completedWith(output)));

  it("is a document that was created or edited", () => {
    const output = JSON.stringify({
      id: "document-1",
      title: "しおり",
      sourceMemoIds: ["memo-1", "memo-2"],
    });
    const expected = { id: "document-1", title: "しおり", sourceCount: 2 };
    expect(written("create_document", output)).toEqual(expected);
    expect(written("edit_document", output)).toEqual(expected);
    expect(written("get", output)).toBeNull();
  });

  it("is nothing where the recorded output was cut or the call did not finish", () => {
    expect(written("create_document", '{"id":"document-1","ti')).toBeNull();
    expect(written("create_document", '{"id":"document-1"}')).toBeNull();
    expect(
      readWrittenDocument(
        callOf("create_document", {}, { status: "requested" }),
      ),
    ).toBeNull();
  });

  it("counts what a search found", () => {
    const count = (tool: string, output: string) =>
      readFoundCount(callOf(tool, {}, completedWith(output)));
    expect(count("search", '{"count":0,"items":[]}')).toBe(0);
    expect(count("search", '{"cou')).toBeNull();
    expect(count("recent_memos", '{"count":3}')).toBeNull();
    expect(
      readFoundCount(callOf("search", {}, { status: "requested" })),
    ).toBeNull();
  });
});
