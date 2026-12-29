# テストケース: unlinkSsoCredential

[usecases/identity.md](../../usecases/identity.md) の unlinkSsoCredential に対するテストケース。書き込みはユーザー単位設定側（User Data DO）と認証情報側（Identity Directory）の2つの物理境界にまたがるので、順序と中間状態で利用者に何が観測されるかも対象に含める。**解除対象を作る唯一の経路は `linkSsoCredential` である**ため、正常系の前提はいずれも連携済みの状態から始める。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| パスワード登録のアカウントが `linkSsoCredential` で SSO を連携済み（`kind: "sso"` と `kind: "email"`（`usableForLogin: true`）の2件を持つ） | SSO の `credentialId` を指定して解除する | `User.credentials` から当該要素が消えて `version` が +1 され、`CredentialLocatorStore.deleteByCredentialId` で逆引きが消え、`AccountStore.advanceSessionEpoch` が呼ばれる。認証情報側では写像行とそのクレデンシャル宛のリセットトークン行が消える。正常終了（`void`） | |
| SSO 連携の解除が完走した。IdP のメールアドレスは元のアカウントの登録メールと同じ | 同じ SSO 主体でサインインする | 未登録の主体の初回登録として扱われ、メールの予約に敗れて `ConflictError("EMAIL_ALREADY_REGISTERED")`。元のアカウントにはログインできない | |
| SSO 連携の解除が完走した。IdP のメールアドレスはどのアカウントにも登録されていない | 同じ SSO 主体でサインインする | 新しいアカウントが作られ、`isNewUser: true` が返る。元のアカウントにはログインできない | |
| SSO 連携を解除した | 解除前に確立していた別セッションでリクエストを送る | `sessionEpoch` が前進しているため次のリクエストで失効する | |
| リセット完了画面（P-03）で SSO 連携を解除した | 同じ画面から続けて「すべての接続を解除」を実行し、タイムラインへ進む | 再ログインを挟まずに実行できる（世代の前進のあとに確立し直したセッションで動く） | |
| ユーザー単位設定側の手順は完了したが、認証情報側の `deleteMapping` が未了（中間状態） | 同じ SSO 主体でサインインする | `ValidationError("INVALID_CREDENTIALS")`。逆引きが先に消えているので到達性検査が拒否する（「解除したのにログインできる」は起きない。壊れる向きは片方向に固定されている） | |
| ユーザー単位設定側の手順は完了したが、認証情報側の `deleteMapping` が基盤障害で失敗した | 解除の結果と、続くリクエストを確認する | 解除は `SystemError` を返し、本人のセッションは確立し直されない。続くリクエストは未認証になる。ログインし直すと、解除した SSO は一覧に無い | |
| 認証情報側の `deleteMapping` が一度成功した | `sweep-orphan-mapping` が同じ手続きの `deleteMapping` をもう一度発行する | 「無ければ成功」の冪等操作として正常終了する | |
| `linkSsoCredential` を2回実行して `kind: "sso"` を2件持ち、`kind: "email"`（`usableForLogin: true`）も持つアカウント | 片方の SSO を解除する | 解除に成功する（`usableForLogin` が真の要素が残るため） | |
| `kind: "email"` の `credentialId` を指定する | 解除する | `BusinessRuleError(LastCredentialRemoval)`（`User.removeCredential` は `kind: "sso"` しか受けない）。メールクレデンシャルの解除経路は存在しない | |
| `kind: "sso"`（`usableForLogin: true`）1件と `kind: "email"`（`usableForLogin: false`。一意性の予約としてだけ置かれた要素）を持つ SSO 専用アカウント | SSO を解除する | `BusinessRuleError(LastCredentialRemoval)`。数えるのは要素数ではなく `usableForLogin` が真である要素の `credentialId` の異なり数なので、メール要素は残るログイン手段として数えない | |
| ログイン済みユーザー | クレデンシャル集合に存在しない `credentialId` を指定して解除する | `NotFoundError("CREDENTIAL_NOT_FOUND")` | |
| セッションの `userId` に対応するユーザーが不在 | 解除する | `NotFoundError("USER_NOT_FOUND")` | |
| — | `credentialId` に空文字・空白のみを指定して解除する | `BusinessRuleError`（`CredentialId.create` 生成時バリデーション） | |
| `UserSettingsRepository.save` で DB 例外が発生する | 解除する | `SystemError`。トランザクションはロールバックされ、逆引きも写像も消えない | |
| 中間状態のまま前進不能が確定した | 一様な終端に落ちる | 終端に至った事実が記録として残り、運用へエスカレーションされる。**この操作には巻き戻しが無い** — 解除はユーザー単位設定側で既に確定しており、前進（削除の再試行）そのものが回収だからである。**したがって終端後は認証情報側の写像行が残り、その SSO 主体を再連携できないまま operator の受け口（ジョブの再投入）を待つ。** ログインは到達性検査が拒否し続けるので認可はどの向きにも開かない（[recovery/index.md](../../recovery/index.md)） | |
| `linkSsoCredential` で連携済みのアカウント | 解除を実行する | 逆引きを消す**前に**、その `credentialId` の写像材料が**全世代分**手続きの記録へ退避され、同じトランザクションで `sweep-orphan-mapping` が投入される。**これが本ジョブの唯一の投入点**であり、投入が無いと認証情報側に残った写像が回収されず同じ SSO 主体を二度と連携できなくなる（1世代分だけ控えると回収されない世代が残る） | |
