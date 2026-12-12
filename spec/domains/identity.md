# Identity

ユーザーの認証・AIクライアント認可・ユーザー設定を管理するドメイン。

操作主体（Actor）・権限スコープ（TokenScope）・AI 操作の目録（AiOperationCatalog）の定義は全ドメインの前提となるため、本ドメインが一箇所で定義し、memo / knowledge / trash 等の他ドメインへ提供する（→ [ADR-004](../adr/004-domain-boundaries.md)）。

## スコープに関する注意

OAuth 2.1 / セッション管理のプロトコル詳細（アクセストークン・リフレッシュトークンの形式、PKCE、認可コードフロー、セッションCookie等）は**アダプター/インフラ層の関心事**であり、本ドメインには置かない。ドメインが持つのは次の2つだけである。

- **接続（AiClientConnection）**: 「ユーザーがこのAIクライアントに自分のデータへのアクセスを許可した」という認可の事実。外部 AI クライアントへの許可（OAuth）と、fog に内蔵された bot の有効化の2種類がある
- **スコープ（TokenScope）**: その接続（またはセッション）に与えられる権限の範囲

トークンの発行・検証・失効反映のタイミングはアダプターの責務だが、「失効済み接続のトークンは無効」という規則の根拠（接続の失効状態）はドメインが持つ。

## ユビキタス言語

| 英語名 | 日本語名 | 定義 |
|---|---|---|
| User | ユーザー | fog のアカウント。ユーザー単位設定の所有者。認証手段は後述のクレデンシャル集合として持つ |
| Credential | クレデンシャル | ログインまたは本人到達に使える認証手段の1件。メール（パスワード検証材料を伴う）または SSO 主体。1ユーザーが複数持てる |
| CredentialId | クレデンシャルID | クレデンシャルの同一性を表す不透明な識別子。解除・照合はこの ID をキーにする |
| SSO | SSO | Google / Apple 等の外部 IdP による認証。プロバイダ種別とプロバイダ内主体IDの組で識別する |
| AI Client Connection | AIクライアント接続 | ユーザーが自分の AI クライアントに許可を与えた「認可の事実」。外部 AI クライアントには OAuth 2.1 の認可フローで、bot には有効化で与える。1回の許可＝1接続 |
| Connection Kind | 接続の種類 | `oauth`（外部 AI クライアント）/ `bot`（fog に内蔵された bot）。生成時に決まり変わらない |
| Bot Connection | bot 接続 | 種類 `bot` の AI クライアント接続。有効なものは同時に高々1つ |
| Revoke | 失効（接続解除） | AIクライアント接続を無効化する不可逆操作。以後そのクライアントのトークンは認可エラーになる。bot 接続なら、bot 接続を要する操作（domains/bot.md「bot 接続を要する操作」）が認可エラーになる |
| Actor | 操作主体 | 「誰が」操作したか。人間ユーザー本人、またはユーザーの代理として動く AI クライアントのいずれか。全ドメインのリビジョン記録に使う |
| Token Scope | トークンスコープ | 操作主体に与えられる権限の範囲。human スコープと ai スコープは非対称（ai にはハードデリート・ゴミ箱・履歴の権限が存在しない） |
| AI Operation | AI 操作 | AI クライアント（外部 AI クライアントと bot）に許された操作。名前と種別（読み取り / 書き込み / 削除）を AI 操作の目録が定める。MCP のツール名と同じ名前を持ち、bot はこれをツールとして呼ぶ |
| Trash Retention Days | ゴミ箱保持日数 | ソフトデリート項目がハードデリートされるまでの日数。ユーザー設定。既定30日 |
| Password Reset | パスワードリセット | メール経由のトークンで本人確認し、新しいパスワードを設定する手続き |

## エンティティ

### User

fog のアカウント。**認証方式の判別可能ユニオンは持たない。** 1ユーザーが複数のクレデンシャル（メール / SSO）を同時に持てるので、認証手段は集合として表現する。

**原本と検証材料は本エンティティに載らない。** メールアドレスの原本もパスワードの検証材料も認証情報側（Identity Directory）が持ち、ユーザー単位設定側が持つのは**非 PII の要約**だけである。

#### フィールド

| 名前 | 型 | 制約 |
|---|---|---|
| id | `UserId` | required |
| credentials | `readonly CredentialRef[]` | required。保有クレデンシャルの要約（下記）。**集合を作る操作が1件以上を保ち、組み立て直しは検査しない**（後述の不変条件） |
| trashRetentionDays | `TrashRetentionDays` | required。既定 `TrashRetentionDays.default()`（30日） |
| version | `number` | required。OCC 用。生成時 0 |
| createdAt | `Date` | required |
| updatedAt | `Date` | required |

```ts
/**
 * 保有クレデンシャルの非 PII 要約。
 * 同一性を表す値として設定画面の一覧に出せるのは credentialId / kind / label の3つだけで、
 * usableForLogin はそれ自体が識別子ではない可否フラグである（原本も主体 ID も含まない）
 */
export type CredentialRef = Readonly<{
  credentialId: CredentialId;
  kind: "email" | "sso";
  /** kind: "sso" なら provider 名（"google" / "apple"）、kind: "email" なら空文字 */
  label: string;
  /** 単独でログイン手段として成立するか。kind: "sso" は常に true、kind: "email" は検証材料を持つときだけ true */
  usableForLogin: boolean;
}>;

export type User = Readonly<{
  id: UserId;
  credentials: readonly CredentialRef[];
  trashRetentionDays: TrashRetentionDays;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}>;
```

- **`email` はフィールドに持たない。** 原本は認証情報側に暗号化して保持され、本人が自分のアドレスを見る経路（設定画面）でだけ1件ずつ復号される
- **`passwordHash` / `provider` / `providerSubject` もフィールドに持たない。** パスワードの検証材料と SSO 主体は認証情報側の関心事である
- `credentials` は表示と解除操作の材料である。**解除操作を出してよいのは `kind: "sso"` の要素だけ**で、`kind: "email"` の解除経路は本設計に存在しない（後述の不変条件）
- **`usableForLogin` は「その要素だけでログインできるか」を表す。** 判定の権威は認証情報側（パスワードの検証材料を持つか）にあり、要約はその結果を写す。**`false` から `true` へ遷移させる経路は本設計に存在しない**（SSO 専用アカウントにパスワードを設定する経路が無いため。後述の不変条件）。この値があることで「最後のログイン手段か」の判定が `User` の状態だけで決まり、パスワード変更 UI の表示判定（pages P-13）も同じ材料で行える

#### 振る舞い

```ts
export const User = {
  /** パスワード登録での初期化。最初のクレデンシャルは kind: "email" の1件 */
  registerWithPassword: (
    params: { id: string; credential: CredentialRef },
    now: Date,
  ): User;

  /** SSO 初回ログインでの自動作成。最初のクレデンシャルは kind: "sso" と kind: "email" の2件 */
  registerWithSso: (
    params: { id: string; credentials: readonly CredentialRef[] },
    now: Date,
  ): User;

  /** クレデンシャルの追加（SSO 連携）。同じ credentialId の要素があれば置き換える */
  addCredential: (user: User, credential: CredentialRef, now: Date): User;

  /**
   * クレデンシャルの解除。kind: "sso" のみ受け付ける。
   * 解除後に usableForLogin が true の要素が1件も残らない場合は
   * BusinessRuleError(LastCredentialRemoval)。
   */
  removeCredential: (user: User, credentialId: CredentialId, now: Date): User;

  /** ゴミ箱保持日数の変更 */
  changeTrashRetentionDays: (
    user: User,
    retentionDays: TrashRetentionDays,
    now: Date,
  ): User;
};
```

- 各ファクトリの処理内容: `params` の生文字列から値オブジェクト（`UserId.create` 等）を構築し、`version: 0`（変更系は `version + 1`）、`createdAt` / `updatedAt` を設定して次状態を返す。`now` と `id` は引数で受け、ドメイン内で `new Date()` / ID生成は行わない
- **パスワードの変更・リセットは本エンティティの遷移ではない。** 検証材料を持つのは認証情報側なので、変更はそちらを書き換える手続き（usecases/identity.md）として表現される。ユーザー単位設定側の `User` は変わらない
- **SSO 初回登録でもメールのクレデンシャルが1件置かれる。** メールアドレスの一意性を認証方式をまたいで効かせるためであり、この要素は**ログイン手段ではない**（パスワードの検証材料を持たないため。`usableForLogin: false`）

#### 不変条件

- メールアドレスは全ユーザー間で一意（S-AC-01 異常系）。一意性の権威は認証情報側の credential 行であり、登録は予約を取ってから進む。重複は `ConflictError("EMAIL_ALREADY_REGISTERED")`
- メール一意性は**認証方式をまたいで**適用する。SSO 初回サインイン時に IdP から得たメールが既存アカウントのものと一致する場合、既存アカウントへの自動リンクは行わず `EMAIL_ALREADY_REGISTERED` とする（UI はパスワードログインへの導線を示す）。逆も同様である
- `(provider, providerSubject)` の組も全ユーザー間で一意。重複は `ConflictError("SSO_IDENTITY_ALREADY_REGISTERED")`
- **`credentials` に `usableForLogin: true` の要素が1件以上あることを、集合を作る操作が保つ。** 生成のファクトリ（`registerWithPassword` / `registerWithSso`）は満たさない集合を渡されると `BusinessRuleError(LoginMethodRequired)` を投げ、最後のログイン手段を解除する操作は `BusinessRuleError(LastCredentialRemoval)` で拒否する。数えるのは要素数ではなく**`usableForLogin` が真である要素の `credentialId` の異なり数**である（同じクレデンシャルが複数の表現を持ちうるため、要素数で数えるとログイン手段が0のアカウントを作れてしまう。`usableForLogin` を見ないと SSO 専用アカウントのメール要素まで数に入る）
- **保存済みの行から `User` を組み立て直す経路はこの不変条件を検査しない。** `credentials` は `CredentialLocatorStore` の投影であり、登録の手続きはユーザー単位設定側の行を phase 2（手順5）で、最初の逆引き行を phase 4（手順7）で書く（[usecases/identity.md](../usecases/identity.md)、段の呼び名の正本は [recovery/index.md](../recovery/index.md)）ので、**クレデンシャル集合が空の `User` は進行中の手続きの正当な中間状態である**。読み直しで検査すると、その窓が `SystemError(DataIntegrityError)` に変わる
- **`kind: "email"` の解除経路は存在しない**（`removeCredential` が `kind: "sso"` のみを受ける）。メールクレデンシャルを失うとアドレス表示・パスワードリセット・パスワード変更のすべてが成立しなくなり、追加し直す経路も無いため
- **SSO 専用アカウントにパスワードを設定する経路は無い。** メールの要素は一意性の予約としてのみ置かれており、ログイン手段へ昇格する遷移を本設計は持たない
- `trashRetentionDays` は常に有効値（1以上の整数）。`TrashRetentionDays` の生成時バリデーションで保証

#### ライフサイクル

- 生成: パスワード登録（S-AC-01）または SSO 初回ログイン（S-AC-02）で生成される
- 状態遷移: クレデンシャル集合は SSO 連携の追加・解除で増減する。パスワードの有無は集合の内容で決まり、アカウントの型を分けない
- 削除: アカウント削除は現段階のスコープ外（要件・シナリオに存在しない）

