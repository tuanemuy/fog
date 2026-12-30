# テストケース: rewindConversation

[usecases/bot.md](../../usecases/bot.md) の rewindConversation に対するテストケース（S-BT-07）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話は利用者 u1・bot a2・利用者 u3・bot a4 の4件で、`version` は 6 | `expectedVersion: 6`・`fromMessageId: a4` で巻き戻し、続けて bot の発言を記録する | a4 が消え、`messageCount` は 3、`version` は 7。続く `appendAssistantMessage` は `seq: 4` で受け付けられる | |
| 有効な bot 接続がある。上の会話に `coversThroughSeq: 2` の要約がある | `fromMessageId: a4` で巻き戻す | `digestDiscarded: false`。要約は `coversThroughSeq: 2` のまま残る（消えた範囲が要約の範囲より後ろ） | |
| 有効な bot 接続がある。会話の最後の発言は a2 で、そのツール呼び出しは、T0 `post_memo` が `completed`（メモ P を投稿済み）、T1 `delete` が `awaitingApproval` | `fromMessageId: a2` で巻き戻す | a2 以降が消え、T0・T1 は遷移せずに消える。メモ P は fog に残る。巻き戻しの応答の `version` を `expectedVersion` にして T1 の ID で `approveBotToolCall` を呼ぶと `NotFoundError("TOOL_CALL_NOT_FOUND")` で、`delete` は実行されない | |
| 有効な bot 接続がある | 利用者メッセージの ID を指して巻き戻す | `ValidationError("NOT_AN_ASSISTANT_MESSAGE")`。何も消えない | |
| 画面 A と画面 B が同じ会話を `version` 6 で読み、画面 A でツール呼び出しを実行した | 画面 B から `expectedVersion: 6` で巻き戻す | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。何も消えない | |
| bot 接続が失効している | 巻き戻す | `ForbiddenError("BOT_NOT_ENABLED")`。何も消えない | |
