# 申し送り

実装する側への申し送り。どれも効く箇所が1か所に閉じる問いで、7条件の外にあり、spec の読みの対象にしない。決めた項目はここから消し、spec に効く決定なら spec に書く。

## identity

### 外部 AI クライアントが bot と同じ表示名を名乗れる

- 問い: `ClientName` は認可リクエストの自己申告で、形の検証だけで受ける。`ActorView` は `{ kind: "aiClient"; clientName }` だけで接続の種類を持たないので、外部クライアントが `fog bot · Anthropic · …` を名乗ると、履歴の「誰が」と、編集の競合の知らせ（P-04・P-09）で bot と見分けられない。`oauth` の `ClientName` に `fog bot` で始まる名前を禁じるか、`ActorView` に接続の種類を足すか
- 効く箇所: domains/identity.md の `ClientName` と usecases/memo.md の `ActorView`
- 読み手の引用: 「I-11（bot とプロバイダ・モデルが残る）には反しないが、『誰が』の表示の信頼性に関わる」

### パスワードリセットの完了で、対象の状態をどの読みで知るか

- 問い: 対象が検証材料を持たないことと、ユーザーが不在であることを、どの読みで確かめるか。`verifyAndConsume` の戻り値はどちらも含まない
- 効く箇所: usecases/identity.md executePasswordReset の手順4

### `reserveCredential` の「既存の有効な行」の範囲

- 問い: 他の手続きの予約中の行を含むと明記するか。ユースケースとテストケースは、含むものとして `ConflictError` を返す
- 効く箇所: domains/identity.md「CredentialMappingRepository」の操作の表の `reserveCredential`

### コード名の無い `BusinessRuleError`

- 問い: `ClientName` と、空の `UserId` / `CredentialId` / `AiClientConnectionId` / `providerSubject` に、どのコードを付けるか
- 効く箇所: identity のエラーコードの定義

### `logout` と `denyAiClientAuthorization` をユースケースとして設けるか

- 問い: サーバー側の処理が presentation 層だけで完結するとき、ユースケースを設けるか
- 効く箇所: usecases/identity.md の logout と denyAiClientAuthorization

### `CredentialRef` / `CredentialLocator` を直和にするか

- 問い: いまの型は `kind: "sso"` で `usableForLogin: false` を許す。`kind` で分けるか
- 効く箇所: domains/identity.md の型定義

### `ai_client_connections.scope` に書く値

- 問い: エンティティは scope を持たない。アダプターが `ai` を固定で書くか
- 効く箇所: database/index.md `ai_client_connections` のアダプター

### ポートの同期契約を型で分けるか

- 問い: UoW に載る同期ポートと、外で呼ぶ非同期ポートを、例外の列挙ではなく型で分けるか
- 効く箇所: domains/index.md「ポートの同期契約」

### `changeState` と `changeOrigin` を直和にするか

- 問い: 2つは同時に `null` になるが、いまの型は片方だけが `null` の組を許す。1つの直和にまとめるか
- 効く箇所: domains/identity.md「CredentialMappingRepository」の `CredentialMapping`

### 現在のパスワードが `PlainPassword` の要件に合わないとき

- 問い: 要件違反と `CURRENT_PASSWORD_MISMATCH` のどちらを返すか
- 効く箇所: usecases/identity.md changePassword の手順1

# 残る反例

spec は範囲ごとに Implementation Ready にする。範囲に取りかかる前に、その範囲だけを新しい読み手が読み、反例ゼロを返した範囲を下の表に Ready と記録する。Ready でない範囲は実装に入らない。

| 範囲 | 状態 | 残る反例 |
|---|---|---|
| bot と、bot が使う identity（domains/bot.md・usecases/bot.md・testcases/bot・scenario/bot.md・pages の P-15・database の会話と bot の設定の表。identity 側は domains/index.md・usecases/ai-operations.md・AI クライアント接続（domains/identity.md の該当節、usecases / testcases の approveAiClientAuthorization・denyAiClientAuthorization・enableBot・listAiClientConnections・revokeAiClientConnection・revokeAllAiClientConnections、scenario/account.md の S-AC-04〜S-AC-06、pages の P-13 / P-14、database の `ai_client_connections`）） | Ready | なし |
| 登録・ログイン・連携・パスワード（domains/identity.md の残り、usecases / testcases の identity の残り、scenario/account.md の残り、pages の P-01〜P-03） | Ready でない | 見つかった反例は直したが、直したあとの読みがまだ。次にこの範囲を変えるときに読む |
| memo / knowledge / search / trash / export と、それぞれの scenario・pages・testcases | 範囲の読みがまだ | なし |
