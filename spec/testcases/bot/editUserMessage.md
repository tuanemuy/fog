# テストケース: editUserMessage

[usecases/bot.md](../../usecases/bot.md) の editUserMessage に対するテストケース（S-BT-07）。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。会話は利用者 u1・bot a2・利用者 u3・bot a4 の4件で、`version` は 8 | `expectedVersion: 8` で u3 を本文 `"言い直し"` に編集する | u3 と a4 が消え、新しい ID の利用者メッセージ（`seq: 3`、本文 `"言い直し"`）が足される。`messageCount` は 3、`version` は 9、`digestDiscarded: false` | |
| 有効な bot 接続がある。上の会話に `coversThroughSeq: 4` の要約がある | u3 を編集する | `digestDiscarded: true`。`getConversation` の `digest` は null になる（要約の範囲のメッセージが消えたので、要約も同じスコープで消える） | |
| 上の会話で、a4 のツール呼び出しのうち `post_memo` が完了してメモ P を投稿し、`update_memo` が完了してメモ Q に新しいリビジョンを積んでいる | u3 を編集する | P と Q の新しいリビジョンは fog に残る（Actor は bot）。a4 のツール呼び出しは会話から消え、編集の応答の `version` を `expectedVersion` にしてその ID で `executeBotToolCall` を呼ぶと `NotFoundError("TOOL_CALL_NOT_FOUND")` | |
| 有効な bot 接続がある。メモ M を添付して始めた会話 | 最初の利用者メッセージ（seq 1）を編集する | seq 1 より後ろが消え、新しい seq 1 のメッセージは添付 M を引き継ぐ。`messageCount` は 1 | |
| 有効な bot 接続がある | bot の発言の ID を指して編集する | `ValidationError("NOT_A_USER_MESSAGE")`。何も消えない | |
| 画面 A と画面 B が同じ会話を `version` 8 で読み、画面 A で次のメッセージを送った | 画面 B から `expectedVersion: 8` で編集する | `ConflictError("OPTIMISTIC_LOCK_FAILURE")`。何も消えない | |
| 有効な bot 接続がある | u3 を空の本文に編集する | `BusinessRuleError(EmptyUserMessage)`。スコープごと巻き戻り、u3 と a4 は残る | |
| 有効な bot 接続がある | u3 を長すぎる本文に編集する | `BusinessRuleError(UserMessageTooLong)`。スコープごと巻き戻り、u3 と a4 は残る | |
| bot 接続が失効している | u3 を編集する | `ForbiddenError("BOT_NOT_ENABLED")`。何も消えない | |
