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

## 未観測

- A-10 の画面。この作業環境では実ブラウザを操作できない
