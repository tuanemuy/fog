import type { AiOperationName } from "@repo/core/domain/identity/valueObject";

/** What an AI client or a model reads of each operation; MCP, REST and the bot share it. */
export const AI_OPERATION_DESCRIPTIONS: Readonly<
  Record<AiOperationName, string>
> = {
  search:
    "メモとドキュメントを横断する全文検索。事実データ（種別・ID・スニペット・日時・所属トピック ID・出典 ID）だけを返す。topicId で絞り込める。全文が必要なら get を使う。ゴミ箱の中身は出ない。",
  get: "メモまたはドキュメントの全文を 1 件取得する。type で種別を指定する。ゴミ箱の中身は取得できない（存在しない扱い）。",
  list_topics:
    "トピックと配下ドキュメントの一覧。完了済み（archived）も含む。ドキュメントの作成先を選ぶ材料にする。",
  recent_memos:
    "タイムライン直近のメモ（新しい順、既定 20 件）。直近の文脈の把握に使う。過去を探すなら search。",
  post_memo:
    "ユーザーの代理でメモを投稿する。タイムスタンプは自動付与。本文は 1〜10,000 文字。",
  update_memo:
    "メモの本文を全文置換する（部分パッチは無い）。get で最新の全文を取ってから、書き換えた全文を渡す。履歴は自動で積まれる。",
  create_topic:
    "トピックを作る。name は必須（100 文字以内）、description は任意。",
  update_topic:
    "トピックの name / description / 完了状態（archived）を変える。渡した項目だけが変わる。完了は可逆。",
  create_document:
    "トピック配下にドキュメントを作る。sourceMemoIds に元になったメモの ID を渡すと出典リンクが張られる。存在しないトピック / メモを指定すると何も作られない。",
  edit_document:
    'ドキュメントの本文を編集する。mode: "patch"（既定。oldText を newText に置換。oldText は本文中に一意に 1 箇所）が原則で、replaceAll（全文差し替え）はユーザーが明示的に全面書き直しを求めたときだけ。changeReason は必須。',
  delete:
    "メモ / ドキュメント / トピックをゴミ箱へ移す（ソフトデリート）。トピックは配下ドキュメントごと移る。復元はユーザーが画面から行う。完全な削除は存在しない。",
};
