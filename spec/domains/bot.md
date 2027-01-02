# Bot

fog に内蔵された AI（bot）との会話と、bot の設定を管理するドメイン。

- 上流: [requirements.md](../requirements.md) 4.3・4.5・4.6・5.2、シナリオ: bot（`spec/scenario/bot.md`）
- 関連 ADR: [ADR-007](../adr/007-bot.md)（bot の追加）、[ADR-004](../adr/004-domain-boundaries.md)

## ドメイン境界に関する前提

- **bot は AI クライアントの一種である。** bot の接続（bot 接続）は identity の `AiClientConnection`（種類 `bot`）であり、本ドメインは持たない。有効な bot 接続を引数で受けて Actor を組み立てるだけである（「BotActor」。依存方向 bot → identity）
- **bot が呼べる操作は identity の AI 操作の目録（`AiOperationCatalog`）の操作である。** 本ドメインは名前と種別を目録から参照するだけで、独自の名前の集合を持たない（domains/identity.md「AiOperationCatalog」）
- **会話の添付は memo の `MemoId` を ID で参照するだけである**（依存方向 bot → memo）。本文の写しを持たない。メモがゴミ箱に入っても、ハードデリートされても、会話の行は変わらない
- **AI 操作そのものは本ドメインに無い。** bot がツールとして呼ぶ AI 操作（メモ・ドキュメント・トピックの読み書きと検索）は memo / knowledge / search のユースケースが持つ。本ドメインが持つのは「どの AI 操作を呼び、その呼び出しがどう終わったか」の記録と、実行の前に承認が要るかの判定だけである
- **会話は AI 操作の対象にならない。** 目録に会話を読む操作は無いので、外部 AI クライアントからも、bot からも、ほかの会話は見えない（bot がモデルへの文脈として受け取るのは、いま進めている会話だけである）
- **会話はゴミ箱を通らない**（trash ドメインの対象外）。削除は即時である
- **会話は検索の対象にならない**（search の projection に載せない）
- **会話に残った写しはハードデリートの対象外である。** 会話に残ったメモ・ドキュメント本文の写し（会話のどこに残ったものでも。ツール呼び出しの入力と結果・bot の発言・会話の要約を含む）は、元の項目をハードデリートしても変わらない（requirements 4.3・4.6）
- **イベントもジョブも定義しない。** 会話の記録・件数上限による削除は業務の書き込みそのものであり、同じトランザクションで確定する。ツールとして呼ぶ AI 操作が投入するジョブ（`delete` の `purge-trash`）は、その AI 操作の投入点である（全数は [async/index.md](../async/index.md)）
- **エージェントループ・プロバイダの呼び出し・API キーはブラウザにある。** 本ドメインはループの規則とブラウザ側ポートの契約を定めるが、それらは利用者のブラウザで動き、サーバーでは動かず UoW コンテキストに現れない（後述「ブラウザ側のエージェントループ」「ブラウザ側のポート（ドメインポートではない）」）。サーバーは API キーを保持も中継もしない

## ユビキタス言語

| 英語名 | 日本語名 | 定義 |
|---|---|---|
| Bot | bot | fog に内蔵された AI エージェント。利用者のブラウザで動き、利用者自身の API キーでプロバイダを呼び、AI クライアントとして fog を読み書きする |
| Conversation | 会話 | bot とのやり取りの単位。利用者が新しく始め、一覧から開き直せる。**「セッション」とは呼ばない**（認証セッションと衝突するため） |
| Conversation Message | メッセージ | 会話を構成する発言。`user`（利用者）か `assistant`（bot）のどちらか。bot のメッセージを「bot の発言」と呼ぶ |
| Reply | 返事 | 利用者メッセージ1件に続く、次の利用者メッセージまでの bot の発言の並び（ツールの呼び出しと結果の往復を含む。1件以上）。ツール呼び出しを持たない発言か停止した発言の記録、または次の利用者メッセージの記録で終わる。再生成は返事を単位にし、その返事の最初の bot の発言から作り直す |
| Attachment | 添付 | 会話の最初の利用者メッセージに付くメモへの ID 参照（「この投稿について相談」） |
| AI Operation | AI 操作 | identity の目録が定める、AI クライアントに許された操作。bot はこれをツールとして呼ぶ |
| Tool Call | ツール呼び出し | bot の発言に含まれる、AI 操作1回の要求と、その実行の記録 |
| Approval Mode | 承認モード | 書き込みのツール呼び出しを実行する前に利用者の承認を求めるかの設定。`askEveryWrite`（毎回確認。既定）/ `askDeletesOnly`（削除時のみ確認）/ `neverAsk`（確認しない） |
| Always Allow | 常に許可 | 承認カードで選ぶ「この会話ではこの操作を常に許可」。会話ごとに AI 操作の名前の集合として持つ |
| Rewind | 巻き戻し | 指定したメッセージ以降を会話から消すこと。消した範囲で bot が fog に書いた内容は残る |
| Compact | 圧縮 | 会話の先頭からある位置までのメッセージを要約し、以後のモデル呼び出しで、その範囲の代わりに要約を送ること。画面のメッセージは消えない |
| Conversation Digest | 要約 | 圧縮で作った文。会話ごとに高々1つで、新しい要約が古い要約を置き換える |
| Completion | 完了の仕方 | 利用者が生成を止めた発言か（`stopped`）、そうでないか（`complete`。モデルの出力の上限で切れた本文だけの発言を含む） |
| Bot's Turn | bot の番 | 会話の末尾が、次にブラウザがツールの実行かモデル呼び出しをする状態であること。開き直したときは「続ける」で再開する |
| Model Call Limit | 呼び出し回数の上限 | 利用者の1回の送信に対して、ブラウザがモデルを自動で呼ぶ回数の上限（20 回）。達したら止めて「続ける」を出す |
| System Prompt | システムプロンプト | bot に渡す指示文。既定（AI ガイダンス）か利用者の設定文のどちらか |
| AI Guidance | AI ガイダンス | 外部 AI クライアントへ提示する「利用できる操作と推奨する振る舞い」の原本（domains/index.md「AI 操作の本体と入口」）。bot の既定のシステムプロンプトも同じ原本 |
| Provider | プロバイダ | `anthropic` / `openai` / `google` |
| Model Name | モデル名 | プロバイダが返すモデル ID |
| API Key | API キー | 利用者がプロバイダから発行されたキー。ブラウザにだけ保存し、サーバーは保持も中継もしない |
| Bot Connection | bot 接続 | bot 用の AI クライアント接続（identity の `AiClientConnection` の種類 `bot`） |

## エンティティ

### Conversation（集約ルート）

会話の見出しと、会話全体の OCC を持つ。子はメッセージ（`seq` 昇順の列）と高々1つの要約で、assistant メッセージは子にツール呼び出しを持ち、`completed` のツール呼び出しは子に出力を持つ。**子は集約の一部だが、ルートと一緒には読み込まない** — メッセージ数に上限は無く、ツール呼び出しと要約は本文の写しを含みうるので、ルートには不変条件の判定に要る値だけを置き、子は `ConversationRepository` の読みで必要な分だけ引く（memo の `MemoRevision` と同じ扱い）。

```ts
export type Conversation = Readonly<{
  id: ConversationId;
  userId: UserId;                 // identity の型（ID 参照）
  title: ConversationTitle | null; // null は未命名
  alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName>;
  messageCount: number;           // 1 以上。メッセージの seq は 1..messageCount の連番
  version: number;                // OCC。0 始まり、遷移ごとに +1
  createdAt: Date;
  updatedAt: Date;                // 最終更新。遷移ごとに now へ進む
}>;
```

| フィールド | 型 | 制約 |
|---|---|---|
| id | `ConversationId` | required。不変 |
| userId | `UserId` | required。不変。**値は所属する Durable Object の同一性そのものであり、行ごとの絞り込みには用いない**（domains/index.md「テナント分離」） |
| title | `ConversationTitle \| null` | `null` は未命名。一覧は最初の利用者メッセージの先頭で代替表示する（表示は presentation） |
| alwaysAllowedTools | `ReadonlySet<ApprovableAiOperationName>` | 生成時は空。種別が書き込み・削除の AI 操作だけを持てる（読み取りの AI 操作は型で入らない）。再水和での扱いは「RecordedToolName / RecordedProvider」 |
| messageCount | `number` | 1 以上。上限は無い |
| version | `number` | 0 始まり。会話（子を含む）への書き込みのたびに +1 |
| createdAt | `Date` | 不変 |
| updatedAt | `Date` | **最終更新**。すべての遷移（改名・自動生成タイトルの適用・圧縮を含む）で `now` に進む。一覧の並びと、件数上限による削除の順を決める |

#### メッセージ

プロバイダに依存しない形で保存する。プロバイダ固有の要素（思考ブロックの署名・プロバイダのツール呼び出し ID など）は持たない。ブラウザはプロバイダへ送るときにこの形から各社の形へ組み立て直すので、会話の途中でプロバイダを替えても会話が続く。

```ts
type MessageBase = Readonly<{
  id: ConversationMessageId;
  conversationId: ConversationId;
  seq: MessageSeq;
  createdAt: Date;
}>;

export type MemoAttachment = Readonly<{ kind: "memo"; memoId: MemoId }>;

/** 会話の最初（seq 1）の利用者メッセージ。添付を持てるのはこれだけ */
export type FirstUserMessage = MessageBase & Readonly<{
  role: "user";
  position: "first";
  text: UserMessageText;
  attachment: MemoAttachment | null;
}>;

/** 2つめ以降の利用者メッセージ。添付を持たない */
export type FollowingUserMessage = MessageBase & Readonly<{
  role: "user";
  position: "following";
  text: UserMessageText;
}>;

export type UserMessage = FirstUserMessage | FollowingUserMessage;

export type AssistantMessage = MessageBase & Readonly<{
  role: "assistant";
  text: AssistantMessageText;        // 空文字可
  provider: RecordedProvider;        // 記録したプロバイダ。現在の Provider に縛らない
  model: ModelName;
}> & (
  | Readonly<{ completion: "complete"; toolCalls: readonly ToolCall[] }> // 0〜16 件
  | Readonly<{ completion: "stopped"; toolCalls: readonly [] }>          // 止めた時点までの本文だけを持つ
);

export type ConversationMessage = UserMessage | AssistantMessage;
```

- メッセージは追記と巻き戻しによる削除だけを受け、**内容を書き換えない**（編集は巻き戻しと追記の組で表す）
- `position: "first"` は seq 1 の利用者メッセージであり、`"following"` はそれ以外の利用者メッセージである。永続化された形からは `seq` で導く（アダプターの責務）
- `stopped` の発言はツール呼び出しを持たない（型で空に固定する）

#### 要約

```ts
export type ConversationDigest = Readonly<{
  text: DigestText;
  coversThroughSeq: MessageSeq;  // seq 1 からこの seq までのメッセージを要約した
  provider: RecordedProvider;    // 要約を作ったモデル
  model: ModelName;
  createdAt: Date;
}>;
```

- **会話は要約を高々1つ持つ。** 新しい要約は古い要約を置き換える
- **モデルへ送る文脈は「システムプロンプト ＋ 要約（あれば）＋ `coversThroughSeq` より後ろのメッセージ」である。** 新しい要約は、既存の要約と `coversThroughSeq` より後ろのメッセージから作る（後述「ブラウザ側のエージェントループ」）。添付は seq 1 が要約の範囲に入った時点で要約に含まれたものとして扱い、以後は送らない
- 画面のメッセージは要約で消えない。要約は会話のどこまでを要約したかの印として表示に使う（pages）

#### ツール呼び出し

