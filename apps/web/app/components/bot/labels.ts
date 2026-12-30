import {
  type Provider,
  RecordedProvider,
} from "@repo/core/domain/bot/valueObject";
import {
  AiOperation,
  type AiOperationName,
} from "@repo/core/domain/identity/valueObject";
import type { ProviderError } from "@/presentation/bot/llmProviderClient";

/** The words fog has for one operation of the bot. */
export type OperationWords = Readonly<{
  /** 「メモの投稿」 */
  noun: string;
  /** 「メモを投稿」, which also takes 「中」 and 「します」 */
  act: string;
  /** 「投稿」, of what waits: 「確認待ちの投稿依頼」 */
  kind: string;
}>;

const WORDS: Readonly<Record<AiOperationName, OperationWords>> = {
  search: { noun: "検索", act: "メモとドキュメントを検索", kind: "検索" },
  get: { noun: "本文の確認", act: "本文を確認", kind: "確認" },
  list_topics: {
    noun: "トピックの確認",
    act: "トピックを確認",
    kind: "確認",
  },
  recent_memos: {
    noun: "最近のメモの確認",
    act: "最近のメモを確認",
    kind: "確認",
  },
  post_memo: { noun: "メモの投稿", act: "メモを投稿", kind: "投稿" },
  update_memo: { noun: "メモの編集", act: "メモを編集", kind: "編集" },
  create_topic: {
    noun: "トピックの作成",
    act: "トピックを作成",
    kind: "作成",
  },
  update_topic: {
    noun: "トピックの編集",
    act: "トピックを編集",
    kind: "編集",
  },
  create_document: {
    noun: "ドキュメントの作成",
    act: "ドキュメントを作成",
    kind: "作成",
  },
  edit_document: {
    noun: "ドキュメントの編集",
    act: "ドキュメントを編集",
    kind: "編集",
  },
  // Allowing it always covers all three, so the words do too.
  delete: {
    noun: "メモ・ドキュメント・トピックの削除",
    act: "メモ・ドキュメント・トピックを削除",
    kind: "削除",
  },
};

/** An operation fog has since dropped, still held by an old conversation. */
const UNKNOWN_WORDS: OperationWords = {
  noun: "以前の操作",
  act: "以前の操作を実行",
  kind: "操作",
};

export function operationOf(tool: string): AiOperationName | null {
  return AiOperation.names.find((name) => name === tool) ?? null;
}

export function operationWords(tool: string): OperationWords {
  const operation = operationOf(tool);
  return operation === null ? UNKNOWN_WORDS : WORDS[operation];
}

export function providerName(provider: string): string {
  return RecordedProvider.displayName(RecordedProvider.reconstruct(provider));
}

/** What a provider refused, in the words the key form and the conversation share. */
export function providerErrorMessage(
  provider: Provider,
  { kind }: ProviderError,
): string {
  const name = providerName(provider);
  switch (kind) {
    case "invalidKey":
      return `${name}のAPIキーが無効です。`;
    case "rateLimited":
      return "リクエストが集中しています。時間をおいてください。";
    case "quotaExceeded":
      return `${name}の利用枠を使い切りました。`;
    case "contextTooLong":
      return "会話が長すぎて、このモデルでは一度に処理できません。";
    case "providerUnavailable":
      return `${name}から応答がありません。`;
    case "network":
      return "ネットワークに接続できません。";
    case "invalidResponse":
      return "返事を読み取って保存できませんでした。";
  }
}
