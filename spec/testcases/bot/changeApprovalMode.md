# テストケース: changeApprovalMode

[usecases/bot.md](../../usecases/bot.md) の changeApprovalMode に対するテストケース（S-BT-11）。変えたモードが以後のツール実行に効くことは [executeBotToolCall](./executeBotToolCall.md) のケースが持つ。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| bot の設定を一度も変えていない（`getBotSettings` の `version` は 0）。bot 接続は失効している | `expectedVersion: 0` で `askDeletesOnly` に変える | 設定の行が作られ、`approvalMode: "askDeletesOnly"`・`version: 1` が返る。以後の `getBotSettings` も同じ値を返す（bot 接続が無くても変えられる） | |
| 設定の `version` が 3 | `expectedVersion: 3` で `neverAsk` に変える | `approvalMode: "neverAsk"`・`version: 4`。システムプロンプトは変わらない | |
| 設定の `version` が 4 で、承認モードは `neverAsk` | `expectedVersion: 4` で `neverAsk` に変える | `approvalMode: "neverAsk"`・`version: 5`（同じ値への変更でも `version` は進む） | |
| 画面 A と画面 B が設定を `version` 0 で読み、画面 A が `askDeletesOnly` に変えた | 画面 B から `expectedVersion: 0` で `neverAsk` に変える | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。承認モードは `askDeletesOnly` のまま | |
| 設定がある | 未知のモード `"always"` に変える | `BusinessRuleError(UnsupportedApprovalMode)`。承認モードは変わらない | |
