# 契約 — Issue #47: bot タブを実装する

**Issue:** #47
**規模:** 大（サーバー、ブラウザのエージェントループ、画面 P-15、仕様と文書）
**段取り:** Issue の「実装の分け方」に従い 2 本の PR に分ける。A（サーバー側）は `Refs #47`、B（ブラウザ側と文書）は `Closes #47`。この契約は両方を覆い、AC ごとに属する PR を書く。

## 目的

fog に内蔵の AI「bot」と話し、承認しながら fog を整理させられるようにする。仕様（`spec/domains/bot.md`、`spec/usecases/bot.md`、`spec/usecases/ai-operations.md`、`spec/pages/index.md` P-15、`spec/scenario/bot.md`、ADR-007）に実装を合わせる。仕様どうし、仕様と既存の公開面が食い違う次の点は、仕様を直す（経緯は `adr.md`）。

- 会話一覧の「直近の発言の抜粋」（P-15）を、`listConversations` の出力とポートの射影が持っていない → 射影に足す
- `update_memo` / `update_topic` / `edit_document` の入力の項目名（仕様は `memoId` など、公開済みの MCP / REST は `id`）と、`delete` の出力（申し送りは「無い」、公開済みは `{ type, id, trashed: true }`、トピックでは `trashedDocumentIds` も返す） → 公開済みの面を正とする

## 要求の項目と AC

| 要求の項目（Issue #47 の文） | 覆う AC |
|---|---|
| 会話の保存 | A-1, A-3 |
| ツール呼び出しの保存 | A-1, A-3 |
| bot の設定の保存 | A-1, A-3 |
| AI 操作のディスパッチャ（説明・入力スキーマ・AI ガイダンスの原本を含む） | A-4, A-5 |
| ツールの実行と承認 | A-3, A-6 |
| bot 接続の有効化（接続一覧の種類の表示を含む） | A-2, A-10 |
| プロバイダの呼び出し | B-1, B-11, B-12 |
| API キーの保存 | B-2 |
| エージェントループと圧縮 | B-3 |
| 画面 P-15 | B-4, B-5, B-6, B-7 |
| `spec/testcases/bot/` が自動テストで固定されている（21 ファイル） | A-3（サーバーの 19 ファイル）、A-6（そのうち実行と記録の原子性）、B-2（apiKey）、B-3（agentLoop） |
| `spec/testcases/identity/` の bot 接続の行が自動テストで固定されている（enableBot 3、executePasswordReset 1、listAiClientConnections 3、revokeAiClientConnection 1、revokeAllAiClientConnections 1） | A-2 |
| 画面 P-15 が動く | B-4, B-5, B-6, B-7 |
| S-BT-01〜14 が動く（14 件） | B-4 |
| `spec/manual-tests/` の bot のケース（bot.md のほか account.md・timeline.md・trash.md）が実装と合う | B-8 |
| `docs/runtime_cloudflare.md` が bot を記述する | A-8, B-8 |
| 作る前に決める申し送り（`spec/handoff.md` の「bot」の節） | A-7, B-9 |
| モデルファミリーの許可リスト（#45） | B-9, B-12 |
| P-15 以外の画面で仕様が求める bot の表示 | A-10, B-13 |

## AC

PR の列は A がサーバー側、B がブラウザ側。番号の頭文字がそのまま PR を指す。

