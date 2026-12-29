# 申し送り

実装する側への申し送り。どれも効く箇所が1か所に閉じる問いで、7条件の外にあり、spec の読みの対象にしない。決めた項目はここから消し、spec に効く決定なら spec に書く。

## bot

### `BotSettingsView` の `defaultUpdated` と `previousGuidance` の組

- 問い: 「`previousGuidance` は `defaultUpdated` が真のときだけ非 null」を型で縛るか。いまは文の説明だけが支えている
- 効く箇所: usecases/bot.md「共通出力射影」の BotSettingsView（getBotSettings と、それを返すユースケースの射影）
- 読み手の引用: 「『真なのに null』『偽なのに非 null』というあり得ない組み合わせを型で書ける」
- 直し方の候補: `defaultUpdate: { previousGuidance: { revision: number; text: string } } | null` のように1つの直和にまとめる

### 送る前の新しい会話で、添付するメモをどう得るか

- 問い: 「この投稿について相談」で P-04 から来たとき、会話を作る前の P-15 に添付するメモ（本文や、存在するかどうか）を出す読み取りがない。P-04 から本文を画面の状態として持ち越すのか、別の読み取りを使うのか。再読み込みで遷移の状態が失われたときに何を出すか
- 効く箇所: pages/index.md P-15「新しい会話」と、usecases/bot.md startConversation の概要
- 読み手の引用: 「会話ができたあとは getConversation の `AttachmentView` が解決するが、送る前は会話が無い。memo の `get` は AI API 専用で、人間 UI には配線しない」
- 直し方の候補: 「P-04 から遷移するときにメモの本文を画面の状態として渡す。見つからないことは送るときの `ATTACHED_MEMO_NOT_FOUND` で知る」と1文書く

### ツール実行の失敗の分類が、エラーコードの名前空間に頼っている

- 問い: `classifyToolCallFailure` は、エラーが会話の側から来たか AI 操作から来たかを、出どころではなくコードの値（`BotErrorCode` に入るか）で見分けている。「会話の側のコードはすべて `BotErrorCode`」「AI 操作のコードは `BotErrorCode` と重ならない」の2つの規則と、全数を突き合わせるテストの行が守っている。ディスパッチャ（と `observeTarget`）が投げたエラーを印の付いたエラーで包み、RPC 入口がその印で分類する形にするか
- 効く箇所: usecases/bot.md「ツール実行の業務エラーの記録（Durable Object の RPC 入口）」`classifyToolCallFailure`
- 読み手の引用: 「会話の側の手順に `BotErrorCode` 以外のコードを投げる部品（`BotActor.forToolCall` が組み立てる identity の `ClientName` など）が加わったときや、AI 操作に重なるコードが足されたときに崩れる」

### 1件の発言だけで RPC の大きさの上限を超えうる

- 問い: ツール呼び出しが 16 件で入力・出力がどれも上限いっぱいだと、発言1件は約 36.8 MB になる。Workers の RPC の大きさの上限（読み手は 32 MiB と理解しているが未確認）を確かめ、超えるならページはツールの出力を含めずに返し、出力は別の読みで引くか
- 効く箇所: domains/bot.md `ConversationRepository.listMessagePage` と usecases/bot.md getConversation
- 読み手の引用: 「上限を超えると、その発言を含むページを読めず、会話を開けない。`appendAssistantMessage` の要求は約 29 MB なので記録はでき、読みだけが通らない」

### Google の Gemini 3 系の thought signature

- 問い: Gemini 3 系は関数呼び出しの往復で thought signature を検証し、返さないと 400 になると読み手は理解している（未確認）。会話の保存形式は署名を持たないので、そのとおりならツールの往復が通らない。Google の文書で確かめ、検証回避の手段を使うか、該当するファミリーを許可リストから外すか
- 効く箇所: Google の `LlmProviderClient` の実装と、fog のモデルファミリーの許可リスト（domains/bot.md「LlmProviderClient」）
- 読み手の引用: 「署名を返さないと 400 になり、思考を止めることもできない。現時点の公式文書で確認していない」

