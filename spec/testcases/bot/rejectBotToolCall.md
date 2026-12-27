# テストケース: rejectBotToolCall

[usecases/bot.md](../../usecases/bot.md) の rejectBotToolCall に対するテストケース（S-BT-05）。

**各行の操作の `expectedVersion` は、明記しない限り操作の時点の会話の `version` である。**

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。メモ M を対象にした `delete` のツール呼び出し T が `awaitingApproval` | 理由 `"まだ残しておきたい"` で拒否する | T は `rejected`（`reason: "まだ残しておきたい"`、`settledAt` は操作時刻）になる。M はゴミ箱に入らない。会話の `version` が1進む | |
| 有効な bot 接続がある。T が `awaitingApproval` | 理由を空白だけにして拒否する | T は `rejected`（`reason: null`）になる | |
| 有効な bot 接続がある。T が `awaitingApproval` | 1,000 文字の理由で拒否する | `BusinessRuleError(RejectionReasonTooLong)`。T は `awaitingApproval` のまま | |
| 有効な bot 接続がある。名前 `archive_memo` のツール呼び出し T が `awaitingApproval` で、そのあいだに `archive_memo` が目録から外れた | 拒否する | T は `rejected` になる（拒否は AI 操作を呼ばないので、名前が目録に無くても拒否として記録される） | |
| 有効な bot 接続がある。T は `requested`（まだ承認待ちになっていない） | 拒否する | `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")`。何も書かれない | |
| 画面 A と B が同じ会話を `version` 5 で読んでいる。メモ M を対象にした `delete` の T が `awaitingApproval` | B が `expectedVersion: 5` で T を承認し、続けて A が `expectedVersion: 5` で T を拒否する | A は `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。T は `completed` のまま（M はゴミ箱内）で、A の拒否では何も書かれない | |
| T は承認され `completed` で記録済み | 拒否する | `replayed: true` で記録済みの `completed` が返る。何も書かれない | |
| bot 接続が失効している。T が `awaitingApproval` | 拒否する | `ForbiddenError("BOT_NOT_ENABLED")`。T は `awaitingApproval` のまま | |