### AiClientConnection

ユーザーが AI クライアントに許可を与えた「認可の事実」。種類は `oauth`（OAuth 2.1 の認可フローで外部 AI クライアントに許可した）と `bot`（fog に内蔵された bot を有効化した）の2つで、失効状態を直和型で表現する。

#### フィールド

共通部（`AiClientConnectionBase`）:

| 名前 | 型 | 制約 |
|---|---|---|
| id | `AiClientConnectionId` | required |
| userId | `UserId` | required。許可を与えたユーザー（ID参照）。**値は所属する Durable Object の同一性そのものであり、行ごとの絞り込みには用いない**（domains/index.md「テナント分離」） |
| connectedAt | `Date` | required。許可した日時 |
| lastUsedAt | `Date \| null` | optional。この接続が最後に使われた日時。進める時点は接続の種類で決まる（`recordUsage`）。未使用なら null |
| createdAtResetVersion | `number` | required。**作成時点の `resetVersion`**（後述の `AccountStore`）。リセット完了時の自動失効の射程を決める材料で、生成後は変わらない |
| version | `number` | required。OCC 用。生成時 0 |
| createdAt | `Date` | required |
| updatedAt | `Date` | required |

種類ごとの部分（`AiClientConnectionOrigin`。`kind` で分けた直和）:

| kind | clientName の型 | 制約 |
|---|---|---|
| `oauth` | `ClientName` | 認可リクエストが名乗るクライアント表示名 |
| `bot` | `"fog bot"`（リテラル型） | 固定 |

判別可能ユニオン:

```ts
export type AiClientConnectionOrigin =
  | Readonly<{ kind: "oauth"; clientName: ClientName }>
  | Readonly<{ kind: "bot"; clientName: "fog bot" }>;

export type AiClientConnectionKind = AiClientConnectionOrigin["kind"];

export type ActiveAiClientConnection = AiClientConnectionBase &
  AiClientConnectionOrigin &
  Readonly<{ status: "active" }>;

export type RevokedAiClientConnection = AiClientConnectionBase &
  AiClientConnectionOrigin &
  Readonly<{ status: "revoked"; revokedAt: Date }>;

export type AiClientConnection =
  | ActiveAiClientConnection
  | RevokedAiClientConnection;

/** 有効な bot 接続。bot のツール実行の Actor の組み立てに使う（domains/bot.md「BotActor」） */
export type ActiveBotConnection = Extract<ActiveAiClientConnection, { kind: "bot" }>;
```

`revokedAt` は `revoked` 状態にのみ存在する（「active なのに revokedAt を持つ」状態を型で排除）。`kind: "bot"` の `clientName` は `"fog bot"` だけである（bot 接続に任意の表示名を持たせる状態を型で排除）。

#### 振る舞い

```ts
export const AiClientConnection = {
  /** 認可画面で「許可する」が押されたときに生成（S-AC-05）。kind は "oauth" */
  create: (
    params: {
      id: string;
      userId: UserId;
      clientName: string;
      createdAtResetVersion: number;   // 呼び出し時点の AccountStore の resetVersion
    },
    now: Date,
  ): ActiveAiClientConnection;

  /** bot の有効化で生成。kind は "bot" */
  createBot: (
    params: {
      id: string;
      userId: UserId;
      createdAtResetVersion: number;   // 呼び出し時点の AccountStore の resetVersion
    },
    now: Date,
  ): ActiveBotConnection;

  /**
   * 接続の失効（S-AC-06）。active のみ受け付ける（失効済みの再失効は型エラー）。
   * revoked への遷移は不可逆。
   */
  revoke: (
    connection: ActiveAiClientConnection,
    now: Date,
  ): RevokedAiClientConnection;

  /**
   * 最終利用日時の更新。呼ばれる時点は接続の種類で決まる。
   * - oauth: トークンが API 呼び出しの認可検証を通ったとき（認可ミドルウェアがアダプター経由で呼ぶ）。
   * - bot: bot ドメインが定める時点（domains/bot.md「bot 接続を要する操作」）。
   * active のみ（失効済み接続は認可を通らないため）。
   */
  recordUsage: (
    connection: ActiveAiClientConnection,
    now: Date,
  ): ActiveAiClientConnection;
};
```

- `recordUsage` の永続化は `TransactionalRepository.save`（OCC）には乗せない。並行する利用同士で `lastUsedAt` 更新が `OPTIMISTIC_LOCK_FAILURE` を起こし得るためで、専用リポジトリメソッド `AiClientConnectionRepository.recordUsage`（後述）による**ベストエフォートの単独更新**とする

#### 不変条件

- `status: "revoked"` は終端状態。失効した接続を再有効化することはできない。再利用したい場合は新しい認可フローで新しい接続を作る（S-AC-06 エッジケース。`revoke` が `ActiveAiClientConnection` しか受けないことで型保証）。**bot 接続も同じで、止まった bot は `enableBot` が新しい接続を作って再開する**
- `kind` は生成時に固定され、以後の遷移で書き換わらない
- **有効な bot 接続（`kind: "bot"` かつ `status: "active"`）は同時に高々1つである。** 担保するのは `enableBot` で、`findActiveBot()` が `null` であることを確かめてから `insert` する（確認と書き込みは同じトランザクションの中にあり、ユーザー単位で直列化される）。DB の部分一意索引は防衛線であり、違反は `SystemError(DatabaseError)` になる（[database/index.md](../database/index.md) の `ai_client_connections`）
- 失効の規則（個別の失効・すべて失効・リセット完了時の自動失効・PITR 復旧時の全件失効）は種類を区別しない。bot 接続にも同じ規則がそのまま掛かり、bot だけの失効規則は無い
- **接続が与えるスコープは種類を問わず `AiScope` である。** bot 接続も `ai` スコープであり、bot が実行できるのは AI 操作の目録の操作だけである（domains/index.md「権限の非対称性」）
- `createdAtResetVersion` は生成時に固定され、以後の遷移で書き換わらない。**リセット完了を契機とする自動失効の対象は `createdAtResetVersion` が前進前の `resetVersion` と等しい接続だけ**であり、それより後に作られた接続は残る（通常のパスワード変更では `resetVersion` が動かないので対象が空になる）
- `lastUsedAt` は `connectedAt` 以降の日時（`recordUsage` が単調に進める）
- 失効済み接続に紐づくトークンでの API 呼び出しは認可エラーになる。この判定はアダプター（認可ミドルウェア）が `AiClientConnectionRepository.findActiveById` の結果に基づいて行う
- **bot はトークンを持たない。** bot の入口は認証済みセッションに加えて、`AiClientConnectionRepository.findActiveBot` が有効な bot 接続を返すことをリクエストごとに確かめる。返さなければ、bot 接続を要する操作（domains/bot.md「bot 接続を要する操作」）は認可エラーになる

#### ライフサイクル

```
（認可フローで「許可する」／bot の有効化）─→ active ─ revoke ─→ revoked（終端）
```

- 生成: `oauth` は OAuth 認可画面での許可（S-AC-05）。「拒否する」の場合は接続エンティティを一切作らない（拒否の事実はドメインに残さず、アダプターがプロトコル上の拒否応答を返すのみ）。`bot` は `enableBot`（有効な bot 接続が無いときだけ作る）
- 失効しても行は残す（設定画面の一覧に「解除済み」を出すかは UI の判断だが、監査可能性のため事実は保持する）

## 値オブジェクト

すべて `unique symbol` によるブランド型＋`create` ファクトリで実装し、不正値は `BusinessRuleError<IdentityErrorCode>` を throw する。等価性は特記なき限り値の完全一致。

### UserId

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に空文字でないこと。ID形式（UUIDv7等）の検証は `IdGenerator` ポートの実装責務
- 等価性: 文字列一致

### AiClientConnectionId

- フィールド: `string`（ブランド型）
- バリデーション: UserId と同様（不透明な非空文字列）
- 等価性: 文字列一致

### CredentialId

クレデンシャルの同一性。**認証情報の保管方式や鍵の世代が変わっても値が変わらない**ことが本 VO の目的である。

- フィールド: `string`（ブランド型）
- バリデーション: UserId と同様（不透明な非空文字列）。値は `IdGenerator` が採番し、メールアドレスからも鍵からも導出しない
- 等価性: 文字列一致
- 用途: 保有クレデンシャルの照合・解除対象の指定・リセットトークンの対象指定。**設定画面へ出してよい非 PII の値である**

### Email

- フィールド: `string`（ブランド型）
- バリデーション: 次の順序で行う。違反は `IdentityErrorCode.InvalidEmail`
  1. `trim()`
  2. **構造チェック**（`@` を含むこと、local 部・domain 部がいずれも空でないこと）を正規化より**前**に置く。「最後の `@` で分割」が `@` の存在を前提にするため
  3. 最後の `@` で local 部と domain 部に分割する
  4. **local 部に非 ASCII（`U+0080` 以上）を含む入力は拒否する。** SMTPUTF8 には対応しない。local 部はオクテット単位で不透明であり、正規化すると利用者が打鍵した実アドレスが復元不能になるため
  5. **local 部は lowercase 化するが、NFKC は掛けない。** 全角英数・合字を畳むと配送先が別のメールボックスへ変わりうる。lowercase 化だけを残すのは、区別する設計のほうが「同じアドレスで重複アカウントができる」というより頻度の高い害を生むという受容判断である
  6. domain 部は NFKC 正規化して lowercase 化し、非 ASCII を含む場合は punycode（IDNA、ASCII 形式）へ変換する。**その変換のあとで末尾のドット1個を落とし**（FQDN 表記を同一メールボックスとして畳む）、**落とした結果が空、または依然 `.` で終わるものは拒否する**。畳みを変換の後に置くのは、UTS46 がラベル区切りとして扱う4文字（`.` `．` `。` `｡`）をすべて `.` へ写すのが変換であり、そこが全数を1箇所で拾える唯一の位置だからである。NFKC が畳むのは `．` だけなので、変換より前に置くと `。` `｡` を取りこぼし、canonical が自分自身の不動点にならない
  7. `local + "@" + domain` に再結合する
  8. **長さ上限 320（RFC 5321 のパス長）を正規化の前後で2回見る。** punycode 変換は文字列を伸ばしうるので、超過は変換後の値で判定して拒否する
- 等価性: 正規化後の文字列一致
- **本 VO が canonical 化の唯一の出所である。** 認証情報側の一意性判定も本人到達の判定も、ここで得た値だけを入力にする

### PlainPassword

ユーザーが入力した生パスワード。ハッシュ化前のパスワード要件（S-AC-01 異常系「最低長等」）をドメインの規則としてここで検証する。

- フィールド: `string`（ブランド型）
- バリデーション: 8文字以上128文字以下。違反は `IdentityErrorCode.PasswordTooWeak`
- 等価性: 文字列一致（ただしログ・永続化には決して含めない。`toString` を無効化するなど漏出防止を実装で担保する）

### PasswordHash

ハッシュ化済みパスワード。**ハッシュ化アルゴリズム（Argon2id 等）はドメイン外の関心事**であり、生成は必ず `PasswordHasher` ポート経由で行う。ドメインは不透明な文字列として保持するだけ。

- フィールド: `string`（ブランド型）
- バリデーション: 非空であること（ハッシュ形式の検証はアダプターの責務）
- 等価性: 照合は文字列比較では行わず、必ず `PasswordHasher.verify` を使う