```ts
export type ToolCallState =
  | Readonly<{ status: "requested" }>
  /**
   * observedTargetVersion は承認待ちに入った時点の、書き込みの対象の version。照合にだけ使う。null は対象の無い操作。
   * どの対象かは持たない（ツール呼び出しの入力が決め、入力は記録のあと変わらない）
   */
  | Readonly<{ status: "awaitingApproval"; observedTargetVersion: number | null }>
  | Readonly<{ status: "completed"; output: ToolCallOutput; settledAt: Date }>
  | Readonly<{ status: "failed"; error: ToolCallError; settledAt: Date }>
  | Readonly<{ status: "rejected"; reason: RejectionReason | null; settledAt: Date }>
  | Readonly<{ status: "cancelled"; settledAt: Date }>;

export type RequestedState = Extract<ToolCallState, { status: "requested" }>;
export type AwaitingApprovalState = Extract<ToolCallState, { status: "awaitingApproval" }>;
export type OpenToolCallState = RequestedState | AwaitingApprovalState;

export type ToolCall = Readonly<{
  id: ToolCallId;                    // サーバーが採番する
  messageId: ConversationMessageId;
  ordinal: number;                   // メッセージ内の順。0〜15
  tool: RecordedToolName;            // 記録した AI 操作の名前。現在の目録に縛らない
  input: ToolCallInput;
  requestedAt: Date;
  state: ToolCallState;
}>;

export type OpenToolCall = ToolCall & Readonly<{ state: OpenToolCallState }>;
```

状態遷移:

```
（記録・入力が入力スキーマに適合）──→ requested
（記録・入力が入力スキーマに適合しない）──→ failed（kind: "validation"）
requested ──(実行・名前が目録に無い)──→ failed（kind: "validation"）
requested ──(実行・入力が現在の入力スキーマに合わない)──→ failed（kind: "validation"）
requested ──(実行・承認不要)──→ completed | failed
requested ──(実行・承認が要る)──→ awaitingApproval（対象の版を記録）
requested ──(実行・承認が要る・入力が指す項目が見つからないか、その ID が規則に反する)──→ failed（RPC 入口が記録する）
awaitingApproval ──approve（名前が目録に無い）──→ failed（kind: "validation"）
awaitingApproval ──approve（入力が現在の入力スキーマに合わない）──→ failed（kind: "validation"）
awaitingApproval ──approve（待つあいだに対象の版が進んだ）──→ failed（kind: "conflict"）
awaitingApproval ──approve──→ completed | failed
awaitingApproval ──reject──→ rejected（理由は任意）
requested | awaitingApproval ──(利用者が次のメッセージを送る)──→ cancelled
```

- 終端は `completed | failed | rejected | cancelled` の4つである。**終端の4つはどれもツールの結果としてモデルへ返す**（ブラウザがプロバイダの形に組み立てる）
- `completed` は AI 操作の出力を、`failed` は AI 操作の業務エラー・入力スキーマへの不適合・目録に無い名前・承認待ちのあいだの書き換えのどれかを、`rejected` は任意の理由を持つ。`cancelled` は何も持たない
- **承認待ちのあいだに対象が書き換わったら、承認されても実行せず、競合としてモデルへ返す。** 書き換わったかは対象の版（`version`）で照合する。**版は対象へのどんな変更でも進み、トピックでは配下へのドキュメントの作成も含む（domains/knowledge.md の `Topic` の `version`）。これも競合に数える** — bot は対象を読み直して提案し直す。対象のある AI 操作は、承認待ちに入るときに対象のその時点の `version` を `observedTargetVersion` に記録する。承認で実行する直前に対象を読み直し、`ToolCallProgress.checkObservedTarget` が `changed` なら、実行せずに `failed`（`ToolCallError.targetChanged()`）を記録する。同じ発言の複数の承認待ちが同じ対象を指し、先に承認した方が対象を書き換えたときも競合になる（あとの提案は書き換える前の内容に基づくため）。承認を経ない実行（承認不要・常に許可）は待ちが無いので照合しない。どの操作が対象を持ち、入力のどの値が対象を指すかは、入力スキーマの原本とともに application 層が持つ（[usecases/ai-operations.md](../usecases/ai-operations.md)）
- **入力が指す項目（対象・作成先・出典）が見つからない書き込みは、承認を求めずに失敗させる。** 許可しても必ず失敗するからである。承認待ちに入るときの読みが AI 操作の本体と同じ不在のエラーを投げ、AI 操作の業務エラーとして記録される（[usecases/ai-operations.md](../usecases/ai-operations.md)「承認待ちで照合する対象の読み方」）
- **入力スキーマへの適合は、記録する時点の transport 境界で確かめる**（domains/index.md「AI 操作の本体と入口」）。境界は各ツール呼び出しを「適合した」か「適合しない（違反の要約）」に分けて渡し、適合しないものは記録の時点で `failed` になる（`ToolCall.recordInvalidInput`）。発言全体は拒否しない
- **記録した入力は、実行する時点で現在の入力スキーマで型に戻す**（domains/index.md「AI 操作の本体と入口」）。承認待ちに入るとき（照合する対象を入力から読む）もこの時点に含む。記録のあとで同じ名前の入力スキーマが変わって合わなくなったときは、AI 操作を呼ばずに `failed`（`ToolCallError.invalidInput(violation)`）を記録する。名前が目録から外れたとき（「RecordedToolName / RecordedProvider」）と同じく、投げずに記録する
- 巻き戻しで消える範囲のツール呼び出しは、遷移せずにメッセージごと消える

#### 振る舞い

コード規約は `docs/backend_implementation_example.md` に従う: 純関数ファクトリ、`now: Date` と `id` は引数で受ける、状態遷移は次状態を返す。VO の構築はファクトリ内で行い、application 層は生の値を渡す。

```ts
/** transport 境界が入力スキーマで分けたツール呼び出し */
export type ToolCallDraft = Readonly<{ id: string; tool: string; input: string }> & (
  | Readonly<{ conformance: "conforms" }>
  | Readonly<{ conformance: "violates"; violation: string }> // 入力スキーマの違反の要約
);

export const Conversation = {
  /** 会話と最初の利用者メッセージを作る */
  start: (
    params: {
      id: string;
      userId: string;
      firstMessageId: string;
      text: string;
      attachedMemoId: string | null;
    },
    now: Date,
  ): { conversation: Conversation; firstMessage: FirstUserMessage };

  /**
   * 利用者メッセージを足す。直前のメッセージが assistant でなければ
   * BusinessRuleError(UnexpectedUserMessage)。
   * 直前の assistant メッセージの終端していないツール呼び出しはすべて cancelled にする。
   */
  appendUserMessage: (
    conversation: Conversation,
    tail: ConversationTail,
    params: { messageId: string; text: string },
    now: Date,
  ): {
    conversation: Conversation;
    message: FollowingUserMessage;
    cancelled: readonly Readonly<{ id: ToolCallId; state: Extract<ToolCallState, { status: "cancelled" }> }>[];
  };

  /**
   * bot の発言を足す。直前が assistant で終端していないツール呼び出しが残っていれば
   * BusinessRuleError(PendingToolCalls)、ツール呼び出しを持たなければ
   * BusinessRuleError(UnexpectedAssistantMessage)。ツール呼び出しは draft ごとに
   * ToolCall.request（適合）か ToolCall.recordInvalidInput（不適合）で作る。
   */
  appendAssistantMessage: (
    conversation: Conversation,
    tail: ConversationTail,
    params: {
      messageId: string;
      provider: string;
      model: string;
      text: string;
      body:
        | { completion: "complete"; toolCalls: readonly ToolCallDraft[] }
        | { completion: "stopped" };
    },
    now: Date,
  ): { conversation: Conversation; message: AssistantMessage };

  /** 再生成: 指定した assistant メッセージ以降を消す。返事の途中の発言も指せる（返事の先頭を指すのはブラウザの責務） */
  rewind: (
    conversation: Conversation,
    target: ConversationMessageSummary & { role: "assistant" },
    digest: ConversationDigestSummary | null,
    now: Date,
  ): { conversation: Conversation; removeFromSeq: MessageSeq; discardDigest: boolean };

  /** 利用者メッセージの編集: 指定した利用者メッセージ以降を消し、新しい本文の利用者メッセージを同じ seq に足す */
  editUserMessage: (
    conversation: Conversation,
    target: ConversationMessageSummary & { role: "user" },
    digest: ConversationDigestSummary | null,
    params: { messageId: string; text: string },
    now: Date,
  ): { conversation: Conversation; removeFromSeq: MessageSeq; message: UserMessage; discardDigest: boolean };

  /** 圧縮: seq 1 から coversThroughSeq までを要約した文を、会話の要約として記録する */
  compact: (
    conversation: Conversation,
    tail: ConversationTail,
    current: ConversationDigestSummary | null,
    params: { coversThroughSeq: number; text: string; provider: string; model: string },
    now: Date,
  ): { conversation: Conversation; digest: ConversationDigest };

  /** ツール呼び出しの遷移に伴うルートの更新（version と updatedAt を進める） */
  recordToolCallProgress: (conversation: Conversation, now: Date): Conversation;

  /** 「常に許可」。足す名前の範囲は「RecordedToolName / RecordedProvider」。足さないとき・すでに含まれる名前のときは conversation をそのまま返す（version は進まない） */
  allowAlways: (conversation: Conversation, tool: RecordedToolName, now: Date): Conversation;

  /** 利用者の改名。いつでも上書きする */
  rename: (conversation: Conversation, title: string, now: Date): Conversation;

  /** 自動生成タイトルの適用。title が null のときだけ入れ、それ以外は null（何も書かない） */
  applyGeneratedTitle: (conversation: Conversation, title: string, now: Date): Conversation | null;
};

export const ToolCall = {
  /** 入力スキーマに適合した呼び出しを requested で作る */
  request: (
    params: { id: string; messageId: ConversationMessageId; ordinal: number; tool: string; input: string },
    now: Date,
  ): ToolCall & Readonly<{ state: RequestedState }>;

  /**
   * 入力スキーマに適合しない呼び出しを、記録の時点で failed として作る。
   * error は ToolCallError.invalidInput(violation)。settledAt は now
   */
  recordInvalidInput: (
    params: { id: string; messageId: ConversationMessageId; ordinal: number; tool: string; input: string; violation: string },
    now: Date,
  ): ToolCall & Readonly<{ state: Extract<ToolCallState, { status: "failed" }> }>;
};

export const ToolCallTransition = {
  awaitApproval: (current: RequestedState, observedTargetVersion: number | null): AwaitingApprovalState;
  complete: (current: OpenToolCallState, output: ToolCallOutput, now: Date): Extract<ToolCallState, { status: "completed" }>;
  fail: (current: OpenToolCallState, error: ToolCallError, now: Date): Extract<ToolCallState, { status: "failed" }>;
  reject: (current: AwaitingApprovalState, reason: string | null, now: Date): Extract<ToolCallState, { status: "rejected" }>;
  cancel: (current: OpenToolCallState, now: Date): Extract<ToolCallState, { status: "cancelled" }>;
};
```

- `ConversationTail` は不変条件の判定に要る「直前のメッセージ」の形である。最後のメッセージが assistant のときだけ、そのツール呼び出しの件数と、終端していないツール呼び出しを持つ

  ```ts
  export type ConversationTail =
    | Readonly<{ lastRole: "user" }>
    | Readonly<{ lastRole: "assistant"; toolCallCount: number; openToolCalls: readonly OpenToolCallSummary[] }>;
  ```

  組み立ては `ConversationRepository.findLastMessageSummary` と、最後が assistant のときの `countToolCalls` と `listOpenToolCallSummaries` の読みから行う（同じトランザクションの中で読む）
- 終端したツール呼び出しへの遷移は型で書けない（`ToolCallTransition` は `OpenToolCallState` か、その一方しか受けない）。終端済み・承認待ちへの要求をどう扱うかは `ToolCallProgress`（後述）が決める
- `rewind` / `editUserMessage` は削除する範囲の先頭 `removeFromSeq` を返し、`messageCount` を `removeFromSeq − 1`（編集では新しいメッセージを足した `removeFromSeq`）にする。**消した範囲のツール呼び出しが fog に書いた内容は残る**（リビジョンとして残り、人間の UI で戻せる）
- **巻き戻し・編集で要約の範囲のメッセージが消えるとき、要約も消える。** `digest` があり `removeFromSeq ≤ digest.coversThroughSeq` なら `discardDigest` が真になり、呼び出し側は同じトランザクションで要約を消す
- **最初の利用者メッセージを編集しても添付は引き継ぐ**（`target` が `position: "first"` なら、新しいメッセージも `FirstUserMessage` で、`target.attachment` を写す）。添付は会話の起点（「この投稿について相談」）であり、本文の書き直しで起点は変わらない
- `start` の `attachedMemoId` は active なメモであることを呼び出し側（ユースケース）が同じトランザクションで確かめてから渡す（不在・ゴミ箱は `NotFoundError`）
- `appendAssistantMessage` の `toolCalls[].id` はサーバーが `IdGenerator` で採番した値である。クライアントが ID を作らない。`tool` は記録する時点の目録の名前でなければならない（`AiOperation.create` で検証して `RecordedToolName.of` で記録する。目録に無い名前は transport 境界で拒否されるので、正常系では届かない）
- `compact` の条件:
  - `1 ≤ coversThroughSeq ≤ messageCount`。既存の要約があれば、その `coversThroughSeq` より大きい。違反は `BusinessRuleError(DigestRangeOutOfBounds)`
  - **終端していないツール呼び出しを持つ発言を範囲に含めない。** `coversThroughSeq = messageCount` で、`tail` が終端していないツール呼び出しを持つ assistant なら `BusinessRuleError(DigestCoversOpenToolCalls)`（含めると、要約のあとに結果が返ったとき、結果に対応する呼び出しが文脈から消える）。終端していないツール呼び出しは最後のメッセージにしか無い（不変条件 5）ので、この判定で足りる
