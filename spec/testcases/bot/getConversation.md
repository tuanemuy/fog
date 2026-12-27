# テストケース: getConversation

[usecases/bot.md](../../usecases/bot.md) の getConversation に対するテストケース（S-BT-03 / S-BT-05 / S-BT-08 / S-BT-09 / S-BT-14）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 会話が利用者メッセージ（seq 1）と bot の発言（seq 2。ツール呼び出し T0 `search` が `completed`、T1 `post_memo` が `awaitingApproval`）を持つ。要約は無い | 最新から取得する | 見出しと、`seq` 昇順の2件が返り、`digest: null`・`hasOlder: false`。T0 は `input`・`output`・`settledAt` を、T1 は `input` と `status: "awaitingApproval"`・空の `referencedItems` を持つ（再読み込み後に承認待ちから続けられる材料がそろう） | |
| `awaitingApproval` のツール呼び出しが2件ある。T1 はメモ M（本文 `"本の感想"`）の `delete`、T2 はトピック P（`"読書"`）に M を出典として作る `create_document` | 取得し、続けて M をゴミ箱へ移してもう一度取得する | 1回目の `referencedItems` は、T1 が M の `bodyHead: "本の感想"`、T2 が P の `name: "読書"` と M の `bodyHead: "本の感想"` を持つ。2回目は、どちらも M の `bodyHead` が `null` になる | |
| `awaitingApproval` のツール呼び出し T の名前が、記録のあとで目録から外れた | 取得する | 会話が返り、T の `referencedItems` は空である | |
| メッセージが 6 件ある会話を `coversThroughSeq: 4` で圧縮した | 最新から取得する | `digest` は記録した本文・`coversThroughSeq: 4`・要約を作ったプロバイダ・モデルを持つ。`messages` は seq 1〜6 の6件のまま（要約で画面のメッセージは消えない） | |
| メッセージが 120 件ある会話 | `limit: 50` で最新から取得し、続けて `beforeSeq: 71`・`limit: 50` で取得する | 1回目は seq 71〜120 が昇順で `hasOlder: true`、2回目は seq 21〜70 が昇順で `hasOlder: true` | |
| 会話の `alwaysAllowedTools` に `post_memo` と `archive_memo` を記録したあと、`archive_memo` が目録から外れた | 取得する | 見出しの `alwaysAllowedTools` は `["post_memo"]` だけである | |
| 未命名で、メッセージが 120 件あり、最初の利用者メッセージが 150 文字の会話 | `limit: 50` で最新から取得する | seq 1 はページに入らないが、`conversation` は `title: null` と、最初の利用者メッセージの先頭 100 文字の `firstUserMessageHead` を持つ | |
| seq 2 を Anthropic のモデル、seq 4 を OpenAI のモデルで記録した会話 | 取得する | seq 2 と seq 4 の bot の発言は、それぞれ記録したときの `provider` / `model` を持つ | |
| メモ M を添付して始めた会話があり、M をゴミ箱へ移した | 取得し、続けて M をゴミ箱から復元してもう一度取得する | 1回目の添付は `{ memoId: M, memo: null }`（削除されたメモ）。復元後の2回目は `memo` に M の本文と投稿日時が入る | |
| メモ M を添付して始めた会話で、bot が `get` で M を読み（出力に M の本文 `"秘密の下書き"` を含む）、発言で本文を引用し、`update_memo` の入力に本文を書いた。そのあと M をゴミ箱へ移し、ハードデリートした | 取得する | 添付は `memo: null`。`get` の `output`、`update_memo` の `input`、bot の発言の `text` のどれにも `"秘密の下書き"` が残る（会話のどこに残った写しもハードデリートの対象外） | |
| bot 接続が失効している。会話に `awaitingApproval` のツール呼び出しがある | 取得する | 認可エラーにならず会話が返る。ツール呼び出しは `awaitingApproval` のまま | |
| 会話を削除した（または件数上限で自動削除された） | その `conversationId` で取得する | `NotFoundError("CONVERSATION_NOT_FOUND")` | |
| 会話に `provider: "mistral"` の bot の発言と、名前 `archive_memo` の `completed` のツール呼び出しが記録されている。どちらも記録のあとでプロバイダの集合・目録から外れた | 取得する | 会話が返り、発言の `provider` は `"mistral"`、ツール呼び出しの `tool` は `"archive_memo"` のまま（記録済みの値は現在の集合に縛らない） | |
