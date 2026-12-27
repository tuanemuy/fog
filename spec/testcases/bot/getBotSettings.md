# テストケース: getBotSettings

[usecases/bot.md](../../usecases/bot.md) の getBotSettings に対するテストケース（P-15。S-BT-01 / S-BT-11 / S-BT-12）。AI ガイダンスの現在の改訂番号は前提条件に書いた値とする。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| bot の設定を一度も変えていない。bot を有効にしたことがない。AI ガイダンスは改訂 4 | 設定を読む | `approvalMode: "askEveryWrite"`、`systemPrompt: { kind: "default" }`、`guidance` は改訂 4 の本文、`defaultUpdated: false`、`previousGuidance: null`、`version: 0`、`botEnabled: false`。設定の行は作られない | |
| 有効な bot 接続がある | 設定を読み、続けて bot 接続を失効させてからもう一度読む | 1回目は `botEnabled: true`、2回目は `botEnabled: false` | |
| 改訂 3 のときにシステムプロンプトを設定した。AI ガイダンスは改訂 4 | 設定を読む | `systemPrompt` は `kind: "custom"`・`basedOnGuidanceRevision: 3`。`defaultUpdated: true`、`previousGuidance` は改訂 3 の本文、`guidance` は改訂 4 の本文 | |
| 改訂 4 のときにシステムプロンプトを設定した。AI ガイダンスは改訂 4 | 設定を読む | `defaultUpdated: false`、`previousGuidance: null` | |
| システムプロンプトは既定のまま。改訂 3 のときに承認モードを変えた。AI ガイダンスは改訂 4 | 設定を読む | `systemPrompt: { kind: "default" }`、`defaultUpdated: false`、`guidance` は改訂 4 の本文（既定は更新に追従する） | |
