# テストケース: executeBotToolCall

[usecases/bot.md](../../usecases/bot.md) の executeBotToolCall に対するテストケース（S-BT-05 / S-BT-14）。承認の判定は [domains/bot.md](../../domains/bot.md) の `requiresApproval`、記録済みの状態を返すかは `ToolCallProgress`、Actor は `BotActor` に従う。AI 操作の業務エラーを Durable Object の RPC 入口が `failed` の記録に畳むケースは [recordToolCallFailure](./recordToolCallFailure.md) が持つ。

**各行の操作の `expectedVersion` は、明記しない限り操作の時点の会話の `version` である。**

**期待結果の「何も書かれない」は、会話（ルートの `version`・ツール呼び出しの状態）と fog の業務データ（メモ・ドキュメント・トピック・リビジョン・検索の projection・ゴミ箱）の両方が操作の前と同じであることを指す。**

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 有効な bot 接続がある。承認モードは `askEveryWrite`。`search` のツール呼び出し T が `requested` | T を実行する | T は `completed` になり、`output` に検索結果が入る。`replayed: false`。会話の `version` が1進み、`updatedAt` は操作時刻。bot 接続の `lastUsedAt` は操作時刻になる（読み取りは承認なしで実行される） | |
| 有効な bot 接続がある。承認モードは `askEveryWrite`、会話の `alwaysAllowedTools` は空。`post_memo` のツール呼び出し T が `requested` | T を実行する | T は `awaitingApproval` になり、メモは投稿されない。会話の `version` が1進み、bot 接続の `lastUsedAt` は変わらない | |
| 有効な bot 接続がある。承認モードは `askDeletesOnly`。同じ発言の `post_memo` の T1 と `delete` の T2 が `requested` | T1、T2 をそれぞれ実行する | T1 は `completed` になりメモが投稿される。T2 は `awaitingApproval` になり、対象は消えず、返る `referencedItems` は対象の現在の値を持つ | |
| 有効な bot 接続がある。承認モードは `neverAsk`。メモ M を対象にした `delete` のツール呼び出し T が `requested` | T を実行する | T は `completed` になり、M はゴミ箱に入る（人間のゴミ箱画面から復元できる）。ゴミ箱の保持期限の起床も同じスコープで投入される | |
| 有効な bot 接続がある。承認モードは `askEveryWrite`。会話 C1 の `alwaysAllowedTools` は `{ post_memo }`。C1 に `post_memo` の T1 と `update_memo` の T2、別の会話 C2 に `post_memo` の T3 が `requested` | T1、T2、T3 をそれぞれ実行する | T1 は承認なしで `completed`。T2 と T3 は `awaitingApproval` | |
| `askEveryWrite` のときに `post_memo` の T を記録し、実行の前に承認モードを `neverAsk` に変えた | T を実行する | 承認なしで `completed` になる | |
| `askEveryWrite` で T が `awaitingApproval` になったあと、承認モードを `neverAsk` に変えた | T をもう一度実行する | `replayed: true` で `awaitingApproval` が返る。T は実行されず、何も書かれない | |
| 有効な bot 接続 B がある。`provider: "anthropic"`・`model: "claude-sonnet-4-5"` の発言の `post_memo` の T が承認不要で実行される | T を実行し、投稿されたメモのリビジョン履歴を読む | リビジョンの Actor は `AiClientActor` で、`connectionId` は B、`clientName` は `fog bot · Anthropic · claude-sonnet-4-5`。`UserActor` ではない | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`create_document` の T の入力が、存在しないメモ ID を出典に含む | ユースケースを直接呼んで T を実行する | AI 操作の `NotFoundError` がそのまま投げられる。スコープごと巻き戻り、何も書かれない（ドキュメントは作られず、T は `requested` のまま） | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`post_memo` の T が `requested`。ツール呼び出しの記録の保存で DB 障害が起きるようにしてある | T を実行し、障害を解いてから同じ T をもう一度実行する | 1回目は `SystemError`。メモは投稿されておらず（検索にも現れない）、T は `requested` のまま、会話の `version` も変わらない。2回目で T は `completed` になり、メモはちょうど1件投稿される | |
| 画面 A と B が同じ会話を `version` 5 で読んでいる。末尾の bot の発言の `search` の T が `requested` | B が `expectedVersion: 5` で T を実行し（会話の `version` は 6 になる）、続けて A が `expectedVersion: 5` で T を実行する | A は `ConflictError("OPTIMISTIC_LOCK_FAILURE")` で、記録済みの状態は返らない（`replayed: true` にならない）。検索は2回目を実行されず、会話の `version` は 6 のまま。会話を読み直すと T は `completed` である | |
| T が `completed` で記録済み | T をもう一度実行する | `replayed: true` で、記録済みの `completed` と `output` が返る。AI 操作は再実行されず（メモ・リビジョンは増えない）、会話の `version` も進まない | |
| 有効な bot 接続がある。本文が日本語 200,000 文字（UTF-8 で約 600,000 バイト）のドキュメント D を対象にした `get` の T が `requested` | T を実行する | T は `completed` で、`output.content` はコードポイントの境界で 500,000 バイト以下に切り詰められ、`output.truncated: true` | |
| bot 接続が失効している。`search` の T が `requested` | T を実行する | `ForbiddenError("BOT_NOT_ENABLED")`。読み取りも実行されず、T は `requested` のまま | |
| 会話 C1 のツール呼び出し T がある | 会話 C2 の `conversationId` と T で実行する | `NotFoundError("TOOL_CALL_NOT_FOUND")`。何も書かれない | |
| 有効な bot 接続がある。承認モードは `neverAsk`。名前 `archive_memo` のツール呼び出し T が `requested` で、`archive_memo` は記録のあとで目録から外れた | T を実行する | T は `failed`（`error.kind: "validation"`・`error.code: "UNKNOWN_AI_OPERATION"`）で、`replayed: false`。AI 操作は何も実行されず、fog の業務データは変わらない。会話の `version` が1進み、bot 接続の `lastUsedAt` は変わらない | |
| 有効な bot 接続がある。承認モードは `neverAsk`。`post_memo` のツール呼び出し T が入力 `{ "body": "買い物" }` で `requested` で、記録のあとで `post_memo` の入力スキーマに必須の項目が足された | T を実行する | T は `failed`（`error.kind: "validation"`・`error.code: "TOOL_INPUT_SCHEMA_VIOLATION"`、`error.message` は違反の要約）で、`replayed: false`。メモは投稿されず、fog の業務データは変わらない。会話の `version` が1進み、bot 接続の `lastUsedAt` は変わらない | |
| 有効な bot 接続がある。承認モードは `askEveryWrite`。メモ M を対象にした `update_memo` の T が `requested` で、記録のあとで `update_memo` の入力スキーマが変わり、記録した入力が合わなくなった | T を実行する | T は承認待ちにならず `failed`（`error.code: "TOOL_INPUT_SCHEMA_VIOLATION"`）になる。M は変わらない | |
| 有効な bot 接続がある。承認モードは `askEveryWrite`。メモ M はゴミ箱内で、M を対象にした `update_memo` の T1 と、M を出典に含む `create_document` の T2 が `requested` | ユースケースを直接呼んで T1、T2 をそれぞれ実行する | どちらも AI 操作と同じ `NotFoundError` が投げられ、承認待ちにならない。何も書かれない | |