- **すべての遷移は `version` を +1 し、`updatedAt` を `now` にする**（`applyGeneratedTitle` が null を返す場合と、`allowAlways` が会話をそのまま返す場合を除く）。1つのスコープで遷移を続けて適用すると、遷移の数だけ進む（例: 「常に許可」を足して承認すると、`allowAlways` と承認の記録で +2）。会話の子（メッセージ・ツール呼び出し・出力・要約）への書き込みは必ずルートの `save` を伴い、別タブとの競合はルートの OCC が `ConflictError("OPTIMISTIC_LOCK_FAILURE")` として検出する

#### 不変条件

1. メッセージの `seq` は 1 から `messageCount` までの連番で、欠番も重複も無い。メッセージ数に上限は無い
2. seq 1 のメッセージは `FirstUserMessage` である。会話は常に1件以上のメッセージを持つ
3. 利用者メッセージの直前は assistant メッセージである（seq 1 を除く）
4. assistant メッセージの直前は、利用者メッセージか、ツール呼び出しを1件以上持ちそのすべてが終端した assistant メッセージである。終端していないツール呼び出しが残る発言の後ろは `BusinessRuleError(PendingToolCalls)`、ツール呼び出しを持たない発言（`stopped` と、ツール呼び出しの無い `complete`）の後ろは `BusinessRuleError(UnexpectedAssistantMessage)` で拒む
5. **終端していないツール呼び出しを持てるのは最後のメッセージだけである**（3 と 4 と `appendUserMessage` の取り消しから従う）
6. 添付は最初の利用者メッセージにだけ付く（型で保証。`FollowingUserMessage` は `attachment` を持たない）
7. 1つの assistant メッセージのツール呼び出しは 16 件以下で、`ordinal` は 0 から連番である。超えると `BusinessRuleError(TooManyToolCalls)`
8. `alwaysAllowedTools` は種別が書き込み・削除の AI 操作だけを持つ（型で保証）
9. 自動生成タイトルは利用者の改名を上書きしない（`applyGeneratedTitle` は `title` が null のときだけ入れる）
10. ツール呼び出しの状態遷移は上図の矢印だけで、終端からは動かない
11. 要約は高々1つで、`coversThroughSeq` は `messageCount` 以下であり、範囲は終端していないツール呼び出しを含まない

#### ライフサイクル

- 生成: 利用者が新しい会話を始めたとき（`start`）。「この投稿について相談」では最初のメッセージに添付が付く
- 進行: メッセージの追記・巻き戻し・編集、ツール呼び出しの遷移、圧縮、改名
- 削除: 利用者の削除、または会話の件数上限による自動削除（後述 `ConversationQuota`）。**どちらもゴミ箱を通らず、メッセージ・ツール呼び出し・出力・要約ごと即時に消える**。削除に状態は無い（行が消える）。会話の中で bot が fog に書いた内容は、会話の削除では消えない

### BotSettings（集約ルート・単一）

利用者ごとに1つの bot の設定。ブラウザ・プロバイダを問わず1つで、サーバーに保存する。

```ts
export type SystemPrompt =
  | Readonly<{ kind: "default" }>
  | Readonly<{ kind: "custom"; text: SystemPromptText; basedOnGuidanceRevision: GuidanceRevision }>;

export type BotSettings = Readonly<{
  approvalMode: ApprovalMode;   // 既定 askEveryWrite
  systemPrompt: SystemPrompt;   // 既定 { kind: "default" }
  version: number;              // OCC
  createdAt: Date;
  updatedAt: Date;
}>;

export const BotSettings = {
  /** 行が無いときに読む既定値 */
  initial: (now: Date): BotSettings;
  changeApprovalMode: (settings: BotSettings, mode: string, now: Date): BotSettings;
  /** 設定した文を保存する。その時点の AI ガイダンスの改訂番号を記録する */
  customizeSystemPrompt: (
    settings: BotSettings,
    text: string,
    currentGuidanceRevision: GuidanceRevision,
    now: Date,
  ): BotSettings;
  /** 既定に戻す */
  resetSystemPrompt: (settings: BotSettings, now: Date): BotSettings;
  /** 設定した文の元になった既定より新しい既定があるか。default なら false */
  isDefaultUpdated: (settings: BotSettings, currentGuidanceRevision: GuidanceRevision): boolean;
};
```

- **行は最初の変更のときに作る。** 行が無いあいだは `BotSettings.initial` の値で読む
- 変更系は `version + 1` と `updatedAt` を設定して次状態を返す。**現在と同じ値への変更（同じ承認モードへの変更、既定のときの `resetSystemPrompt`）も同じく次状態を返す**（値の比較で分岐しない）
- `isDefaultUpdated` が真のとき、画面は既定が更新されたことを知らせ、既定の新旧の差分を見せる。差分の材料は AI ガイダンスの原本（domains/index.md「AI 操作の本体と入口」）であり、本ドメインにも DB にも持たない
- **bot（AI 操作）から設定を変える操作は無い**

#### 不変条件

- `systemPrompt.kind` が `custom` のときだけ本文と改訂番号を持つ（型で保証）
- `basedOnGuidanceRevision` を書き換えるのは `customizeSystemPrompt` だけで、同じ本文の保存でもその時点の改訂番号になる

## 値オブジェクト

すべて `unique symbol` によるブランド型＋`create` ファクトリで実装し、不正値は `BusinessRuleError<BotErrorCode>` を throw する。等価性は特記なき限り値の完全一致。他ドメインの型は ID・Actor・有効な bot 接続・AI 操作の目録の参照だけである（`UserId` / `ClientName` / `AiClientActor` / `ActiveBotConnection` / `AiOperationCatalog` / `AiOperationName` / `AiOperationNameOf` / `AiOperation` は identity、`MemoId` は memo）。

### ConversationId / ConversationMessageId / ToolCallId

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空。形式（UUIDv7 等）は `IdGenerator` の責務
- 等価性: 文字列一致

### MessageSeq

- フィールド: `number`（ブランド型）
- バリデーション: 1 以上の整数

### ConversationTitle

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空。改行を含まない。**100 文字以内**（行の予算の根拠は [database/index.md](../database/index.md)「会話の行サイズの予算」）
- 違反: `EmptyConversationTitle` / `ConversationTitleMultiline` / `ConversationTitleTooLong`

### UserMessageText

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空（本文は trim せずに保存する）。改行を含んでよい。**20,000 文字以内**（同上）
- 違反: `EmptyUserMessage` / `UserMessageTooLong`

### AssistantMessageText

- フィールド: `string`（ブランド型）
- バリデーション: 空文字可（ツール呼び出しだけの発言がある）。**100,000 文字以内**（同上）
- 違反: `AssistantMessageTooLong`

### DigestText

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空（本文は trim せずに保存する）。**100,000 文字以内**（`AssistantMessageText` と同じ上限。同上）
- 違反: `EmptyDigest` / `DigestTooLong`

### Provider

- フィールド: `"anthropic" | "openai" | "google"`（文字列リテラルユニオン）
- バリデーション: 上記のいずれか。違反は `UnsupportedProvider`
- 表示名: `Provider.displayName` が `Anthropic` / `OpenAI` / `Google` を返す
- プロバイダの追加はこのユニオンと表示名に追記し、`LlmProviderClient` の実装を1つ足す。**値の範囲を置くのはこのユニオンだけである** — 検証するのは書く時点（発言と要約の記録）と、ブラウザがキーを登録・モデルを呼ぶ時点であり、記録済みの値は `RecordedProvider` で読む

### RecordedToolName / RecordedProvider

```ts
export const RecordedToolName = {
  /** 書く時点。目録の名前だけを受ける */
  of: (name: AiOperationName): RecordedToolName;
  /** 目録の名前ならその型で返し、無ければ null（投げない） */
  resolve: (name: RecordedToolName): AiOperationName | null;
};

export const RecordedProvider = {
  /** 書く時点。Provider だけを受ける */
  of: (provider: Provider): RecordedProvider;
  /** 現在の Provider なら Provider.displayName、そうでなければ記録した文字列 */
  displayName: (provider: RecordedProvider): string;
};
```

- フィールド: `string`（ブランド型）。再水和のバリデーションは trim 後に非空だけである
- **記録済みの名前とプロバイダは、現在の目録・`Provider` に縛らない。** 書く時点では目録（`AiOperation.create`）と `Provider` で検証し、読むときは検証し直さない（`RecordedProvider` は表示と Actor 名のためのスナップショットで、接続の `clientName` と同じ扱いである）。目録から操作を外しても、プロバイダを外しても、過去の会話は読める
- **記録した名前を目録に戻すのはドメインの関数だけである。** ユースケースは `RecordedToolName.resolve` を呼ばず、次の関数の結果に従う
  - 実行と承認（`ToolCallProgress.decide` / `decideApproval`）は、目録に戻せなければ `unknownOperation` を返す。ユースケースは AI 操作を呼ばずに `failed`（`ToolCallError.unknownOperation()`）を記録する
  - 承認待ちの入力が指す項目の射影（`ToolCallProgress.awaitingOperation`）は、承認待ちでないか目録に戻せなければ `null` を返す。ユースケースは項目を読まずに空にする
  - 「常に許可」（`Conversation.allowAlways`）は、目録に戻せて種別が書き込み・削除に絞れた名前（`AiOperation.narrow(name, ["write", "delete"])`）だけを足し、そうでなければ会話をそのまま返す
- `Conversation.alwaysAllowedTools` は名前を `ApprovableAiOperationName` で持ち、再水和で目録に無い名前と、種別が書き込み・削除でなくなった名前を落とす（記録の中身ではなく、以後の判定に使う集合だからである）

### ModelName

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空、64 文字以下、改行・制御文字（U+2028 / U+2029 を含む）を含まない。違反は `InvalidModelName`
- **ブラウザの自己申告を形の検証だけで受け入れる。** 実在するモデルかは確かめない（requirements 5.2）
- 64 文字は `ClientName`（100 文字）に bot の Actor 名が収まるための上限である（後述 `BotActor`）

### ApprovableAiOperationName

```ts
/** 承認の対象になりうる AI 操作の名前。identity の目録から種別で導く */
export type ApprovableAiOperationName = AiOperationNameOf<"write" | "delete">;
```

- 名前と種別は identity の目録（domains/identity.md「AiOperationCatalog」）が定める。本ドメインは名前の集合を独自に定義しない
- ツールの説明文と入力スキーマは MCP / REST と bot が共有する1つの原本であり、ドメインの外（application 層）に置く。システムプロンプトを置き換えてもツールの説明は変わらない

### ToolCallInput

- フィールド: `string`（ブランド型。AI 操作の入力を直列化した JSON）
- バリデーション: JSON として解釈できること。**UTF-8 で 1,800,000 バイト以内**（同上）。違反は `InvalidToolCallInput` / `ToolCallInputTooLarge`。**1件の発言が持つ入力の合計は 4,000,000 バイト以内**（`Conversation.appendAssistantMessage` が見る。違反は同じ `ToolCallInputTooLarge`） — 出力がすべて上限（500,000 バイト × 16 件）に達しても、発言1件が Durable Object の RPC の上限（直列化して 32 MiB。Latin-1 に収まらない文字列は1文字 2 バイトになる）に収まり、記録した発言は必ず読める。上限を超える入力を持つ発言は記録できない（発言の記録ごと失敗する）
- 入力スキーマへの適合は本 VO の規則ではない。記録する時点の transport 境界と実行する時点の再水和が確かめ、合わない呼び出しは `failed` で記録される（「ツール呼び出し」）
- 等価性: 文字列一致

