# ユースケース設計: bot

[domains/bot.md](../domains/bot.md) のユースケース概要を詳細化する。

- 上流: [domains/bot.md](../domains/bot.md)、[シナリオ: bot](../scenario/bot.md)、[pages](../pages/index.md) P-15、[requirements.md](../requirements.md) 4.5 / 4.6
- 関連: [ADR-007](../adr/007-bot.md)、[usecases/identity.md](./identity.md)（`enableBot`）、[usecases/ai-operations.md](./ai-operations.md)（AI 操作のディスパッチャ）、[usecases/memo.md](./memo.md) / [knowledge.md](./knowledge.md) / [search.md](./search.md)（bot がツールとして呼ぶ AI 操作の本体）

## 共通事項

- **公開面**: `recordToolCallFailure` を除き、bot のユースケースは**すべて人間 UI（★）専用**である。認証済みセッションから呼び、AI 側の入口には配線しない。AI 操作の目録に会話・bot の設定の操作は無いので、bot 自身もツールとして呼べない（domains/index.md「権限の非対称性」）。`recordToolCallFailure` は Durable Object の RPC 入口だけが呼ぶ内部ユースケースで、presentation に配線しない（後述「ツール実行の業務エラーの記録」）
- **bot 接続**: 要否は下の「ユースケース一覧」の列だけが定める（規則は domains/bot.md「bot 接続を要する操作」）。要るユースケースは、書き込みと同じ UoW スコープの最初に `AiClientConnectionRepository.findActiveBot()` を読み、`null` なら何も書かずに `ForbiddenError("BOT_NOT_ENABLED")` を返す。結果をキャッシュしない。以降の各ユースケースのエラーケースでは、この認可エラーを個別に再掲しない
- **実行位置とトランザクション境界**: 会話・bot 設定・bot 接続はどれも User Data DO にある。各ユースケースは DO の中で `UnitOfWorkProvider.run` を開き、**同期**のコールバックの中で完結する（`await` を挟めない）。`run` を入れ子にしない。request Worker 側は認証済みセッションから `userId` を解決して DO を選ぶだけで、DO の面はプリミティブだけを運ぶ（値オブジェクトは DO の中で組み直す）
- **イベント・ジョブ**: bot が定めるイベント・ジョブは無い。ツールとして呼ぶ AI 操作の投入（`delete` の `purge-trash`）はその AI 操作の投入点であり、[async/index.md](../async/index.md) の該当行のとおりである
- **OCC**: 会話への書き込みはすべて `Conversation` のルートの `version` で直列化する（domains/bot.md「振る舞い」）。`expectedVersion` を受けるかは下の「ユースケース一覧」の列だけが定める。受けるユースケースは、UoW 内で会話を読んだ直後、ほかの判定（ツール呼び出し・メッセージの不在、記録済みの状態を返すか、承認待ちか）より前に、`findById` が返した `version` と照合し、違えば何も書かずに `ConflictError("OPTIMISTIC_LOCK_FAILURE")` を返す。ブラウザが渡す値は domains/bot.md「1周の進み方」の直列化の規則が定める。競合したらブラウザは会話を読み直す。リトライはしない。`recordToolCallFailure` が受けないのは、照合を済ませた実行のスコープと、ほかの要求を挟まずに続けて行うからである（「ツール実行の業務エラーの記録」）
- **冪等**: ツール呼び出しの ID はサーバーが `appendAssistantMessage` で採番して返す。クライアントは冪等キーを作らない。ツール呼び出しへの実行・承認・拒否は、この ID と `ToolCallProgress`（domains/bot.md）の判定で冪等になる。実行・承認・拒否が記録済みの状態を返す（`replayed: true`）のは `expectedVersion` の照合を通ったときだけで、その応答の `version` は要求の `expectedVersion` と同じである。応答を失って再送した要求は照合で `ConflictError` になり、読み直した会話に記録済みの結果が見える。**`startConversation` は冪等でない**（照合する会話がまだ無い）。応答を失ったブラウザは `listConversations` を読み直して作られたかを確かめ、作られていなければ利用者が送り直せる。**作られた会話とみなすのは、一覧の先頭ページのうち、送る前に読んだ一覧に無く、メッセージが1件だけで、その先頭が送った本文の先頭と一致するものである**（要求と対応づける値は一覧に無い）。限界: 同じ本文で始めたばかりの、返事の無い会話を別の画面が作っていれば、それを取り違える。一覧の読み直しも失敗したら、同じ本文の次の送信は、一覧を確かめてから行う。件数上限による削除は作成と同じスコープなので、作られていなければ削除も起きていない
- **now / id**: `container.clock.now()` / `container.idGenerator.next()` をユースケース冒頭で解決してドメインへ渡す
- **テナント分離**: 外部入力の ID（`conversationId` / `messageId` / `toolCallId` / `attachedMemoId`）は自分の Durable Object の中だけで引く。他ユーザーの ID と、値オブジェクトの規則に合わない ID は、不在として NotFound になる（`recordToolCallFailure` は DO の中の値を受けるので、合わない ID を業務エラーにする）。以降のエラーケースでは個別に再掲しない
- **入力検証**: transport 境界（サーバー関数の `inputValidator`）で形を検証し、値オブジェクトの構築で業務の規則を検証する。ツール呼び出しの入力スキーマへの適合は、`appendAssistantMessage` の transport 境界で確かめる（domains/index.md「AI 操作の本体と入口」。境界が渡す形は本ファイルの appendAssistantMessage）。実行する時点では記録済みの入力を再水和する（[ai-operations.md](./ai-operations.md)「記録済みの入力の再水和」）
- **エラー種別**: 値オブジェクトの構築違反と会話の不変条件の違反は `BusinessRuleError<BotErrorCode>`、対象不在は `NotFoundError`、OCC 競合は `ConflictError`、有効な bot 接続が無いことは `ForbiddenError("BOT_NOT_ENABLED")`、DB 障害は `SystemError(DatabaseError)`。bot が定めるコード（不在・承認待ちでない・bot 接続が無い等）は `BotErrorCode` に属する（ツールを実行するユースケースでの規則は domains/bot.md「エラーコード」）。ユースケースは業務エラーを捕まえない（ツール実行の業務エラーを記録に畳むのは Durable Object の RPC 入口である。後述）。各ユースケースのエラーケースには固有のものだけを列挙する
- **DTO**: 出力DTOのフィールドはプリミティブ型に射影する。日時は `Date`
- **最初の利用者メッセージの先頭の長さ**: `FIRST_MESSAGE_HEAD_LENGTH = 100`（文字）。未命名の会話の代替表示に使い、`ConversationHeaderView` と listConversations はどちらもこの長さで読む
- **直近のメッセージの先頭の長さ**: `LATEST_MESSAGE_HEAD_LENGTH = 100`（文字）。listConversations が一覧の抜粋に使う