| AC | 内容 | 観測方法 |
|---|---|---|
| A-1 | `spec/database/index.md` の bot の 6 表（会話・発言・ツール呼び出し・出力・digest・設定）を `ConversationRepository` / `BotSettingsRepository` が読み書きし、行は再水和で値オブジェクトを通り、子の書き込みは会話の `version` の確認と同じトランザクションで確定する | 自動テスト（integration） |
| A-2 | `spec/testcases/identity/` の bot 接続の 9 行がそれぞれ自動テストで固定されている。`v0.1.0` の版で作られた User Data DO の接続が、版を進めたあとも、行を移し終える前から読め、解除でき、最終利用日時を進められる。移し終えたら旧い表は無くなる。新しい DO は同じ版の形で始まる（`spec/database/index.md` の版 2 の項） | 自動テスト |
| A-3 | `spec/testcases/bot/` のサーバーの 19 ファイルの各行が、その行の決まりを持つ層（domain / application / DO）の自動テストで固定されている | 自動テスト、行とテストの対応表 |
| A-4 | AI 操作の名前から本体への対応・説明・入力スキーマ・AI ガイダンス（改訂番号と本文）の原本が application 層に 1 つだけあり、MCP / REST / bot の 3 つの入口がそれを使う。presentation は振り分けを持たない | 自動テスト、grep |
| A-5 | MCP の `initialize` / `tools/list` / `tools/call` と REST の `/api/ai` の、公開している名前・説明・入力スキーマ・annotations・出力の形・エラーの形が、変更の前と同じ | 自動テスト、変更の前後の出力の比較 |
| A-6 | ツールの実行と承認で、AI 操作の書き込みと会話への記録が同じトランザクションで確定する。失敗は、(1) AI 操作の失敗として記録、(2) bot の規則・OCC の失敗として記録せずに返す、(3) 想定外の失敗として記録せずに返す、の 3 つに分かれ、どれでも AI 操作の途中の書き込みが残らない。「常に許可」は、承認した AI 操作が失敗しても会話に残る（`spec/domains/bot.md`「ToolCallProgress」） | 自動テスト（integration） |
| A-7 | 「申し送りの内訳」の A-7 の項目の答えが仕様に入り、実装とテストが従っている | 自動テスト、差分の読み |
| A-8 | 変えた振る舞いに合わせて spec と docs が現在形で更新されている（ディスパッチャの入力の項目名、一覧の抜粋、スキーマの版と行の移し方、エクスポートに会話が入らないこと） | 差分の読み |
| A-9 | typecheck・lint・format・unit・integration・build が通る | コマンド出力 |
| A-10 | P-13 の接続一覧が bot の接続を外部の AI アプリと見分けられる形で並べ、bot の接続だけのときは外部の AI アプリが 0 件の案内も出す。その接続を解除すると bot が無効になる。P-03 の確認文が bot からのアクセスも止まることを伝える | 自動テスト（描画の分岐）、`browser` |
| B-1 | Anthropic / OpenAI / Google の呼び出しが、偽の応答（逐次の文章・ツール呼び出し・エラー・中断・モデルの一覧）で `LlmProviderClient` の契約を満たす。ツールの名前・説明・入力スキーマは A-4 の原本から作る | 自動テスト |
| B-2 | `spec/testcases/bot/apiKey.md` の各行が固定されている。キーはブラウザの保存領域と登録済みのプロバイダへの送信にだけ現れ、サーバーへ送られない | 自動テスト、`browser`（ネットワークの記録） |
| B-3 | `spec/testcases/bot/agentLoop.md` の各行が固定されている（1 回の実行で 20 回までの呼び出し、承認待ちでの停止と再開、停止、再試行、圧縮） | 自動テスト |
| B-4 | `spec/scenario/bot.md` の S-BT-01〜14 が、異常系とエッジケースも含めて画面で通る（プロバイダは偽の応答） | `browser` |
| B-5 | `spec/pages/index.md` P-15 の「チャットと会話」から「状態と復旧」までが挙げる表示と状態が、すべて仕様どおりに出る（スマホの一覧上部の検索と bot の設定を含む） | 自動テスト（描画の分岐）、`browser` |
| B-6 | P-15 が Figma のフレームと既存の画面のデザインシステムに沿い、対象の画面幅で見切れ・重なりが無い | `browser` |
| B-7 | P-15 への入口（スマホ「チャット」、PC「bot」、投稿したメモの下に出る「このメモをbotと整理する」、P-04 の「この投稿について相談」）が仕様どおりに開き、投稿を添える。添えるだけでは送信せず、再読み込みしても添えたままで、読めないメモには「メモが見つかりません」と 2 つの進み方を出す | 自動テスト、`browser` |
| B-8 | `spec/manual-tests/` の bot のケース（bot.md、account.md TC-06・27・38・48〜53、timeline.md TC-38・39、trash.md TC-12・26〜29）の手順と期待が画面と合い、偽の応答で行えるケースと、実物のキーが要るので行えないケースが分かれている。`docs/runtime_cloudflare.md` 11.2 に会話・設定の残存と bot 接続の失効、13 章に bot.md・ガイダンスの改訂の配備・モデルファミリーの文脈の上限・圧縮を始める割合があり、コードの値と合う | 差分の読み、手順の実行 |
| B-9 | 残る申し送りの答えが仕様に入り、`spec/handoff.md` の「bot」の節が消えている。#45 は閉じず、答えが出るまでの暫定として Gemini 3 以降を許可リストに載せない | 差分の読み、grep |
| B-10 | typecheck・lint・format・unit・integration・build が通る | コマンド出力 |
| B-11 | すべての HTML 応答の CSP の `connect-src` が、自オリジンと登録済みの `apiOrigin` だけを許す。別の画面から遷移した `/bot` でも効き、既存の画面は壊れない | 自動テスト、`browser` |
| B-12 | 3 社ぶんのモデルファミリーの許可リスト（ID のパターンと文脈の上限）が 1 か所にあり、値の根拠（出どころの文書かパッケージの名前と版）が 13.1 から辿れる。根拠に名前の無いモデルは載せない。実物の API では確かめていない | 自動テスト、差分の読み |
| B-13 | P-15 以外で仕様が bot の表示を求める箇所が合っている: P-03（bot からのアクセスも止まること）・P-04 と P-09（bot による更新との競合）・P-05 と P-10（履歴の bot の変更に出るプロバイダとモデル）・P-12（会話に残る写し）・P-13（ログアウトでキーと前回のモデルが消えること） | 自動テスト（描画の分岐）、`browser` |