### SsoProvider

- フィールド: `"google" | "apple"`（文字列リテラルユニオン）
- バリデーション: 上記いずれかであること。違反は `IdentityErrorCode.UnsupportedSsoProvider`
- 等価性: リテラル一致
- プロバイダ追加時はこのユニオンに追記する

### ClientName

- フィールド: `string`（ブランド型）
- バリデーション: trim 後に非空、100文字以下。認可リクエスト由来の外部入力なので長さを制限する
- 等価性: 文字列一致

### TrashRetentionDays

- フィールド: `number`（ブランド型）
- バリデーション: 1以上の整数であること（S-ST-01 異常系「0以下等は保存できない」）。違反は `IdentityErrorCode.InvalidTrashRetentionDays`
- 既定値: `TrashRetentionDays.default()` が 30 を返す
- 等価性: 数値一致
- trash ドメインが保持期限の計算（`softDeletedAt + retentionDays` 経過でハードデリート対象）に利用する。**定義は identity のこの VO の一箇所のみ**であり、trash 側に同概念の VO（旧 `RetentionDays`）やエラーコードを重複定義しない（依存方向は trash → identity で循環しない）

### Actor

操作主体。**全ドメインがリビジョンの「誰が」に使う横断的な値オブジェクト**であり、identity が定義して memo / knowledge へ提供する（→ domains/index.md 横断事項）。

```ts
export type UserActor = Readonly<{
  kind: "user";
  userId: UserId;
}>;

export type AiClientActor = Readonly<{
  kind: "aiClient";
  userId: UserId;                        // 代理される人間ユーザー
  connectionId: AiClientConnectionId;    // どの接続か（外部 AI クライアントはトークン識別、bot は有効な bot 接続）
  clientName: ClientName;               // リビジョン表示用のスナップショット
}>;

export type Actor = UserActor | AiClientActor;
```

- バリデーション: 構成する各値オブジェクトの生成時バリデーションに委ねる。`Actor.user(userId)` / `Actor.aiClient(userId, connectionId, clientName)` のファクトリを提供する
- 等価性: `kind` と全フィールドの一致
- `clientName` をスナップショットとして持つのは、リビジョン履歴の「どのAIが」表示（S-AI-04）を接続エンティティへの再問い合わせなしに成立させるため。接続が失効・改名されても当時の名前で記録が残る
- **`clientName` は接続の `clientName` をそのまま写すとは限らない。** `oauth` の接続では接続の `clientName` を写す。**`bot` の接続では、ツール呼び出しを含む発言のプロバイダ・モデルから bot ドメインが組み立てた `fog bot · {プロバイダ表示名} · {モデル名}` を入れる**（domains/bot.md「BotActor」）。プロバイダ・モデルは bot の概念なので、組み立ては identity に置かない（identity は bot に依存しない）。リビジョンの「誰が」に bot と使ったプロバイダ・モデルが残る

### TokenScope

権限の非対称性を型で表現する。**ai スコープにはハードデリート・ゴミ箱操作・履歴閲覧の権限が存在しない**（要件 4.5 / 5.2）。「AI に権限フラグを false で持たせる」のではなく、権限の型自体を分けることで、AI トークンにこれらの権限を与えるコードを書けなくする。

```ts
/** ai スコープに許される操作 */
export type AiPermission = "read" | "write";

/** human スコープに許される操作。AiPermission の上位集合 */
export type HumanPermission =
  | AiPermission
  | "hardDelete"   // ハードデリート・ゴミ箱を空にする
  | "trash"        // ゴミ箱の閲覧・復元
  | "history";     // 履歴の閲覧・ロールバック

export type HumanScope = Readonly<{ type: "human" }>; // HumanPermission すべてを持つ
export type AiScope = Readonly<{ type: "ai" }>;       // AiPermission のみを持つ

export type TokenScope = HumanScope | AiScope;

export const TokenScope = {
  human: (): HumanScope;
  ai: (): AiScope;
  /** scope が permission を許すか。human は全許可、ai は AiPermission のみ */
  allows: (scope: TokenScope, permission: HumanPermission): boolean;
};
```

- `AiPermission` と AI 操作の種別の対応: 読み取りは `read`、書き込みと削除（ソフトデリート）は `write` である。ai スコープに `hardDelete` / `trash` / `history` は無い
- `Actor` との対応は固定: `UserActor` ⇔ `HumanScope`、`AiClientActor` ⇔ `AiScope`
- ハードデリート・ゴミ箱・履歴のユースケースを AI から排除する二層防壁（型による強制と、配線分離＋AI 操作の目録）と、AI 側の入口ごとの Actor の解決元は、domains/index.md「権限の非対称性」が定める

### AiOperationCatalog（AI 操作の目録）

AI クライアント（外部 AI クライアントと bot）に許された操作の全数と、その種別。**AI に許された操作の集合の定義はここにだけ置く。** MCP / REST の認可ミドルウェアの許可リスト、bot のツール呼び出しの名前とディスパッチ、承認の要否の判定に使う種別、会話の「常に許可」に入れられる名前の範囲は、どれもこの目録から導く（domains/index.md「権限の非対称性」「AI 操作の本体と入口」、domains/bot.md）。

```ts
export type AiOperationKind = "read" | "write" | "delete";

/** 名前 → 種別。11種が全数 */
export const AiOperationCatalog = {
  search: "read",
  get: "read",
  list_topics: "read",
  recent_memos: "read",
  post_memo: "write",
  update_memo: "write",
  create_topic: "write",
  update_topic: "write",
  create_document: "write",
  edit_document: "write",
  delete: "delete",
} as const satisfies Record<string, AiOperationKind>;

export type AiOperationName = keyof typeof AiOperationCatalog;

/** 種別で絞った名前の型。例: AiOperationNameOf<"write" | "delete"> */
export type AiOperationNameOf<K extends AiOperationKind> = {
  [N in AiOperationName]: (typeof AiOperationCatalog)[N] extends K ? N : never;
}[AiOperationName];

export const AiOperation = {
  /** 目録に無い名前は BusinessRuleError(IdentityErrorCode.UnknownAiOperation) */
  create: (name: string): AiOperationName;
  kindOf: (name: AiOperationName): AiOperationKind;
  /** 種別が K に含まれる名前ならその型に絞って返し、含まれなければ null */
  narrow: <K extends AiOperationKind>(name: AiOperationName, kinds: readonly K[]): AiOperationNameOf<K> | null;
  /** read → "read"、write / delete → "write" */
  permissionOf: (name: AiOperationName): AiPermission;
};
```

- **名前は MCP のツール名と同じである。** ハードデリート・ゴミ箱・履歴の操作は目録に無い（要件 4.5）
- 種別 `delete` はソフトデリート（ゴミ箱へ移す）であり、権限としては `write` に含まれる
- 目録が持つのは名前と種別だけである。名前から本体（memo / knowledge / search のユースケース）への対応と、各操作の説明・入力スキーマの原本は application 層に置き、目録の名前に従う（domains/index.md「AI 操作の本体と入口」）
- AI 操作を足す・外すのは、この目録の1行の追加・削除である。許可リスト・ディスパッチャ・bot の承認の種別は名前の型から導くので、目録と食い違うと型エラーになる。会話に記録済みの名前は目録に縛らない（domains/bot.md「RecordedToolName / RecordedProvider」）ので、目録から操作を外しても過去の会話は読める。**限界: 名前の長さから数えた会話の行の予算（[database/index.md](../database/index.md)「会話の行サイズの予算」の `conversation_tool_calls.tool` と `conversations.always_allowed_tools`）は型から導けず、目録に長い名前や書き込み・削除の操作を足すときに合わせて直す**
- 等価性: 名前の文字列一致

## ドメインサービス

なし。

- パスワードの照合・ハッシュ化は暗号計算であり `PasswordHasher` ポートに置く
- メール一意性・SSO主体一意性の検証はリポジトリへの問い合わせを伴うため、登録ユースケースが行う
- 複数エンティティにまたがるビジネスロジックは現状存在しない

## ポート

すべてドメイン型を受け渡す。外部データのデコード（検証・変換）はアダプター境界の責務。リポジトリはテンプレートの `TransactionalRepository<TEntity, TId>` と同じ OCC 規約（insert / save + `ExpectedVersion` トークン、0 行更新 → Conflict）に従う。**全メソッドは同期契約であり `Promise` を返さない。例外は `PasswordHasher` と `MailSender` の2つだけで、これは列挙であって導出規則ではない**（domains/index.md「ポートの同期契約」）。

**認証情報の所有者とユーザー単位設定の所有者は、別々のポートである。** 2つは物理境界が分かれているので、1つのリポジトリポートには畳まない。

| ポート | 置き場 | 持つもの |
|---|---|---|
| `CredentialMappingRepository` | 認証情報側（Identity Directory） | メール・SSO 主体の一意性、パスワードの検証材料、`userId` の解決 |
| `UserSettingsRepository` | ユーザー単位設定側（User Data DO） | `User`（クレデンシャル集合の要約・`trashRetentionDays`・OCC） |

**`User` 集約に畳まないストアが2つある。** `AccountStore`（アカウントの状態と失効の権威）と `CredentialLocatorStore`（保有クレデンシャルの逆引き）で、どちらも `User` の一部ではないので `UserSettingsRepository` には畳まない。**ただし `spec/database/index.md` の「非集約ストア」の分類に入るのは `CredentialLocatorStore` の側だけである** — `account` は OCC の `version` を持つ集約ルート側のテーブルで、非集約ストアの全数（`jobs` / `outbox_events` / `operations` / `migration_progress` / `credential_locators` / `password_reset_tokens` / `reset_request_windows` / `rotation_checkpoints` / `_meta` の9つ）にも、その書き込み口の全数（8ストア・9メソッド）にも入らない。**畳まないことと非集約であることは別である。** 物理的な置き場と列は `spec/database/index.md` が正本で、本節が定めるのは**ドメインから見た名前と契約**である。

### CredentialMappingRepository

- 目的: クレデンシャルの一意性の権威と、`userId` が未確定の経路からの解決
- 置き場: 認証情報側。**ユーザー単位 Durable Object の外にある唯一のリポジトリである**

```ts
export interface CredentialMappingRepository {
  /** canonical 化済みのメールアドレスから解決する。登録時の一意性検証・パスワードログイン・リセット依頼に使う */
  findByEmail(email: Email): CredentialMapping | null;

  /** SSO 主体で解決する。SSO ログイン時の既存アカウント判定に使う */
  findBySsoIdentity(
    provider: SsoProvider,
    providerSubject: string,
  ): CredentialMapping | null;

  /** credentialId で引く（解除・リセットトークンの対象特定用） */
  findByCredentialId(credentialId: CredentialId): CredentialMapping | null;
}
```