### ToolCallOutput

```ts
export type ToolCallOutput = Readonly<{ content: string; truncated: boolean }>;

export const ToolCallOutput = {
  MAX_BYTES: 500_000,
  /** AI 操作の出力を直列化した文字列から作る。上限を超えたら切り詰めて truncated を真にする */
  fromSerialized: (serialized: string): ToolCallOutput;
};
```

- `content` は UTF-8 で **500,000 バイト以下**。超える出力は切り詰め（domains/index.md「文字数の単位」）、`truncated: true` を持つ
- ブラウザがモデルへ返すのも記録した（切り詰め後の）出力である。`truncated` が真なら、切り詰めたことを添えて返す（domains/index.md「AI 操作の本体と入口」の bot の入口の例外）。最新の発言だけでモデルの文脈の上限を超えるときは、モデルへ送る分をさらに切り詰める（「圧縮」）

### ToolCallError

```ts
/** AI 操作の失敗の種類 */
export type ToolCallFailureKind =
  | "business"    // 業務規則に反した
  | "notFound"    // 対象が無い（ゴミ箱内を含む）
  | "conflict"    // 対象の状態と食い違った
  | "validation"; // 入力が不正だった

export type ToolCallError = Readonly<{
  kind: ToolCallFailureKind;
  code: string;
  message: string;
}>;

export const ToolCallError = {
  /** 分類済みの失敗から作る */
  of: (params: Readonly<{ kind: ToolCallFailureKind; code: string | null; message: string }>): ToolCallError;
  /** 入力スキーマへの不適合（記録の時点、または実行の時点の再水和）。kind "validation"、code "TOOL_INPUT_SCHEMA_VIOLATION"、message は違反の要約 */
  invalidInput: (violation: string): ToolCallError;
  /** 名前が目録に無い。kind "validation"、code "UNKNOWN_AI_OPERATION" */
  unknownOperation: (): ToolCallError;
  /** 承認待ちのあいだに対象が書き換わった。kind "conflict"、code "TARGET_CHANGED_WHILE_AWAITING" */
  targetChanged: (): ToolCallError;
};
```

- `invalidInput` / `unknownOperation` / `targetChanged` のコードは、サーバーが投げずに `failed` として直接記録するものである。投げるエラーのコードではないので `BotErrorCode` に入れない
- AI 操作が投げたエラーのうち、どれを失敗として記録するかの分類は application 層が持つ（[usecases/bot.md](../usecases/bot.md)「ツール実行の業務エラーの記録（Durable Object の RPC 入口）」）。本 VO は記録する値と、その作り方だけを定める
- `code` は 64 文字以内（`null` は空文字として記録する）、`message` は **1,000 文字以内**（どちらも、超えるときは切り詰めて記録する。同上）

### RejectionReason

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に空なら理由なし（`null`）として扱う。500 文字以下。違反は `RejectionReasonTooLong`

### ApprovalMode

- フィールド: `"askEveryWrite" | "askDeletesOnly" | "neverAsk"`
- 既定: `askEveryWrite`
- 違反: `UnsupportedApprovalMode`

### SystemPromptText

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空（本文は trim せずに保存する）、**20,000 文字以下**。違反は `EmptySystemPrompt` / `SystemPromptTooLong`

### ConversationListCursor

- フィールド: 不透明な値（`updatedAt` と `id` の組を符号化したもの。符号化はアダプターの責務）
- 会話一覧のページングの位置を表す。中身をドメインもユースケースも解釈しない

### GuidanceRevision

- フィールド: `number`（ブランド型）
- バリデーション: 1 以上の整数。AI ガイダンスの改訂番号である（進め方は domains/index.md「AI 操作の本体と入口」）

## ドメインサービス

### requiresApproval

- 責務: ツール呼び出しを実行する前に利用者の承認が要るかを決める
- 依存するポート: なし（純関数）

```ts
export function requiresApproval(
  tool: AiOperationName,
  approvalMode: ApprovalMode,
  alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName>,
): boolean;
```

| 条件（上から順に評価。種別は `AiOperation.kindOf`） | 承認 |
|---|---|
| 種別が読み取り | 要らない |
| `alwaysAllowedTools` に含まれる | 要らない |
| `neverAsk` | 要らない |
| `askDeletesOnly` | 種別が削除のものだけ要る |
| `askEveryWrite` | 種別が書き込み・削除のものが要る |

- **判定はサーバーがツールを実行するときに、その時点の承認モードで行う。** 記録したときの承認モードは使わない

### ToolCallProgress

- 責務: ツール呼び出しへの要求（実行・承認・拒否）を、現在の状態から「記録済みを返す」「遷移する」「受けない」のどれにするかを決める
- 依存するポート: なし（純関数）

```ts
export type ExecutionDecision =
  | Readonly<{ action: "replay" }>                                  // awaitingApproval・終端。何も書かずに記録済みの状態を返す
  | Readonly<{ action: "unknownOperation"; current: RequestedState }> // 名前が目録に無い。failed を記録する
  | Readonly<{ action: "awaitApproval"; current: RequestedState; operation: AiOperationName }>
  | Readonly<{ action: "execute"; current: RequestedState; operation: AiOperationName }>;

export type ApprovalDecision =
  | Readonly<{ action: "replay" }>                                          // 終端。何も書かずに記録済みの状態を返す
  | Readonly<{ action: "notAwaitingApproval" }>                             // requested
  | Readonly<{ action: "unknownOperation"; current: AwaitingApprovalState }> // 名前が目録に無い。failed を記録する
  | Readonly<{ action: "approve"; current: AwaitingApprovalState; operation: AiOperationName }>;

export type RejectionDecision =
  | Readonly<{ action: "replay" }>                                  // 終端。何も書かずに記録済みの状態を返す
  | Readonly<{ action: "notAwaitingApproval" }>                     // requested
  | Readonly<{ action: "reject"; current: AwaitingApprovalState }>;

export const ToolCallProgress = {
  /**
   * 実行の要求。requested なら RecordedToolName.resolve で名前を目録に絞り、
   * 絞れた名前を requiresApproval に渡して決める
   */
  decide: (
    toolCall: ToolCall,
    approval: Readonly<{ mode: ApprovalMode; alwaysAllowedTools: ReadonlySet<ApprovableAiOperationName> }>,
  ): ExecutionDecision;
  /** 承認の要求。awaitingApproval なら RecordedToolName.resolve で名前を目録に絞る */
  decideApproval: (toolCall: ToolCall): ApprovalDecision;
  /** 承認待ちのツール呼び出しの操作。承認待ちでないか、RecordedToolName.resolve で目録に戻せなければ null */
  awaitingOperation: (toolCall: ToolCall): AiOperationName | null;
  /** 拒否の要求。AI 操作を呼ばないので名前を目録に戻さない */
  decideRejection: (toolCall: ToolCall): RejectionDecision;
  /**
   * 承認で実行する直前の照合。currentVersion は対象の現在の version（対象の無い操作は null）。
   * observedTargetVersion と違えば changed
   */
  checkObservedTarget: (current: AwaitingApprovalState, currentVersion: number | null): "unchanged" | "changed";
};
```

- **終端済みへの実行・承認・拒否の要求は、どれも記録済みの状態を返して何も書かない**（ツール呼び出しの ID で冪等）
- 承認待ちのツール呼び出しへの実行の要求も `replay` である（承認カードを出し直すだけで、承認モードの判定をやり直さない）
- 承認の時点で入力が指す項目が見つからない（ゴミ箱・ハードデリート）ときは、対象の読みが AI 操作と同じ不在のエラーを投げるので、`checkObservedTarget` には至らず、AI 操作の業務エラーとして失敗する
- まだ承認待ちになっていない（`requested`）ツール呼び出しへの承認・拒否は `notAwaitingApproval` で、ユースケースは `ConflictError("TOOL_CALL_NOT_AWAITING_APPROVAL")` にする
- **「常に許可」は承認の選択であり、承認した AI 操作の成否に依らず会話に残る**（AI 操作が業務エラーで失敗したときも、失敗の記録と同じスコープで `allowAlways` を適用する）

### ConversationQuota

- 責務: 1利用者あたりの会話の件数上限を保つ
- 依存するポート: なし（件数と候補は呼び出し側が `ConversationRepository` から渡す）

```ts
export const ConversationQuota = {
  MAX_CONVERSATIONS: 200,
  /** 新しい会話を1つ足す前に、最終更新が古い順に消す件数 */
  evictionCountBeforeStart: (existingCount: number): number; // max(0, existingCount + 1 − 200)
};
```

- 新しい会話を始めると 200 件を超える場合、**最終更新（`updatedAt`）が最も古い会話**から、超える分だけを**同じトランザクションで**削除する

### BotActor

- 責務: bot のツール実行の操作主体（`AiClientActor`）を組み立てる
- 依存するポート: なし（純関数）

```ts
export const BotActor = {
  /** clientName = `fog bot · {プロバイダ表示名} · {モデル名}` */
  forToolCall: (
    connection: ActiveBotConnection,                         // identity。有効な bot 接続
    issuedBy: Pick<AssistantMessage, "provider" | "model">,  // ツール呼び出しを含む発言
  ): AiClientActor;
};
```

- `clientName` はツール呼び出しを含む発言のプロバイダ・モデルから組み立てる**スナップショット**である。接続の `clientName`（固定の `fog bot`）をそのまま使わない。リビジョンの「誰が」に bot と使ったプロバイダ・モデルが残る
- 表示名は `RecordedProvider.displayName` である（記録したプロバイダが現在の `Provider` に無ければ、記録した文字列のまま）
- 長さ: `fog bot · `（10 文字）+ 表示名（最長 9 文字）+ ` · `（3 文字）+ `ModelName`（最長 64 文字）= 86 文字で、`ClientName` の 100 文字に収まる。**限界: 9 文字は `Provider` の値と表示名から数えた値であり、型から導けない。** 記録したプロバイダは書く時点の `Provider` の値なので、`Provider` に長い値・表示名を足すときはこの計算を合わせて直す
- **bot のツール実行に `UserActor` を渡さない**（domains/index.md「権限の非対称性」）

## bot 接続を要する操作

**bot 接続を要するのは、bot（モデル）の出力を会話に記録する操作と、その後にモデル呼び出しが続く操作である。** 会話の閲覧・改名・削除と bot の設定の操作は要らない。どのユースケースが当たるかの列挙は [usecases/bot.md](../usecases/bot.md) の一覧表にだけ置く。

- 有効な bot 接続が無いとき、bot 接続を要する操作は何も書かずに認可エラーになる。確認はリクエストごとに、書き込みと同じトランザクションの中で行う（domains/identity.md「AiClientConnectionRepository」）
- 失効しているあいだも承認待ちのツール呼び出しは残り、bot を有効にし直す（新しい bot 接続ができる）と続けられる
- **bot 接続の最終利用日時（`AiClientConnection.recordUsage`）を進めるのは、ツール呼び出しを `completed`、または AI 操作の業務エラーによる `failed` として記録したときである**（`recordToolCallFailure` での記録。対象の読みの失敗を含む）。`awaitingApproval`・`rejected`・`cancelled` の記録と、目録に無い名前・入力スキーマ不適合・承認待ちのあいだの更新（`targetChanged`）による `failed` の記録では進めない

## エラーコード

`BotErrorCode`（`BusinessRuleError<BotErrorCode>` で throw）:

