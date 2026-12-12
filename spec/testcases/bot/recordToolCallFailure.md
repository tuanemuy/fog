# テストケース: recordToolCallFailure

[usecases/bot.md](../../usecases/bot.md) の recordToolCallFailure と、それを呼ぶ Durable Object の RPC 入口（同ファイル「ツール実行の業務エラーの記録」）に対するテストケース（S-BT-05）。記録するかの分類は同ファイルの `classifyToolCallFailure`、記録済みの状態を返すかは [domains/bot.md](../../domains/bot.md) の `ToolCallProgress.decideFailureRecord` に従う。「RPC 入口から」の行は、executeBotToolCall / approveBotToolCall を User Data DO の RPC 入口経由で、操作の時点の会話の `version` を `expectedVersion` にして呼び、返る封筒を観測する。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。`update_memo` のツール呼び出し T が `requested`、会話の `version` は 5 | `error: { kind: "notFound", code: "", message: "memo not found" }`（memo の AI 操作の不在）・`alwaysAllow: false` で記録する | T は `failed`（`error` は `{ kind: "notFound", code: "", message: "memo not found" }`、`settledAt` は操作時刻）になり、`replayed: false`。会話の `version` は 6、`updatedAt` は操作時刻。`alwaysAllowedTools` は変わらない。bot 接続の `lastUsedAt` は操作時刻 | |
| 有効な bot 接続がある。`update_memo` の T が `awaitingApproval` | `alwaysAllow: true` で記録する | T は `failed` になり、会話の `alwaysAllowedTools` に `update_memo` が入る（承認の選択は AI 操作の成否に依らず残る） | |
| T は別の画面で承認され `completed` で記録済み | 失敗を記録する | `replayed: true` で記録済みの `completed` が返る。何も書かれない | |
| 実行のあとに会話が別の画面で削除された | 失敗を記録する | `NotFoundError("CONVERSATION_NOT_FOUND")` | |
| bot 接続が失効している。T が `requested` | 失敗を記録する | `ForbiddenError("BOT_NOT_ENABLED")`。T は `requested` のまま | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`create_document` の T の入力が、存在しないメモ ID を出典に含む | RPC 入口から T を実行する | 成功の封筒で T が `failed`（`error.kind: "notFound"`）として返る。ドキュメントは作られず、出典リンク・検索の projection・作成先トピックの `version` も変わらない。会話の `version` は1だけ進み、bot 接続の `lastUsedAt` は操作時刻になる | |
| 有効な bot 接続がある。メモ M を対象にした `update_memo` の T が `awaitingApproval` で、そのあいだに利用者が M をゴミ箱へ移した | RPC 入口から `alwaysAllow: true` で承認する | 成功の封筒で T が `failed`（`error.kind: "notFound"`）として返る。M はゴミ箱内のまま本文も変わらない。`alwaysAllowedTools` に `update_memo` が入る | |
| 有効な bot 接続がある。T は `requested`（まだ承認待ちになっていない） | RPC 入口から承認する | 失敗の封筒で `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")` が返り、記録されない。T は `requested` のまま | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`update_memo` の T が `requested`。AI 操作の本体が `ConflictError("OPTIMISTIC_LOCK_FAILURE")` を投げるようにしてある | RPC 入口から T を実行する | 失敗の封筒で `ConflictError("OPTIMISTIC_LOCK_FAILURE")` が返る。AI 操作の側から来ても記録されない。T は `requested` のままで、会話の `version` も変わらない | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`post_memo` の T が `requested`。ツール呼び出しの記録の保存で DB 障害が起きるようにしてある | RPC 入口から T を実行する | 失敗の封筒で `SystemError` が返る（基盤障害は記録しない）。T は `requested` のままで、同じ ID で実行し直せる | |
| memo / knowledge / search の AI 操作の本体が投げるエラーのコードの全数 | `BotErrorCode` の値と突き合わせる | 重なるコードが無い | |
