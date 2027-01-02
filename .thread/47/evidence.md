# 根拠 — Issue #47

## サーバー側

| AC | 満たすコード | 根拠 |
|---|---|---|
| A-1 | `adapters/cloudflare/stores/conversationRepository.ts`、`botSettingsRepository.ts` | `conversationRepository.integration.test.ts`、`schema.integration.test.ts`、`schemaPlans.test.ts` |
| A-2 | `adapters/cloudflare/stores/aiClientConnectionRepository.ts`、`legacyConnections.ts` | `testcases.md` の identity の節、`legacyConnections.integration.test.ts`、`migrationGate.integration.test.ts` |
| A-3 | `application/bot/`、`domain/bot/` | `testcases.md` |
| A-4 | `application/ai/` | `dispatcher.test.ts`、`tools.test.ts`（`presentation/ai/` がほかのユースケースを取り込まないこと） |
| A-5 | `apps/web/app/presentation/ai/` | `dispatcher.integration.test.ts`、`handlers.test.ts`。11 個の操作の名前・説明・入力スキーマ・annotations とガイダンスを main と書き出して比べ、同じだった |
| A-6 | `application/bot/executeBotToolCall.ts`、`approveBotToolCall.ts`、`classifyToolCallFailure.ts` | `executeBotToolCall.integration.test.ts`、`approveBotToolCall.integration.test.ts`、`recordToolCallFailure.integration.test.ts`、`classifyToolCallFailure.test.ts` |
| A-7 | `spec/handoff.md` に残っていない項目 | `spec/` の差分と `testcases.md` |
| A-8 | `spec/`、`docs/` | 差分 |
| A-9 | | biome・typecheck・unit・integration・`vite build` が通る |
| A-10 | `apps/web/app/components/settings/AiConnectionsList`・`AiConnectionsPanel`、`application/bot/getBotSettings.ts` | `aiConnectionsList.dom.test.tsx`、`aiConnectionsPanel.dom.test.tsx`、`passwordResetDoneFeed.dom.test.tsx`、解除すると bot が無効になることは `botSettings.integration.test.ts`。実ブラウザは未観測 |

パスは断りがなければ `packages/core/src/` から。

変異（条件の反転、境界の ±1、ガードの削除）を 1 つずつ入れて、守るテストが落ちるかを見た。

| 対象 | 入れた数 | 落ちた数 | 落ちなかったもの |
|---|---|---|---|
| 接続とスキーマの版 | 14 | 14 | |
| AI 操作のディスパッチャと公開面 | 25 | 25 | |
| 会話・設定のユースケースとリポジトリ | 57 | 56 | 1 つは結果が変わらない書き換えだった |
| 接続の一覧の表示（A-10）と、移し終える前の最終利用日時（A-2） | 9 | 9 | |

## ブラウザ側

| AC | 満たすコード | 根拠 |
|---|---|---|
| B-1 | `presentation/bot/providers/` | `providers/__tests__/` |
| B-2 | `presentation/bot/apiKeyStore.ts`、`keyRegistration.ts`、`components/settings/LogoutButton` | `testcases.md` の apiKey の節、「画面の観測」 |
| B-3 | `presentation/bot/conversationSession.ts`、`contextWindow.ts`、`resumePoint.ts` | `testcases.md` の agentLoop の節 |
| B-4・B-5 | `components/bot/`、`routes/_app/bot*` | `components/bot/__tests__/`、「画面の観測」 |
| B-6 | `components/bot/` | 「画面の観測」 |
| B-7 | `components/timeline/MemoEntry`、`layout/navigation.ts`、`routes/_app/bot_.new.tsx` | `memoEntry.dom.test.tsx`、`newConversation.dom.test.tsx`、`appShell.dom.test.tsx`、「画面の観測」 |
| B-8 | `spec/manual-tests/`、`docs/runtime_cloudflare.md` 11.2・13 章 | 手順の実行は未観測 |
| B-9 | `spec/`、`presentation/bot/modelFamilies.ts` | `spec/handoff.md` に「bot」の節が無い。#45 は開いたまま |
| B-10 | | biome・typecheck・unit・integration・`vite build` が通る |
| B-11 | `presentation/connectPolicy.ts`、`server.cloudflare.ts` | `connectPolicy.test.ts`、`server.cloudflare.test.ts`。ビルドしたアプリへ HTTP で要求し、`/login`・`/bot`・`/bot/new`・`/bot/:id`・`/settings` の HTML の応答が同じ CSP を持つことを見た。実ブラウザが守ることは未観測 |
| B-12 | `presentation/bot/modelFamilies.ts` | `docs/runtime_cloudflare.md` 13.1 |
| B-13 | `timeline/actorLabel.ts`、`settings/LogoutButton` | 各画面の DOM テスト。実ブラウザは未観測 |

パスは断りがなければ `apps/web/app/` から。

変異はサーバー側と同じやり方で、エージェントループ・プロバイダの呼び出し・画面に入れた。最後に入れた 117 のうち 29 が落ちず、4 つは要らないコードとして消し、25 はテストを足して落ちるようにした。差分の読みを始めたあとの直しには 309 を入れ、落ちなかった 78 のうち 13 は要らないコードとして消し、65 はテストを足して落ちるようにした。

ビルドしたアプリへ HTTP で要求し、次を見た。

- ログインしていなければ `/bot`・`/bot/new`・`/bot/:id` は `/login` へ移る
- ログインして会話が無ければ `/bot` に「まだ会話はありません」と「新しい会話」が出る。無い ID では「会話が見つかりません」と「会話一覧へ」が出る

## 画面の観測

`ffea2a0` をビルドし、Playwright の Chromium で 390・1023・1024・1280 の幅を見た。プロバイダの応答は偽、キーはダミー。破れていたものは次のとおり。

| 観測 | 幅 | 直し |
|---|---|---|
| 一覧から会話を開くと先頭が出る。URL から開くと最後の行が入力欄に隠れる | 全幅。隠れるのは 390・1023 | `useStickToBottom.ts` |
| 長い会話の名前で、固定の見出しが画面の 3〜4 割を占める | 全幅 | `layout/PageHeader` の `clamped` |
| 別の画面の更新で送信が保存されなかったとき、理由がすぐ消える | 全幅 | `SessionNotices.tsx` の `requestFailureMessage` |
| 削除の「常に許可」のボタンが確認カードの余白を越える | 390 | `ApprovalCard.tsx` |
| プロバイダ名とモデル、「相談したメモ」と日時のあいだが詰まる | 全幅 | `ModelLine.tsx`、`AttachedMemoCard.tsx` |

このとき fog へ送られた約 605 件の要求に、ダミーのキーは含まれていなかった（B-2）。

直したあとの `6607a54` を同じ幅で見て、表の 5 件が直っていることと、#87 を取り込んだ日付とタイムラインの見出しに崩れが無いことを確かめた。破れていたのは次の 1 件で、全幅で出た。

- 会話のいちばん上まで読んで別の画面へ移り、「戻る」で戻ると、末尾が出る。直しは `useStickToBottom.ts`

## 未観測

- `useStickToBottom.ts` の最後の直し。どの幅でも見ていない
- 観測方法が `browser` の AC のうち A-10・B-11・B-13
- 会話の一覧の「さらに表示」、標準の指示が更新されたときの表示、1 回の送信の呼び出し回数の上限、自動の要約
- 実機とソフトキーボード
- 実物のプロバイダの API。偽の応答だけで確かめた。文面や理由の文字列で見分ける失敗（ADR-007）と、許可リストの値（13.1）は、実物の応答で確かめていない