### 共通出力射影

**射影の段でリポジトリやディスパッチャを読むもの（`firstUserMessageHead`・`referencedItems`・添付）は、`run` のコールバックの中で読む。** 書き込むユースケースは、書いたあとに同じ `run` の中で読む。各ユースケースの手順の「射影して返す」は、読んだ値を出力DTOの形に写すことを指す

- **ConversationHeaderView**: `{ conversationId: string; title: string | null; firstUserMessageHead: string; alwaysAllowedTools: string[]; messageCount: number; updatedAt: Date; createdAt: Date; version: number }`。`title: null` は未命名で、画面は代わりに `firstUserMessageHead` を出す。`firstUserMessageHead` は最初の利用者メッセージの本文の先頭 `FIRST_MESSAGE_HEAD_LENGTH` 文字である。これを返すユースケースは射影の段で `ConversationRepository.findFirstUserMessageHead(conversationId, FIRST_MESSAGE_HEAD_LENGTH)` を読む。`updatedAt` は最終更新
- **ConversationDigestView**: `{ text: string; coversThroughSeq: number; provider: string; model: string; createdAt: Date }`
- **MessageView**: 判別可能ユニオン
  - `{ role: "user"; messageId: string; seq: number; text: string; attachment: AttachmentView | null; createdAt: Date }`（`attachment` を持ちうるのは seq 1 だけ）
  - `{ role: "assistant"; messageId: string; seq: number; text: string; provider: string; model: string; completion: "complete" | "stopped"; toolCalls: ToolCallView[]; createdAt: Date }`
- **AttachmentView**: `{ memoId: string; memo: { body: string; postedAt: Date } | null }`。`memo: null` は「削除されたメモ」（ゴミ箱内・ハードデリート済み）
- **ToolCallView**: `{ toolCallId: string; ordinal: number; tool: string; input: string; requestedAt: Date; state: ToolCallStateView }`。`input` は記録した JSON（承認カードの表示とモデルへの組み立てに使う）
- **ToolCallStateView**: `{ status: "requested" } | { status: "awaitingApproval"; referencedItems: ReferencedItem[] } | { status: "completed"; output: { content: string; truncated: boolean }; settledAt: Date } | { status: "failed"; error: { kind: string; code: string; message: string }; settledAt: Date } | { status: "rejected"; reason: string | null; settledAt: Date } | { status: "cancelled"; settledAt: Date }`
- **`referencedItems`**: 射影の段で、`ToolCallProgress.awaitingOperation` が返した操作で記録済みの入力を `decodeRecordedInput` で再水和し、ディスパッチャの `readReferencedItems` で読む（[ai-operations.md](./ai-operations.md)「入力が指す項目の読み方」）。返すたびにその時点の値で読み、記録しない。操作が `null`（名前が目録に無い）か、入力が現在の入力スキーマに合わなければ空である
- **ToolCallResultView**: `{ conversation: ConversationHeaderView; toolCall: ToolCallView; replayed: boolean }`。`replayed` は何も書かずに記録済みの状態を返したときに真。ツール呼び出しへの実行・承認・拒否・失敗の記録が共通に返す
- **BotSettingsView**: `{ approvalMode: "askEveryWrite" | "askDeletesOnly" | "neverAsk"; systemPrompt: { kind: "default" } | { kind: "custom"; text: string; basedOnGuidanceRevision: number }; guidance: { revision: number; text: string }; version: number } & ({ defaultUpdated: false; previousGuidance: null } | { defaultUpdated: true; previousGuidance: { revision: number; text: string } })`。`guidance` は現在の AI ガイダンス（既定のシステムプロンプト）。`previousGuidance` は設定した文の元になった改訂の本文（差分の材料）で、`defaultUpdated` が真のときだけある。元になった改訂の本文が原本に無ければ `SystemError(DataIntegrityError)`

### ユースケース一覧

**bot 接続の列が、bot 接続を要するユースケースの唯一の列挙である。`expectedVersion` の列が、会話の `version` を照合するユースケースの唯一の列挙である**（「受けない」は既存の会話に書くが照合しないもの、「—」は会話に書かないか、会話を新しく作るもの）。

| ユースケース | 概要 | bot 接続 | `expectedVersion` | 対応 |
|---|---|---|---|---|
| startConversation | 会話と最初の利用者メッセージを作る | 要る | — | S-BT-03, S-BT-04 |
| listConversations | 会話の一覧 | 要らない | — | S-BT-09 |
| getConversation | 会話の見出し・要約・メッセージのページ | 要らない | — | S-BT-03, S-BT-05, S-BT-08, S-BT-09, S-BT-14 |
| appendUserMessage | 利用者メッセージを足す | 要る | 受ける | S-BT-03, S-BT-05, S-BT-14 |
| appendAssistantMessage | bot の発言を記録し、ツール呼び出し ID を採番する | 要る | 受ける | S-BT-03, S-BT-05, S-BT-06, S-BT-14 |
| executeBotToolCall | ツール呼び出しを実行する、または承認待ちにする | 要る | 受ける | S-BT-05, S-BT-14 |
| approveBotToolCall | 承認して実行する | 要る | 受ける | S-BT-05 |
| rejectBotToolCall | 拒否する | 要る | 受ける | S-BT-05 |
| recordToolCallFailure | AI 操作の業務上の失敗をツール呼び出しに記録する（内部） | 要る | 受けない | S-BT-05 |
| editUserMessage | 利用者メッセージを編集する | 要る | 受ける | S-BT-07 |
| rewindConversation | 再生成のために bot の発言以降を消す | 要る | 受ける | S-BT-07 |
| compactConversation | ブラウザが作った要約を会話に記録する | 要る | 受ける | S-BT-13 |
| renameConversation | 改名する | 要らない | 受ける | S-BT-09 |
| applyGeneratedTitle | 自動生成タイトルを適用する | 要る | 受ける | S-BT-03 |
| deleteConversation | 会話を削除する | 要らない | 受けない | S-BT-10 |
| getBotSettings | bot の設定と、bot が有効かを読む | 要らない | — | S-BT-01, S-BT-11, S-BT-12 |
| changeApprovalMode | 承認モードを変える | 要らない | — | S-BT-11 |
| changeSystemPrompt | システムプロンプトを設定する | 要らない | — | S-BT-12 |
| resetSystemPrompt | システムプロンプトを既定に戻す | 要らない | — | S-BT-12 |

