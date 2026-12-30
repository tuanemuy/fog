# 実装計画 — Issue #54: タイムラインの「編集済み」の表示をなくす

**Issue:** #54

**規模:** 小（表示 1 か所）

## 目的

タイムラインから「編集済み」の表示をなくす。編集したかどうかは、メニューの「履歴」で確かめられる。

## 受け入れ基準

| # | 要求の項目 | 基準 | 観測方法 |
|---|---|---|---|
| AC-1 | 「編集済み」の表示をなくす | 編集したメモも、時刻の横に何も出ない。編集していないメモと同じ表示になる | 自動テスト＋`browser` |
| AC-2 | 編集したかどうかは「履歴」で確かめられる | 「…」の「履歴」から、そのメモの履歴が開く。編集していないメモは「作成時の内容」の 1 件だけ、編集したメモは 2 件以上が並ぶ（`spec/pages/index.md` の P-05、`spec/scenario/timeline.md` の S-TL-05） | 自動テスト（既存、下の一覧）＋`browser` |

AC-2 を守る既存のテスト:

- `memoEntry.dom.test.tsx`「offers edit, the history and delete, and hands the delete to its owner」: 「履歴」がそのメモの履歴へつながる
- `revisionHistory.dom.test.tsx`「shows it as what was first written, with nothing to compare or restore」: 1 件なら「作成時の内容」
- `revisionHistory.dom.test.tsx`「lists them oldest first with number, writer and time」: 2 件以上なら古い順に並ぶ
- `editMemo.integration.test.ts`「(a) stacks a revision, re-projects the body and leaves postedAt alone」: 編集すると履歴が 1 件増える

## 画面の文言

消す: 「   ·   編集済み」（時刻の横）

## 対象の画面幅

スマホ 375・390・430、PC 1280

## スコープ

- 含む: `MemoEntry` の表示とテスト
- 含まない: `packages/core` のビュー、履歴の画面
- 仕様書は直さない。`spec/pages/index.md` の P-04 に「編集済み」の表示の記述は元から無い