- `CredentialMapping` が持つのは次のフィールドである。**検証材料の照合そのものはこのポートでは行わない** — 計算は `PasswordHasher` が担い、実行位置はトランザクションの外である

  | フィールド | 意味 |
  |---|---|
  | `credentialId` | 世代に依存しないクレデンシャルの同一性（`CredentialId`） |
  | `userId` | 写像先のユーザー |
  | `kind` | `"email"` / `"sso"` |
  | `usableForLogin` | 単独でログイン手段として成立するか。判定はこちら側が権威で、`CredentialRef` と `CredentialLocatorStore` はその結果を写す |
  | `credentialVersion` | クレデンシャルの世代番号。パスワードの差し替えごとに1つ進み、ログイン時の到達性検査で `CredentialLocatorStore` 側の値と一致することを要求する |
  | `changeState` | 変更手続きの中間状態。`null`（進行中でない）/ `"pending"`（旧材料を無効化済み）/ `"advanced"`（ユーザー単位設定側への反映が済んだ）の3値 |
  | `changeOrigin` | 変更手続きの起点。`"password-change"`（パスワード変更）/ `"reset"`（リセット完了）。**手続きの途中で再開しても起点が決まる**ように行へ永続化する |
  | `failedAttempts` / `nextAttemptAllowedAt` | 濫用抑止の試行回数と次に試行できる時刻。ログイン失敗と現在パスワード照合の失敗が同じカウンタを進める |

- **濫用抑止には3つの規則を課す。** カウンタの単位はクレデンシャルであって発信元ではないので、被害者のメールアドレスを知る攻撃者は誤ったパスワードを投げ続けるだけで `nextAttemptAllowedAt` を先送りできる。素朴に組むと正規利用者が正しいパスワードを入れても「成功時のリセット」に到達できない恒久的な締め出しになるため、次の3つを規則として置く（**具体値**（天井の秒数・減衰の係数・初期のバックオフ幅）**は運用側で決める**）。
  1. **天井を置く。** `nextAttemptAllowedAt` の先送り幅には上限があり、一定時間で頭打ちになる。無限に伸びる指数バックオフは採らない
  2. **時間減衰を置く。** **`nextAttemptAllowedAt`（最後に次の試行が許された時刻）からの経過時間**に応じて `failedAttempts` を減らす。閾値未満の失敗ではこの時刻は失敗そのものの時刻であり、閾値を超えてロックアウトが載ったあとは「ロックアウト明け」が起点になる。成功だけがリセットの契機である設計にしない。**減衰は読み取り時に効き、下げた値が保存値へ届くのは失敗側の書き戻しが観測値の CAS に一致したときだけである**（「照合結果の報告」）
  3. **試行が制限されている間の照合はカウンタを進めない。** `nextAttemptAllowedAt` が未到達の照合は `failedAttempts` に触らずに終わる。これが無いと攻撃者が先送りを無限に更新できるので、天井と減衰があっても意味を持たない
- **3規則の置き場は分かれる。** 天井と減衰の算式はログインのユースケースが持ち（具体値は `container` の運用値から読む。[usecases/identity.md](../usecases/identity.md) の共通事項）、書き戻す文は上の `CredentialAttemptRecorder` が持つ。**規則 iii はユースケースが報告を呼ばないことで守られ、ストア側に「制限中なら無視する」分岐は無い。**
- **脱出経路は2本ある。** (i) パスワードリセットの完走は `failedAttempts` に影響されない別経路であり、完走時に `failedAttempts` を 0 に、`nextAttemptAllowedAt` を過去へ戻す（`promoteVerifier`）。(ii) SSO は別クレデンシャルなのでカウンタが独立しており、**パスワードの制限が SSO ログインを巻き込まない**

- エラーケース:
  - 一意性違反 → `ConflictError("EMAIL_ALREADY_REGISTERED")` / `ConflictError("SSO_IDENTITY_ALREADY_REGISTERED")`。**事前チェックではなく予約の獲得で判定する**（同時登録のレースはこちらで捕捉される）
  - DB 例外 → `SystemError(DatabaseError)`
  - 該当なしはエラーではなく `null`
- **登録・変更・解除の手順そのものは単一のメソッドに畳めない。** 認証情報側とユーザー単位設定側の2つを跨ぐため、順序と再開の規則を持つ手続きとして usecases/identity.md に書く。**ただし各段が呼ぶ書き込み操作の名前と契約はここで固定する** — 畳まないことと契約を書かないことは別である。

  | 操作 | 段 | 効果 | 冪等性・条件 |
  |---|---|---|---|
  | `reserveCredential` | 予約の獲得 | canonical に対する予約行を書き、`credentialId` を確定する | 既存の有効な行があれば `ConflictError`。同じ手続き ID の再送は同じ行に収束する |
  | `activateReservation` | 予約の確定 | 予約行を有効な写像へ昇格し、写像先の `userId` を確定する | 同じ手続き ID の行にだけ効く |
  | `cancelReservation` | 予約の取り消し・終端した手続きの回収 | **呼び出し元が保存済みの座標で名指しした写像行**を取り除く。**`status` も手続き ID も条件に含めない**（敗北した予約行だけでなく、終端した手続きが残した有効な写像行も対象になり、**手続き ID は別の手続きが上書きしうる可変の値なので条件に使えない**）。**束縛は2つで、これが全数である** — 呼び出し元束縛の不透明値の一致と、**行のクレデンシャル識別子が名指しした座標のものと一致すること**である（後者を落とすと、同じ canonical が空いた後に別の手続きが取り直した行を消す）。**同じトランザクションでその `credentialId` 宛のリセットトークン行も全削除する**（写像を失ったトークン行を残さない。`deleteMapping` と同じ規則） | 「無ければ成功」の冪等操作で、**応答は「成功」1値。束縛の2条件は削除の CAS 述語そのものであり、不一致は「行に触れない」ことを既に意味するので、行が無い場合と区別しない**（区別すると呼び出し元へ他アカウントの行の存在が漏れ、失敗と読んだ後始末が恒久再試行に落ちる。`abandon-account` が不一致をエラーへ倒すのとは逆であり、その理由も含めて正本は [recovery/index.md](../recovery/index.md)） |
  | `beginCredentialChange` | 検証材料の差し替え開始 | 新しい検証材料を保留として書き、`changeState` を `"pending"` に、`changeOrigin` を起点の値にする。**同じトランザクションでそのクレデンシャル宛の未使用リセットトークンをすべて無効化する** | 旧検証材料での照合はこの瞬間から拒否される |
  | `promoteVerifier` | 検証材料の昇格 | 保留の検証材料を正本にし、`credentialVersion` を**呼び出し元が渡す値**へ揃え（正常系では `CredentialLocatorStore.advanceCredentialVersion` の戻り値。**`'advanced'` からの再開では phase 2 を再発行せず、`CredentialLocatorStore.findByCredentialId` で読み直した現在値** — `advanceCredentialVersion` は冪等でないので再発行は版を1つ余分に進める。正本は [recovery/index.md](../recovery/index.md)）、`changeState` / `changeOrigin` を `null` へ戻す。**同じトランザクションで `failedAttempts` を 0 に、`nextAttemptAllowedAt` を過去へ戻す**（濫用抑止からの脱出経路） | **条件は2つで、これが全数である** — `changeState` が `"advanced"` であることと、**行の手続き ID が呼び出し元の手続きの値と一致すること**。**後者は読み取り時点の確認では代用できない**（読みと書きのあいだにユーザー単位設定側への RPC が挟まるので、その窓で後勝ちに差し替えられた他の手続きの保留材料を昇格させてしまう）。一致しなければ0行で、呼び出し元は「自分の残渣はもう無い」と読む（正本は [recovery/index.md](../recovery/index.md)） |
  | `deleteMapping` | 解除・退会 | 対象 `credentialId` の写像行と、そのクレデンシャル宛のリセットトークン行を消す。**対象は `userId` で束縛し、呼び出し元束縛の不透明値の一致も必須ガードに持つ** | 「無ければ成功」の冪等操作。**`userId` が未確定の予約行には発行できない**（束縛の片方が成立しないため）。**これが、終端した手続きの回収に本メソッドではなく `cancelReservation` を使う理由である**（正本は [recovery/index.md](../recovery/index.md)） |

  **これらは `CredentialMappingRepository` のメソッドではない。** 手続きの各段が認証情報側へ発行する操作であり、`find*` の3本のようにドメイン型を返す読み取りとは性質が違う。**置き場は認証情報側の `UnitOfWorkContext` に生やす書き込み口（`CredentialMappingWriter`）であり、読みのポートとは分ける** — 「写像行への書き込み口は UoW コンテキストが全数である」という規約をこの表にもそのまま掛けるためである（列と CAS の書式は `spec/database/index.md` が持つ）。**6操作には次の3規則が掛かり、これが全数である。**

  1. **各操作は単一の CAS 文である。** 述語に入るのは `operation_id` / `change_state` / `status` / `saga_committed` / `caller_token` / `credential_id` のいずれかで、**汎用 OCC の `version` は使わない**（この表は `version` 列を持たない）。**matched-row count を読み戻すのは、答えが呼び出し元へ届く4操作だけである** — `activateReservation` / `beginCredentialChange` / `promoteVerifier` は戻り値の `boolean` として、`reserveCredential` は 0 行を `ConflictError` へ翻訳するために読み戻す。**`cancelReservation` / `deleteMapping` は読み戻さない** — 束縛の条件は削除の CAS 述語そのものなので、読み戻して得られる「当たらなかった」は「行が無い」と「束縛が合わない」のどちらかであり、この2つを区別しないと決めたのが規則2 の `void` 側である。区別しないと決めた答えは、読み戻しても捨てるほかない
  2. **戻り値の意味は2つに揃える** — `boolean` は「CAS が行に当たったか」であり（`activateReservation` / `beginCredentialChange` / `promoteVerifier`）、`void` は「当たったかを返さないと決めた」である（`reserveCredential` / `cancelReservation` / `deleteMapping`。`reserveCredential` は敗北を `ConflictError` で返すので戻り値を持たない）
  3. **同じトランザクションへ巻き込む副作用は操作の一部であって呼び出し元の責務ではない**（`cancelReservation` / `deleteMapping` のリセットトークン行の全削除、`beginCredentialChange` の未使用トークンの全無効化、`promoteVerifier` の濫用抑止カウンタのリセット）

  **`usableForLogin` は列を持たず導出する。** 権威は `coordinate.kind` が `'sso'` であることと `passwordVerifier` の有無であり（`credential_locators.usable_for_login` の定義と同じ規則）、**この2つを持つ操作は値を引数に取らない。**

  ```ts
  ReserveCredentialParams = { coordinate, operationId, candidateUserId, callerToken,
                              sealedCanonical, passwordVerifier, reservedUntil, coordinatorRole };
  ActivateReservationParams = { coordinate, operationId, userId };
  ```

  逆引き（`CredentialLocatorStore.record`）へ写す値は、呼び出し元が同じ2つの材料から導く。第2の権威になる列も引数も足さない。

  **中間状態のあいだは旧新どちらのパスワードでもログインできない**（fail closed）。前進不能が確定した場合の終端は一様である（記録を残して運用へエスカレーションする）。**終端の具体的な手順の正本は [recovery/index.md](../recovery/index.md) である** — 要点は3つで、**(i) `changeState` が `'pending'`（ユーザー単位設定側への反映が未了）なら手続きを巻き戻す**（`pendingVerifier` / `changeState` / `changeOrigin` を `null` へ戻し、旧検証材料を正本のまま残す）、**(ii) `'advanced'`（反映済み）なら巻き戻さない**（ユーザー単位設定側が版を進めているので、認証情報側だけを戻すと到達性検査の版照合が外れて新しい締め出しを作る）、**(iii) 巻き戻しは `changeOrigin` で分岐しない**（戻す先は「依頼が無かった状態」であり起点によらず同じである。起点で分かれるのは巻き戻した後に利用者が自力で完走できるかだけで、`'reset'` は旧パスワードを知らないぶん**リセットの再依頼**で回復する）。

