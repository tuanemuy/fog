# テストケース: startConversation

[usecases/bot.md](../../usecases/bot.md) の startConversation に対するテストケース（S-BT-03 / S-BT-04）。件数上限は [domains/bot.md](../../domains/bot.md) の `ConversationQuota`（200 件）に従う。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話は0件 | 本文 `"読書メモを整理したい"`、添付なしで会話を始める | 会話が作られ、`conversation` は `title: null`・`firstUserMessageHead: "読書メモを整理したい"`・`alwaysAllowedTools: []`・`messageCount: 1`・`version: 0`・`updatedAt` が操作時刻で返る。`message` は `role: "user"`・`seq: 1`・`attachment: null`。会話の一覧の先頭に並ぶ | |
| 有効な bot 接続がある。active なメモ M（本文 `"本の感想"`）が存在する | `attachedMemoId: M` で会話を始める（「この投稿について相談」） | 最初のメッセージの `attachment` は `{ memoId: M, memo: { body: "本の感想", postedAt } }` で返る | |
| 有効な bot 接続がある。メモ M はゴミ箱内 | `attachedMemoId: M` で会話を始める | `NotFoundError("ATTACHED_MEMO_NOT_FOUND")`。会話は作られない（会話の件数は変わらない） | |
| 有効な bot 接続がある。会話が 200 件あり、改名する前の最終更新（`updatedAt`）は A が最も古く、次が B。B には bot が `post_memo` で投稿したメモ P がある。A は直前に改名されている | 会話を始める | 同じスコープで B がメッセージ・ツール呼び出し・出力・要約ごと消え、新しい会話が加わって件数は 200 のまま。B の `getConversation` は `NotFoundError("CONVERSATION_NOT_FOUND")`。メモ P は fog に残る。改名で A の `updatedAt` が進んでいるので A は消えない | |
| 有効な bot 接続がある。会話が 200 件で、メモ M はゴミ箱内 | `attachedMemoId: M` で会話を始める | `NotFoundError("ATTACHED_MEMO_NOT_FOUND")`。スコープごと巻き戻り、最終更新が最も古い会話も消えない（件数 200 のまま） | |
| bot 接続が失効している（有効な bot 接続が無い）。会話が 200 件 | 会話を始める | `ForbiddenError("BOT_NOT_ENABLED")`。会話は作られず、古い会話も消えない | |
| 有効な bot 接続がある | 本文が空白だけのメッセージで会話を始める | `BusinessRuleError(EmptyUserMessage)`。会話は作られない | |
| 有効な bot 接続がある | 長すぎる本文のメッセージで会話を始める | `BusinessRuleError(UserMessageTooLong)`。会話は作られない | |
| 本文に語 `"ZQXW"` を含む会話を始めた。メモ・ドキュメントにはその語が無い | `search` で `"ZQXW"` を検索する | 1件もヒットしない（会話は検索の対象にならない） | |
