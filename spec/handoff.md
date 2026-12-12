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

### `streamTurn` の添付と `messages` の組み合わせ

- 問い: `attachment` が `messages` と独立した引数なので、「`messages` が seq 1 を含まないのに `attachment` が非 null」「`attachment.memoId` が先頭の `FirstUserMessage` の添付と違う」を型が許す。添付の本文を `messages` の先頭に結びつけた直和にするか
- 効く箇所: domains/bot.md「LlmProviderClient」の `streamTurn`
- 読み手の引用: 「コメントで縛っている。それでも型の上では、次の2つが書ける」

### 巻き戻しの確認に要る「消える範囲に bot の書き込みがあるか」の読み

- 問い: 古いメッセージを編集・再生成する前に、消える範囲の `completed` の書き込み・削除のツール呼び出しを数える必要がある。ページの読みでは入力と出力（1件の発言でも数十 MB になりうる）まで読むことになる。件数を返す射影の読みを足すか、ページの読みで判定するか
- 効く箇所: pages/index.md P-15「巻き戻しの確認」と domains/bot.md `ConversationRepository`
- 読み手の引用: 「ページにはツールの入力と出力（1件の発言でも数十 MB になりうる）が含まれる」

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

### 自動・手動の圧縮で空白だけの要約が返ったとき

- 問い: `compactConversation` が `EmptyDigest` で失敗したとき、ブラウザはプロバイダのエラーとして止まるか、自動の圧縮を飛ばして進むか
- 効く箇所: domains/bot.md「ブラウザ側のエージェントループ」の「圧縮」
- 読み手の引用: 「決まっているのは `DigestTooLong`・`contextTooLong`・それ以外のプロバイダのエラー・停止だけ」

### モデルへ渡す添付メモの本文はいつの写しか

- 問い: `streamTurn` の `attachment` は、会話を読んだ時点の本文か、モデルを呼ぶたびに読み直した最新か（bot が `update_memo` で添付のメモを書き換えたあとの周で違いが出る）
- 効く箇所: ブラウザのループが `streamTurn` の `attachment` を組み立てるところ
- 読み手の引用: 「`ToolCallResultView` は添付を返さないので、読み直さなければ古い本文が送られ続ける」

### 巻き戻しの確認で数える「bot の書き込み」

- 問い: 種別が書き込み・削除の `completed` のツール呼び出しを数えるか。`update_memo` が `unchanged`（何も書かなかった）で `completed` になったものも数えるか
- 効く箇所: pages/index.md P-15「巻き戻しの確認」
- 読み手の引用: 「`newRevision: null` なら何も書かず `result: "unchanged"`」（usecases/memo.md）

### `saveDigest` の会話の存在の担保

- 問い: `ConversationRepository.saveDigest` で会話が存在することを、ポートと呼び出し側のどちらが担保するか（`insertMessage` は呼び出し側と書いている）
- 効く箇所: domains/bot.md「ConversationRepository」の saveDigest（呼び出し元は compactConversation だけ）

### bot 接続の最終利用日時を進める時点

- 問い: いまは結果の種類の列挙（`completed` と業務エラーの `failed`。対象の読みの失敗を含む）で決めているため、同じ対象の読みでも失敗すれば進み、承認待ちになれば進まない。oauth と同じく「ツール実行の要求が認可を通ったとき」に進めるか
- 効く箇所: domains/bot.md「bot 接続を要する操作」と usecases/bot.md の `recordUsage` の呼び出し

### P-15 が会話と bot の構成の2つを負う

- 問い: P-15 は会話に加えて、bot の設定（承認モード・システムプロンプト）・キーの登録・有効化を持つ。bot の設定を P-15 の下位画面に分けるか
- 効く箇所: pages/index.md P-15

### コンテキスト超過のあと、上限の大きいモデルへ切り替えたとき

- 問い: 新しい側から入る分だけを送る条件 (2) は、同じ画面で文脈の上限が大きいモデルへ切り替えたあとも効くか
- 効く箇所: domains/bot.md「ブラウザ側のエージェントループ」の「圧縮」(2)

### `getBotSettings` が bot の設定と bot が有効かの2つを返す

- 問い: bot が有効か（identity の bot 接続の有無）を、identity 側の読みに分けるか
- 効く箇所: usecases/bot.md getBotSettings

### `ToolCallError.code` が 64 文字を超えるとき

- 問い: 切り詰めるか、投げるか（`message` は切り詰めると書いてある）
- 効く箇所: domains/bot.md `ToolCallError.of`

### 再生成で返事の途中の bot の発言を指したとき

- 問い: `Conversation.rewind` は、返事の最初でない bot の発言を指す要求を受けるか（ブラウザは返事の最初の発言を指す）
- 効く箇所: domains/bot.md `Conversation.rewind`

## identity

### 外部 AI クライアントが bot と同じ表示名を名乗れる

- 問い: `ClientName` は認可リクエストの自己申告で、形の検証だけで受ける。`ActorView` は `{ kind: "aiClient"; clientName }` だけで接続の種類を持たないので、外部クライアントが `fog bot · Anthropic · …` を名乗ると、履歴の「誰が」で bot と見分けられない。`oauth` の `ClientName` に `fog bot` で始まる名前を禁じるか、`ActorView` に接続の種類を足すか
- 効く箇所: domains/identity.md の `ClientName` と usecases/memo.md の `ActorView`
- 読み手の引用: 「I-11（bot とプロバイダ・モデルが残る）には反しないが、『誰が』の表示の信頼性に関わる」

# 残る反例

予算（読み 32〜34 の3周）に達して止めた時点の、最後の読み（34）の反例。範囲ごとに直し、範囲の読みで反例ゼロを確かめてから実装に入る。

## bot（domains/bot.md・database/index.md の会話の表・testcases/bot）

### 最初の返事が利用者の次のメッセージで終わった会話にタイトルが付かない（条件 1）

- 引用: 契約 I-08(b)「(b) の「最初の返事のあと」は、返事（ツールの往復を含む）が終わったあとの意味」、domains/bot.md ユビキタス言語 Reply「利用者メッセージ1件に続く、次の利用者メッセージまでの bot の発言の並び」、domains/bot.md「1周の進み方」「その返事の中でツール呼び出しを持たない発言（`complete`）か停止した発言（`stopped`）を記録した直後に行う」「それ以外の契機では生成しない」
- 説明: 最初の返事が承認待ち・呼び出し回数の上限・ツール実行中の停止・エラーで止まり、利用者が続けずに次のメッセージを送ると、返事は終わるのにタイトルを生成しない
- 直す先: domains/bot.md「1周の進み方」のタイトル生成の契機を、Reply の「返事の終わり」（次の利用者メッセージの記録を含む）にそろえ、agentLoop に代表行を足す

### 照合対象の ID の大きさを行サイズの予算が 36 バイトと数える（条件 4）

- 引用: database/index.md「会話の行サイズの予算」「承認待ちの照合の対象（`observed_target_kind` 最大 8 + ID 36 + INTEGER 8 = 52）」、domains/bot.md `ObservedTarget`「`id: string; // AI 操作の入力が指す対象の ID`」、usecases/ai-operations.md「見つからなければ `{ kind, id, absent: true }` を返す」、domains/memo.md `MemoId`（長さの上限が無い）
- 説明: 対象が見つからないとき、モデルの入力の ID（長さの上限が無い）をそのまま記録するので、行が 2,000,000 バイトの予算を超えうる
- 直す先: domains/bot.md `ObservedTarget`（`absent` に ID を持たせるか、持たせるなら長さの上限をどこで掛けるか）と database/index.md の予算