bot の有効化（`enableBot`）は identity のユースケースである（[identity.md](./identity.md)）。

## ツール実行の業務エラーの記録（Durable Object の RPC 入口）

`executeBotToolCall` / `approveBotToolCall` は、AI 操作の本体が投げた業務エラーを捕まえずに投げる。実行のスコープは本体の途中の書き込みごと巻き戻る（domains/bot.md「トランザクション境界」）。業務エラーをツール呼び出しの `failed` に畳むのは、この2つを呼ぶ **User Data DO の RPC 入口**（AGENTS.md が broad catch を認める境界）である。

- RPC 入口はユースケースが投げたエラーを `toSerialized()` で直列化し、`classifyToolCallFailure`（下記）で分類する
- 値が返ったときだけ、実行のスコープが終わったあとに `recordToolCallFailure({ conversationId, toolCallId, error, alwaysAllow })` を呼び、その結果を成功の封筒で返す。`alwaysAllow` は `approveBotToolCall` から来たときはその入力の `alwaysAllow`、`executeBotToolCall` から来たときは偽である
- **RPC 入口は、実行のスコープ・分類・失敗の記録のスコープを、`await` を挟まずに続けて行う。** Durable Object は同期の処理のあいだにほかの要求を実行しないので、2つのスコープのあいだに別の画面の書き込みは入らない。失敗の記録が見る会話とツール呼び出しは、実行のスコープが照合したときの状態のままである
- `null` が返ったときは、直列化したエラーをそのまま失敗の封筒で返す。AI 操作は結果を出していないので、ツール呼び出しは終端せず変わらない
- `recordToolCallFailure` に渡す `error` は DO の中で直列化したサーバー由来の値であり、外部入力ではない。`recordToolCallFailure` 自身が投げたエラーは、ほかのユースケースと同じく失敗の封筒で返す

```ts
/**
 * 直列化したエラー（lib の SerializedErrorBase & { kind }）を分類する（application 層の純関数）。
 * AI 操作の失敗として記録するものは ToolCallError、記録しないものは null
 */
export function classifyToolCallFailure(
  serialized: Readonly<{ kind: string; code: string | null; message: string }>,
): ToolCallError | null;
```

**値を返すのは、AI 操作の業務上の失敗だけである。** 次の順に判定する。

1. `kind` が `business` / `notFound` / `conflict` / `validation` のどれでもなければ null（`system` などの基盤障害）
2. `code` が `BotErrorCode` の値なら null（会話の側の手順が出したエラー。ツールを実行するユースケースで会話の側が投げるコードがすべてこの集合に属することは domains/bot.md「エラーコード」が定める）
3. `code` が `OPTIMISTIC_LOCK_FAILURE` なら null。会話の側から来ても AI 操作の側から来ても記録しない。ツール呼び出しは変わらないので、ブラウザは会話を読み直し、「続ける」（承認待ちなら承認）でやり直す
4. それ以外は `ToolCallError.of({ kind, code, message })`。`kind` は同じ名前のドメインの失敗の種類（domains/bot.md「ToolCallError」の `ToolCallFailureKind`）に写す

---

## startConversation

### 概要

新しい会話と、その最初の利用者メッセージを作る（S-BT-03）。「この投稿について相談」（S-BT-04）では最初のメッセージにメモを添付する。送る前に画面へ出すメモは、memo の showMemoInTimeline で読む（[memo.md](./memo.md)）。会話の件数上限による古い会話の削除を同じスコープで行う（`ConversationQuota`）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| text | `string` | required | `UserMessageText` の規則はドメインで検証 |
| attachedMemoId | `string` | optional | 指定時は `MemoId.create` で検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| message | `MessageView`（`role: "user"`、`seq: 1`） |

### 処理フロー

1. `now`、会話 ID、メッセージ ID を解決する
2. `run` 内で:
   1. bot 接続を確かめる（共通事項）
   2. `attachedMemoId` があれば `MemoRepository.findById` で active なメモを読む。`null` なら `NotFoundError("ATTACHED_MEMO_NOT_FOUND")`（ゴミ箱内・不在を区別しない）
   3. `Conversation.start({ id, userId, firstMessageId, text, attachedMemoId }, now)` で会話と最初のメッセージを得る
   4. `ConversationRepository.count()` を `ConversationQuota.evictionCountBeforeStart` に渡し、1件以上なら `listOldestByUpdatedAt(件数)` が返した会話を OCC トークン付きで `ConversationRepository.delete` する
   5. `ConversationRepository.insert(conversation)` と `insertMessage(firstMessage)`
3. 会話の見出しとメッセージを射影して返す（添付はステップ 2-ii で読んだメモで解決する）

### トランザクション境界

- UnitOfWork: 必要。スコープはステップ 2 全体（bot 接続の確認・添付の確認・件数上限による削除・会話とメッセージの追加）
- どれかが失敗するとスコープごと巻き戻り、古い会話も消えない

### エラーケース

| 条件 | エラー |
|---|---|
| 添付のメモが不在・ゴミ箱内 | `NotFoundError("ATTACHED_MEMO_NOT_FOUND")` |
| 本文が `UserMessageText` の規則に違反 | `BusinessRuleError(EmptyUserMessage / UserMessageTooLong)` |

## listConversations

### 概要

会話の一覧を最終更新（`updatedAt`）の降順でページングして返す（S-BT-09）。絞り込みは無い。未命名の会話の代替表示のために最初の利用者メッセージの先頭を、一覧の抜粋のために直近のメッセージの先頭を添える。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| cursor | `string` | optional | 前のページが返した値をそのまま渡す。未指定が先頭ページ。デコードできなければ `ValidationError` |
| limit | `number` | required | 1〜50 の整数 |

### 出力DTO

| フィールド | 型 |
|---|---|
| items | `{ conversationId: string; title: string \| null; firstUserMessageHead: string; latestMessageHead: { role: "user" \| "assistant"; text: string }; messageCount: number; updatedAt: Date; createdAt: Date; version: number }[]`（`latestMessageHead.text` は、ツール呼び出しだけの発言では空文字。`version` は一覧からの改名の `expectedVersion` に使う） |
| nextCursor | `string \| null`（終端なら null。不透明） |

