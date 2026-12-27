# テストケース: renameConversation

[usecases/bot.md](../../usecases/bot.md) の renameConversation に対するテストケース（S-BT-09）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 未命名の会話があり、`version` は 4 | `expectedVersion: 4` で `"読書メモの整理"` に改名する | `title` は `"読書メモの整理"`、`version` は 5、`updatedAt` は操作時刻 | |
| 自動生成タイトル `"メモ整理の相談"` が付いた会話 | `"本の整理"` に改名する | `title` は `"本の整理"` になる（利用者の改名はいつでも上書きする） | |
| bot 接続が失効している | 改名する | 認可エラーにならず、改名される | |
| 画面 A と画面 B が同じ会話を `version` 4 で読み、画面 A で次のメッセージを送った | 画面 B から `expectedVersion: 4` で改名する | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。タイトルは変わらない | |
| 会話がある | 空白だけのタイトルで改名する | `BusinessRuleError(EmptyConversationTitle)`。タイトルは変わらない | |
| 会話がある | 長すぎるタイトルで改名する | `BusinessRuleError(ConversationTitleTooLong)`。タイトルは変わらない | |
