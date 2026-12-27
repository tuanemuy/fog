# テストケース: appendUserMessage

[usecases/bot.md](../../usecases/bot.md) の appendUserMessage に対するテストケース（S-BT-03 / S-BT-05 / S-BT-14）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話の `version` は 3、最後のメッセージはツール呼び出しを持たない bot の発言（seq 2） | `expectedVersion: 3` で本文 `"続けて"` を送る | `role: "user"`・`seq: 3` のメッセージが足され、会話の `version` は 4、`updatedAt` は操作時刻になる。`cancelledToolCallIds: []` | |
| 有効な bot 接続がある。最後の bot の発言のツール呼び出しは T0 が `completed`、T1 が `awaitingApproval`、T2 が `requested` | 次のメッセージを送る | 同じスコープで T1・T2 が `cancelled`（`settledAt` は操作時刻）になり、T0 は `completed` のまま。`cancelledToolCallIds` は T1・T2。T1・T2 の AI 操作は実行されない（fog は変わらない）。このあと送信の応答の `version` を `expectedVersion` にして T1 に `approveBotToolCall` を呼ぶと、`replayed: true` で `cancelled` が返り、何も実行されない | |
| 有効な bot 接続がある。最後のメッセージは `completion: "stopped"` の bot の発言 | 次のメッセージを送る | メッセージが足される（止めた発言のあとに続けられる） | |
| 画面 A と画面 B が同じ会話を `version` 5 で読んだ。画面 A でツール呼び出しを実行し、会話の `version` が 6 になった | 画面 B から `expectedVersion: 5` で送る | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。メッセージは足されず、ツール呼び出しも取り消されない | |
| 有効な bot 接続がある。最後のメッセージが利用者メッセージ（bot の返事が記録されていない） | 次のメッセージを送る | `BusinessRuleError(UnexpectedUserMessage)`。何も書かれない | |
| bot 接続が失効している。最後の bot の発言に `awaitingApproval` のツール呼び出し T がある | 次のメッセージを送る | `ForbiddenError("BOT_NOT_ENABLED")`。メッセージは足されず、T は `awaitingApproval` のまま | |
| 有効な bot 接続がある | 本文が空のメッセージを送る | `BusinessRuleError(EmptyUserMessage)`。何も書かれない | |
| 有効な bot 接続がある | 長すぎる本文のメッセージを送る | `BusinessRuleError(UserMessageTooLong)`。何も書かれない | |
| 会話が別の画面で削除された | その会話に送る | `NotFoundError("CONVERSATION_NOT_FOUND")` | |