### 処理フロー

1. `ConversationRepository.listByUpdatedAt({ cursor, limit, headLength: FIRST_MESSAGE_HEAD_LENGTH, latestMessageHeadLength: LATEST_MESSAGE_HEAD_LENGTH })` を呼ぶ
2. 射影して返す。0件は空配列

### トランザクション境界

- UnitOfWork: 不要（読み取りのみ）

### エラーケース

| 条件 | エラー |
|---|---|
| `cursor` がデコードできない・`limit` が範囲外 | `ValidationError` |

## getConversation

### 概要

会話の見出し・要約と、メッセージ（ツール呼び出しとその状態・入力・出力を含む）のページを返す（S-BT-09）。メッセージは新しい側から読む。ブラウザはこの結果から画面を描き、モデルへ送る文脈を組み立て、末尾の状態から次にすることを決める（domains/bot.md「開き直したとき」）。添付は、その時点のメモで解決して返す。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| beforeSeq | `number` | optional | 指定時は `MessageSeq.create`。未指定は最新から |
| limit | `number` | required | 1〜100 の整数 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| digest | `ConversationDigestView \| null`（要約が無ければ null） |
| messages | `MessageView[]`（`seq` 昇順） |
| hasOlder | `boolean`（これより古いメッセージがあるか） |

### 処理フロー

1. `ConversationRepository.findById(conversationId)`。`null` なら `NotFoundError("CONVERSATION_NOT_FOUND")`
2. `ConversationRepository.findDigest(conversationId)` で要約を読む
3. `ConversationRepository.listMessagePage(conversationId, { beforeSeq, limit })` でページを読む
4. ページに添付つきのメッセージ（seq 1）が含まれていれば、`MemoRepository.findById` で active なメモを読んで添付を解決する。`null` なら `memo: null`（「削除されたメモ」）
5. ページに承認待ちのツール呼び出しが含まれていれば、`referencedItems` を読む（「共通出力射影」）
6. 射影して返す

### トランザクション境界

- UnitOfWork: 必要（読み取りのみで、何も書かない）。`readReferencedItems` が UoW コンテキストを受けるため、手順 1〜5 を1つの `run` の中で行う

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在（削除済み・件数上限で消えた・ID 不正） | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `limit` が範囲外 | `ValidationError` |
| `beforeSeq` が正の整数でない | `BusinessRuleError(InvalidMessageSeq)` |

## appendUserMessage

### 概要

会話に利用者メッセージを足す（S-BT-03 の続き、S-BT-05 の承認待ち中の送信、S-BT-14 の続けさせずに送る場合）。直前の bot の発言の終端していないツール呼び出しは、同じスコープで取り消される（`Conversation.appendUserMessage`）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| text | `string` | required | `UserMessageText` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| message | `MessageView`（`role: "user"`） |
| cancelledToolCallIds | `string[]` |

### 処理フロー

1. `now`、メッセージ ID を解決する
2. `run` 内で:
   1. bot 接続を確かめる
   2. `ConversationRepository.findById` で会話を OCC トークン付きで読む。`null` なら `NotFoundError("CONVERSATION_NOT_FOUND")`。`version` が `expectedVersion` と違えば `ConflictError("OPTIMISTIC_LOCK_FAILURE")`
   3. `findLastMessageSummary` と、最後が assistant なら `countToolCalls` と `listOpenToolCallSummaries` から `ConversationTail` を組み立てる
   4. `Conversation.appendUserMessage(conversation, tail, { messageId, text }, now)`
   5. `insertMessage(message)`、取り消した各ツール呼び出しを `saveToolCallState`、`ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。メッセージの追記と、終端していないツール呼び出しの取り消しと、ルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在 | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `expectedVersion` 不一致（別の画面が先に書き換えた） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 本文が `UserMessageText` の規則に違反 | `BusinessRuleError(EmptyUserMessage / UserMessageTooLong)` |
| 直前が利用者メッセージ | `BusinessRuleError(UnexpectedUserMessage)` |

## appendAssistantMessage

### 概要

ブラウザがプロバイダから受け取った bot の発言を記録し、含まれるツール呼び出しに ID を採番して返す（S-BT-03 / S-BT-05 / S-BT-14）。利用者が生成を止めた発言は `completion: "stopped"` で、止めた時点までの本文だけを記録する（S-BT-06）。

**ツール呼び出しの入力スキーマへの適合は、このユースケースの transport 境界で確かめる**（境界が渡す形は domains/bot.md「ツール呼び出し」）。ユースケースは適合したものを `ToolCall.request` で `requested` に、適合しないものを `ToolCall.recordInvalidInput` で記録の時点の `failed` にする（どちらも `Conversation.appendAssistantMessage` の中で行われる）。ドメインの上限を超えて記録できない発言をブラウザがどう扱うかは domains/bot.md「記録できない発言」が定める。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| provider | `string` | required | `Provider` の規則はドメインで検証 |
| model | `string` | required | `ModelName` の規則はドメインで検証（ブラウザの自己申告を形だけで受け入れる） |
| completion | `"complete" \| "stopped"` | required | |
| text | `string` | required | 空文字可。`AssistantMessageText` の規則はドメインで検証 |
| toolCalls | `{ tool: string; input: unknown }[]` | required | `completion: "stopped"` なら空であること。`tool` は目録の名前であること（違反は `ValidationError`）。`input` は `tool` の入力スキーマ（application 層の原本）で確かめ、結果を `{ tool; input: string } & ({ conformance: "conforms" } \| { conformance: "violates"; violation: string })` にしてユースケースへ渡す（`input` は JSON に直列化した値、`violation` はスキーマの違反の要約）。適合しないことは `ValidationError` にしない。件数と入力の大きさの上限はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| message | `MessageView`（`role: "assistant"`。ツール呼び出しは `requested` か `failed`） |

採番したツール呼び出し ID は `message.toolCalls[].toolCallId`（`ordinal` 順）で返る。ブラウザは `requested` のものを `executeBotToolCall` に渡し、`failed` のものはそのままツールの結果としてモデルへ返す。

### 処理フロー

1. `now`、メッセージ ID、ツール呼び出しの件数分の ID を `IdGenerator` で解決し、境界が渡した各ツール呼び出しに ID を付けて `ToolCallDraft` にする
2. `run` 内で:
   1. bot 接続を確かめる
   2. 会話を読み、`expectedVersion` を照合する（appendUserMessage と同じ）
   3. `ConversationTail` を組み立てる
   4. `Conversation.appendAssistantMessage(conversation, tail, { messageId, provider, model, text, body }, now)`
   5. `insertMessage(message)`（ツール呼び出しを同じ呼び出しで書く）、`ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。発言・ツール呼び出し（`requested` と、記録の時点で `failed` のもの）・ルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在 | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| ツール呼び出しの名前が目録に無い・`stopped` なのにツール呼び出しがある | `ValidationError`（transport 境界） |
