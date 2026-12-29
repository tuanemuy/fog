# テストケース: getTrashItem

[usecases/trash.md](../../usecases/trash.md) の getTrashItem に対するテストケース。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 所属トピックがゴミ箱の外にあるドキュメントがゴミ箱にある | ドキュメントを取得する | `kind: "document"` の項目が返り、`topic` は `{ state: "live", name }` | |
| ドキュメントがゴミ箱の外にある | ドキュメントを取得する | `NotFoundError(TRASH_ITEM_NOT_FOUND)` | |
| 存在しない ID | 取得する | `NotFoundError(TRASH_ITEM_NOT_FOUND)` | |