```ts
export const BotErrorCode = {
  InvalidConversationId: "INVALID_CONVERSATION_ID",
  InvalidMessageId: "INVALID_MESSAGE_ID",
  InvalidToolCallId: "INVALID_TOOL_CALL_ID",
  InvalidMessageSeq: "INVALID_MESSAGE_SEQ",
  EmptyConversationTitle: "EMPTY_CONVERSATION_TITLE",
  ConversationTitleMultiline: "CONVERSATION_TITLE_MULTILINE",
  ConversationTitleTooLong: "CONVERSATION_TITLE_TOO_LONG",
  EmptyUserMessage: "EMPTY_USER_MESSAGE",
  UserMessageTooLong: "USER_MESSAGE_TOO_LONG",
  AssistantMessageTooLong: "ASSISTANT_MESSAGE_TOO_LONG",
  EmptyDigest: "EMPTY_DIGEST",
  DigestTooLong: "DIGEST_TOO_LONG",
  DigestRangeOutOfBounds: "DIGEST_RANGE_OUT_OF_BOUNDS",
  DigestCoversOpenToolCalls: "DIGEST_COVERS_OPEN_TOOL_CALLS",
  UnsupportedProvider: "UNSUPPORTED_PROVIDER",
  InvalidModelName: "INVALID_MODEL_NAME",
  InvalidToolCallInput: "INVALID_TOOL_CALL_INPUT",
  ToolCallInputTooLarge: "TOOL_CALL_INPUT_TOO_LARGE",
  TooManyToolCalls: "TOO_MANY_TOOL_CALLS",
  RejectionReasonTooLong: "REJECTION_REASON_TOO_LONG",
  UnsupportedApprovalMode: "UNSUPPORTED_APPROVAL_MODE",
  EmptySystemPrompt: "EMPTY_SYSTEM_PROMPT",
  SystemPromptTooLong: "SYSTEM_PROMPT_TOO_LONG",
  InvalidGuidanceRevision: "INVALID_GUIDANCE_REVISION",
  UnexpectedUserMessage: "UNEXPECTED_USER_MESSAGE",
  UnexpectedAssistantMessage: "UNEXPECTED_ASSISTANT_MESSAGE",
  PendingToolCalls: "PENDING_TOOL_CALLS",
  // 以下はユースケースが application 層のエラーで返す
  ConversationNotFound: "CONVERSATION_NOT_FOUND",               // NotFoundError
  MessageNotFound: "MESSAGE_NOT_FOUND",                         // NotFoundError
  ToolCallNotFound: "TOOL_CALL_NOT_FOUND",                      // NotFoundError
  AttachedMemoNotFound: "ATTACHED_MEMO_NOT_FOUND",              // NotFoundError。会話に添付するメモが無い（AI 操作のメモの不在とは別のコード）
  NotAUserMessage: "NOT_A_USER_MESSAGE",                        // ValidationError
  NotAnAssistantMessage: "NOT_AN_ASSISTANT_MESSAGE",            // ValidationError
  ToolCallNotAwaitingApproval: "TOOL_CALL_NOT_AWAITING_APPROVAL", // ConflictError
  BotNotEnabled: "BOT_NOT_ENABLED",                             // ForbiddenError
} as const;
```

- 値オブジェクトの構築違反と会話の不変条件の違反は `BusinessRuleError<BotErrorCode>` で throw する。不在・指したメッセージの種類の違い・承認待ちでないこと・有効な bot 接続が無いことは、ユースケースが application 層のエラーにこの集合のコードを付けて返す（[usecases/bot.md](../usecases/bot.md)）
- **ツールを実行するユースケース（`executeBotToolCall` / `approveBotToolCall`）のうち、AI 操作のディスパッチャの外（会話の側の手順）が投げるエラーのコードは、すべて `BotErrorCode` に属する。** 会話の側の手順に新しいエラーを足すときは、そのコードをこの集合に足す。AI 操作の失敗として記録するかの分類（[usecases/bot.md](../usecases/bot.md)「ツール実行の業務エラーの記録（Durable Object の RPC 入口）」）は、AI 操作の失敗と会話の側のエラーをこの集合1つで見分ける
- **逆向きに、AI 操作の本体（memo / knowledge / search）が投げるエラーのコードは `BotErrorCode` の値と重ならない。** AI 操作を足す・変えるときは、そのコードがこの集合の値と重ならないようにする。**限界: 重ならないことは型では防げない** — [testcases/bot/recordToolCallFailure.md](../testcases/bot/recordToolCallFailure.md) の、AI 操作の本体のエラーコードの全数と `BotErrorCode` の値が重ならないことを確かめる行が守る
- OCC 衝突は共通の `ConflictError("OPTIMISTIC_LOCK_FAILURE")` であり、この集合に入れない（分類が別に扱う）。目録に無い AI 操作の名前を記録しようとしたときは identity の `BusinessRuleError(IdentityErrorCode.UnknownAiOperation)` である（記録の transport 境界で `ValidationError` になるので、正常系では届かない）

## ポート

### サーバー側（ドメインポート）

いずれも `domain/bot/ports/` に置き、ドメイン型を受け渡す。外部データのデコード（検証・ブランド再構築）はアダプター境界の責務で、不整合な行は `SystemError(DataIntegrityError)` にマップする。OCC はテンプレートの `TransactionalRepository<TEntity, TId>` と同じ規約（`insert` / `save` / `delete` + `ExpectedVersion` トークン、「読まずに書く」を型エラーにする）に従う。**全メソッドは同期契約であり `Promise` を返さない**（domains/index.md「ポートの同期契約」）。どちらのリポジトリも UoW コンテキストに載る。

共通:

- **テナント分離**: `userId` は Durable Object の選択で消費済みなので、どのメソッドも引数に取らない。他ユーザーの ID を渡しても結果は「存在しない」になる（domains/index.md「テナント分離」）
- **可視性**: 書き込みは同じトランザクションの中で確定し、以後の読みに即座に反映される（read-your-writes）
- **並行性**: 会話への書き込みはすべて `Conversation` の `version` で直列化する。子（メッセージ・ツール呼び出し・出力・要約）を書くメソッドは OCC を持たず、**同じ UoW スコープでルートの `save` を必ず伴う**ことを呼び出し側の責務とする
- エラー: DB 例外 → `SystemError(DatabaseError)`。「見つからない」は `null` / 空で返し、`NotFoundError` への変換はユースケースの責務

#### ConversationRepository

- 目的: Conversation 集約（ルート・メッセージ・ツール呼び出し・出力・要約）の永続化と読み取り

```ts
/** 不変条件の判定と巻き戻しの対象確認に要る分のメッセージ（読み取り射影。規約は domains/index.md「読み取り射影（サマリ）」） */
export type ConversationMessageSummary =
  | Pick<FirstUserMessage, "id" | "seq" | "role" | "position" | "attachment">
  | Pick<FollowingUserMessage, "id" | "seq" | "role" | "position">
  | Pick<AssistantMessage, "id" | "seq" | "role">;

/** 終端していないツール呼び出しの、入力を持たない射影 */
export type OpenToolCallSummary = Pick<OpenToolCall, "id" | "state">;

/** 要約の範囲の判定に要る分だけの、本文を持たない射影 */
export type ConversationDigestSummary = Pick<ConversationDigest, "coversThroughSeq">;

export type ConversationListItem = Readonly<{
  conversation: Conversation;
  /** 最初の利用者メッセージの本文の先頭 headLength 文字（未命名の会話の代替表示用） */
  firstUserMessageHead: string;
  /** 最後のメッセージの役割と、本文の先頭 latestMessageHeadLength 文字（一覧の抜粋用）。ツール呼び出しだけの発言は空文字 */
  latestMessageHead: Readonly<{ role: ConversationMessage["role"]; text: string }>;
}>;

export interface ConversationRepository {
  // --- ルート ---
  insert(conversation: Conversation): void;
  save(conversation: Conversation, expectedVersion: ExpectedVersion<Conversation>): void;
  delete(id: ConversationId, expectedVersion: ExpectedVersion<Conversation>): void;
  findById(id: ConversationId): Versioned<Conversation> | null;
  findFirstUserMessageHead(id: ConversationId, headLength: number): string | null;
  count(): number;
  listByUpdatedAt(
    query: Readonly<{
      cursor: ConversationListCursor | null;
      limit: number;
      headLength: number;
      latestMessageHeadLength: number;
    }>,
  ): Readonly<{ items: readonly ConversationListItem[]; nextCursor: ConversationListCursor | null }>;
  listOldestByUpdatedAt(limit: number): readonly Versioned<Conversation>[];

  // --- メッセージ ---
  insertMessage(message: ConversationMessage): void;
  removeMessagesFrom(conversationId: ConversationId, fromSeq: MessageSeq): void;
  findLastMessageSummary(conversationId: ConversationId): ConversationMessageSummary | null;
  findMessageSummary(conversationId: ConversationId, messageId: ConversationMessageId): ConversationMessageSummary | null;
  countToolCalls(conversationId: ConversationId, messageId: ConversationMessageId): number;
  listMessagePage(
    conversationId: ConversationId,
    query: Readonly<{ beforeSeq: MessageSeq | null; limit: number }>,
  ): Readonly<{ items: readonly ConversationMessage[]; hasOlder: boolean }>;

  // --- ツール呼び出し ---
  findToolCall(
    conversationId: ConversationId,
    toolCallId: ToolCallId,
  ): Readonly<{ toolCall: ToolCall; issuedBy: Pick<AssistantMessage, "id" | "seq" | "provider" | "model"> }> | null;
  listOpenToolCallSummaries(conversationId: ConversationId): readonly OpenToolCallSummary[];
  saveToolCallState(toolCallId: ToolCallId, state: Exclude<ToolCallState, { status: "requested" }>): void;

  // --- 要約 ---
  findDigest(conversationId: ConversationId): ConversationDigest | null;
  findDigestSummary(conversationId: ConversationId): ConversationDigestSummary | null;
  saveDigest(conversationId: ConversationId, digest: ConversationDigest): void;
  removeDigest(conversationId: ConversationId): void;
}
```

| メソッド | 仕様 | 一意性・整合性の担保 | エラーケース |
|---|---|---|---|
| insert | 会話の初回永続化（`version` 0）。最初のメッセージは `insertMessage` で同じ UoW に書く | `id` は `IdGenerator` が採番する。主キー重複は起きない前提で、起きれば `SystemError(DatabaseError)` | 共通 |
| save | ルートの上書き。0 行更新は競合 | — | `version` 不一致 → `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| delete | 会話と、そのメッセージ・ツール呼び出し・出力・要約を同じ UoW で物理削除する。**削除だけで完結し、ほかの書き込みを伴わない**（容量が逼迫しても通る回復経路。[database/index.md](../database/index.md)「物理境界」） | 対象の存在は呼び出し前の `findById` / `listOldestByUpdatedAt` で確定済みの前提 | `version` 不一致 → `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| findById | 単体取得 | — | 不在は `null` |
| findFirstUserMessageHead | 最初の利用者メッセージ（`seq` 1）の本文の先頭 `headLength` 文字。`listByUpdatedAt` の `firstUserMessageHead` と同じ読み方で、本文の全体を読まない | — | 会話が無ければ `null` |
| count | 会話の件数 | — | 共通 |
| listByUpdatedAt | `updatedAt` 降順（同時刻は `id` 降順）のカーソルページング。絞り込みは無い。`nextCursor` が `null` なら終端 | — | デコード不能なカーソル・`limit` の範囲外は `ValidationError` |
| listOldestByUpdatedAt | `updatedAt` 昇順（同時刻は `id` 昇順）で `limit` 件。件数上限による削除の対象を OCC トークン付きで返す | — | 共通 |
| insertMessage | メッセージの追記。assistant メッセージはツール呼び出しを同じ呼び出しで書く（`requested` と、記録の時点で `failed` のもの） | `(conversationId, seq)` の一意性と `seq` の連番は、呼び出し側がルートの `messageCount` から `seq` を決め、同じ UoW でルートを `save` することで担保する。DB の一意制約は防衛線で、違反は `SystemError(DatabaseError)`。会話の存在も呼び出し側が同じ UoW で確かめる | 共通 |
| removeMessagesFrom | `seq` が `fromSeq` 以上のメッセージを、そのツール呼び出し・出力ごと消す。対象が無ければ何もしない。要約は消さない（消すかは `rewind` / `editUserMessage` の `discardDigest` が決め、呼び出し側が `removeDigest` を呼ぶ） | `fromSeq` の妥当性は呼び出し側（`Conversation.rewind` / `editUserMessage`）が決める | 共通 |
| findLastMessageSummary | `seq` が最大のメッセージの射影 | — | 会話が無ければ `null` |
| findMessageSummary | 指定したメッセージの射影。**その会話に属さない ID は `null`** | — | 不在は `null` |
| countToolCalls | 指定した発言のツール呼び出しの件数（状態を問わない）。入力も結果も読まない。その会話に属さない ID・利用者メッセージは 0 | — | 共通 |
| listMessagePage | 新しい側から読むページング。`beforeSeq` より小さい `seq` を新しい順に最大 `limit` 件取り、**`seq` 昇順で返す**（ツール呼び出しと結果を含む）。`beforeSeq: null` は最新から。**1ページは件数に加えて総バイト数でも有界にする** — 上限に達したらそこで切り、`hasOlder` を真にする（最低1件は返す）。総バイト数の上限は運用値である（1件がそれを超える発言は、その1件だけのページになる） | — | `limit` の範囲外は境界で `ValidationError` |
| findToolCall | 指定したツール呼び出しを、入力・結果と、それを含む発言のプロバイダ・モデルとともに返す。**その会話に属さない ID は `null`** | — | 不在は `null` |
| listOpenToolCallSummaries | 終端していない（`requested` / `awaitingApproval`）ツール呼び出しの射影。不変条件 5 により最後のメッセージのものだけが返る。入力も結果も読まない | — | 共通 |
| saveToolCallState | ツール呼び出しの状態を書く。`completed` なら出力も同じ呼び出しで書く | 遷移の正しさは `ToolCallTransition` の型と、呼び出し側が同じ UoW で `findToolCall` / `listOpenToolCallSummaries` から読んだ現在の状態で担保する。ポートは現在の状態を条件にしない | 共通 |
| findDigest | 会話の要約（本文を含む）。無ければ `null` | — | 共通 |
| findDigestSummary | 要約の範囲だけの射影。本文を読まない。無ければ `null` | — | 共通 |
| saveDigest | 会話の要約を書く。既にあれば置き換える（会話ごとに高々1つ） | 高々1つであることはポートが担保する（同じ会話への2度目の書き込みは置き換えになる）。会話の存在は呼び出し側が同じ UoW で確かめる | 共通 |
| removeDigest | 会話の要約を消す。無ければ何もしない | — | 共通 |