| 直前の発言に終端していないツール呼び出しが残っている | `BusinessRuleError(PendingToolCalls)` |
| 直前の発言がツール呼び出しを持たない（`stopped`、またはツール呼び出しの無い `complete`） | `BusinessRuleError(UnexpectedAssistantMessage)` |
| ツール呼び出しの件数が上限を超える | `BusinessRuleError(TooManyToolCalls)` |
| プロバイダ・モデル名・本文・入力が値オブジェクトの規則に違反 | `BusinessRuleError(UnsupportedProvider / InvalidModelName / AssistantMessageTooLong / ToolCallInputTooLarge)`。`InvalidToolCallInput` は値オブジェクトの防衛的な検証で、境界が直列化した値では起きない |

## executeBotToolCall

### 概要

記録済みのツール呼び出し1件を実行する（S-BT-05 / S-BT-14）。承認が要るなら実行せずに `awaitingApproval` にする。実行は AI 操作のディスパッチャ経由で本体を呼び、**AI 操作の書き込みと、その結果の会話への記録を1つのスコープで確定する**（domains/index.md「AI 操作の本体と入口」）。AI 操作の主体は `BotActor` が組み立てる `AiClientActor` である。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| toolCallId | `string` | required | `ToolCallId.create` |

### 出力DTO

`ToolCallResultView`（`toolCall.state.status` は `completed` / `awaitingApproval`、名前が目録に無いか入力が現在の入力スキーマに合わなければ `failed`、または記録済みの状態）。AI 操作の業務エラーは、Durable Object の RPC 入口が `recordToolCallFailure` の結果（`failed`）に畳んで返す（「ツール実行の業務エラーの記録」）。

ブラウザは終端の状態をツールの結果としてモデルへ返し、`awaitingApproval` なら承認カードを出して止まる。

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、有効な bot 接続 `connection` を得る
   2. `ConversationRepository.findById` で会話を OCC トークン付きで読む。`null` なら `NotFoundError("CONVERSATION_NOT_FOUND")`。`version` が `expectedVersion` と違えば `ConflictError("OPTIMISTIC_LOCK_FAILURE")`
   3. `findToolCall(conversationId, toolCallId)` で、ツール呼び出しとそれを含む発言のプロバイダ・モデルを読む。`null` なら `NotFoundError("TOOL_CALL_NOT_FOUND")`
   4. `BotSettingsRepository.find()`（`null` なら `BotSettings.initial(now)`）の承認モードと会話の `alwaysAllowedTools` を、ツール呼び出しとともに `ToolCallProgress.decide` に渡す
   5. `replay` なら、何も書かずに記録済みの状態を返す（`replayed: true`）
   6. `unknownOperation` なら `ToolCallTransition.fail(current, ToolCallError.unknownOperation(), now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`。AI 操作は呼ばない
   7. `awaitApproval` / `execute` なら、記録済みの入力を `decodeRecordedInput(operation, toolCall.input)` で再水和する（[ai-operations.md](./ai-operations.md)「記録済みの入力の再水和」）。`violates` なら `ToolCallTransition.fail(current, ToolCallError.invalidInput(violation), now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`。AI 操作は呼ばず、承認待ちにもしない
   8. `awaitApproval` なら、ディスパッチャの `observeTarget` に再水和した入力を渡して照合する対象の `version` を読み（入力が指す項目が見つからなければ投げる。[ai-operations.md](./ai-operations.md)「承認待ちで照合する対象の読み方」）、`ToolCallTransition.awaitApproval(current, observedTargetVersion)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`
   9. `execute` なら「実行」（下記）を行う
3. 射影して返す

**実行**（approveBotToolCall と共通）:

1. `BotActor.forToolCall(connection, issuedBy)` で Actor を組み立てる
2. 再水和した入力・Actor・手順 1 で解決した `now`・ID の採番元（`container.idGenerator`）で、AI 操作のディスパッチャを同じ UoW コンテキストのまま呼ぶ（呼び出しの形は [ai-operations.md](./ai-operations.md)「共通事項」）
3. ディスパッチャが返した出力（[ai-operations.md](./ai-operations.md)「AI 操作の出力」）を JSON に直列化して `ToolCallOutput.fromSerialized` → `ToolCallTransition.complete` → `saveToolCallState`（出力を同じ呼び出しで書く）→ `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`
4. `AiClientConnectionRepository.recordUsage(connection.id, now)`（ベストエフォート）

ディスパッチャが投げたエラーは捕まえない。コールバックの外へ出るので、スコープは AI 操作の途中の書き込みごと巻き戻る。

### トランザクション境界

- UnitOfWork: 必要。bot 接続の確認、承認の判定（照合する対象の版の読みを含む）、AI 操作の書き込み（業務データ・FTS5 projection・ゴミ箱の起床の投入を含む）、ツール呼び出しの遷移と出力、会話のルートの更新を1つのスコープで確定する。実行したのに記録が無い状態も、記録したのに実行されていない状態も作らない
- AI 操作が業務エラーで失敗したときの `failed` の記録は、このスコープが終わったあとに `recordToolCallFailure` が別のスコープで行う（入れ子にしない）

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・ツール呼び出しが不在（ツール呼び出しが別の会話のもの・巻き戻しで消えたを含む） | `NotFoundError("CONVERSATION_NOT_FOUND" / "TOOL_CALL_NOT_FOUND")` |
| `expectedVersion` 不一致（別の画面が先に書き換えた。ツール呼び出しが記録済みでも同じ） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 記録した名前が目録に無い | エラーにしない。`failed`（`UNKNOWN_AI_OPERATION`）を記録して返す |
| 記録した入力が現在の入力スキーマに合わない | エラーにしない。`failed`（`TOOL_INPUT_SCHEMA_VIOLATION`）を記録して返す |
| AI 操作の業務エラー | 投げる（RPC 入口が `failed` の記録に畳む） |
| DB 障害・その他の基盤障害 | `SystemError`（記録しない。`requested` のまま。ブラウザは同じ ID で再実行できる） |

