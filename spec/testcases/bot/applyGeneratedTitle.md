# テストケース: applyGeneratedTitle

[usecases/bot.md](../../usecases/bot.md) の applyGeneratedTitle に対するテストケース（S-BT-03）。

**各行の操作の `expectedVersion` は、明記しない限り操作の時点の会話の `version` である。**

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。最初の返事が終わった未命名の会話（`version` は 2） | `"メモ整理の相談"` を適用する | `result: "applied"`、`title` は `"メモ整理の相談"`、`version` は 3、`updatedAt` は操作時刻 | |
| 有効な bot 接続がある。利用者が `"本の整理"` に改名済みの会話 | `"メモ整理の相談"` を適用する | `result: "skipped"`。`title` は `"本の整理"` のまま、`version` も `updatedAt` も進まない | |
| 有効な bot 接続がある。未命名の会話 | 改行を含むタイトルを適用する | `BusinessRuleError(ConversationTitleMultiline)`。`title` は null のままで、会話の一覧では最初の利用者メッセージの先頭が代わりに示される | |
| 画面 A と B が、最初の返事が終わった未命名の会話を `version` 2 で読んでいる | B がメッセージを送って bot の発言が記録され（`version` は 4 になる）、続けて A が `expectedVersion: 2` で `"メモ整理の相談"` を適用する | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。`title` は null のままで、`version` は 4 のまま | |
| bot 接続が失効している。未命名の会話 | タイトルを適用する | `ForbiddenError("BOT_NOT_ENABLED")`。`title` は null のまま | |