#### 照合結果の報告（7つめの書き込み口）

**ログイン照合と現在パスワード照合の結果を写像行へ書き戻す操作は、上の6操作のどれでもない。** 手続きの段ではないので `CredentialMappingWriter` には入れず、**`CredentialAttemptRecorder`（1メソッド）として UoW コンテキストの独立したメンバーに置く。** 読み1 + 書き6 + 報告1 で、写像行を読み書きする口はこれが全数である。

```ts
export type CredentialAttemptOutcome =
  | { outcome: "success" }
  | {
      outcome: "failure";
      observedFailedAttempts: number;
      failedAttempts: number;
      nextAttemptAllowedAt: Date | null;
    };

export interface CredentialAttemptRecorder {
  recordAttemptOutcome(
    coordinate: CredentialCoordinate,
    outcome: CredentialAttemptOutcome,
  ): void;
}
```

- **成功側は引数を持たない。** `failedAttempts` を 0 に戻すこととロックアウトの解除を文の側に固定し、「リセットしない成功」を呼び出し元が書けないようにする
- **失敗側の値は呼び出し元が算出して渡す。** 規則 i（天井）と規則 ii（時間減衰）は運用値に基づく方針であってストアの保存形ではないので、ストアには置かない。**算出の材料になった減衰前の `failedAttempts` を `observedFailedAttempts` として同行させる** — 下の CAS の立会人であって、保存する値ではない
- **失敗側の書き戻しは、呼び出し元が読んだ値に対する CAS である。** 呼び出し元は行を読み、鍵導出を1回払ってから報告するので、同じクレデンシャルに重なった照合はどれも同じ読みから算出している。ストアは保存された `failedAttempts` が `observedFailedAttempts` と**一致するとき**（読んでから誰も書いていない）だけ `failedAttempts` / `nextAttemptAllowedAt` を報告値のまま書き、**一致しないとき**（並列の試行が窓の内側で報告した）は `failedAttempts` を行自身の値から1つ進め、`nextAttemptAllowedAt` は保存値と報告値の遅いほうを取る（時刻を持たない報告は保存値を動かさない）。重なった報告を1つの前進に畳むと、並列度を上げるだけでロックアウトへ到達しない当て推量が続けられ、早いほうの時刻を取ると直前の報告が書いたロックアウトを解除してしまう。**一致側が、規則 ii の減衰が保存値へ届く唯一の経路である** — 保存値が下がらない形にすると 0 への道が成功だけになり、静かな期間のあとの2回の打ち間違いが正規利用者を締め出す
- **規則 iii（制限中の照合はカウンタを進めない）は「呼ばない」ことで守る。** ストア側に「制限中なら無視する」分岐を置くと、規則を知らない呼び出し元がそれを通せてしまい、責任の所在が二重になる
- **行を選ぶ述語は座標（`kind` / 全長 HMAC / `credentialId`）だけで、手続き ID も `status` も含めない。** 行が無ければ no-op である（ログインは既に `INVALID_CREDENTIALS` を返しており、数える相手がいない）。**上の観測値の CAS は列の更新式の側にあり、行の選択には掛からない**

#### 契約を満たす実装の形（読みの対）

**`findByEmail` / `findBySsoIdentity` はどちらの物理位置にも単独では実装できない。** canonical から写像行の座標を導くには写像鍵が要り、その鍵は request Worker にしか配布されない（[rotation/index.md](../rotation/index.md)）ので bucket の中では引けない。一方で行は bucket の中にあり到達手段は非同期の RPC なので、同期契約のポートとして request Worker 側にも実装できない。**したがってこの契約は2つの実装の対で満たす。**

- **request Worker 側** — canonical から locator を導き、keyring の順に bucket を選ぶ（lookup の世代順序の正本は `spec/database/index.md`）
- **bucket の中** — `CredentialMappingReader` が locator を不透明な写像材料として受け取って行を引く。メソッドは `findByLocator(kind, mapping)` と `findByCredentialId(credentialId)` の2本で、どちらも同期契約である

読みが返すのは `CredentialMappingRecord`（= `CredentialMapping` + `passwordVerifier` + `sealedCanonical`）である。**ドメイン型に載せない2つを、行の随伴情報として同じ戻り値へ載せる** — 検証材料の照合は Durable Object の外で、canonical の復号はトランザクションの外で行うので、どちらも行がトランザクションを出るときに同行しなければならない。`CredentialMapping` 自身は上の9フィールドのまま動かない。**検証材料が bucket の外へ出るのはログインの行解決の応答1本だけである** — ポートの戻り値の型は2本で共通だが、境界を越える面はそれ以外に検証材料を載せない。

**ポートを跨ぐ2つの型をここに置く。** どちらもドメインは中身を解釈しない。

- `CredentialCoordinate` = `{ credentialId, kind, mapping }`。`mapping` は `CredentialLocator.mapping` と同じ不透明な写像材料である。`credentialId` を併せ持つのは、`cancelReservation` の束縛2条件と後始末のコーディネーター行の除外がこの値を要求するからである
- `SealedCanonical` = `{ ciphertext, encryptionGeneration, nonce }`。`credential_mappings` の PII 3列に1対1で対応し、**nonce は独立した項目であって暗号文に連結しない**

### UserSettingsRepository

- 目的: ユーザー単位設定側の `User` の永続化と読み取り

```ts
export interface UserSettingsRepository {
  // --- 書き込み（TransactionalRepository と同じ OCC 規約） ---
  insert(user: User): void;
  save(user: User, expectedVersion: ExpectedVersion<User>): void;

  /** 自分の Durable Object の User を取得する。初期化前なら null */
  find(): Versioned<User> | null;
}
```

- **`findById(id)` を持たない。** `userId` は Durable Object の選択で消費済みであり、その DO の中には1人分の設定しか存在しないため（domains/index.md「テナント分離」）
- **単一行なので `save` の条件付き更新に `id` 述語を持たない**（条件は OCC の `version` だけである。`spec/database/index.md`）
- エラーケース:
  - `save` の OCC 不一致 → `ConflictError("OPTIMISTIC_LOCK_FAILURE")`
  - DB 例外 → `SystemError(DatabaseError)`

### AccountStore

- 目的: アカウントの状態と失効の権威を保持する。**`User` 集約の一部ではない** — セッションの失効は設定の変更ではないためである
- 置き場: ユーザー単位設定側（User Data DO）。単一行。**`account` テーブルは OCC の `version` を持つ側であり、非集約ストアには数えない**（`spec/database/index.md`）

```ts
export type AccountState = Readonly<{
  status: "active" | "deleting" | "deleted";
  /** セッション失効の唯一の権威。単調増加 */
  sessionEpoch: number;
  /** パスワードリセットの完了だけで進む単調増加カウンタ */
  resetVersion: number;
}>;

export interface AccountStore {
  find(): AccountState | null;

  /** セッションの世代を1つ進める（既存セッションは次のリクエストで失効する） */
  advanceSessionEpoch(): void;

  /** リセット世代を1つ進める。進めた後の値を返す */
  advanceResetVersion(): number;

  /**
   * アカウントの初期化（新規登録 saga のユーザー単位設定側の初期化）で、
   * 呼び出し元束縛の不透明値を書く。書き手はここ1箇所だけで、消すのは退会の完走時だけである。
   */
  initializeCallerBinding(callerToken: string): void;

  /**
   * 退会の開始（新規登録 saga の終端によるアカウント候補の放棄を含む）。
   * status: "active" を条件に含む条件付き更新で、通れば "deleting" へ倒して sessionEpoch を進める。
   * 0 行（既に "deleting" / "deleted"）は冪等な成功として扱う。
   */
  beginDeletion(): void;
}
```

- **`sessionEpoch` を進める操作は4つだけである** — パスワードの変更、パスワードリセットの完了、SSO 連携の解除、退会。**SSO 連携の追加では進めない**（認証手段が増えるだけで既存セッションの信頼性が下がらないため）
- **`resetVersion` はリセットの完了だけで進む。** 通常のパスワード変更・SSO の連携と解除では進めない。AI クライアント接続の自動失効の射程がこの値で決まるので、`sessionEpoch` で代用しない（侵害と復旧のあいだにパスワード変更が1回でも挟まると、失効させたい接続が対象から外れる）
- **セッションの照合そのものはアダプター（認証ミドルウェア）の責務である。** ドメインが持つのは「世代を進める」という遷移と、その値が失効の唯一の権威であるという規則だけである。**照合が成立する形は3点で固定する** — (i) セッショントークンは**発行時点の `sessionEpoch` を署名対象の payload に載せて運ぶ**（載せないと突き合わせる相手が無い）、(ii) 認証ミドルウェアは署名と期限の検証を通したあとに `find()` の `sessionEpoch` を読み、**DO 側が大きければ未認証として扱う**、(iii) **セッションが拒否される理由を呼び出し元へ返さない**（署名不正・期限切れ・世代不一致・**トークンが指す DO が未初期化**（アカウントが無い）の4つはどれも同じ「未認証」で、区別するとアカウントの存在とその身に起きたことが漏れる。4つ目だけは基盤側のエラーとして届くので、**認証ミドルウェアは `NOT_INITIALIZED` に限って未認証へ畳む**。**セッションの発行側は非対称で畳まない** — 載せる世代が取れないことは失効ではなく壊れた不変条件なので `SystemError(DataIntegrityError)` で落ちる）。**この読みはリクエストごとに走り、キャッシュしない** — キャッシュは失効が効かない窓そのものである
- **`find` 以外の4メソッドは `ExpectedVersion` を取らず `version` も進めない。** 単調増加カウンタの前進であって設定の更新ではないので、OCC の条件を付けない単独文で書く（`ai_client_connections` の `recordUsage` と同じ扱い。`spec/database/index.md`）
- **`AccountState` は `version` を持たず、本ポートは `save` に相当するメソッドも持たない。** `account` テーブルは OCC の `version` 列を保持するが、**本 spec の範囲には `version` を条件に含む更新を発行する操作が無い**（`beginDeletion` は条件付き更新だが、条件は `version` ではなく `status` である）。`status` を型に残すのは、ログインとリセットのガードが `"active"` であることを読む側の権威だからである
- **`status` の `"deleting"` への遷移は `beginDeletion` が書く。** 呼び出す経路は2つで、これが全数である — **(1) 退会の起点**（退会 saga そのものは本 spec の範囲外である）と、**(2) 新規登録 saga が終端したときのアカウント候補の放棄**（効果と束縛の評価順序の正本は [recovery/index.md](../recovery/index.md) の `abandon-account`）。**`"deleted"` への遷移と完了処理は退会の完走が行い、そちらは本 spec の範囲外である**
- **呼び出し元束縛の不透明値（`account.caller_token`）の書き手も本ポートの射程にある。** **書くのはアカウントの初期化1箇所だけ**（`registerWithPassword` の手順5 / `registerOrLoginWithSso` の手順4。値は登録 saga の起点が採番してユーザー単位設定側へ渡す）、**消すのは退会の完走時だけ**である。**この値が書かれていないと、認証情報側からユーザー単位設定側へ発行する操作（放棄・写像の削除・逆引きの記録）の束縛がすべて成立しない** — 照合規則（`NULL`・空・規定長未満は照合の前に不一致）により常に拒否側へ倒れる。物理形は `spec/database/index.md` の `account` 表が持つ
- **`advanceResetVersion()` の戻り値は前進後の値である。** 失効の射程となる前進前の値はこの戻り値から導き、**`find()` で読み直さない** — 読み直しと前進を分けると、並行実行で射程がずれる
- エラーケース: DB 例外 → `SystemError(DatabaseError)`

