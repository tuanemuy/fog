# AI 操作のディスパッチャ（MCP / REST / bot 共通）

AI 操作の名前から本体への対応を定める。AI 側の入口（MCP / REST / bot）の3つが同じディスパッチャを共有する。

- 上流: [domains/identity.md](../domains/identity.md)「AiOperationCatalog」（名前と種別）、[domains/index.md](../domains/index.md)「権限の非対称性」「AI 操作の本体と入口」
- 関連: [usecases/memo.md](./memo.md) / [knowledge.md](./knowledge.md) / [search.md](./search.md)（AI 操作の本体）、[usecases/bot.md](./bot.md)（bot の入口）、[domains/bot.md](../domains/bot.md)「ツール呼び出し」（承認待ちのあいだの書き換えの照合）

## 共通事項

- **本ファイルが持つもの**: 名前から本体への対応、AI 操作の入力から本体の入力 DTO への写し（`type` による振り分け、本体へ固定で渡す入力、入口が解決した値の付与）、AI 操作の出力の形、承認待ちで照合する対象、入力が指す項目、記録済みの入力の再水和。本体の形（`run` を開かないこと、`now` と ID の採番元を入口から受けること）、入口ごとの包み方、入力スキーマの原本の置き場所と入力を検証する地点は domains/index.md「AI 操作の本体と入口」が定める
- **名前の型**: ディスパッチャの名前の型は目録の `AiOperationName` である。名前と種別は目録が定め、本ファイルは名前の集合を独自に持たない
- **AI 操作の入力**: `AiOperationInput<N>` は、入力スキーマの原本が定める名前 `N` のツールの入力の型である。bot が会話に記録するのもこの形である。`get` / `delete` の `type` を含み、入口が解決する値（`userId` と、書き込みの `actor`）と、本体へ固定で渡す入力を含まない
- **ディスパッチャの呼び出し**: 3つの入口は、UoW コンテキスト・名前・`AiOperationInput<N>`・入口が解決した値（`userId`、`AiClientActor`、`now`、ID の採番元）を渡してディスパッチャを呼ぶ。ディスパッチャは下の表で本体を選び、入力を本体の入力 DTO に写して（`type` による振り分け、固定で渡す入力、入口が解決した値の付与）本体を呼び、本体の出力を AI 操作の出力に写して返す
- **AI 操作の出力**: 本体の出力 DTO から、人間 UI のためだけの項目を除いたものである。除くのは、本体のファイルが「人間 UI の表示用」と示す項目（`search` の `topicName` など）と、人間 UI が `expectedVersion` に使う `version` で、ディスパッチャが写さない。`get` の出力は、入力の `type` と本体の出力の項目を1つの階層に並べる（メモは `{ type, id, body, postedAt, updatedAt, latestRevisionNumber }`）。`delete` の出力は `{ type, id, trashed: true }` で、トピックでは一緒にゴミ箱へ移したドキュメントの `trashedDocumentIds` を加える。3つの入口はこの出力を受け、MCP / REST は transport の形に直し、bot は直列化して記録する
- **`type` による振り分け**: `get` の入力は `{ type: "memo" | "document"; id }`、`delete` の入力は `{ type: "memo" | "document" | "topic"; id }` である。`type` は必須で、語彙は search の結果の `type` と同じである。ID は不透明な文字列なので、`type` なしでは振り分けない
- **`list_topics` の `includeArchived`**: ディスパッチャは `listTopics` に `includeArchived: true` を固定で渡し、ツールの入力としては公開しない。アーカイブは一覧の主要領域から退くだけの状態であり、AI から見えなくする要件は無い。S-AI-06 のアーカイブ解除（`update_topic` の `archived: false`）の前提として、アーカイブ済みのトピックの ID を `list_topics` で見つけられる必要がある

## ディスパッチャの表

**名前から本体への対応は、この表にだけ置く。**

