# 設計判断 — Issue #47

## ADR-001: PR を 2 本に分ける

- **Context:** Issue の「実装の分け方」がサーバー側とブラウザ側を分けている。ブラウザ側はサーバー側の型と操作の原本に依存する。
- **Decision:** サーバー側（`Refs #47`）、ブラウザ側と画面（`Closes #47`）の順に出す。
- **Consequences:** 1 本目を取り込んだ時点では bot の入口が画面に無い。1 本目は、外部の AI アプリから見える振る舞いを変えない（AC A-5）。

## ADR-002: 接続の表の作り替えをスキーマの版 2 にし、行を移す

- **Context:** `ai_client_connections` の作り替え（`kind` 列と、有効な bot 接続を 1 つに限る索引）を、文書は「初回の配備の前なので版 1 を書き換えてよい」としていた。`v0.1.0` が配備済みで、版 1 の User Data DO が既に行を持つ。
- **Decision:** 版 1 を凍結し、版 2 で旧い表を退避して新しい表を作る。行は `migrate-bulk` で移し、移し終えるまでは読み書きの側が旧い表の行を引き受ける。
- **Consequences:** この版を配備すると、`targetVersion` を上げた DO を旧いコードに戻せない。戻すときは前へ進める修正を出す。

## ADR-003: AI 操作のディスパッチャは DO の中で動かす

- **Context:** MCP / REST は、操作ごとの request 側ユースケースと gateway のメソッドを presentation から呼び分けていた。bot は本体と会話への記録を同じ `run` で包むので、本体の選択は DO の中で要る。
- **Decision:** `packages/core/src/application/ai/` に、入力スキーマ・説明・ガイダンス・ディスパッチャを置く。MCP / REST は `executeAiOperation` の 1 本の RPC で DO に入り、DO がディスパッチャを `run` で包む。AI だけが使っていた request 側ユースケースと gateway のメソッドは消す。
- **Consequences:** AI のトークンが届くのは gateway の 1 メソッドだけになり、操作の種類は目録の型が限る。人間の画面と共用するユースケースの request 側は残る。

## ADR-004: 入力の項目名と `delete` の出力は、公開済みの面を正とする

- **Context:** 仕様は `update_memo` などの入力を `memoId` / `topicId` / `documentId` と書き、申し送りは `delete` の出力を「無い」としていた。公開済みの MCP / REST は `id` を受け、`{ type, id, trashed: true }`（トピックでは `trashedDocumentIds` も）を返す。
- **Decision:** 公開済みの面に仕様を合わせる。
- **Consequences:** 接続済みの AI アプリの呼び出しが変わらない。bot が記録する入力と出力も同じ形になる。

## ADR-005: 会話の一覧が直近の発言の抜粋を返す

- **Context:** P-15 の会話一覧は直近の発言の抜粋を並べる。`listConversations` の出力とポートの射影には無かった。
- **Decision:** `ConversationRepository.listByUpdatedAt` の射影に、最初の利用者の発言の先頭と直近の発言の先頭（役割と先頭 100 文字）を足す。
- **Consequences:** 一覧は 1 回の RPC で描ける。抜粋は読み取りの射影で、集約は持たない。

## ADR-006: 1 件の発言が持つツール入力の合計に上限を置く

- **Context:** Workers の RPC の上限は直列化して 32 MiB である（Cloudflare の Workers RPC の文書）。入力 1,800,000 バイトと出力 500,000 バイトが 16 件そろうと約 36.8 MB になり、記録はできて読めない発言が生まれる。
- **Decision:** 発言 1 件の入力の合計を 4,000,000 バイトに限る（`TOOL_CALL_INPUTS_TOTAL_MAX_BYTES`。超えれば `ToolCallInputTooLarge`）。最大の発言は UTF-8 で約 12.4 MB、すべての文字列が 2 バイト文字として直列化されても約 24.8 MB である。
- **Consequences:** 記録できた発言は必ず読める。出力を別の読みに分ける案は、上限に近い発言のためだけに画面の読みを 2 段にするので採らない。