### 作成の応答を失ったあと、一覧のどの会話を作られた会話とみなすか

- 問い: `startConversation` の応答を失ったブラウザは一覧を読み直して作られたかを確かめるが、一覧の要素には要求と対応づける値が無く、同じ本文で始めた会話がすでにあることもある。どの会話を作られた会話とみなすか
- 効く箇所: pages/index.md P-15「保存の失敗」からの回復（ブラウザの実装）
- 読み手の引用: 「応答を失ったブラウザは `listConversations` を読み直して作られたかを確かめ、作られていなければ送り直す」（usecases/bot.md「冪等」）

### モデルへ渡す添付メモの本文はいつの写しか

- 問い: `streamTurn` に渡す最初のメッセージの添付は、会話を読んだ時点の本文か、モデルを呼ぶたびに読み直した最新か（bot が `update_memo` で添付のメモを書き換えたあとの周で違いが出る）
- 効く箇所: ブラウザのループが `streamTurn` の `messages` を組み立てるところ
- 読み手の引用: 「`ToolCallResultView` は添付を返さないので、読み直さなければ古い本文が送られ続ける」

### `saveDigest` の会話の存在の担保

- 問い: `ConversationRepository.saveDigest` で会話が存在することを、ポートと呼び出し側のどちらが担保するか（`insertMessage` は呼び出し側と書いている）
- 効く箇所: domains/bot.md「ConversationRepository」の saveDigest（呼び出し元は compactConversation だけ）

### bot 接続の最終利用日時を進める時点

- 問い: いまは結果の種類の列挙（`completed` と業務エラーの `failed`。対象の読みの失敗を含む）で決めているため、同じ対象の読みでも失敗すれば進み、承認待ちになれば進まない。oauth と同じく「ツール実行の要求が認可を通ったとき」に進めるか
- 効く箇所: domains/bot.md「bot 接続を要する操作」と usecases/bot.md の `recordUsage` の呼び出し

### P-15 が会話と bot の構成の2つを負う

- 問い: P-15 は会話に加えて、bot の設定（承認モード・システムプロンプト）・キーの登録・有効化を持つ。bot の設定を P-15 の下位画面に分けるか
- 効く箇所: pages/index.md P-15

### `getBotSettings` が bot の設定と bot が有効かの2つを返す

- 問い: bot が有効か（identity の bot 接続の有無）を、identity 側の読みに分けるか
- 効く箇所: usecases/bot.md getBotSettings

### `ToolCallError.code` が 64 文字を超えるとき

- 問い: 切り詰めるか、投げるか（`message` は切り詰めると書いてある）
- 効く箇所: domains/bot.md `ToolCallError.of`

### 再生成で返事の途中の bot の発言を指したとき

- 問い: `Conversation.rewind` は、返事の最初でない bot の発言を指す要求を受けるか（ブラウザは返事の最初の発言を指す）
- 効く箇所: domains/bot.md `Conversation.rewind`

### 出力が無い AI 操作の結果を、何として記録するか

- 問い: `delete` のメモ・ドキュメントは出力が無い（void）。`ToolCallOutput` に入れる文字列を何にするか
- 効く箇所: usecases/bot.md executeBotToolCall の「実行」の記録

### 一覧からの改名に渡す `version`

- 問い: いま開いて進めている会話を一覧から改名するとき、一覧の古い `version` と、直前の応答の `version` のどちらを渡すか
- 効く箇所: ブラウザの改名

### ループがシステムプロンプトを読む時点

- 問い: 開いたままの別の画面で設定を変えたとき、いつ読み直すか
- 効く箇所: ブラウザのループの開始

### rewindConversation の3行目の会話の形

- 問い: `awaitingApproval` を持つ a2 が会話の最後の発言であると書くか
- 効く箇所: testcases/bot/rewindConversation.md の3行目

### 登録の確認に失敗して入力し直すとき、同意を求め直すか

- 問い: 初めての登録では、同意はまだどこにも保存されていない
- 効く箇所: キーの登録の画面

### ログアウトの通信が失敗したとき、ブラウザのキーを消すか

