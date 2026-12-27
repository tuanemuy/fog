# テストケース: changeSystemPrompt

[usecases/bot.md](../../usecases/bot.md) の changeSystemPrompt に対するテストケース（S-BT-12）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| システムプロンプトは既定のまま、設定の `version` は 2。AI ガイダンスは改訂 4 | `expectedVersion: 2` で `"簡潔に答えて"` に置き換える | `systemPrompt` は `{ kind: "custom", text: "簡潔に答えて", basedOnGuidanceRevision: 4 }`、`version: 3`、`defaultUpdated: false`。承認モードは変わらない | |
| AI ガイダンスの改訂 3 で `"簡潔に答えて"` を設定し、`systemPrompt` は `{ kind: "custom", text: "簡潔に答えて", basedOnGuidanceRevision: 3 }`。いま AI ガイダンスは改訂 4 | 同じ `"簡潔に答えて"` で置き換える | `systemPrompt` は `{ kind: "custom", text: "簡潔に答えて", basedOnGuidanceRevision: 4 }`、`defaultUpdated: false` | |
| 設定がある | 空白だけの文で置き換える | `BusinessRuleError(EmptySystemPrompt)`。システムプロンプトは変わらない | |
| 設定がある | 40,000 文字の文で置き換える | `BusinessRuleError(SystemPromptTooLong)`。システムプロンプトは変わらない | |
| 画面 A と画面 B が設定を `version` 2 で読み、画面 A が承認モードを変えた | 画面 B から `expectedVersion: 2` で置き換える | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。システムプロンプトは変わらない | |