### CredentialLocatorStore

- 目的: 保有クレデンシャルの逆引き。**ログインの到達性検査の権威**であり、SSO 連携の解除・退会のときに認証情報側の写像を消すための唯一の逆引き情報でもある。原本（メールアドレス）も検証材料も持たない
- 置き場: ユーザー単位設定側（User Data DO）

```ts
export type CredentialLocator = Readonly<{
  credentialId: CredentialId;
  kind: "email" | "sso";
  /** 認証情報側の行へ辿り着くための不透明な写像材料。中身の解釈はアダプターに閉じる（spec/database/index.md） */
  mapping: string;
  credentialVersion: number;
  usableForLogin: boolean;
  label: string;
}>;

export interface CredentialLocatorStore {
  /** 自分の Durable Object の保有クレデンシャルを全件返す */
  list(): readonly CredentialLocator[];

  /** credentialId で引く。不在は null */
  findByCredentialId(credentialId: CredentialId): CredentialLocator | null;

  /** 記録（upsert）。既存があれば credentialVersion / usableForLogin / label を上書きする */
  record(locator: CredentialLocator): void;

  /** その credentialId の credentialVersion を1つ進める。進めた後の値を返す */
  advanceCredentialVersion(credentialId: CredentialId): number;

  /** その credentialId の行をすべて消す。「無ければ成功」の冪等操作 */
  deleteByCredentialId(credentialId: CredentialId): void;
}
```

- **到達性の照合は `credentialId` だけを見る。** 写像材料の世代を判定に含めない — 同じクレデンシャルについて複数の写像材料が並存しうるためである。**`record` / `advanceCredentialVersion` / `deleteByCredentialId` はいずれも `credentialId` 単位で、その credential のすべての行に同時に効く**（1つだけ更新すると認証情報側との食い違いが残る）
- **`findByCredentialId` が複数世代の行に当たったときに返すのは最新世代の行である。** 全世代の行は下の単調非減少規則により `credentialVersion` が一致するので、この選択が決めるのは写像材料だけであり、**行から認証情報側へ辿り着く呼び出し元は現行の材料を要求する**
- **`credentialVersion` は `credentialId` 単位で単調非減少である。** `record` は**引数の値と、同じ `credentialId` の全行（対象行だけではない）の既存最大値のうち大きいほうを書く。この規則は既存行の更新だけでなく新規行の作成にも掛かる** — 掛けないと、別世代の行が先に前進した後の記録が古い値の行を作り、世代間で `credentialVersion` が分岐する（分岐すると `advanceCredentialVersion` の「進めた後の値」が一意でなくなり、到達性検査の版照合が実装裁量になる）。**既存行があれば何もしない no-op にしてはならない** — 記録が空振りすると到達性検査が利用者を締め出す
- **`advanceCredentialVersion` は進めた後の値を返し、認証情報側の昇格（`promoteVerifier`）はその戻り値へ揃える**（**冪等ではない** — 呼ぶたびに進むので、saga の再開時に再発行してはならない。`'advanced'` からの再開が版を `findByCredentialId` の読み直しで取る規則の正本は [recovery/index.md](../recovery/index.md)）。 戻り値が一意であることは、`record` の単調非減少が全行の最大に対して取られる（上の規則）ことで保たれる — 同じ `credentialId` の全行は常に同値なので、全行 +1 の後の値は1つである。 `AccountStore.advanceResetVersion` と同じ理由（読み直しと前進を分けると並行実行でずれる）に加えて、**版の採番がこの単一 DO のカウンタに線形化されていることが、同じ credential の2つの行が「同じ `credentialVersion` で違う検証材料を持つ」状態を作れないことの唯一の根拠である** — 認証情報側のローカル +1 で「揃え」を代用してはならない（鍵ローテーション中の並走で同版・異内容が生まれ、移送の正本判定が黙って新しい検証材料を捨てる。[rotation/index.md](../rotation/index.md)）
- **`usableForLogin` / `label` は引数の値でそのまま上書きする**（判定の権威は認証情報側にある）
- **`User.credentials` はこのストアの射影である。** `usableForLogin` が真である行の `credentialId` の異なり数が「ログイン手段の数」であり、`User` の不変条件が数えるのと同じ値である。**射影は `credentialId` で重複を畳んだ集合である** — 世代ごとの行は同じクレデンシャルの別の写像材料にすぎないので、要約は行数を数えない
- エラーケース: DB 例外 → `SystemError(DatabaseError)`

### AiClientConnectionRepository

- 目的: AiClientConnection 集約の永続化と検索

```ts
export interface AiClientConnectionRepository {
  // --- 書き込み（TransactionalRepository と同じ OCC 規約） ---
  insert(connection: ActiveAiClientConnection): void;
  save(connection: AiClientConnection, expectedVersion: ExpectedVersion<AiClientConnection>): void;

  /** 単体取得（設定画面からの失効操作 S-AC-06 等）。不在は null */
  findById(id: AiClientConnectionId): Versioned<AiClientConnection> | null;

  /** 接続一覧（S-AC-06）。connectedAt 降順 */
  listByUserId(): readonly AiClientConnection[];

  /**
   * active な接続のみ取得。外部 AI クライアント（oauth）のトークンによる API 呼び出しの認可検証（認可ミドルウェア）専用。
   * 失効済み・存在しない場合は null（呼び出し側で認可エラーに変換する）
   */
  findActiveById(id: AiClientConnectionId): Versioned<ActiveAiClientConnection> | null;

  /**
   * 有効な bot 接続（kind: "bot" かつ status: "active"）を取得する。高々1件。
   * 無ければ null（bot の入口が認可エラーに変換する。enableBot は作成の要否に使う）
   */
  findActiveBot(): Versioned<ActiveBotConnection> | null;

  /**
   * 最終利用日時のベストエフォート更新（AiClientConnection.recordUsage の永続化用）。
   * OCC を伴わない単独 UPDATE（version は進めない）。並行呼び出しは後勝ち。
   * 対象不在・失敗時も throw せず、呼び出し元の本処理（oauth は API 呼び出し、bot はツール呼び出しの記録）を失敗させない（ログのみ）
   */
  recordUsage(id: AiClientConnectionId, lastUsedAt: Date): void;
}
```

- **`findActiveById` は `userId` を取らない。** AI クライアントトークンは `userId` を自己完結で運ぶので、対象の Durable Object は呼び出し前に確定している
- **失効の権威は本リポジトリが読む `status` である。** 失効を別ストアへ伝播させる経路は存在せず、次のリクエストのガードが直接読む
- **`findActiveBot` はリクエストごとに読み、キャッシュしない**（bot の入口の判定。キャッシュは失効が効かない窓そのものである）。クエリ要件は「種類が `bot` かつ有効」の1条件で、結果は高々1件である
- **`insert` は有効な bot 接続の一意性を確かめない。** 確かめるのは呼び出し側（`enableBot`）で、同じトランザクションの中で `findActiveBot()` が `null` であることを読んでから呼ぶ。2件目の有効な bot 接続を書こうとすると DB の部分一意索引で `SystemError(DatabaseError)` になる（正常系では到達しない）
- `listByUserId` は種類を問わず全件を返す（bot 接続も接続一覧に種類つきで並ぶ）
- エラーケース:
  - `save` の OCC 不一致 → `ConflictError("OPTIMISTIC_LOCK_FAILURE")`（例: 一覧画面の二重解除操作）
  - DB 例外 → `SystemError(DatabaseError)`
  - `findActiveById` は失効済みを `null` として返す。「失効済み」と「存在しない」を区別しない（外部に接続の存在有無を漏らさない）
  - `findById` は不在を `null` として返す（存在の有無も漏らさない）

### PasswordHasher

- 目的: パスワードのハッシュ化と照合。アルゴリズム（Argon2id 等）とパラメータはアダプター実装の責務

```ts
export interface PasswordHasher {
  hash(plain: PlainPassword): Promise<PasswordHash>;
  /** タイミングセーフに照合する */
  verify(plain: PlainPassword, hash: PasswordHash): Promise<boolean>;
}
```

- エラーケース:
  - ハッシュ計算の失敗（リソース不足等）→ `SystemError`
  - `verify` の不一致はエラーではなく `false`（「どちらが誤りか明かさない」メッセージへの変換はユースケース以降の責務）

### PasswordResetTokenPort

- 目的: パスワードリセットトークンの発行・検証・消費（S-AC-07）。トークンの形式・署名・保存方式はアダプターの責務。ドメイン/アプリケーションは不透明文字列として扱う
- **置き場は認証情報側（Identity Directory）である。** `issue` も `verifyAndConsume` も、トークン行が認証情報側にあることから行き先が決まる。**`issue` が `userId` を引数に取ることは置き場の根拠にならない** — トークンから対象を引ける形にしておかないと、リセットリンクを踏んだ未認証リクエストが誰のものか決められないからである

```ts
export interface PasswordResetTokenPort {
  /**
   * リセットトークンを発行する。有効期限の起点として now を受ける。
   * 生トークンと、それを指す tokenId を返す。
   */
  issue(credentialId: CredentialId, now: Date): { token: string; tokenId: string };

  /** どのトークンも指さない tokenId を1つ採る（送らない側の payload 用） */
  mintDecoyTokenId(): string;

  /**
   * トークンを検証し、有効なら消費（使い捨て）して対象を返す。
   * 対象ユーザーに加えて、後続のクレデンシャル変更手続き（beginCredentialChange）が要る
   * 対象クレデンシャルと、その手続きの束縛材料（change_auth_token）を同じ戻り値で渡す —
   * 消費とは別の読みで引き直すと「消費したが束縛材料が取れない」窓が生まれるためである。
   * 無効・期限切れ・使用済みは null
   */
  verifyAndConsume(
    token: string,
    now: Date,
  ): { userId: UserId; credentialId: CredentialId; changeAuthToken: string } | null;
}
```

- **生トークンの形は `${generation}.${bucketIndex}.<secret>` である。** リセットリンクを踏んだ未認証リクエストは、この先頭 2 区画から Identity Directory の bucket を選んで `verifyAndConsume` を届ける（bucket 名は多数の利用者で共有される粒度なので個人を指さない）。`<secret>` は暗号論的乱数で、行にはその導出値（`token_hash`）だけを置く。形はアダプターの責務であり、ユースケースは相変わらず不透明文字列として扱う