- 問い: キーと前回選んだモデルを、サーバーの応答を待たずに消すか
- 効く箇所: ブラウザのログアウトの操作

### 本文が空のまま止めた bot の発言の送り方

- 問い: 本文が届く前に止めたとき、空の発言を記録するか。記録するなら、次のモデル呼び出しで、空の発言をどう組み立てるか
- 効く箇所: `streamTurn` の実装

### 要約より後ろのメッセージが1ページに収まらないとき

- 問い: `getConversation` の `limit` は 100 までである。ブラウザは文脈を組み立てる前に、要約の位置か会話の先頭まで読み足すか
- 効く箇所: ブラウザのループが `streamTurn` の `messages` を組み立てるところ

### `Conversation` の振る舞いがポートの射影型を受ける

- 問い: `rewind` / `editUserMessage` / `compact` が受ける要約の形を、エンティティの側の型にするか
- 効く箇所: domains/bot.md `Conversation`

### モデル一覧の取得が、一部のプロバイダだけ失敗したとき

- 問い: 複数のプロバイダのキーがあるとき、取得できたプロバイダのモデルだけを選択肢に出すか
- 効く箇所: ブラウザのモデルの選択（domains/bot.md「ApiKeyStore」）

### 形の合わない会話 ID を渡されたとき

- 問い: getConversation は `ConversationId.create` の `BusinessRuleError` を返すか、不在と同じ `NotFoundError` にするか（画面はどちらも会話の一覧へ戻る）
- 効く箇所: usecases/bot.md getConversation のエラーケース

### 登録済みのキーで、会話に使えるモデルが0件になったとき

- 問い: モデルを選び直すとき、許可リストで絞った結果が0件なら何を示すか（登録のときは登録を拒む）
- 効く箇所: ブラウザのモデルの選択（domains/bot.md「ApiKeyStore」）

### タイトルの生成・適用ができないとき

- 問い: 生成に渡すメッセージの範囲をどこまでにし、文脈の上限を超えるときはどうするか。返事のモデルのキーがこのブラウザに無いとき、生成の失敗と同じに扱うか。`applyGeneratedTitle` がシステムエラー・通信の失敗で終わったとき、会話を読み直すか
- 効く箇所: ブラウザのタイトルの生成と適用（domains/bot.md「1周の進み方」）

### 書き込みが `BOT_NOT_ENABLED` になったあと、bot の設定を読み直すか

- 問い: `getBotSettings` を読み直して「無効と分かっているあいだ」に入るか
- 効く箇所: ブラウザの書き込みの失敗の処理

### 再生成する返事の先頭が、まだ読み込んでいないページにあるとき

- 問い: 返事が多くの発言から成ると、画面に見えているのが後ろの方だけのことがある。確認の要否を決める前に、返事の先頭まで読み足すか（「1周の進み方」は、消える範囲は必ず読み込み済みと書いている）
- 効く箇所: ブラウザの再生成の前の確認（domains/bot.md「1周の進み方」）

### 改名が通信の失敗で終わったとき

- 問い: 会話（一覧からの改名なら一覧）を読み直すか。書き込みの失敗の規則の列挙に改名が無い
- 効く箇所: ブラウザの改名（domains/bot.md「1周の進み方」）

### 承認待ちに入るときの、出典のメモの引き方

- 問い: `observeTarget` は「本体と同じく `findById`」と書くが、`createDocument` の本体は `listActiveByIds` で引く。どちらで引くか（結果は同じ）
- 効く箇所: usecases/ai-operations.md「承認待ちで照合する対象の読み方」

## identity

### 外部 AI クライアントが bot と同じ表示名を名乗れる

- 問い: `ClientName` は認可リクエストの自己申告で、形の検証だけで受ける。`ActorView` は `{ kind: "aiClient"; clientName }` だけで接続の種類を持たないので、外部クライアントが `fog bot · Anthropic · …` を名乗ると、履歴の「誰が」で bot と見分けられない。`oauth` の `ClientName` に `fog bot` で始まる名前を禁じるか、`ActorView` に接続の種類を足すか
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
