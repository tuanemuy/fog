# テストケース: listAiClientConnections

[usecases/identity.md](../../usecases/identity.md) の listAiClientConnections に対するテストケース。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| ユーザーが active な接続を複数保有 | 一覧を取得する | 全接続が `connectedAt` 降順で返る。各要素に `connectionId` / `clientName` / `status: "active"` / `connectedAt` / `lastUsedAt` が含まれ、`revokedAt` は null | |
| ユーザーが接続を1件も持たない | 一覧を取得する | 空配列が返る（エラーではない） | |
| ユーザーが active と revoked の接続を混在して保有 | 一覧を取得する | 失効済み接続も事実として含まれて返る。revoked の要素は `status: "revoked"` かつ `revokedAt` が非 null（一覧に出すかは UI の判断） | |
| 未使用の接続（外部 AI クライアントはトークンが一度も認可検証を通っていない。bot はツール呼び出しを `completed` としても、AI 操作の業務エラーによる `failed` としても一度も記録していない） | 一覧を取得する | 該当接続の `lastUsedAt` は null | |
| 外部 AI クライアントの接続で、トークンが時刻 T に API 呼び出しの認可検証を通った | 一覧を取得する | 該当接続の `lastUsedAt` は T | |
| ユーザー A とユーザー B がそれぞれ接続を保有 | ユーザー A の `userId` で一覧を取得する | ユーザー A の接続のみが返る（他ユーザーの接続は含まれない） | |
| `AiClientConnectionRepository.listByUserId` で DB 例外が発生する | 一覧を取得する | `SystemError` | |
| 前回のリセット完了より前に作られた接続と、それ以降に作られた接続の両方を保有する | パスワードリセットを完走したあと一覧を取得する | **`createdAtResetVersion` が前進前の `account.resetVersion` と等しい接続（= 前回のリセット完了以降に作られた接続）だけが `revoked` になり、それより古い接続は `active` のまま残る** | |
| 接続を作ったあとパスワードを変更し、その後にリセットを完走する | 一覧を取得する | 当該接続は `revoked` になる。**基準は `credentialVersion` ではなく `createdAtResetVersion` なので、あいだにパスワード変更が挟まっても失効の対象から外れない** | |
| active な接続を保有する | パスワードを変更する（リセットではない）だけで一覧を取得する | 接続は `active` のまま残る（`resetVersion` はリセット完了でのみ前進するため） | |
| 外部 AI クライアントの active な接続（`clientName: "Claude Desktop"`）と、active な bot 接続を保有する | 一覧を取得する | 外部 AI クライアントの要素は `kind: "oauth"`・`clientName: "Claude Desktop"`、bot の要素は `kind: "bot"`・`clientName: "fog bot"` で、同じ一覧に並ぶ | |
| active な bot 接続を保有し、bot のツール呼び出しを時刻 T に `completed`、または AI 操作の業務エラーによる `failed` として記録した | 一覧を取得する | bot 接続の `lastUsedAt` は T | |