- **`issue` は生トークンと `tokenId` の両方を返す。** 生トークンは**アダプターの外へ出るが、ユースケースはこれを読まない・保持しない・どこへも渡さない**（現状の読み手は0件であり、送信時は送信材料 RPC が `tokenId` から導出し直す。**URL の組み立てとメール本文のレンダリングは RPC の側では行わない** — それは `MailSender` アダプターの責務である。下の `MailSender`）。返し続けるのは、payload の必須項目である `tokenId` を同じ戻り値で得るためである — **`tokenId` を返さない形にすると、ユースケースが payload の必須項目を手に入れる経路が無くなる**
- **したがって `token` は「戻り値に居るが読み手が0件の値」である。** ログ・DTO・イベント payload・Queue メッセージのいずれにも載せない。**この禁止は signature が守ってくれないので、実装レビューの確認項目として残す**（`spec/async/index.md`「payload と `terminal_reason` の衛生規則」）
- **`mintDecoyTokenId` は「送らない側」（未登録 / SSO 専用）の payload に置くデコイを採る唯一の口である。** 行を1つも書かず、`verifyAndConsume` で解決できる値も返さない
- **4ケース（登録済み / 未登録 / SSO 専用 / スロットル中）で `tokenId` の生成器が同一であることが契約である。** `issue` が返す `tokenId` と `mintDecoyTokenId` が返す値は、同じ CSPRNG・同じ長さ・同じ符号化で採る。**生成器が割れると、送らない側の payload だけが別の形になり、payload そのものが列挙オラクルになる**
- **`IdGenerator` を使わない。** ユースケースが使える唯一の採番口である `container.idGenerator.next()` は UUIDv7 等の**時刻由来**の値で、`token_id` の生成規則（連番・rowid・時刻由来を使わない。`spec/database/index.md`）と正面から食い違う。デコイ側だけがそれを使うと上記の割れがそのまま起きるので、**両方をこのポートに閉じる**
- **同期契約である。** メソッドが3つに増えても domains/index.md の `Promise` 例外2件（`PasswordHasher` / `MailSender`）は動かない
- **発行は対象クレデンシャル単位である。** 同じクレデンシャルに新しいトークンを発行すると、そのクレデンシャル宛の未使用トークンはすべて置き換わる（古いリンクは以後効かない）
- **クレデンシャルの解除・パスワードの変更でも、そのクレデンシャル宛の未使用トークンは同じトランザクションで無効化する**（解除したのにリセットリンクが生きている状態を作らない）
- エラーケース:
  - 無効・期限切れ・使用済みトークンはエラーではなく `null`（ユースケースが `ValidationError("RESET_TOKEN_INVALID")` 等に変換し、S-AC-07 の「期限切れの場合は再送をやり直せる」表示につなげる）
  - ストア障害 → `SystemError`

### PasswordResetThrottlePort

- 目的: リセット依頼のスロットル窓の判定と計上（S-AC-07）。**「その窓で既に依頼を受け付けたか」を1回の呼び出しで判定し、同時に計上する**
- **置き場は認証情報側（Identity Directory）である。** 窓のキーは対象クレデンシャルではなく canonical 化したメールアドレスから導くので、**未登録の宛先でも成立する**必要がある。物理形は `reset_request_windows`（`spec/database/index.md`）で、UoW コンテキスト側のハンドル名は `resetThrottleStore` である（`resetTokenStore` / `PasswordResetTokenPort` と同じ「ハンドル名とポート名が別」の形）

```ts
export interface PasswordResetThrottlePort {
  /**
   * その窓の最初の依頼なら行を作って true、
   * 既存の窓なら最終依頼時刻だけを更新して false を返す。
   */
  claimWindow(windowKey: string, now: Date): boolean;
}
```

- **メソッドは1つだけであり、これが全数である。** 判定と計上を2メソッドに分けない — 分けると「4ケース（登録済み / 未登録 / SSO 専用 / スロットル中）が一様に落ちる」が2つの呼び出しの組み合わせの性質になり、呼び出し順序を誤ると一様性が静かに壊れる。1メソッドなら**単一の呼び出しの性質**として書ける
- **戻り値の `boolean` が「イベント行を書くか」と「リセットトークンを発行するか」の両方を決める唯一の分岐である。** 発行判断と窓判定は同じ1つの分岐であって、2つの独立した条件ではない
- **`windowKey` は呼び出し側が導出して渡す** — 対象 canonical の全長 HMAC と依頼の窓から決定的に導く（**導出規則の正本は `spec/database/index.md` の `reset_request_windows` の節**）。**クライアントからは受け取らない。** ポートは導出鍵を知らない
- **導出主体は次のとおりである。** `windowKey` は **bucket 選択のために canonical の全長 HMAC を既に計算しているアダプター（Identity Directory の stub を選ぶ側）が、その同じ値を DO facade へプリミティブとして渡し**、ユースケースが窓と合成して組み立てる。**導出鍵はその stub 選択アダプターの中にあり、ユースケースにもポートにも渡らない。** facade が受け取る HMAC は server-side で導出された値であって外部入力ではないので、`AGENTS.md`「Input validation」の第3の検証点にはならない（**クライアントからは受け取らない**）。合成は keyed な再導出を行わない（鍵付きの部分は HMAC 側で済んでいる）ので、`transactionSync` の中に暗号処理を持ち込まない
  - **HMAC を返すドメインポートは足さない。** bucket 選択のために既に計算されている値を捨てて計算し直さないので、本ファイルのポートの数え上げも domains/index.md の `Promise` 例外2件（`PasswordHasher` / `MailSender`）も動かない
  - **「導出鍵が DO の中に無い」は「HMAC の値が DO の中に無い」ではない。** facade が受け取る全長 HMAC は、同じ DO の中で `CredentialMappingRepository.findByEmail` が `credential_mappings` の PK `(kind, hmac)` を引くのにも**同じ値**が使われる（正本は `spec/database/index.md`「窓キーの導出」）。`findByEmail` の signature は `email: Email` のまま動かず、**DO 側は canonical から HMAC を導出せず、facade から受け取った値を使う**
- **窓の長さは引数に現れないが、2層が同じ値を読む。** 呼び出し側は `windowKey` の合成（HMAC + 窓）のために、アダプターは窓行の `expires_at`（窓の終端 + 猶予）の算出のために、それぞれ窓の長さを知る必要がある。**正本は単一の設定値であり、`spec/database/index.md` の `reset_request_windows` の節が持つ**（実値の確定は運用設計が持つ）。**2箇所に別々の定数を置かない** — アダプター側が短いと、まだ有効な窓の行が `sweep-reset-tokens` に消され、`claimWindow` が同じ窓で2度目の `true` を返す（同節が写像鍵の世代跨ぎに限って明示的に許容している破れが、設定ミスで恒常化する）
- **登録の有無に関係なく行を作る。** 行の有無が観測可能な差にならないことが、このポートを置いた理由そのものである
- **同期契約である**（`transactionSync` の中で呼ぶ）。domains/index.md の `Promise` 例外2件は動かない
- エラーケース:
  - ストア障害 → `SystemError`

### MailSender

- 目的: ユーザーへのメール送信。現状はパスワードリセットメールのみ

```ts
export interface MailSender {
  /**
   * リセットリンク（トークン込みURL）を届ける。URL の組み立てはアダプターの責務。
   * providerIdempotencyKey は provider へそのまま渡す二重送信抑止のキー。
   */
  sendPasswordResetMail(
    to: Email,
    resetToken: string,
    providerIdempotencyKey: string,
  ): Promise<void>;
}
```

- **`providerIdempotencyKey` は at-least-once 下で重複メールを止める唯一の機構である。** 配送は少なくとも1回であり、同じ `event.id` が2回届いてどちらも呼び出しガードを通る経路が正常系として存在する（async/index.md）。抑止は配送状態（`status`）ではなくこのキーが担うので、**引数として受け取れない signature では機構そのものが成立しない**
- **値は consumer が組み立てず、送信材料 RPC の応答として発行元 DO から受け取る**（`event.id` から DO 側で決定的に導く。async/index.md）。`outbox_events` の列ではない
- **引数が1つ増えても、非同期ポートの例外は `PasswordHasher` / `MailSender` の2件のまま動かない**（domains/index.md「ポートの同期契約」）。例外の判定基準は「実装できる API が非同期しか無いか」であって引数の数ではない
- **呼ぶのは Alarm ジョブではなく、request Worker の `queue()` ハンドラ（mail consumer）である**。consumer は `identity.passwordResetRequested` のメッセージを受けて発行元 Identity Directory bucket へ**送信材料 RPC** を打ち、応答が `send` のときだけ本ポートを呼ぶ（`nothing-to-send` なら no-op して ack する）。**宛先の復号と生トークンの導出は DO の中に閉じたまま**であり、`to` / `resetToken` は RPC の応答としてのみ consumer に渡り、どこにも永続化されない（async/index.md「送信材料 RPC」）
- **`send` が持つのは宛先・生リセットトークン・`providerIdempotencyKey` の3つである。URL の組み立てとメール本文のレンダリングは本ポートのアダプター（request Worker）の責務**であり、DO はテンプレートも base URL も持たない。**DO の中に閉じるのは復号と HMAC 導出であって、レンダリングではない**（`AGENTS.md` の「CPU-bound work は request Worker」）。上の signature に本文を受け取る引数が無いのはこの帰結である
- **リセット URL の base URL は Worker の設定値（環境変数）だけから取り、リクエスト由来のホスト情報（`Host` / `X-Forwarded-Host` / `Origin` など）からは導かない。** consumer は `queue()` ハンドラで動くので受信リクエストがそもそも存在しないが、規則として書く — 導くと攻撃者が制御するホストへ生トークンを載せたリンクをメールさせられる（リセットリンクのポイズニング）。**リセット画面からの Referer 送出の抑止と、リダイレクト時にトークンを引き継がないことは presentation 側の要件であり、実装が担う。**
- エラーケース:
  - 送信基盤の失敗 → `SystemError`。ただしリセット依頼ユースケースは「登録されていれば送信された」旨のみ返すため（S-AC-07 異常系）、宛先実在性に起因する失敗をユーザー応答に反映してはならない。**依頼の応答は配送の成否を待たない** — 配送は結果整合であり、送信の失敗は Queue の retry → DLQ で扱う
  - **エラーの翻訳時に、宛先・組み立て済み URL・生トークン・provider の応答本文を `SystemError` のメッセージにも詳細にも載せない。ログに載せてよいのは provider 側のステータスと `providerIdempotencyKey` の有無までである**（async/index.md の配送機構3コンポーネントに掛かる許可リストと同じ射程）。**生トークン入りの URL と宛先を実際に保持するのは本アダプターだけである。**

## ドメインイベント

**イベント型を定義するドメインは identity だけである**（全数は [async/index.md](../async/index.md)）。契約の骨格は全ドメイン共通で、domains/index.md「ドメインイベントの契約」が上位の規約を持つ。

### 共通の契約

| 契約 | 形 | 補足 |
|---|---|---|
| `EventId` | 不透明な非空文字列 | 形式（UUIDv7 等）は `IdGenerator` の責務。ドメインは形式を知らない |
| イベント draft | `{ type, payload, occurredAt, aggregateId }` | **`EventId` を持たない。** ドメインが identity-less な draft を返し、アプリケーション層（UoW 実装）が採番して付ける |
| イベント | draft + `{ id: EventId }` | UoW が `outbox_events` へ書く形 |
| ファクトリ / 遷移の戻り値 | `{ entity, eventDrafts }` | **イベントを発行する**ファクトリ / 遷移だけがこの形を採り、状態遷移とイベントの発生を1つの戻り値で表す。**本 spec に該当する遷移は無い** — `registerWithPassword` / `addCredential` / `removeCredential` 等はすべて `): User;` のままであり、memo.md / knowledge.md の「状態遷移は次状態のエンティティだけを返す」も動かない。将来イベントを発行する遷移が現れたときの契約である |

