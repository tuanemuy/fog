import type { ToolCallView } from "@repo/core/application/bot/view";
import type { RevisionContent } from "@/components/memoHistory/DiffView";
import { isRecord } from "@/presentation/serverFnResult";
import { operationOf } from "./labels";

export type ProposalSource = Readonly<{ id: string; bodyHead: string | null }>;

/** One write the bot asks to make, as the person who decides on it reads it. */
export type Proposal = Readonly<{
  /** What it is about, beside the operation's name: a topic, a target. */
  target: string | null;
  title: string | null;
  /** What would be written. */
  body: Readonly<{
    text: string;
    format: "memo" | "document" | "plain";
  }> | null;
  /** The parts an edit replaces. */
  changes: readonly Readonly<{
    label: string;
    before: RevisionContent;
    after: RevisionContent;
  }>[];
  /** Single values: 「説明文」, 「変更理由」. */
  facts: readonly Readonly<{ label: string; value: string }>[];
  /** `null` for an operation that has no original memos. */
  sources: readonly ProposalSource[] | null;
  detailLabel: string;
}>;

const NOTHING: Proposal = {
  target: null,
  title: null,
  body: null,
  changes: [],
  facts: [],
  sources: null,
  detailLabel: "変更内容を見る",
};

const GONE = "見つかりません";

const KIND_LABEL: Readonly<Record<string, string>> = {
  memo: "メモ",
  document: "ドキュメント",
  topic: "トピック",
};

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function parseRecord(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

/** `null` for a call that is not waiting: only then are its referents read. */
export function readProposal(toolCall: ToolCallView): Proposal | null {
  if (toolCall.state.status !== "awaitingApproval") return null;
  const input = parseRecord(toolCall.input);
  const { referencedItems } = toolCall.state;
  const memos = referencedItems.filter((item) => item.type === "memo");
  const document = referencedItems.find((item) => item.type === "document");
  const topic = referencedItems.find((item) => item.type === "topic");
  const reason = textOf(input.changeReason);
  const reasonFact =
    reason === "" ? [] : [{ label: "変更理由", value: reason }];

  switch (operationOf(toolCall.tool)) {
    case "post_memo":
      return {
        ...NOTHING,
        body: { text: textOf(input.body), format: "memo" },
        detailLabel: "全文を見る",
      };
    case "update_memo":
      return {
        ...NOTHING,
        target: memos[0]?.bodyHead ?? GONE,
        body: { text: textOf(input.body), format: "memo" },
      };
    case "create_topic": {
      const description = textOf(input.description);
      return {
        ...NOTHING,
        title: textOf(input.name),
        body:
          description === "" ? null : { text: description, format: "plain" },
        detailLabel: "全文を見る",
      };
    }
    case "update_topic":
      return {
        ...NOTHING,
        target: topic?.name ?? GONE,
        facts: [
          ...(typeof input.name === "string"
            ? [{ label: "名前", value: input.name }]
            : []),
          ...("description" in input
            ? [
                {
                  label: "説明文",
                  value: textOf(input.description) || "説明文を消す",
                },
              ]
            : []),
          ...(typeof input.archived === "boolean"
            ? [
                {
                  label: "状態",
                  value: input.archived ? "完了にする" : "進行中に戻す",
                },
              ]
            : []),
        ],
      };
    case "create_document":
      return {
        ...NOTHING,
        target: topic?.name ?? GONE,
        title: textOf(input.title),
        body: { text: textOf(input.body), format: "document" },
        facts: [{ label: "保存先", value: topic?.name ?? GONE }, ...reasonFact],
        sources: memos.map(({ id, bodyHead }) => ({ id, bodyHead })),
        detailLabel: "保存先と元のメモを見る",
      };
    case "edit_document":
      return {
        ...NOTHING,
        title: document?.title ?? GONE,
        ...(input.mode === "replaceAll"
          ? { body: { text: textOf(input.body), format: "document" as const } }
          : { changes: readPatches(input.patches) }),
        facts: reasonFact,
      };
    case "delete":
      return {
        ...NOTHING,
        target: KIND_LABEL[textOf(input.type)] ?? null,
        title: document?.title ?? topic?.name ?? memos[0]?.bodyHead ?? GONE,
        detailLabel: "削除するものを見る",
        facts: [
          {
            label: "削除後",
            value:
              input.type === "topic"
                ? "トピックと、その中のドキュメントをゴミ箱に移動します。"
                : "ゴミ箱に移動します。",
          },
        ],
      };
    default:
      return NOTHING;
  }
}

function readPatches(value: unknown): Proposal["changes"] {
  if (!Array.isArray(value)) return [];
  const patches = value.filter(isRecord);
  return patches.map((patch, index) => ({
    label: patches.length === 1 ? "変更" : `変更 ${index + 1}`,
    before: { body: textOf(patch.oldText) },
    after: { body: textOf(patch.newText) },
  }));
}

export type CreatedDocument = Readonly<{
  id: string;
  title: string;
  sourceCount: number;
}>;

/** The document a settled call left behind, to lead to it. */
export function readWrittenDocument(
  toolCall: ToolCallView,
): CreatedDocument | null {
  if (toolCall.state.status !== "completed") return null;
  const operation = operationOf(toolCall.tool);
  if (operation !== "create_document" && operation !== "edit_document") {
    return null;
  }
  const output = parseRecord(toolCall.state.output.content);
  if (typeof output.id !== "string" || typeof output.title !== "string") {
    return null;
  }
  return {
    id: output.id,
    title: output.title,
    sourceCount: Array.isArray(output.sourceMemoIds)
      ? output.sourceMemoIds.length
      : 0,
  };
}

/** How many a finished search found, when its recorded output still says. */
export function readFoundCount(toolCall: ToolCallView): number | null {
  if (
    toolCall.state.status !== "completed" ||
    operationOf(toolCall.tool) !== "search"
  ) {
    return null;
  }
  const { count } = parseRecord(toolCall.state.output.content);
  return typeof count === "number" ? count : null;
}
