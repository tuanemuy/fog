# テストケース: appendAssistantMessage

[usecases/bot.md](../../usecases/bot.md) の appendAssistantMessage に対するテストケース（S-BT-03 / S-BT-05 / S-BT-06 / S-BT-14）。ツール呼び出しの名前と入力スキーマは、identity の AI 操作の目録（[domains/identity.md](../../domains/identity.md)「AiOperationCatalog」）と application 層の原本に従う。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話の `version` は 1、最後のメッセージは利用者メッセージ | `provider: "anthropic"`・`model: "claude-sonnet-4-5"`・`completion: "complete"`、入力スキーマに適合するツール呼び出し2件（`search`、`post_memo`）で記録する | bot の発言が `seq: 2` で足され、`version` は 2。ツール呼び出しはサーバーが採番した `toolCallId` を持ち、`ordinal` 0・1 の順で、どちらも `requested`。この時点では何も実行されない（メモは投稿されていない） | |
| 有効な bot 接続がある。最後のメッセージは利用者メッセージ | `completion: "stopped"`、本文 `"途中まで"`、ツール呼び出しなしで記録する | `completion: "stopped"`・`text: "途中まで"`・`toolCalls: []` の発言が足される | |
| 有効な bot 接続がある | `completion: "stopped"` でツール呼び出しを1件含めて記録する | `ValidationError`。何も書かれない | |
| 有効な bot 接続がある | 目録に無い名前（`hard_delete_trash_item`）のツール呼び出しを含めて記録する | `ValidationError`。発言もツール呼び出しも記録されない（ゴミ箱・履歴の操作に至る呼び出しは会話に入らない） | |
| 有効な bot 接続がある。最後のメッセージは利用者メッセージ | 入力スキーマに適合する `search` と、`update_memo` の入力スキーマに合わない入力 `{ "foo": 1 }` の `update_memo` の2件で記録する | 発言は記録される（発言全体は拒否されない）。`search` は `requested`、`update_memo` は記録の時点で `failed`（`error.kind: "validation"`・`error.code: "TOOL_INPUT_SCHEMA_VIOLATION"`、`settledAt` は操作時刻）。どのメモも変わらない | |
| 有効な bot 接続がある。最後の bot の発言に `awaitingApproval` のツール呼び出しが残っている | 次の bot の発言を記録する | `BusinessRuleError(PendingToolCalls)`。何も書かれない | |
| 有効な bot 接続がある。最後の bot の発言のツール呼び出しがすべて終端している（`completed` と `rejected`） | 次の bot の発言を記録する | 発言が足される（ツールの結果を受けて bot が続ける） | |
| 有効な bot 接続がある。最後のメッセージは `completion: "complete"` でツール呼び出しを持たない bot の発言 | 次の bot の発言を記録する | `BusinessRuleError(UnexpectedAssistantMessage)`。何も書かれない（domains/bot.md 不変条件 4） | |
| 有効な bot 接続がある | ツール呼び出しを 40 件含めて記録する | `BusinessRuleError(TooManyToolCalls)`。何も書かれない | |
| 有効な bot 接続がある | `provider: "mistral"` で記録する | `BusinessRuleError(UnsupportedProvider)`。何も書かれない | |
| 有効な bot 接続がある | どのプロバイダの一覧にも無いモデル名 `"my-own-model-x"` で記録する | 記録は成功し、発言の `model` は `"my-own-model-x"`（モデル名はブラウザの自己申告を形だけで受け入れる） | |
| 画面 A と画面 B が同じ会話を `version` 4 で読んだ。画面 A で利用者メッセージを送り、`version` が 5 になった | 画面 B から `expectedVersion: 4` で記録する | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。何も書かれない | |
| bot 接続が失効している | bot の発言（止めた発言を含む）を記録する | `ForbiddenError("BOT_NOT_ENABLED")`。何も書かれない | |