- `listByUpdatedAt` / `listMessagePage` の `limit` の範囲はユースケースが持つ。先頭の長さ（`headLength` / `latestMessageHeadLength`）はユースケースが定数を渡す
- **件数上限による削除と、利用者の削除は同じ `delete` を使う。** 削除の前にルートを OCC トークン付きで読み直す。読み直しと削除は同じトランザクションで行うので、他の書き込みと競合しない

#### BotSettingsRepository

- 目的: BotSettings の永続化と読み取り。単一行

```ts
export interface BotSettingsRepository {
  insert(settings: BotSettings): void;
  save(settings: BotSettings, expectedVersion: ExpectedVersion<BotSettings>): void;
  /** 自分の Durable Object の BotSettings。最初の変更の前は null */
  find(): Versioned<BotSettings> | null;
}
```

| メソッド | 仕様 | 一意性・整合性の担保 | エラーケース |
|---|---|---|---|
| insert | 行が無いときの初回永続化。渡された値をそのまま書く | 単一行であることは、呼び出し側が同じ UoW で `find()` が `null` を返したことを確かめてから呼ぶことで担保する。既に行があれば `SystemError(DatabaseError)` | 共通 |
| save | 上書き。条件は `version` だけ（単一行なので `id` 述語を持たない） | — | `version` 不一致 → `ConflictError("OPTIMISTIC_LOCK_FAILURE")` |
| find | 単一行の取得 | — | 行が無ければ `null`（既定値の補完はユースケースが `BotSettings.initial` で行う） |

- **`findById` を持たない。** その DO の中には1人分の設定しか存在しない（`UserSettingsRepository` と同じ）
- identity の `UserSettingsRepository` には畳まない。identity が bot に依存しないためである

### ブラウザ側のポート（ドメインポートではない）

**この3つはドメインポートではない。** 利用者のブラウザで動き、サーバーでは動かず、UoW コンテキストに現れない。したがって domains/index.md「ポートの同期契約」の列挙（`PasswordHasher` / `MailSender`）を開かない。非同期であってよい。本ドメインが定めるのは差し替え可能性のための契約だけである。

**置き場所は presentation 層（apps/web のブラウザで動く部分）であり、サーバー側のポートの `domain/bot/ports/` ではない。** 契約はドメインの型（`Provider`・`ModelName` など）と、application 層の原本（`AiToolDefinition`）・共通出力射影（`MessageView`。[usecases/bot.md](../usecases/bot.md)）を使うが、presentation 層から内向きに依存するので依存の向きに反しない。

#### LlmProviderClient

- 目的: プロバイダの API をブラウザから直接呼ぶ。プロバイダごとに1実装

```ts
export type ProviderError = Readonly<{
  kind: "invalidKey" | "rateLimited" | "quotaExceeded" | "contextTooLong" | "providerUnavailable" | "network" | "invalidResponse";
}>;

export type TurnEvent =
  | Readonly<{ type: "textDelta"; text: string }>
  | Readonly<{ type: "toolCall"; tool: string; input: unknown }>
  | Readonly<{ type: "finished"; reason: "endTurn" | "toolUse" | "maxTokens" }>
  | Readonly<{ type: "failed"; error: ProviderError }>;

export interface LlmProviderClient {
  readonly provider: Provider;
  readonly apiOrigin: string;                           // この実装が呼ぶ API のオリジン

  listModels(
    apiKey: ApiKey,
    signal: AbortSignal,
  ): Promise<Readonly<{ ok: true; models: readonly ModelName[] } | { ok: false; error: ProviderError }>>;

  streamTurn(params: Readonly<{
    apiKey: ApiKey;
    model: ModelName;
    systemPrompt: string;
    digest: string | null;                              // 会話の要約（あれば）
    messages: readonly MessageView[];                   // 要約より後ろのメッセージ。プロバイダに依存しない形
    omitsOlderMessages: boolean;                        // 要約より後ろのメッセージの古い側か、要約を省いたか（「圧縮」）。要約を省いたときは digest を null にする
    tools: readonly AiToolDefinition[];                 // MCP / REST と共有する原本（名前・説明・入力スキーマ）。要約・タイトルの生成では空
    signal: AbortSignal;
  }>): AsyncIterable<TurnEvent>;
}
```

- `AiToolDefinition` は目録の操作の名前・説明・入力スキーマであり、application 層が持つ原本をそのまま渡す。プロバイダのツール定義の形への変換は本ポートの実装が行う
- **エラーは投げずに値で返す。** 7 分類のどれかに必ず落とす（利用者に区別して示すため）。キーの認証の失敗と、キーの権限の不足は `invalidKey` である。**ほかのどの分類にも当たらない失敗（選んだモデルが無い・使えない、リクエストが不正として断られた等）は `providerUnavailable` に落とす**
- **`finished` の `reason` に当たらない終わり方（安全上の理由による拒否・打ち切り等）は、`finished` を流さず `invalidResponse` で失敗させる。** モデルの文脈の上限に達して生成が途中で終わったときは、出力の上限で切れたのと同じ `maxTokens` である
- `streamTurn` はプロバイダに依存しない形のメッセージを各社の形へ組み立てる。ツール呼び出しの終端4状態は、どれもツールの結果として組み立てる。利用者メッセージの添付は、メモの本文（`memo` が `null` なら「削除されたメモ」であること）をそのメッセージに添えて組み立てる。この本文は、ブラウザが会話を最後に読んだ時点の写しである（モデルを呼ぶたびには読み直さない。そのあと書き換えられた本文は、bot が操作で読む）
- **要約は、利用者の役の最初のターンとして組み立てる。** 要約があるか `omitsOlderMessages` が真なら、利用者の役の最初のターンに、要約（あれば）、より前のメッセージを省いた印（真のとき）の順に置く。`messages` はこのターンのあとに続くので、利用者・bot のどちらの役から始まってもよい（利用者の役から始まることを求めるプロバイダの条件は、最初のターンが満たす）。`messages` の先頭が利用者メッセージなら、最初のターンと同じターンにまとめてよい
- 本文が空のまま停止した bot の発言は、本文が届く前に利用者が止めたことを示す文に置き換えて送る（空の本文をプロバイダが受け付けないため）
- 要約・タイトルの生成（ツールを渡さない呼び出し）では、会話のツールの呼び出しと結果をテキストに直して送る
- 思考の署名など、保存しないプロバイダ固有の要素を往復させる必要がある使い方（Anthropic の extended thinking など）はしない。思考の指定を送らず、返った思考は捨てる。署名の返送が要ると分かっているモデルのファミリーは、許可リストに載せない
- `toolCall` の `input` は入力スキーマへの適合を確かめる前の値である（確かめるのは記録する時点の transport 境界）。**目録に無い名前の呼び出しや、解釈できない応答は `invalidResponse` としてターンを失敗させる**（呼び出し側は発言を記録しない。そのあとは「1周の進み方」のループが止まったときの規則による）
- `signal` の中断（利用者の停止）では `failed` を流さずに終わる。中断した呼び出しをどう扱うかは呼び出し側が決める（返事の生成は「1周の進み方」、要約は「圧縮」）
- プロバイダ別の条件:
  - **Anthropic**: API オリジンは `https://api.anthropic.com`。全リクエストに `anthropic-dangerous-direct-browser-access: true` を付ける
  - **OpenAI**: API オリジンは `https://api.openai.com`。生成 API の認証失敗はブラウザから応答を読めない（CORS ヘッダーが付かない）。**応答を読めない失敗は `listModels` を呼び直し、応答を読める失敗ならその分類（401 なら `invalidKey`）、成功か読めない失敗なら `network` に分類する。** プロバイダ側の CORS 障害もここで `network` になる
  - **Google**: API オリジンは `https://generativelanguage.googleapis.com`。クライアントへのキー配置を公式は非推奨にしているが、利用者自身のキー（BYOK）なので受け入れる（[ADR-007](../adr/007-bot.md)）
- **接続先は CSP の `connect-src` が自オリジンと、登録したすべての実装の `apiOrigin` に限る**

#### ApiKeyStore

- 目的: API キーをブラウザストレージに、利用者とプロバイダごとに保存する

```ts
export type ProviderDataConsent = Readonly<{ provider: Provider; consentedAt: Date }>;

export interface ApiKeyStore {
  get(userId: UserId, provider: Provider): Promise<ApiKey | null>;
  listProviders(userId: UserId): Promise<readonly Provider[]>;
  /** そのプロバイダのキーに添えて保存した同意。キーが無ければ null */
  getConsent(userId: UserId, provider: Provider): Promise<ProviderDataConsent | null>;
  /** プロバイダは consent.provider。同意なしでは登録できない（引数で要求する）。受けた同意をキーの記録に添えて保存する。既にあれば上書きする */
  put(userId: UserId, key: ApiKey, consent: ProviderDataConsent): Promise<void>;
  /** ログアウト時: その利用者の全プロバイダ分のキーと、添えた同意を消す */
  clearUser(userId: UserId): Promise<void>;
}
```

- **利用者 ID で区切る。** 別の利用者のキーは読めない。**限界: この区切りは本ポートの API 上のものである。** 同じブラウザのプロファイルを使える人は、ストレージを直接読めば別の利用者のキーも読める（キーは次の項のとおりログアウトでしか消えないので、ログアウトせずにセッションが切れた利用者のキーも残る）
- **キーが消えるのはログアウト（`clearUser`）だけである。** ログアウトでは `ApiKeyStore.clearUser` と `ModelPreferenceStore.clearUser` の両方を、サーバーの応答を待たずに呼ぶ（ログアウトの通信が失敗してもキーは残さない）。セッションの失効・期限切れ・パスワードリセット・bot 接続の失効では消えず、同じ利用者が再びログインすれば使える。登録し直しは `put` の上書きである
- **キーをサーバーへのリクエストに載せない。** サーバーはキーを保持も中継もしない
- 同意はプロバイダ・ブラウザごとに得る（メモ・ドキュメントの内容がそのプロバイダへ送られることへの同意）。キーのプロバイダは同意の値からだけ決まる。**登録し直しでは、`getConsent` が返す同意があればそれを `put` に渡し、同意を求め直さない**（同意はキーと同じくログアウトでしか消えない）。初めての登録で確認に失敗したら、同意はその登録の画面のあいだだけ保ち、入力し直しでは求め直さない
- **キーの登録は `LlmProviderClient.listModels` の成功を条件にする。** キー無効・ネットワーク障害で失敗したとき、またはモデルファミリーの許可リストで絞った結果が0件のときは `put` を呼ばない（理由を区別して示す）
- **使い始める手順は、キーの登録（`put` まで）を終えてから bot を有効にする（`enableBot`）。** 登録が成立しなければ `enableBot` を呼ばない。`enableBot` が失敗してもキーは消さず、有効にする操作だけをやり直せる
- **モデルファミリーの許可リスト**は、fog がプロバイダごとに持つモデル ID のパターンと、ファミリーごとの文脈の上限の組である。tool use に対応しないモデルのファミリーは載せない。自動の圧縮はこの上限を使う（「圧縮」）
- **モデルの選択肢は、選ぶときにも `LlmProviderClient.listModels` を呼んで得て、モデルファミリーの許可リストで絞る。** `ModelName.create` を通らない ID は選択肢に出さない。取得が失敗したときは選んでいるモデルを変えず、失敗の分類（`ProviderError`）を区別して示す。一部のプロバイダだけ失敗したら、取得できたプロバイダのモデルを選択肢に出し、失敗したプロバイダはその分類を並べて示す。どのプロバイダも取得できたのに絞った結果が0件なら、会話に使えるモデルが無いことを示す（キーは消さない）