- **ドメインは `IdGenerator` にも時計にも触らない。** `occurredAt` は引数として受けた `now` を使う
- **登録口は UoW コンテキストの `enqueueEvent(drafts)` 1つだけ**であり、ドメインポートではない（domains/index.md）。ユースケースが draft を渡し、`outbox_events` への INSERT は業務データの書き込みと同じ `transactionSync` の中で起きる
- **payload に PII と再利用可能な秘密を載せない。** メールアドレス・生トークン・`userId` は payload にも `terminal_reason` にもログにも出さない（衛生規則の正本は [async/index.md](../async/index.md)）

### identity.passwordResetRequested

| 項目 | 内容 |
|---|---|
| `type` | `identity.passwordResetRequested` |
| 発行点 | `requestPasswordReset` のトランザクション。**その窓での最初の依頼のときだけ、4ケース（登録済み / 未登録 / SSO 専用 / スロットル中）とも必ずちょうど1行**。既に発行済みの窓なら4ケースとも1行も書かない（usecases/identity.md） |
| `aggregateId` | **スロットル窓のキー**（`PasswordResetThrottlePort.claimWindow` に渡した `windowKey`）。4ケースのどれでも同じ導出で決まる唯一の識別子であり、鍵付きハッシュ済みなので原本を含まない。**`credentialId` は使えない** — 未登録の宛先には存在せず、有無が観測可能な差になる |
| payload | `tokenId` / メール種別の**2つだけ**。**宛先 DO の routing key は payload に入れない** — routing key は relay が publish 時に Queue メッセージへ押す項目であって、ドメインの payload ではない（`EventId` と同じ扱い。relay は自分の DO の routing key を自明に知っている）。**Queue メッセージが運ぶ routing key は、発行元 DO 自身の locator である**（Identity Directory では `_meta.self_locator` と同じ `dir:g{世代}:b{番号}` の bucket 名。多数の利用者で共有される粒度なので個人を指さない）。**クレデンシャル単位の内部キー（canonical の全長 HMAC）は載せない** — 窓で切れない仮名になり、`aggregate_id`（窓キー）を外した理由（DLQ 上での宛先相関）をそのまま無効化する（正本は async/index.md「Queue メッセージ」） |
| consumer | mail consumer（1つ。request Worker の `queue()` ハンドラ） |

- **`tokenId` を nullable にしない。** 未登録 / SSO 専用ではトークンが発行されないが、**宛先の有無から独立に生成した不透明値**（トークンと同じ形・同じ長さ）を置く。`NULL` か否かが観測できると payload そのものが列挙オラクルになる。**行の形が4ケースで一字も違わないことが、経路一致の実体である**
- **consumer は payload から送信内容を組み立てない。** 宛先・生リセットトークン・`providerIdempotencyKey` は発行元 DO への送信材料 RPC で取得する（async/index.md）。**本文はこの3つに含まれない** — URL の組み立てとレンダリングは `MailSender` アダプターが行う
- **メール種別の値域は `"password-reset"` の1値であり、これが全数である。** draft ファクトリはこれを union 型で受け、裸の `string` にしない（下の draft ファクトリ）。**現時点でこの値を読んで分岐する主体は無い** — consumer は業務判断を1つも持たず（async/index.md「consumer の一覧と責務」）、送信材料 RPC 側にも今は分岐が無い。載せているのは**2つ目のメール種別が現れたときに送信材料 RPC が分岐する材料**にするためであり、値域を増やす変更は同時に RPC 側の分岐を定めることを条件とする。**payload が「`tokenId` / メール種別の2つだけ」であることは動かさない**
- **他のイベント型を定義しない。** 登録・パスワード変更・ゴミ箱保持期限の変更はいずれも consumer を持たず、`spec/requirements.md` に監査要件も無い。**consumer が存在せず明示的な監査要件も無いイベントは定義しない**（判定規則2 は「独立した consumer へ委譲する」を要求するので、consumer が無いイベントは類型を名乗れない）

#### draft ファクトリ

`identity.passwordResetRequested` は**エンティティ遷移から出ないイベント**である（`requestPasswordReset` は `User` も `CredentialMapping` も遷移させない）。したがって `{ entity, eventDrafts }` の形では出せないので、**draft ファクトリを1本置き、ユースケースはその戻り値を `enqueueEvent` へ渡すだけにする**（domains/index.md「ドメインイベントの契約」）。

```ts
/** メール種別の値域。現状は1値でこれが全数 */
export type MailKind = "password-reset";

export function passwordResetRequestedDraft(input: {
  windowKey: string;
  tokenId: string;
  mailKind: MailKind;
  now: Date;
}): EventDraft; // = { type, payload, occurredAt, aggregateId }（上の共通の契約）
```

- **`type` の文字列・`aggregateId` の選び方・payload の形を決める唯一の場所である。** ユースケースがオブジェクトリテラルで組み立てる形にすると、「4ケースで一字も違わない行」を保証する主体が誰も居なくなる
- `aggregateId` には `windowKey` をそのまま入れる。`occurredAt` には引数の `now` を使う（ドメインは時計にも `IdGenerator` にも触らない）
- **`tokenId` の出所はファクトリの外である** — 送る側は `PasswordResetTokenPort.issue` の戻り値、送らない側は `mintDecoyTokenId()` で、どちらも同じ生成器から採る。ファクトリは受け取った値を検査せず、**形が同一であることの担保はポート側の契約が持つ**
- **`mailKind` は `MailKind` の union で受け、裸の `string` にしない。** 値域は1値なので、型が「4ケースで同じ値が入る」ことをそのまま守る（上の payload 欄）
- **routing key は取らない。** ドメインは自分がどの DO に載っているかを知らない（上の payload 欄）
- **4ケースのどれでも同じ引数の形で呼ぶ。** 呼ぶか呼ばないかを決めるのは `claimWindow` の戻り値だけで、登録有無・認証方式・宛先の存在では分岐しない（usecases/identity.md）

## ユースケース（概要）

詳細は [usecases/identity.md](../usecases/identity.md) が定める。★ は Web UI 専用（human スコープのみに配線し、AI 側の入口（MCP / REST / bot）には配線しない。AI 操作の目録に無い）。identity のユースケースはすべて ★ である（AI クライアントが自分の認可を操作することはない）。

- ★ registerWithPassword — パスワードでアカウント登録（S-AC-01）。メール重複・パスワード要件・メール形式のエラーを含む。同一メールのクレデンシャルが既に存在する場合も `EMAIL_ALREADY_REGISTERED`（自動リンクしない）
- ★ registerOrLoginWithSso — SSO でのログイン。初回は自動でアカウント作成（S-AC-02）。ただし IdP から得たメールが既存アカウントのものと一致する場合は自動リンクせず `EMAIL_ALREADY_REGISTERED` の明示エラーとし、UI はパスワードログインへの導線を示す。**スコープ外なのは「サインイン時の自動リンク」だけ**であり、利用者が設定画面から明示的に開始する SSO 連携の追加は `linkSsoCredential` が担う
- ★ loginWithPassword — メールアドレスとパスワードでログイン（S-AC-03）。失敗理由は特定しない
- ★ logout — セッションの破棄（S-AC-04。セッション自体はアダプター管理）
- ★ requestPasswordReset — リセット依頼。トークン発行とメール送信。登録有無を明かさない（S-AC-07）。**SSO 専用アカウント（メールのクレデンシャルがログイン手段になっていない）にはトークンを発行せずメールも送らない**（未登録メールと同じ扱い。判定は「クレデンシャルの有無」ではなく「パスワードの検証材料の有無」で行う）。レスポンスはいずれの場合も「登録されていれば送信された」旨のみとし、登録有無・認証方式を明かさない（S-AC-07 の情報漏えい防止と同じ扱い）
- ★ executePasswordReset — リセット実行。トークン検証・消費と新パスワード設定（S-AC-07）。トークン検証後の対象クレデンシャルが万一パスワードの検証材料を持たない場合は、防衛的に `BusinessRuleError(IdentityErrorCode.PasswordNotSupported)` とする（requestPasswordReset が SSO 専用アカウントにトークンを発行しないため、正常運用ではこの分岐に到達しない）
- ★ changePassword — ログイン中のパスワード変更。現在パスワードの照合を伴う。パスワードのクレデンシャルを持つアカウントのみ（S-AC-07）
- ★ approveAiClientAuthorization — OAuth 認可の許可。種類 `oauth` の AiClientConnection を作成する（S-AC-05）
- ★ denyAiClientAuthorization — OAuth 認可の拒否。接続は作らず、拒否をアダプターへ伝える（S-AC-05 異常系）
- ★ listAiClientConnections — 接続済み AI クライアントの一覧（S-AC-06）。各接続の種類（`oauth` / `bot`）と最終利用日時を含む
- ★ enableBot — bot の有効化。`findActiveBot()` が `null` なら `AiClientConnection.createBot` で新しい bot 接続を作り、あれば何もしない。失効した bot 接続を戻さない（pages P-15）
- ★ revokeAllAiClientConnections — active な接続を種類を問わずすべて失効させる（bot 接続を含む。リセット完了画面の必須導線。pages P-03）。`revokeAiClientConnection` を一覧の全件へ適用する形だが、部分失敗の扱い（記録して続行し、全体を中断しない）を持つので独立したユースケースとして定義する
- ★ linkSsoCredential — SSO 連携の追加（pages P-13。S-AC-02 エッジケース）。`User.addCredential` の遷移と、認証情報側の予約獲得・確定、`CredentialLocatorStore` への逆引き記録からなる手続きである。追加できるのは `kind: "sso"` の要素だけで、**`unlinkSsoCredential` が解除する対象を作る唯一の経路**である。`sessionEpoch` は進めない
- ★ unlinkSsoCredential — SSO 連携の解除（pages P-03 / P-13）。`User.removeCredential` の遷移と、`CredentialLocatorStore` / 認証情報側の写像の除去からなる手続きである。対象が `kind: "sso"` であることと、最後のログイン手段でないことをドメイン側で検査する
- ★ revokeAiClientConnection — 接続の失効（S-AC-06）。対象 `connectionId` は設定画面からの外部入力だが、引くのは自分の Durable Object の中だけなので `AiClientConnectionRepository.findById(connectionId)` で足りる。不在は NotFound（到達可能性による構造的保証。ユースケース側の `connection.userId` 照合は不要）。取得結果が active なら `AiClientConnection.revoke` → `save`
- ★ changeTrashRetentionDays — ゴミ箱保持期限の変更（S-ST-01）
- ★ getCurrentUser — 現在のユーザー情報の読み取り（設定画面 P-13 とリセット完了画面 P-03 の表示用）。email・**保有クレデンシャルの一覧**（要素は `credentialId` / `kind` / `label` / `usableForLogin`。パスワード変更 UI の表示判定にも使う: `usableForLogin` が真の `kind: "email"` の要素が無ければ非表示 S-AC-07）・trashRetentionDays を返す。人間 UI 専用の読み取りユースケース

補足: getCurrentUser の戻り値は表示用 DTO（view）であり、パスワードの検証材料等の資格情報は含めない。**`provider` / `providerSubject` も返さない**（`label` は provider 名までで subject を含まない）。`email` の取得は認証情報側の原本を本人の自己参照として1件だけ復号する経路であり、一覧表示のために複数件をまとめて復号する経路は開かない。
