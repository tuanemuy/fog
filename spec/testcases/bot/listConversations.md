# テストケース: listConversations

[usecases/bot.md](../../usecases/bot.md) の listConversations に対するテストケース（S-BT-09）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 会話 A・B・C があり、`updatedAt` は C > B > A | 一覧を取得する | C・B・A の順で返る。各要素に `conversationId` / `title` / `firstUserMessageHead` / `latestMessageHead` / `messageCount` / `updatedAt` / `createdAt` / `version` が含まれる | |
| 会話 A・B・C（`updatedAt` は C > B > A）。そのあと B で `search` のツール呼び出しを実行し、続けて A を改名した | 一覧を取得する | A・B・C の順で返る。ツールの実行も改名も `updatedAt` を進める（最終更新） | |
| 未命名の会話があり、最初の利用者メッセージは 150 文字 | 一覧を取得する | その要素は `title: null`、`firstUserMessageHead` は最初の利用者メッセージの先頭 100 文字 | |
| 会話 A の最後は 150 文字の bot の発言、会話 B の最後はツール呼び出しだけの bot の発言、会話 C の最後は利用者メッセージ | 一覧を取得する | `latestMessageHead` は、A が `role: "assistant"` と本文の先頭 100 文字、B が `role: "assistant"` と空文字、C が `role: "user"` とその本文 | |
| 会話が0件 | 一覧を取得する | `items: []`・`nextCursor: null`。エラーではない | |
| 会話が3件 | `limit: 2` で取得し、返った `nextCursor` で次のページを取得する | 1ページ目は新しい側の2件と非 null の `nextCursor`、2ページ目は残りの1件と `nextCursor: null` | |
| bot 接続が失効している | 一覧を取得する | 認可エラーにならず、一覧が返る | |
