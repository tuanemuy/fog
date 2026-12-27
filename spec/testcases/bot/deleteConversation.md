# テストケース: deleteConversation

[usecases/bot.md](../../usecases/bot.md) の deleteConversation に対するテストケース（S-BT-10）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 会話 C があり、C の中で bot が `post_memo` でメモ P を投稿し、`delete` でメモ Q をゴミ箱へ移している | C を削除する | C はメッセージ・ツール呼び出し・出力・要約ごと消え、`getConversation` は `NotFoundError("CONVERSATION_NOT_FOUND")`、会話の一覧にも並ばない。ゴミ箱には C が入らない。P は fog に残り、Q はゴミ箱に残る | |
| bot 接続が失効している | 会話を削除する | 認可エラーにならず、会話が消える | |
| 会話は別の画面で既に削除されている | 同じ会話を削除する | `NotFoundError("CONVERSATION_NOT_FOUND")` | |
| 容量の上限に近く、User Data DO への行の追加・更新が失敗し、削除だけが通る | 会話を削除する | 削除は成功する（削除以外の行を1つも書かない） | |
