# Issue #76・#77 の根拠

## AC ごとの根拠

観測は本番ビルドを `wrangler dev` で動かし、Chromium で 375・390・430・1280px の 4 幅で行った。

| AC | 満たすコード | 観測 | 自動テスト |
| --- | --- | --- | --- |
| AC-1 | `stayingHere`、`writingFailure`、`MemoEditDialog` | P-04、P-05、P-07、P-08、P-11 から開いた編集: 画面を移らず、本文、文、リンク、「再試行」が残る | `memoEntry`、`memoOpener`、`stayingHere` |
| AC-2 | `SessionEnded`（`components/auth/failure.tsx`） | リンクが新しいタブでログイン画面を開き、ログイン後の「再試行」で保存でき、再読み込み後も残る | `sessionEnded.ts` の `expectSessionEnded` |
| AC-3 | `getCurrentUserId`、`requireUserId` | Cookie なしと、別のブラウザでのパスワード変更による失効（390px） | `currentUser` |
| AC-4 | `MemoComposer` | 本文が残り、ログイン後に投稿できる | `memoComposer` |
| AC-5 | `DocumentForm`、`DocumentComposer`、`DocumentEditor`、`SourceMemoPicker`、`TopicForm`、`TopicsBoard`、`TopicDetail`、`TrashBoard`、`RestoreDestinationSheet` | 7 つの操作のそれぞれで入力が残り、ログイン後に保存できる | `documentComposer`、`documentEditor`、`topicList`、`topicDetail`、`trashBoard` |
| AC-6 | `MemoOpenerProvider`、`OpenedMemo` | 応答まで閉じない。成功はトーストと戻ったあとの本文、失敗と競合は原因と本文。次の移動で閉じる（375px、430px）。「再試行」「上書き保存」で保存できる（390px、1280px）。セッション切れの保存中の移動はログイン画面 | `memoOpener`（タイムラインからの編集と、ほかの画面からの編集の両方） |
| AC-7 | `useServerFn` のままの呼び出し | 削除、完了の切り替え、既存のトピックへの復元でログイン画面へ移る。画面の読み込みは AC-6 の最後の観測 | `topicDetail`（完了の切り替え）、`trashBoard`（復元、既存のトピックへの復元）、`timelineBoard`（削除、続きの読み込み） |
| AC-8 | `MemoOpenerProvider` | 保存中でない移動で閉じる | `memoEntry`、`memoOpener`、`timelineBoard` |
| AC-9 | `spec/pages/index.md`、`spec/scenario/timeline.md` | 差分 | なし |
| AC-10 | `RetentionForm`、`PasswordChangeForm`、`formFailure` | 入力が残り、ログイン後に保存できる | `retentionForm`、`passwordChangeForm` |

画面の横のはみ出しは、文を出したすべての観測で無い。見た目は、既存の保存の失敗（`InlineAlert` と `MemoEditor` のエラー）と同じ部品に出る。

## 変異

どれも該当するテストが赤くなった。

| 変えた箇所 | 赤くなったテスト |
| --- | --- |
| `stayingHere`: `/login` 以外の redirect も変える、redirect を変えない | `stayingHere` |
| `isSessionEnded`: `code` を見ない | `stayingHere` |
| ログインのリンクを同じタブにする | `retentionForm` |
| `stayingHere` を外す（10 個のファイルを 1 つずつ。`TopicsBoard` は作成と編集の両方） | それぞれのフォームのテスト |
| `TopicDetail` の完了、`TrashBoard` の復元、`TimelineBoard` の削除と続きの読み込みを `stayingHere` に通す | `topicDetail`、`trashBoard`、`timelineBoard` |
| `OpenedMemo`: `onSaved` を渡さない、保存中を伝えない、移動後の閉じ方を分けない、移動を無視する | `memoOpener` |
| `getCurrentUserId`: 検証に落ちたトークンを通す、世代の比較を 1 ずらす | `currentUser` |

## 変更が届く箇所

| 箇所 | 確かめ方 |
| --- | --- |
| `formFailure` を使うほかの画面（パスワード再設定、外部連携、AI クライアント、ログアウト、認可、エクスポート） | セッション切れの `code` は `stayingHere` だけが作る。既存のテストが通過 |
| `useOpenMemo` を使う画面（検索、トピック、ドキュメント、メモ履歴） | `memoOpener` と AC-1 の観測 |
| `useMadeHere`（タイムラインを離れたあとの `onSaved`） | AC-6 の「戻ると保存した本文」の観測 |
| `MemoEntry` を描くタイムライン | `timelineBoard`、`timelineRoute` |
