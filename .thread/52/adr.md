# 設計判断 — Issue #52

## ADR-001: 古い `/?q=…` は読み捨て、検索画面へは移さない

### Context

絞り込みの状態は URL の `q` にあった。ブックマークや履歴に残った URL が開かれる。

### Decision

`timelineSearchSchema` から `q` を外す。ルーターはスキーマに無いキーも画面へ渡すので、`compactSearch` が `date` と `memo` だけを拾う。`/search?q=…` への転送は設けない。

### Consequences

- 全件のタイムラインが出る。アドレスの `q` は、日付を選ぶなど次の移動まで残る
- 互換のための分岐がコードに残らない

## ADR-002: 「メモを書く」とドックを隠す仕組み（`useHiddenWriteEntry`）も取り除く

### Context

使っていたのは絞り込み中のタイムラインだけだった。検索画面は `AppShell` がパスで隠している。

### Decision

フック、`ShellSlotsProvider` の `onHideWriteEntry`、`AppShell` の状態を取り除く。

### Consequences

- ドックと「メモを書く」の有無はパスだけで決まる

## ADR-003: `jumpToDate` の `keyword` は port まで取り除き、`getTimeline` の `keyword` は残す

### Context

`jumpToDate` に `keyword` を渡していたのは、絞り込み中のタイムラインだけだった。`findTimelineAround` のもう一方の呼び手（`showMemoInTimeline`）は、もともと `null` を渡していた。

### Decision

`jumpToDate` の入力と DTO、`findTimelineAround` の `keyword`、アンカーを引く文の `LIKE` 条件を取り除く。`getTimeline` と `findTimelinePage` の `keyword` は、「メモを選ぶ」（P-09）が使うので残す。

### Consequences

- 日付の前後の窓は、いつも全件から作られる
- `getTimeline` の `keyword` とカーソルの組み合わせは、日付ジャンプのテストが通していた。そのテストが無くなるので、`getTimeline` 自身のテストを足した
