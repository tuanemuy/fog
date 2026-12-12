# AI 操作のディスパッチャ（MCP / REST / bot 共通）

AI 操作の名前から本体への対応を定める。AI 側の入口（MCP / REST / bot）の3つが同じディスパッチャを共有する。

- 上流: [domains/identity.md](../domains/identity.md)「AiOperationCatalog」（名前と種別）、[domains/index.md](../domains/index.md)「権限の非対称性」「AI 操作の本体と入口」
- 関連: [usecases/memo.md](./memo.md) / [knowledge.md](./knowledge.md) / [search.md](./search.md)（AI 操作の本体）、[usecases/bot.md](./bot.md)（bot の入口）、[domains/bot.md](../domains/bot.md)「ツール呼び出し」（承認待ちのあいだの書き換えの照合）

## 共通事項

- **本ファイルが持つもの**: 名前から本体への対応、AI 操作の入力から本体の入力 DTO への写し（`type` による振り分け、本体へ固定で渡す入力、入口が解決した値の付与）、承認待ちで照合する対象、記録済みの入力の再水和。本体の形（`run` を開かないこと、`now` と ID の採番元を入口から受けること）、入口ごとの包み方、出力の形、入力スキーマの原本の置き場所は domains/index.md「AI 操作の本体と入口」が定める
- **名前の型**: ディスパッチャの名前の型は目録の `AiOperationName` である。名前と種別は目録が定め、本ファイルは名前の集合を独自に持たない
- **AI 操作の入力**: `AiOperationInput<N>` は、入力スキーマの原本が定める名前 `N` のツールの入力の型である。MCP / REST の transport 境界と bot の記録の時点の transport 境界が検証し、bot が会話に記録するのもこの形である。`get` / `delete` の `type` を含み、入口が解決する値（`userId` と、書き込みの `actor`）と、本体へ固定で渡す入力を含まない
- **ディスパッチャの呼び出し**: 3つの入口は、UoW コンテキスト・名前・`AiOperationInput<N>`・入口が解決した値（`userId`、`AiClientActor`、`now`、ID の採番元）を渡してディスパッチャを呼ぶ。ディスパッチャは下の表で本体を選び、入力を本体の入力 DTO に写して（`type` による振り分け、固定で渡す入力、入口が解決した値の付与）本体を呼び、本体の出力を AI 操作の出力に写して返す
- **AI 操作の出力**: 本体の出力 DTO から、人間 UI の表示のためだけの項目を除いたものである。除く項目は本体のファイルが出力 DTO に「人間 UI の表示用」と示し（`search` の `topicName`）、ディスパッチャが写さない。3つの入口はこの出力を受け、MCP / REST は transport の形に直し、bot は直列化して記録する
- **`type` による振り分け**: `get` の入力は `{ type: "memo" | "document"; id }`、`delete` の入力は `{ type: "memo" | "document" | "topic"; id }` である。`type` は必須で、語彙は search の結果の `type` と同じである。ID は不透明な文字列なので、`type` なしでは振り分けない
- **`list_topics` の `includeArchived`**: ディスパッチャは `listTopics` に `includeArchived: true` を固定で渡し、ツールの入力としては公開しない。アーカイブは一覧の主要領域から退くだけの状態であり、AI から見えなくする要件は無い。S-AI-06 のアーカイブ解除（`update_topic` の `archived: false`）の前提として、アーカイブ済みのトピックの ID を `list_topics` で見つけられる必要がある

## ディスパッチャの表

**名前から本体への対応は、この表にだけ置く。**

| AI 操作 | 本体 | 承認待ちで照合する対象 |
|---|---|---|
| `search` | search の `search` | — |
| `get` | `type: "memo"` → memo の `get` / `type: "document"` → knowledge の `getDocument` | — |
| `list_topics` | knowledge の `listTopics`（`includeArchived: true` 固定） | — |
| `recent_memos` | memo の `recent_memos` | — |
| `post_memo` | memo の `post_memo` | — |
| `update_memo` | memo の `update_memo` | 入力の `memoId` のメモ |
| `create_topic` | knowledge の `createTopic` | — |
| `update_topic` | knowledge の `updateTopic` | 入力の `topicId` のトピック |
| `create_document` | knowledge の `createDocument` | — |
| `edit_document` | knowledge の `editDocumentByAi` | 入力の `documentId` のドキュメント |
| `delete` | `type: "memo"` → memo の `delete` / `type: "document"` → knowledge の `trashDocument` / `type: "topic"` → knowledge の `trashTopic` | 入力の `type` と `id` が指す項目 |

## 承認待ちで照合する対象の読み方

- **照合する対象の見え方はディスパッチャが読む**（`observeTarget(ctx, name, input): ObservedTarget | null`）。使うのは bot の入口だけである（照合の規則は domains/bot.md「ツール呼び出し」）
- 表の「承認待ちで照合する対象」が「—」の操作は `null` を返す。対象のある操作は、本体と同じく各リポジトリの `findById`（active・ゴミ箱外だけを返す）で引き、見つかれば `{ kind, id, version }` を、見つからなければ `{ kind, id, absent: true }` を返す
- 入力の対象 ID が値オブジェクトの規則に反するときは、本体と同じ業務エラーを投げる（本体を呼んでも同じエラーで失敗するので、AI 操作の失敗として記録される）

## 記録済みの入力の再水和

```ts
decodeRecordedInput<N extends AiOperationName>(
  name: N,
  input: ToolCallInput, // 会話に記録した JSON
): Readonly<{ conformance: "conforms"; input: AiOperationInput<N> } | { conformance: "violates"; violation: string }>;
```

- bot の入口が、記録済みのツール呼び出しの入力を `observeTarget` と本体へ渡す前に呼ぶ。その名前の現在の入力スキーマ（MCP / REST の transport 境界と、bot の記録の時点の transport 境界が使うのと同じ原本）で型に戻す。位置づけは domains/index.md「AI 操作の本体と入口」が定める
- 合わないときは投げずに `violates` と違反の要約を返す。そのときの扱い（AI 操作を呼ばずに `failed` を記録する）は domains/bot.md「ツール呼び出し」が定める
