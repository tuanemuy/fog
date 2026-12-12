# テストケース: approveBotToolCall

[usecases/bot.md](../../usecases/bot.md) の approveBotToolCall に対するテストケース（S-BT-05）。承認・拒否の可否は [domains/bot.md](../../domains/bot.md) の `ToolCallProgress`、承認待ちのあいだの書き換えの照合は同ファイル「ツール呼び出し」に従う。AI 操作の業務エラーを Durable Object の RPC 入口が `failed` の記録に畳むケースは [recordToolCallFailure](./recordToolCallFailure.md) が持つ。

**各行の操作の `expectedVersion` は、明記しない限り操作の時点の会話の `version` である。**

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。`post_memo` のツール呼び出し T が `awaitingApproval` | `alwaysAllow: false` で承認する | T は `completed` になり、メモが投稿される（リビジョンの Actor は bot 接続の `AiClientActor`）。会話の `alwaysAllowedTools` は変わらない。会話の `version` が1進む | |
| 有効な bot 接続がある。承認モードは `askEveryWrite`。`post_memo` の T1 が `awaitingApproval`、会話の `version` は 5 | `alwaysAllow: true` で承認し、続けて同じ会話の次の発言の `post_memo` の T2 を実行する | T1 は `completed`、会話の `alwaysAllowedTools` に `post_memo` が入り、承認の応答の `version` は 7。T2 は承認なしで `completed` になる | |
| 有効な bot 接続がある。会話の `alwaysAllowedTools` は `{ post_memo }`。開き直した会話で `post_memo` の T が `awaitingApproval`、会話の `version` は 5 | `alwaysAllow: true` で承認する | T は `completed`、`alwaysAllowedTools` は `{ post_memo }` のままで、承認の応答の `version` は 6 | |
| 有効な bot 接続がある。メモ M を対象にした `update_memo` の T（本文 `"bot の案"`）が `awaitingApproval` で、そのあいだに利用者が M の本文を `"自分の修正"` に書き換えた | `alwaysAllow: false` で承認する | T は `failed`（`error.kind: "conflict"`・`error.code: "TARGET_CHANGED_WHILE_AWAITING"`、`settledAt` は操作時刻）で、`replayed: false`。M の本文は `"自分の修正"` のままで、リビジョンは増えない。会話の `version` が1進み、bot 接続の `lastUsedAt` は変わらない | |
| 有効な bot 接続がある。同じ発言の、トピック X に作る `create_document` の T1 と、X の説明文を変える `update_topic` の T2 が、どちらも `awaitingApproval` | T1 を承認し、続けて T2 を承認する | T1 は `completed` でドキュメントが X に作られる。T2 は `failed`（`error.code: "TARGET_CHANGED_WHILE_AWAITING"`）で、X の名前と説明文は変わらない | |
| 有効な bot 接続がある。同じ発言の `update_memo` の T1（本文 `"案1"`）と T2（本文 `"案2"`）が、どちらもメモ M を対象に `awaitingApproval` | T1 を `alwaysAllow: true` で承認し、続けて T2 を承認する | T1 は `completed` で M の本文は `"案1"` になり、`alwaysAllowedTools` に `update_memo` が入る。T2 は `failed`（`error.code: "TARGET_CHANGED_WHILE_AWAITING"`）で、M の本文は `"案1"` のまま | |
| 有効な bot 接続がある。メモ M はゴミ箱内で、M を対象にした `update_memo` の T（本文 `"bot の案"`）が `awaitingApproval` に入った。そのあいだに利用者が M を復元し、本文を `"自分の修正"` に書き換えた | `alwaysAllow: false` で承認する | T は `failed`（`error.kind: "conflict"`・`error.code: "TARGET_CHANGED_WHILE_AWAITING"`）で、`replayed: false`。M の本文は `"自分の修正"` のままで、リビジョンは増えない | |
| 有効な bot 接続がある。メモ M を対象にした `update_memo` の T が `awaitingApproval` で、そのあいだに利用者が M をゴミ箱へ移した | ユースケースを直接呼んで `alwaysAllow: true` で承認する | AI 操作の `NotFoundError` がそのまま投げられる。スコープごと巻き戻り、M はゴミ箱内のまま本文も変わらず、T は `awaitingApproval` のまま、`alwaysAllowedTools` も変わらない | |
| 有効な bot 接続がある。T は `requested`（まだ承認待ちになっていない） | 承認する | `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")`。T は実行されず、何も書かれない | |
| 有効な bot 接続がある。名前 `archive_memo` のツール呼び出し T が `awaitingApproval` で、そのあいだに `archive_memo` が目録から外れた | `alwaysAllow: true` で承認する | T は `failed`（`error.kind: "validation"`・`error.code: "UNKNOWN_AI_OPERATION"`）で、`replayed: false`。AI 操作は何も実行されない。会話の `alwaysAllowedTools` は変わらない（目録に戻せない名前は常に許可に足さない） | |
| 画面 A と B が同じ会話を `version` 5 で読んでいる。`post_memo` の T が `awaitingApproval` | B が `expectedVersion: 5` で承認し、続けて A が `expectedVersion: 5` で承認する | A は `ConflictError("OPTIMISTIC_LOCK_FAILURE")` で、記録済みの状態は返らない。メモは1件だけ投稿され、会話の `version` は B の承認の応答の値のまま | |
| T は承認され `completed` で記録済み | 承認する | `replayed: true` で記録済みの `completed` が返る。AI 操作は2回目を実行せず、会話の `version` も進まない | |
| 有効な bot 接続がある。T が `awaitingApproval`。ツール呼び出しの記録の保存で DB 障害が起きるようにしてある | `alwaysAllow: true` で承認する | `SystemError`。AI 操作の書き込みは残らず、T は `awaitingApproval` のまま、`alwaysAllowedTools` も変わらない | |
| bot 接続 B1 が失効していて、T が `awaitingApproval` | 承認し、続けて enableBot で bot を有効にし直してからもう一度承認する | 1回目は `ForbiddenError("BOT_NOT_ENABLED")` で、T は `awaitingApproval` のまま。有効化で新しい接続 B2 が作られ、2回目で T は `completed` になる。書き込みのリビジョンの Actor の `connectionId` は B2 | |
| 有効な bot 接続がある。`update_memo` の T が `awaitingApproval` で、そのあいだに `update_memo` の入力スキーマが変わり、記録した入力が合わなくなった | `alwaysAllow: true` で承認する | T は `failed`（`error.kind: "validation"`・`error.code: "TOOL_INPUT_SCHEMA_VIOLATION"`）で、`replayed: false`。メモは変わらない。会話の `alwaysAllowedTools` に `update_memo` が入る（常に許可は AI 操作の成否に依らず残る） | |
