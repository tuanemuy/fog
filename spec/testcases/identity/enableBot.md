# テストケース: enableBot

[usecases/identity.md](../../usecases/identity.md) の enableBot に対するテストケース（S-BT-01）。bot 接続が bot 接続を要する操作の認可に効くことは `spec/testcases/bot/` の各ケースが持つ。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| bot 接続を1件も持たない。外部 AI クライアントの active な接続が1件ある | bot を有効にする | `result: "enabled"` と新しい `connectionId` が返る。接続一覧に `kind: "bot"`・`clientName: "fog bot"`・`status: "active"`・`lastUsedAt: null` の接続が加わり、外部 AI クライアントの接続は変わらない。以後 `startConversation` が通る | |
| active な bot 接続 B1 がある | bot を有効にする（2つの画面から続けて2回押した場合を含む） | `result: "alreadyEnabled"`・`connectionId: B1`。新しい接続は作られず、active な bot 接続は B1 の1件だけ | |
| bot 接続 B1 が失効している（active な bot 接続は無い） | bot を有効にする | `result: "enabled"` と、B1 と異なる `connectionId` B2 が返る。B1 は `revoked` のまま戻らず、接続一覧には B1（revoked）と B2（active）が並ぶ。bot 接続を要する操作が再び通る | |