#### ModelPreferenceStore

- 目的: そのブラウザでその利用者が前回選んだモデルを、ブラウザストレージに利用者ごとに保存する

```ts
export interface ModelPreferenceStore {
  /** そのブラウザで前回選んだモデル。選んだことが無ければ null */
  get(userId: UserId): Promise<Readonly<{ provider: Provider; model: ModelName }> | null>;
  /** 利用者が自分でモデルを選ぶたびに上書きする（会話を開いたときに最初に選ばれる分では呼ばない） */
  put(userId: UserId, provider: Provider, model: ModelName): Promise<void>;
  /** ログアウト時: その利用者の前回選んだモデルを消す */
  clearUser(userId: UserId): Promise<void>;
}
```

- 区切りと消える契機は `ApiKeyStore` と同じである（利用者 ID で区切り、消えるのはログアウトだけ。同じ限界を持つ）

#### ApiKey（ブラウザ側の値オブジェクト）

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空、空白を含まない
- `toString` を無効化し、ログ・サーバーへのリクエスト・エラーメッセージに載せない

## ブラウザ側のエージェントループ

エージェントループ（モデル呼び出しとツール実行の反復）は利用者のブラウザで回す。サーバーはループを持たず、各段の記録と実行を受けるだけである。本節は requirements 4.6 と scenario（S-BT-03・S-BT-05・S-BT-06・S-BT-13・S-BT-14 など）を上流にし、その操作と画面の状態（pages P-15）をブラウザの実装の単位の規則として定める。食い違ったときは上流に合わせて本節を直す。

```ts
export const AgentLoopPolicy = {
  /** 利用者の1回の送信に対して、モデルを自動で呼ぶ回数の上限 */
  MAX_MODEL_CALLS_PER_RUN: 20,
};

export type ResumePoint =
  | Readonly<{ kind: "userTurn" }>                                   // 利用者の番
  | Readonly<{ kind: "awaitingApproval" }>                           // 承認カードを出す
  | Readonly<{ kind: "botTurn"; next: "executeToolCalls" | "callModel" }>; // 「続ける」を出す

export const ResumePoint = {
  /** 会話の最後のメッセージから、次にすることを決める（純関数） */
  of: (last: MessageView): ResumePoint;
};
```

**最初に選ばれているモデルは、会話を開いたときはその会話の最後の bot の発言のプロバイダ・モデル（bot の発言が無ければ、そのブラウザで前回選んだモデル）、新しい会話ではそのブラウザで前回選んだモデル（`ModelPreferenceStore.get`）である。** 最初に選ばれるモデルが無いとき、今の許可リストに当たらないとき、このブラウザにそのプロバイダのキーが無いときは選ばず、モデルを選んでいない状態で始め、利用者に選ばせる。モデルが選ばれていないあいだにキーを登録したら、同じ規則でもう一度決める。この判定にプロバイダのモデル一覧は使わない（取得しない）。一覧から消えていたモデルは選ばれたまま始まり、呼んだときの失敗（`providerUnavailable`）で分かる。

**本節の `AgentLoopPolicy` と `ResumePoint` は、ブラウザ側のポートと同じく presentation 層に置く**（`ResumePoint.of` が application 層の射影 `MessageView` を受けるため）。

### 1周の進み方

1. 要約より後ろのメッセージに読み込んでいないものがあれば、要約の位置（要約が無ければ会話の先頭）まで読み足す。文脈が大きければ、モデルを呼ぶ前に圧縮する（下記「圧縮」）
2. モデルを呼ぶ（`streamTurn`）。システムプロンプトは、その時点でこの画面が持っている bot の設定のものである。受け取った発言を記録する（`appendAssistantMessage`。`expectedVersion` は下記の直列化の規則による）。利用者が途中で停止したら、そこまでの本文を（空でも）`completion: "stopped"` の発言として記録して止まる
3. 記録した発言の `requested` のツール呼び出しを `ordinal` 順に実行する（`executeBotToolCall`。承認が要るものは承認待ちになる）。**利用者はこのあいだも停止できる。** 停止すると、まだ実行していない `requested` のツール呼び出しは実行されずに残る（実行中だった1件はサーバーで最後まで実行される）。停止のあとの末尾の状態は `ResumePoint.of` が決める（「開き直したとき」）
4. 承認待ちが残れば、承認カードを出して止まる。承認・拒否は1件ずつで、承認待ちが1件でも残るあいだは止まったままである。承認・拒否で発言のツール呼び出しがすべて終端すれば、次の周へ進む。**「常に許可」を選ぶと、同じ会話の同じ操作の他の承認待ちも、ブラウザが続けて承認する**（承認の実行は1件ずつで、承認待ちのあいだの書き換えの照合はそれぞれに掛かる）
5. 発言のツール呼び出しがすべて終端したら、次の周へ進む

**出力の上限で切れた発言（`finished` の `maxTokens`）は、ツール呼び出しを持たず本文だけなら `complete` として記録し、利用者の番にする。ツール呼び出しを持つときは `invalidResponse` と同じに扱う（「記録できない発言」）。** `streamTurn` は途中で切れたツール呼び出しを `toolCall` として流さず、`invalidResponse` で失敗させる。要約の生成が出力の上限で切れたら、要約が長すぎて記録できない（`DigestTooLong`）のと同じに扱い（「圧縮」）、タイトルの生成が切れたら生成の失敗として扱う

**タイトルの生成は、未命名の会話で最初の返事が終わった（「ユビキタス言語」の Reply）直後に行う**（`streamTurn` をその返事の最後の bot の発言のプロバイダ・モデルでツールなしで呼び、`applyGeneratedTitle` で適用する）。編集・再生成で最初の返事を作り直したときも、会話が未命名ならもう一度行う。それ以外の契機では生成しない。渡すメッセージは、その返事を求めた利用者メッセージと、返事の最後の bot の発言の本文だけである（ツールの呼び出しと結果は渡さない）。大きさの見積もりや圧縮はせず、文脈の上限を超えたら生成の失敗とする。その返事のプロバイダのキーがこのブラウザに無いときも、生成の失敗と同じに扱う。タイトルの生成はループの外で走り、利用者の停止の対象ではない。生成に失敗したとき・空のときは適用せず、画面は最初の利用者メッセージの先頭で代える。`ConversationTitle` の規則に合わない生成結果（長すぎる・改行を含む）は、失敗と同じに扱う（適用しない）

ループが止まるのは、発言がツール呼び出しを持たない・利用者が停止した・プロバイダのエラー（コンテキスト超過は「圧縮」のやり直しのあと）・記録できない発言・会話への書き込みの失敗（競合・認可・不在・システムエラー・通信の失敗）・呼び出し回数の上限・承認待ち・会話の画面を離れた、のどれかのときである。**プロバイダのエラーと記録できない発言で止まったとき、末尾は bot の番（`ResumePoint` の `botTurn`）であり、利用者は「続ける」で進める。** 「続ける」は「開き直したとき」の「続ける」と同じ操作である

**既にある会話への書き込み（利用者のメッセージの送信・編集、再生成の巻き戻し、bot の発言・ツールの実行・承認・拒否・要約の記録）が競合・認可・システムエラー・通信の失敗で終わったら、ブラウザは記録できなかった発言・要約を捨てて会話を読み直し、`ResumePoint.of` が決める状態に戻る。** 通信の失敗では、サーバーに記録されたかをブラウザは知れないためである。自動ではやり直さない。会話が不在なら、見つからない旨と会話の一覧への入口を示す。読み直しも失敗したら、その旨を示し、読み直しをやり直せるようにする。利用者のメッセージの送信・編集では、書いた本文を失わずに残す。ただし、読み直した会話の末尾が同じ本文の利用者メッセージなら、記録されていたとみなして残さない。**認可エラーのうち `BOT_NOT_ENABLED` では、bot の設定（`getBotSettings`）も読み直し、「bot が無効と分かっているあいだ」に入る。** 新しい会話の作成の失敗は、[usecases/bot.md](../usecases/bot.md)「共通事項」の冪等が定める

**改名とタイトルの適用が失敗したら、同じ列の中で会話を読み直す。** 通信の失敗では記録されたかを知れず、次の書き込みが古い `version` で出るためである。この画面の書き込みだけが記録されていたら、会話の見出し（`version` を含む）だけを置き換える。別の画面が会話を書き換えていたら、bot が動いていなければ会話を最新の内容に置き換え、動いていれば置き換えない（ループの次の書き込みが競合になり、そこで読み直す）。会話が不在なら、見つからない旨と会話の一覧への入口を示す。改名の失敗は書いた名前を残して示し、タイトルの適用の失敗は示さない。この画面が示している名前への改名は送らない。記録されても名前からは見分けられず、別の画面の書き換えと取り違えるためである。代わりに会話を読み、別の画面が書き換えていたら改名の失敗と同じに扱う

**ループは、その会話の画面を開いているあいだだけ動く。** fog の中で別の会話・別の画面へ移ると、画面を閉じたときと同じく止まる。流れていた本文と作りかけの要約は記録せずに捨て、次のツールの実行にも進まない（実行中だった1件はサーバーで最後まで実行される）。走っていたタイトルの生成も捨てる。新しい会話を送ってからその会話の画面が開くまでに移ったときは、会話は作られるが、移った先に重ねて開かず、最初の返事も作らない。本節の「その画面のあいだ」も、1つの会話の画面を開いてから離れるまでを指す

**編集・再生成で消える範囲に、`completed` で、読み取りの操作と分かるもの以外のツール呼び出しがあるときは、巻き戻す前に利用者へ確認する**（目録に戻せない名前は、読み取りと分からないので数える。何も変えなかった `update_memo` も数える）。やめれば `editUserMessage`・`rewindConversation` を呼ばない。消える範囲は指したメッセージから末尾までである。再生成する返事の先頭がまだ読み込んでいないページにあれば、確認の要否を決める前に、その返事を求めた利用者メッセージまで読み足す

**ブラウザは1つの会話への書き込みを直列化し、各応答の `version` を次の書き込みの `expectedVersion` に引き継ぐ。** 改名（`renameConversation`）と自動生成タイトルの適用（`applyGeneratedTitle`）もこの列に並ぶ。改名は開いている会話の画面からだけ行い、一覧からは行わない。`expectedVersion` を受けるユースケース（[usecases/bot.md](../usecases/bot.md) のユースケース一覧）はどれも、記録済みの状態を返すかの判定より前に `expectedVersion` で照合される（[usecases/bot.md](../usecases/bot.md)「共通事項」の OCC）。そのため別の画面の書き込みが挟まると、この画面の次の書き込みは `ConflictError("OPTIMISTIC_LOCK_FAILURE")` になり、ブラウザは会話を読み直す

**返事の生成・ツールの実行・圧縮のどれかが動いているあいだ、ブラウザはその会話の送信・編集・再生成・手動の圧縮・続ける・承認・拒否を受け付けない。** 受け付けて後から送る列も持たない。タイトルの生成はこれに当たらない