| AI 操作 | 本体 | 承認待ちで照合する対象 | 入力が指す項目 |
|---|---|---|---|
| `search` | search の `search` | — | — |
| `get` | `type: "memo"` → memo の `get` / `type: "document"` → knowledge の `getDocument` | — | — |
| `list_topics` | knowledge の `listTopics`（`includeArchived: true` 固定） | — | — |
| `recent_memos` | memo の `recent_memos` | — | — |
| `post_memo` | memo の `post_memo` | — | — |
| `update_memo` | memo の `update_memo` | 入力の `id` のメモ | `id` のメモ |
| `create_topic` | knowledge の `createTopic` | — | — |
| `update_topic` | knowledge の `updateTopic` | 入力の `id` のトピック | `id` のトピック |
| `create_document` | knowledge の `createDocument` | — | `topicId` のトピック、`sourceMemoIds` のメモ |
| `edit_document` | knowledge の `editDocumentByAi` | 入力の `id` のドキュメント | `id` のドキュメント |
| `delete` | `type: "memo"` → memo の `delete` / `type: "document"` → knowledge の `trashDocument` / `type: "topic"` → knowledge の `trashTopic` | 入力の `type` と `id` が指す項目 | `type` と `id` が指す項目 |

## 承認待ちで照合する対象の読み方

- **照合する対象の `version` はディスパッチャが読む**（`observeTarget(ctx, name, input): number | null`）。使うのは bot の入口だけである（照合の規則は domains/bot.md「ツール呼び出し」）
- 表の「入力が指す項目」のどれかが見つからなければ、本体と同じ `NotFoundError` を投げる。各リポジトリの `findById`（active・ゴミ箱外だけを返す）で1件ずつ引く。`listActiveByIds` で引く本体（`create_document` の出典）とも、見つかるかどうかの答えは同じである。ID が値オブジェクトの規則に反するときも、本体と同じ業務エラーを投げる。本体を呼んでも同じエラーで失敗するので、AI 操作の失敗として記録される
- すべて見つかれば、表の「承認待ちで照合する対象」の `version` を返す。「—」の操作は `null` を返す

## 入力が指す項目の読み方

```ts
export type ReferencedItem =
  | Readonly<{ type: "memo"; id: string; bodyHead: string | null }>
  | Readonly<{ type: "document"; id: string; title: string | null }>
  | Readonly<{ type: "topic"; id: string; name: string | null }>;

readReferencedItems<N extends AiOperationName>(
  ctx: UserDataUnitOfWorkContext,
  name: N,
  input: AiOperationInput<N>,
): readonly ReferencedItem[];
```

- 利用者が承認する書き込みの対象を見分けるために、bot の入口が承認待ちのツール呼び出しを返すときに使う（[bot.md](./bot.md)「共通出力射影」）。AI 操作の出力にもモデルへ返す結果にも入らない
- 表の「入力が指す項目」を、入力に並ぶ順に返す。`sourceMemoIds` に同じ ID が重なるときは、本体と同じく1件にまとめる。「—」の操作は空を返す。各リポジトリの `findById` で引いた現在の値で、`bodyHead` はメモの本文の先頭 `REFERENCED_MEMO_HEAD_LENGTH`（200 文字）である
- 見つからない項目（ゴミ箱・不在・値オブジェクトの規則に反する ID）は、投げずに `null` を入れて返す

## 記録済みの入力の再水和

```ts
decodeRecordedInput<N extends AiOperationName>(
  name: N,
  input: ToolCallInput, // 会話に記録した JSON
): Readonly<{ conformance: "conforms"; input: AiOperationInput<N> } | { conformance: "violates"; violation: string }>;
```

- bot の入口が、記録済みのツール呼び出しの入力を `observeTarget`・`readReferencedItems`・本体へ渡す前に呼ぶ。その名前の現在の入力スキーマで型に戻す。位置づけは domains/index.md「AI 操作の本体と入口」が定める
- 合わないときは投げずに `violates` と違反の要約を返す。そのときの扱い（AI 操作を呼ばずに `failed` を記録する）は domains/bot.md「ツール呼び出し」が定める