## approveBotToolCall

### 概要

承認待ちのツール呼び出しを承認して実行する（S-BT-05）。`alwaysAllow` が真なら、そのツールを会話の「常に許可」に足してから実行する。承認待ちのあいだに対象が書き換わっていたら、実行せずに競合を記録する（domains/bot.md「ツール呼び出し」）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| toolCallId | `string` | required | `ToolCallId.create` |
| alwaysAllow | `boolean` | required | この会話で同じ操作を以後も確認なしで許可するか |

### 出力DTO

`ToolCallResultView`（`toolCall.state.status` は `completed`、名前が目録に無いか、入力が現在の入力スキーマに合わないか、対象が書き換わっていたら `failed`、または記録済みの終端）。AI 操作の業務エラーは executeBotToolCall と同じく RPC 入口が畳む。

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、会話を読んで `expectedVersion` を照合し、ツール呼び出しを読む（executeBotToolCall と同じ）
   2. `ToolCallProgress.decideApproval` の結果が `replay` なら、何も書かずに記録済みの状態を返す（`replayed: true`）。`notAwaitingApproval` なら `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")`
   3. `alwaysAllow` が真なら `Conversation.allowAlways(conversation, toolCall.tool, now)`
   4. `unknownOperation` なら `ToolCallTransition.fail(current, ToolCallError.unknownOperation(), now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)` して返す。AI 操作は呼ばない
   5. `approve` なら、記録済みの入力を `decodeRecordedInput(operation, toolCall.input)` で再水和する。`violates` なら `ToolCallTransition.fail(current, ToolCallError.invalidInput(violation), now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)` して返す。AI 操作は呼ばない
   6. ディスパッチャの `observeTarget` に再水和した入力を渡して対象の現在の `version` を読み（入力が指す項目が見つからなければ投げる）、`ToolCallProgress.checkObservedTarget(current, 現在の version)` が `changed` なら `ToolCallTransition.fail(current, ToolCallError.targetChanged(), now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)` して返す。AI 操作は呼ばない
   7. executeBotToolCall の「実行」を行う
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。「常に許可」の追加・照合する対象の版の読み・AI 操作の書き込み・記録・会話のルートの更新を1つのスコープで確定する。名前が目録に無いとき、入力が現在の入力スキーマに合わないとき、対象が書き換わっていたときの `failed` も、このスコープで「常に許可」の追加とともに確定する
- AI 操作が業務エラーで失敗するとスコープごと巻き戻り、「常に許可」の追加も戻る。失敗の記録と「常に許可」の追加は、RPC 入口が `alwaysAllow` を渡して呼ぶ `recordToolCallFailure` が別のスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・ツール呼び出しが不在 | `NotFoundError("CONVERSATION_NOT_FOUND" / "TOOL_CALL_NOT_FOUND")` |
| `expectedVersion` 不一致（別の画面が先に書き換えた。ツール呼び出しが記録済みでも同じ） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| ツール呼び出しがまだ承認待ちになっていない | `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")` |
| 承認待ちのあいだに対象が書き換わった・記録した名前が目録に無い・記録した入力が現在の入力スキーマに合わない | エラーにしない。`failed`（`TARGET_CHANGED_WHILE_AWAITING` / `UNKNOWN_AI_OPERATION` / `TOOL_INPUT_SCHEMA_VIOLATION`）を記録して返す |
| AI 操作の業務エラー（承認待ちのあいだに対象が消えた・ゴミ箱に入った、ドキュメントの部分編集で書き換える対象の文が見つからない等） | 投げる（RPC 入口が `failed` の記録に畳む） |
| DB 障害 | `SystemError`（記録しない。`awaitingApproval` のまま） |

## rejectBotToolCall

### 概要

承認待ちのツール呼び出しを拒否する（S-BT-05）。AI 操作は実行しない。理由は任意で、ブラウザがツールの結果としてモデルへ返す。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| toolCallId | `string` | required | `ToolCallId.create` |
| reason | `string \| null` | optional | `RejectionReason` の規則はドメインで検証 |

### 出力DTO

`ToolCallResultView`（`toolCall.state.status` は `rejected`、または記録済みの終端）。

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、会話を読んで `expectedVersion` を照合し、ツール呼び出しを読む（executeBotToolCall と同じ）
   2. `ToolCallProgress.decideRejection` の結果が `replay` なら、何も書かずに記録済みの状態を返す（`replayed: true`）。`notAwaitingApproval` なら `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")`
   3. `reject` なら `ToolCallTransition.reject(current, reason, now)` → `saveToolCallState` → `Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。ツール呼び出しの遷移と会話のルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・ツール呼び出しが不在 | `NotFoundError("CONVERSATION_NOT_FOUND" / "TOOL_CALL_NOT_FOUND")` |
| `expectedVersion` 不一致（別の画面が先に書き換えた。ツール呼び出しが記録済みでも同じ） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| ツール呼び出しがまだ承認待ちになっていない | `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")` |
| 理由が `RejectionReason` の規則に違反 | `BusinessRuleError(RejectionReasonTooLong)` |

## recordToolCallFailure

### 概要

AI 操作の業務上の失敗を、ツール呼び出しの `failed` として記録する（S-BT-05）。呼ぶのは executeBotToolCall / approveBotToolCall の Durable Object の RPC 入口だけで、実行のスコープが巻き戻ったあとに呼ぶ（「ツール実行の業務エラーの記録」）。presentation に配線しない（ブラウザから呼べない）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | RPC 入口が受けた信頼済み ID |
| conversationId | `string` | required | 実行を求めた入力の値（`ConversationId.create`） |
| toolCallId | `string` | required | 実行を求めた入力の値（`ToolCallId.create`） |
| error | `ToolCallError` | required | RPC 入口が `classifyToolCallFailure` で得た値。外部入力ではない |
| alwaysAllow | `boolean` | required | approveBotToolCall の入力の `alwaysAllow`。executeBotToolCall からは偽 |

### 出力DTO

