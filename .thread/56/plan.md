# 実装計画 — Issue #56: ボタンとアイコンの色をそろえる

**Issue:** #56

## 目的

下のバーのプラスを、選んでいないタブと同じ色にする。削除の操作とエラーメッセージのアイコンを、文字と同じ赤にする。

## 要求と受け入れ基準

| # | 要求の文 | 基準 | 観測方法 |
|---|---|---|---|
| AC-1 | プラスボタンが、いつも選択中に見えるのを直す | スマホの下のバーで、どのタブでもプラスは選んでいないタブと同じ灰色。明るいのは選択中のタブ 1 つだけ。マウスを重ねると白になるのも、選んでいないタブと同じ規則（下のバーは 1024px 未満だけに出る） | 自動テスト / `browser` |
| AC-2 | 同上 | プラスと地のコントラスト比が 3:1 以上 | 計算 |
| AC-3 | 削除の操作で、アイコンを文字と同じ色にする | 操作メニューの削除（`timeline/MemoEntry`・`topics/TopicCard`・`topics/TopicDetail`・`documents/DocumentActions`）は、アイコンも文字も赤。ほかの項目はどちらも黒 | 自動テスト / `browser` |
| AC-4 | エラーメッセージで、アイコンを文字と同じ色にする | エラーのアイコンも文も赤。「再試行」と右端のリンクは黒のまま。ドキュメントの編集の衝突で 2 行目に出る補足（`documents/DocumentEditor`）は灰色のまま | 自動テスト / `browser` |
| AC-5 | アイコンを文字と同じ色にする | 赤い文字に、黒いアイコンが並ぶものが残っていない | コマンド（下の「AC-5 の確かめ方」） |

### AC-5 の確かめ方

`grep -rn "text-urgent" apps/web/app --include='*.ts' --include='*.tsx' | grep -v __tests__` で、文字を赤くする箇所は 7 つ。`Icon` は `currentColor` で描くので、赤と同じ要素か、その中に置かれたアイコンは赤になる。

| 箇所 | 並ぶアイコン |
|---|---|
| `ui/ActionMenu`（削除） | 赤 |
| `ui/InlineAlert` | 赤 |
| `ui/Button/styles.ts`（赤い文字のボタン） | 処理中の印だけ。文字と同じ色 |
| `ui/FieldError` | 無し |
| `timeline/MemoEditor`（エラー） | 無し |
| `timeline/MemoEntry`（編集の衝突） | 無し |
| `trash/TrashRow`（残り日数） | 無し |

## ユーザーの答え

通話で、削除の操作を例に、エラーのメッセージも同じ、と挙がった。

## 変えた文言

なし。

## 画面幅

スマホ 375・390・430、PC 1280（下のバーは 1024px 未満だけ）。

## スコープ

- 含む: `layout/Dock`、`ui/ActionMenu`、`ui/InlineAlert`
- 含まない: 灰色の文字に並ぶ黒いアイコン
  - `layout/Sidebar`: 選んでいない行き先
  - `documents/DocumentFeed`: 所属トピックへのリンク
  - `aiClients/AuthorizeForm`: 「移動中…」
  - `memoHistory/DiffView`: 削除された行
