# テストケース: compactConversation

[usecases/bot.md](../../usecases/bot.md) の compactConversation に対するテストケース（S-BT-13）。範囲の条件は [domains/bot.md](../../domains/bot.md) の `Conversation.compact` に従う。要約が巻き戻し・編集で消えるケースは [editUserMessage](./editUserMessage.md) / [rewindConversation](./rewindConversation.md) が持つ。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話は u1・a2・u3・a4・u5・a6 の6件（a6 はツール呼び出しを持たない）、`version` は 10、要約は無い | `expectedVersion: 10`・`coversThroughSeq: 4`・本文 `"これまでの相談の要約"`・`provider: "anthropic"`・`model: "claude-sonnet-4-5"` で記録する | `digest` は渡した本文・`coversThroughSeq: 4`・プロバイダ・モデルと、操作時刻の `createdAt` を持つ。会話の `version` は 11、`updatedAt` は操作時刻、`messageCount` は 6 のまま。`getConversation` は要約と6件のメッセージを返す（画面のメッセージは消えない） | |
| 有効な bot 接続がある。上の会話に `coversThroughSeq: 4` の要約がある | `coversThroughSeq: 6` で記録する | 要約が置き換わり、`getConversation` の `digest` は新しい本文と `coversThroughSeq: 6` を持つ（要約は高々1つ） | |
| 有効な bot 接続がある。会話に `coversThroughSeq: 4` の要約がある | `coversThroughSeq: 3` で記録する | `BusinessRuleError(DigestRangeOutOfBounds)`。要約は `coversThroughSeq: 4` のまま | |
| 有効な bot 接続がある。会話は6件で、最後の bot の発言 a6 に `awaitingApproval` のツール呼び出しがある | `coversThroughSeq: 6` で記録する | `BusinessRuleError(DigestCoversOpenToolCalls)`。何も書かれない | |
| 画面 A が会話を `version` 10 で読んで要約を作るあいだに、画面 B で次のメッセージを送り `version` が 11 になった | 画面 A から `expectedVersion: 10` で記録する | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。要約は書かれない | |
| 有効な bot 接続がある | 空白だけの本文で記録する | `BusinessRuleError(EmptyDigest)`。何も書かれない | |
| bot 接続が失効している | 要約を記録する | `ForbiddenError("BOT_NOT_ENABLED")`。何も書かれない | |