`ToolCallResultView`（`toolCall.state.status` は `failed`、`replayed` は偽）。

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、有効な bot 接続 `connection` を得る
   2. 会話とツール呼び出しを読む（executeBotToolCall と同じ。ただし `expectedVersion` を受けないので照合しない）。ツール呼び出しは、実行を求められたときの `requested` か `awaitingApproval` のままである。会話かツール呼び出しが不在か、ツール呼び出しが終端していれば、呼び出し側の誤りとして `SystemError(DataIntegrityError)`
   3. `ToolCallTransition.fail(current, error, now)` → `saveToolCallState`。`alwaysAllow` が真なら `Conversation.allowAlways(conversation, toolCall.tool, now)`。`Conversation.recordToolCallProgress` → `ConversationRepository.save(conversation, token)`
   4. `AiClientConnectionRepository.recordUsage(connection.id, now)`（ベストエフォート）
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。`failed` の記録・「常に許可」の追加・会話のルートの更新を1つのスコープで確定する。AI 操作の書き込みは含まない

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・ツール呼び出しが不在、またはツール呼び出しが終端している（呼び出し側の誤り。正常系では到達しない） | `SystemError(DataIntegrityError)` |
| DB 障害 | `SystemError`（記録しない。ツール呼び出しは変わらない） |

## editUserMessage

### 概要

利用者メッセージを編集する（S-BT-07）。`Conversation.editUserMessage` でそのメッセージ以降を巻き戻し、新しい本文の利用者メッセージを同じ `seq` に足す。要約の範囲が消えるなら要約も消す。消えた範囲で bot が fog に書いた内容は残る（巻き戻しの確認は domains/bot.md「1周の進み方」）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| messageId | `string` | required | `ConversationMessageId.create`。利用者メッセージを指す |
| text | `string` | required | `UserMessageText` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| message | `MessageView`（`role: "user"`） |
| digestDiscarded | `boolean`（要約を消したら真） |

### 処理フロー

1. `now`、新しいメッセージ ID を解決する
2. `run` 内で:
   1. bot 接続を確かめ、会話を読み、`expectedVersion` を照合する
   2. `findMessageSummary(conversationId, messageId)`。`null` なら `NotFoundError("MESSAGE_NOT_FOUND")`。`role` が `user` でなければ `ValidationError("NOT_A_USER_MESSAGE")`
   3. `findDigestSummary(conversationId)` で要約の範囲を読む
   4. `Conversation.editUserMessage(conversation, target, digestSummary, { messageId, text }, now)`
   5. `removeMessagesFrom(conversationId, removeFromSeq)` → `insertMessage(message)`。`discardDigest` が真なら `removeDigest(conversationId)`。`ConversationRepository.save(conversation, token)`
   6. 新しいメッセージが添付を持つ（seq 1 を編集した）ときは、`MemoRepository.findById` で active なメモを読んで添付を解決し、`null` なら `memo: null` とする
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。巻き戻し・新しいメッセージの追記・要約の破棄・ルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・メッセージが不在 | `NotFoundError("CONVERSATION_NOT_FOUND" / "MESSAGE_NOT_FOUND")` |
| 指したメッセージが bot の発言 | `ValidationError("NOT_A_USER_MESSAGE")` |
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 本文が `UserMessageText` の規則に違反 | `BusinessRuleError(EmptyUserMessage / UserMessageTooLong)` |

## rewindConversation

### 概要

再生成のために、指定した bot の発言以降を会話から消す（S-BT-07）。要約の範囲が消えるなら要約も消す。ブラウザはこのあとモデルを呼び、新しい発言を `appendAssistantMessage` で記録する。消えた範囲で bot が fog に書いた内容は残る。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| fromMessageId | `string` | required | `ConversationMessageId.create`。bot の発言を指す |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| digestDiscarded | `boolean`（要約を消したら真） |

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、会話を読み、`expectedVersion` を照合する
   2. `findMessageSummary(conversationId, fromMessageId)`。`null` なら `NotFoundError("MESSAGE_NOT_FOUND")`。`role` が `assistant` でなければ `ValidationError("NOT_AN_ASSISTANT_MESSAGE")`
   3. `findDigestSummary(conversationId)` で要約の範囲を読む
   4. `Conversation.rewind(conversation, target, digestSummary, now)`
   5. `removeMessagesFrom(conversationId, removeFromSeq)`。`discardDigest` が真なら `removeDigest(conversationId)`。`ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。メッセージの削除・要約の破棄・ルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話・メッセージが不在 | `NotFoundError("CONVERSATION_NOT_FOUND" / "MESSAGE_NOT_FOUND")` |
| 指したメッセージが利用者メッセージ | `ValidationError("NOT_AN_ASSISTANT_MESSAGE")` |
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |

## compactConversation

### 概要

ブラウザがそのとき選んでいるモデルで作った要約を、会話の要約として記録する（S-BT-13）。既存の要約は置き換わる。いつ・どこまでを要約するかはブラウザが決める（domains/bot.md「ブラウザ側のエージェントループ」の「圧縮」）。画面のメッセージは消えない。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| coversThroughSeq | `number` | required | 1 以上の整数。範囲の規則はドメインで検証 |
| text | `string` | required | `DigestText` の規則はドメインで検証 |
| provider | `string` | required | `Provider` の規則はドメインで検証 |
| model | `string` | required | `ModelName` の規則はドメインで検証（ブラウザの自己申告を形だけで受け入れる） |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |
| digest | `ConversationDigestView` |

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. bot 接続を確かめ、会話を読み、`expectedVersion` を照合する
   2. `ConversationTail` を組み立て、`findDigestSummary(conversationId)` で現在の要約の範囲を読む
   3. `Conversation.compact(conversation, tail, current, { coversThroughSeq, text, provider, model }, now)`
   4. `saveDigest(conversationId, digest)` → `ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。要約の置き換えとルートの更新を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在 | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `expectedVersion` 不一致（要約を作るあいだに会話が進んだ） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 範囲が `Conversation.compact` の条件に違反 | `BusinessRuleError(DigestRangeOutOfBounds / DigestCoversOpenToolCalls)` |
| 本文・プロバイダ・モデル名が値オブジェクトの規則に違反 | `BusinessRuleError(EmptyDigest / DigestTooLong / UnsupportedProvider / InvalidModelName)` |

## renameConversation

### 概要

会話を改名する（S-BT-09）。利用者の改名はいつでもタイトルを上書きする。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| title | `string` | required | `ConversationTitle` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| conversation | `ConversationHeaderView` |

### 処理フロー