**bot が無効と分かっているあいだ（`getBotSettings` の `botEnabled` が偽）と、モデルが選ばれていないあいだは、ブラウザはモデル呼び出しを伴う操作（送信・編集・再生成・続ける・承認・拒否・手動の圧縮）を始めない。** サーバーへの書き込みも行わない。モデル呼び出しは利用者のキーで課金され、編集・再生成は先に会話を巻き戻すので、書き込みより前に止める。bot が無効と分かっているあいだは、タイトルの生成も始めない（タイトルの生成は返事のモデルを使うので、モデルの選択には依らない）。bot が無効のとき、最初の書き込みの認可エラー（「bot 接続を要する操作」）は最後の砦である

### 呼び出し回数の上限

- **利用者の1回の送信（会話の開始・メッセージの送信・編集・再生成）に対して、ループがモデルを呼ぶのは `MAX_MODEL_CALLS_PER_RUN`（20）回までである。** 20 回目の発言を記録してそのツール呼び出しを終えたあと、次の周に入る前に止め、「続ける」を出す
- 「続ける」は数を 0 に戻し、次の 20 回を許す。下記「開き直したとき」の「続ける」と同じ操作である
- **承認・拒否は数を戻さない。** 承認待ちで止まったループは、承認・拒否のあと同じ数のまま次の周へ進む。再読み込みでブラウザが数を失ったあとは 0 から数える
- 数はブラウザのループだけが持ち、サーバーに記録しない。圧縮とタイトルの生成のためのモデル呼び出しと、コンテキスト超過で捨ててやり直した1回目の呼び出し（「圧縮」）は数えない

### 開き直したとき

**会話を開いたときに、ブラウザは自動では何も走らせない**（モデル呼び出しは利用者のキーで課金され、書き込みのツールは `neverAsk` のもとで確認なしに実行されるため）。末尾の状態は `ResumePoint.of` が決める。

| 最後のメッセージ | `ResumePoint` | 画面 |
|---|---|---|
| 利用者メッセージ（返事が無い） | `botTurn` / `callModel` | 「続ける」 |
| bot の発言で、`requested` のツール呼び出しが残る | `botTurn` / `executeToolCalls` | 「続ける」 |
| bot の発言で、`requested` が無く承認待ちが残る | `awaitingApproval` | 承認カード |
| bot の発言（`complete`）で、ツール呼び出しを1件以上持ち、すべて終端している | `botTurn` / `callModel` | 「続ける」 |
| bot の発言（`complete`）でツール呼び出しが無い、または `stopped` | `userTurn` | 入力欄 |

- 「続ける」を押すとループを再開する（`executeToolCalls` なら `requested` を実行してから、`callModel` ならそのままモデルを呼ぶ）。数は 0 から数える
- **開き直した会話では、`alwaysAllowedTools` に入っている操作の承認待ちも自動では承認せず、承認カードを出す。** 「常に許可」による続けての承認（「1周の進み方」4）は、その選択をした画面でループが続いているあいだだけ行う
- 2つの画面で同じ会話の「続ける」を押した場合、先に書いた画面のあとのもう一方の書き込み（ツールの実行・発言の記録のどちらも）は、会話の `version` の照合で `ConflictError("OPTIMISTIC_LOCK_FAILURE")` になる。失敗した側は会話を読み直す

### 圧縮

- **自動**: ブラウザは返事を生成するモデル呼び出しの前に文脈（システムプロンプト ＋ 要約 ＋ その後ろのメッセージ）の大きさを見積もり、選んでいるモデルの**文脈の上限**に近いときに先に圧縮する。「近い」の割合はブラウザ側の運用値である
- **文脈の上限は、モデルファミリーの許可リストがファミリーごとに持つ値である（「ApiKeyStore」）。返事の生成か要約（自動・手動を問わない）がコンテキスト超過（`contextTooLong`）で失敗したら、ブラウザはそのモデルの上限を、失敗した呼び出しで送った文脈（要約なら材料）の見積もりより小さい値に下げる。** 見積もりか許可リストの値が外れていたためである。下げ幅はブラウザ側の運用値である。下げた上限はモデルごとに、その画面のあいだだけ覚え、会話には記録しない
- **手動**: 利用者が会話の画面で圧縮を選ぶ
- 要約は、そのとき選んでいるモデルで、利用者のキーでブラウザが作る（`streamTurn` をツールなしで呼ぶ。要約の指示文は fog が固定する）。材料は既存の要約と、その `coversThroughSeq` より後ろのメッセージである。**どこまでを要約するか（`coversThroughSeq`）は、自動・手動とも、末尾が終端していないツール呼び出しを持つ発言か返事の無い利用者メッセージならその1つ前、そうでなければ末尾までとする。** 前者は `Conversation.compact` の条件（終端していないツール呼び出しを持つ発言を範囲に含めない）であり、後者はいま送った依頼を要約に入れず、原文のままモデルへ届けるためである。範囲の終わりは bot の発言でもよい — 要約のあとに送るメッセージがどの役から始まっても、`streamTurn` が要約を利用者の役の最初のターンとして組み立てる（「LlmProviderClient」）。1回の送信のあとのツールの往復の途中（利用者メッセージが現れない区間）でも圧縮できる
- **範囲の規則で選べるメッセージが無いとき、または選べる最後のメッセージが既存の要約の `coversThroughSeq` より先へ進まないときは、圧縮しない（モデルを呼ばない）。** 手動の圧縮は選べない。自動の圧縮は飛ばし、圧縮を終えたあとと同じく進む
- 作った要約は `compactConversation` で記録する（`expectedVersion` は「1周の進み方」の直列化の規則による）
- **要約の生成中に利用者が停止したら、要約を記録せず（`compactConversation` を呼ばず）、ループも止まる。** 会話は変わらない
- **要約が `DigestText` の上限を超えて記録できない（`DigestTooLong`）ときは、その圧縮がコンテキスト超過（`contextTooLong`）で失敗したのと同じに扱う。** 要約は会話に残さない。空の要約（`EmptyDigest`）は、プロバイダのエラーの `invalidResponse` と同じに扱う
- **自動の圧縮がコンテキスト超過（`contextTooLong`）以外のプロバイダのエラーで失敗したときは、そのプロバイダのエラーとして扱う。** ループはモデル呼び出しに進まずに止まり、エラーの種類を区別して示す（「1周の進み方」のプロバイダのエラーと同じ）。手動の圧縮の失敗も、種類を問わずそのプロバイダのエラーとして示す
- **返事の生成がコンテキスト超過で失敗したら、ループを止めずに、下げた上限で同じ周を頭（「1周の進み方」1）から1回だけやり直す。** 流れていた本文は捨てる。やり直しても超過したとき、または圧縮も省略も切り詰めもできず送る内容が小さくならないときは、プロバイダのエラーとして止まる。超過して捨てた1回目の呼び出しは呼び出し回数の上限に数えず、やり直した呼び出しは数える
- **自動の圧縮は、その画面で同じモデルの要約（自動・手動を問わない）がコンテキスト超過で失敗していて、材料がそのときより小さくなっていなければ飛ばす。** 同じ失敗を繰り返さないためである。手動の圧縮はこのときも選べる。自動の圧縮がコンテキスト超過で失敗したときは、止まらずに返事の生成へ進む
- **圧縮を終えたか飛ばしたあとも文脈の見積もりが上限を超えるときは、古い側から順に省いて、入る分だけを送る。** 省く順は、要約より後ろのメッセージを古いほうから、それでも入らなければ要約である。最後のメッセージと、後ろに送るメッセージが無い要約は省かない。**1つでも省いたときだけ、`streamTurn` に `omitsOlderMessages` を真で渡し、送れていないメッセージがあることを示して新しい会話をすすめる。** 省くものが無ければそのまま送る
- **最新の発言だけでも文脈の上限を超えるときは、ブラウザはその発言のツールの出力を、モデルへ送る分だけ上限に収まるまで切り詰め直し、切り詰めたことを添えて送る。** 記録した出力は変えない

### 記録できない発言

- モデルの発言がドメインの上限を超えると、発言を記録できない — ツール呼び出しが 16 件を超える（`TooManyToolCalls`）、本文が 100,000 文字を超える（`AssistantMessageTooLong`）、入力が1件で 1,800,000 バイト、または1発言の合計で 4,000,000 バイトを超える（`ToolCallInputTooLarge`）
- **ブラウザは記録の失敗を `invalidResponse` と同じに扱う。** 発言を会話に残さず、ループは止まる（「1周の進み方」）。発言を切り詰めて記録することはしない（プロバイダのツール呼び出しごとに結果を返す組み立てと食い違うため）

## トランザクション境界

会話集約への書き込み（ルート・メッセージ・ツール呼び出し・出力・要約）は、1つの UoW スコープで全部が確定するか全部が戻るかのどちらかになる。どのユースケースがどの範囲を1つのスコープにするかは [usecases/bot.md](../usecases/bot.md) が定める。本ドメインの規則が要求する原子性は次のとおりである。

- 会話の開始は、件数上限による古い会話の削除と同じスコープで確定する
- 利用者メッセージの追記は、直前の発言の終端していないツール呼び出しの取り消しと同じスコープで確定する
- bot の発言の追記は、そのツール呼び出し（`requested` と、記録の時点で `failed` のもの）の記録と同じスコープで確定する
- 利用者メッセージの編集は、巻き戻しと新しいメッセージの追記と、要約の破棄（`discardDigest` が真のとき）を同じスコープで確定する。再生成の巻き戻しも要約の破棄と同じスコープで確定する
- 圧縮は、要約の置き換えとルートの更新を同じスコープで確定する
- **ツールの実行（承認による実行を含む）は、AI 操作の書き込みとツール呼び出しの記録を同じスコープで確定する**（domains/index.md「AI 操作の本体と入口」）。AI 操作が業務エラーで失敗したら、そのスコープは巻き戻る。**失敗の記録は、実行のスコープが終わったあとに別のスコープで行う** — ユースケースは業務エラーを捕まえずに投げ、Durable Object の RPC 入口がそれを直列化して AI 操作の失敗として記録するものかを分類し（[usecases/bot.md](../usecases/bot.md)「ツール実行の業務エラーの記録（Durable Object の RPC 入口）」）、記録するものだけを失敗の記録（`recordToolCallFailure`）として新しいスコープで行う。2つのスコープは、あいだにほかの要求を挟まずに続けて行う。失敗の記録のスコープは `failed` と、承認で「常に許可」が選ばれていれば `allowAlways` を確定する。2つのスコープは入れ子にしない
- **目録に無い名前と、現在の入力スキーマに合わない入力と、承認待ちのあいだの書き換えによる `failed` は、実行のスコープの中で記録する。** どれも AI 操作を呼ばずに決まり、投げずに記録するので、別のスコープを要らない。承認で「常に許可」が選ばれていれば、`allowAlways` も同じスコープで適用する

## ユースケース（概要）

詳細は [usecases/bot.md](../usecases/bot.md) が定める。`recordToolCallFailure` を除き、すべて人間 UI のセッションから呼ぶ ★ ユースケースである。bot 接続を要するかは「bot 接続を要する操作」の規則による。

| ユースケース | 概要 |
|---|---|
| startConversation | 会話と最初の利用者メッセージを作る（添付は active なメモ。件数上限による削除を含む） |
| listConversations | 会話の一覧（最終更新の降順のページ） |
| getConversation | 会話の見出し・要約・メッセージ（ツール呼び出しを含む）。メッセージは新しい側からのページ |
| appendUserMessage | 利用者メッセージを足す |
| appendAssistantMessage | bot の発言を記録し、採番したツール呼び出し ID を返す（入力スキーマに適合しない呼び出しは `failed` で記録する） |
| executeBotToolCall | ツール呼び出しを実行する（承認が要れば `awaitingApproval` にする）。ディスパッチできるのは目録の操作だけ |
| approveBotToolCall / rejectBotToolCall | 承認（「常に許可」を含む）・拒否 |
| recordToolCallFailure | AI 操作の業務上の失敗をツール呼び出しに記録する。Durable Object の RPC 入口だけが呼び、presentation に配線しない（ブラウザから呼べない） |
| editUserMessage / rewindConversation | 利用者メッセージの編集・再生成のための巻き戻し |
| compactConversation | ブラウザが作った要約を会話に記録する |
| renameConversation / applyGeneratedTitle | 改名・自動生成タイトルの適用 |
| deleteConversation | 会話の削除（確認のうえ即時） |
| getBotSettings / changeApprovalMode / changeSystemPrompt / resetSystemPrompt | bot の設定 |

bot の有効化（`enableBot`）は identity のユースケースである（[identity.md](./identity.md)）。
