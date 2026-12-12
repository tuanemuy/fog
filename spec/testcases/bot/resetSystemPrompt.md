# テストケース: resetSystemPrompt

[usecases/bot.md](../../usecases/bot.md) の resetSystemPrompt に対するテストケース（S-BT-12）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 改訂 3 のときに設定したシステムプロンプトがあり、設定の `version` は 5。AI ガイダンスは改訂 4（`defaultUpdated: true`） | `expectedVersion: 5` で既定に戻す | `systemPrompt: { kind: "default" }`、`version: 6`、`defaultUpdated: false`、`previousGuidance: null`。承認モードは変わらない | |
| システムプロンプトは既定（`kind: "default"`）で、設定の `version` は 2 | `expectedVersion: 2` で既定に戻す | `systemPrompt: { kind: "default" }`、`version: 3` | |
| 画面 A と画面 B が設定を `version` 5 で読み、画面 A がシステムプロンプトを書き換えた | 画面 B から `expectedVersion: 5` で既定に戻す | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。画面 A が書いたシステムプロンプトのまま | |