1. `now` を解決する
2. `run` 内で会話を読み、`expectedVersion` を照合し、`Conversation.rename(conversation, title, now)` → `ConversationRepository.save(conversation, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要（単一集約の OCC 付き更新）

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在 | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| タイトルが `ConversationTitle` の規則に違反 | `BusinessRuleError(EmptyConversationTitle / ConversationTitleMultiline / ConversationTitleTooLong)` |

## applyGeneratedTitle

### 概要

最初の返事のあとにブラウザが生成したタイトルを適用する（S-BT-03。生成の契機とモデルは domains/bot.md「1周の進み方」）。適用するかは `Conversation.applyGeneratedTitle` が決める（利用者の改名を上書きしない）。ブラウザは適用に失敗しても生成・適用をやり直さない（一覧は最初の利用者メッセージの先頭で代替表示する）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |
| expectedVersion | `number` | required | 0 以上の整数 |
| title | `string` | required | `ConversationTitle` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| result | `"applied" \| "skipped"`（何も書かなかったら `skipped`） |
| conversation | `ConversationHeaderView` |

### 処理フロー

1. `now` を解決する
2. `run` 内で bot 接続を確かめ、会話を読み、`expectedVersion` を照合し、`Conversation.applyGeneratedTitle(conversation, title, now)`。`null` なら何も書かずに `skipped`、そうでなければ `ConversationRepository.save(conversation, token)` して `applied`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要（単一集約の OCC 付き更新）

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在 | `NotFoundError("CONVERSATION_NOT_FOUND")` |
| `expectedVersion` 不一致（別の画面が先に書き換えた。改名済みで適用しない会話でも同じ） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| タイトルが `ConversationTitle` の規則に違反 | `BusinessRuleError(EmptyConversationTitle / ConversationTitleMultiline / ConversationTitleTooLong)` |

## deleteConversation

### 概要

会話を削除する（S-BT-10）。消える範囲と残るものは domains/bot.md「ライフサイクル」が定める。確認は presentation が行う。`ConversationRepository.delete` は削除だけで完結するので、容量が逼迫した Durable Object でも通る（domains/bot.md「ConversationRepository」）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| conversationId | `string` | required | `ConversationId.create` |

### 出力DTO

なし（`void`）。

### 処理フロー

1. `run` 内で `ConversationRepository.findById` で OCC トークン付きで読み、`null` なら `NotFoundError("CONVERSATION_NOT_FOUND")`。`ConversationRepository.delete(id, token)`

### トランザクション境界

- UnitOfWork: 必要。会話と子の削除を1つのスコープで確定する

### エラーケース

| 条件 | エラー |
|---|---|
| 会話が不在（既に消えていた） | `NotFoundError("CONVERSATION_NOT_FOUND")` |

## getBotSettings

### 概要

bot の設定（承認モード・システムプロンプト）と、bot が有効か（有効な bot 接続の有無）を読む（P-15）。システムプロンプトは、現在の既定（AI ガイダンス）の本文と、設定した文の元になった既定より新しい既定があるか（`defaultUpdated`）、その差分の材料を添えて返す。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |

### 出力DTO

| フィールド | 型 |
|---|---|
| settings | `BotSettingsView` |
| botEnabled | `boolean` |

### 処理フロー

1. `now` を解決する
2. `BotSettingsRepository.find()`。`null` なら `BotSettings.initial(now)` で読む（行は作らない）
3. AI ガイダンスの原本（domains/index.md「AI 操作の本体と入口」）から現在の改訂を引き、`BotSettings.isDefaultUpdated` で `defaultUpdated` を求める。真なら `basedOnGuidanceRevision` の本文を `previousGuidance` に入れる
4. `AiClientConnectionRepository.findActiveBot()` の有無を `botEnabled` にする
5. 射影して返す

### トランザクション境界

- UnitOfWork: 不要（読み取りのみ）

### エラーケース

共通のもののみ。

## changeApprovalMode

### 概要

承認モードを変える（S-BT-11）。以後のツール実行の承認判定に、その時点のモードが使われる（`requiresApproval`）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| expectedVersion | `number` | required | 0 以上の整数。`getBotSettings` が返した `version` |
| approvalMode | `string` | required | `ApprovalMode` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| settings | `BotSettingsView` |

### 処理フロー

1. `now` を解決する
2. `run` 内で:
   1. `BotSettingsRepository.find()`。`null` なら `BotSettings.initial(now)` を現在値とする
   2. 現在値の `version` が `expectedVersion` と違えば `ConflictError("OPTIMISTIC_LOCK_FAILURE")`
   3. `BotSettings.changeApprovalMode(settings, approvalMode, now)`
   4. 行が無かったなら `BotSettingsRepository.insert`、あれば `save(settings, token)`
3. 射影して返す

### トランザクション境界

- UnitOfWork: 必要。行の有無の確認と書き込みを1つのスコープで行う（単一行であることの担保）

### エラーケース

| 条件 | エラー |
|---|---|
| `expectedVersion` 不一致（別の画面が先に設定を変えた） | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 未知の承認モード | `BusinessRuleError(UnsupportedApprovalMode)` |

## changeSystemPrompt

### 概要

システムプロンプトを利用者の文に置き換える（S-BT-12）。保存した時点の AI ガイダンスの改訂番号を記録する。ツールの説明は変わらない（AI 操作の説明と入力スキーマの原本が固定する）。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| expectedVersion | `number` | required | 0 以上の整数 |
| text | `string` | required | `SystemPromptText` の規則はドメインで検証 |

### 出力DTO

| フィールド | 型 |
|---|---|
| settings | `BotSettingsView` |

### 処理フロー

changeApprovalMode と同じ形で、手順 2-iii を `BotSettings.customizeSystemPrompt(settings, text, 現在の AI ガイダンスの改訂番号, now)` にする。

### トランザクション境界

- UnitOfWork: 必要（changeApprovalMode と同じ）

### エラーケース

| 条件 | エラー |
|---|---|
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| 文が `SystemPromptText` の規則に違反 | `BusinessRuleError(EmptySystemPrompt / SystemPromptTooLong)` |

## resetSystemPrompt

### 概要

システムプロンプトを既定（AI ガイダンス）に戻す（S-BT-12）。以後は既定の更新に追従する。

### 入力DTO

| フィールド | 型 | 必須 | バリデーション |
|---|---|---|---|
| userId | `string` | required | セッション由来の信頼済み ID |
| expectedVersion | `number` | required | 0 以上の整数 |

### 出力DTO

| フィールド | 型 |
|---|---|
| settings | `BotSettingsView` |

### 処理フロー

changeApprovalMode と同じ形で、手順 2-iii を `BotSettings.resetSystemPrompt(settings, now)` にする。

### トランザクション境界

- UnitOfWork: 必要（changeApprovalMode と同じ）

### エラーケース

| 条件 | エラー |
|---|---|
| `expectedVersion` 不一致 | `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