## 申し送りの内訳

- A-7: `BotSettingsView` の組／失敗の分類／1 件の発言の RPC の大きさ／`saveDigest` の存在の担保／最終利用日時を進める時点／`getBotSettings` が返す 2 つ／`ToolCallError.code` の 64 文字超／返事の途中の発言を指す再生成／出力が無い AI 操作の結果／rewindConversation の 3 行目／`Conversation` が受ける射影型／形の合わない会話 ID／出典のメモの引き方
- B-9: 残りの 17 件（`90cff80` の `spec/handoff.md` の「bot」の節から、A-7 の項目を除いたもの）

## 画面の文言（A）

- 読み手: パスワードを再設定した利用者（P-03）と、AI の接続を見る利用者（P-13）
- 決まりの出どころ: `spec/pages/index.md` の P-03・P-13。種類の呼び名の正本は `apps/web/app/components/settings/connectionKind.ts`、bot の接続の名前「fog bot」は `spec/domains/identity.md` の `AiClientConnectionOrigin`

## 画面の文言（B）

- 読み手: ログイン済みの利用者（fog の「書く人」）。画面は P-15 と、入口になる P-04（投稿したメモの下の「このメモをbotと整理する」と操作メニューの「この投稿について相談」）・ナビゲーション
- 決まりの出どころ: `spec/pages/index.md` P-15 に書かれた文言はそのまま使う。書かれていない文言は Figma の P-15 のフレーム、それも無ければ既存画面の同種の文言に合わせる
- どちらにも無い文言の正本は `apps/web/app/components/bot/` と `apps/web/app/presentation/bot/`
- 利用者に見せない語: 会話の `version`、「AI 操作」「ディスパッチャ」「ツール呼び出し」「圧縮」などの内部の語（画面では「操作」「要約」）

## 対象の画面幅

プロジェクトは幅を定めていない。`#22` の観測と同じ 390px（スマホ）と 1280px（PC）、それにレイアウトが切り替わる `lg`（1024px）とその手前の 1023px で見る。

## スコープ

含まない:

- main へのマージ、タグ付け、本番へのデプロイ
- 実物のプロバイダ API での疎通
- P-15 以外の画面の見た目の変更（A-10・B-7・B-13 が挙げる bot の表示と入口を除く）
- 会話の検索・エクスポート・分岐（仕様が無いと定める）

## ユーザーの答え

- 並行して進める（ほかの fog の改善と同時に、この Issue を実装する）
- fog が指定するパッケージを作業環境に入れてよい。公開の PR を出すところまで進めてよい
- PR の題名と本文の案を見せてから push する
- PR を Ready にするのは動作確認のあと。進め方は issue-ship に従う
