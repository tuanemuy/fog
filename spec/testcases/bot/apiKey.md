# テストケース: apiKey

[domains/bot.md](../../domains/bot.md)「ApiKeyStore」「ModelPreferenceStore」「LlmProviderClient」に対するテストケース。**どのユースケースにも属さない、ブラウザで決まる規則のテストである** — bot の有効化（bot 接続を作る側）は [identity/enableBot.md](../identity/enableBot.md) が持つ。

**観測の前提。** プロバイダの API はテスト用の応答に差し替え、`listModels` の結果と生成 API の応答を前提で決める。「キーがある」は、`ApiKeyStore.get` がその利用者・プロバイダでキーを返すことを指す。

| 前提条件 | 操作 | 期待結果 | 実装ステータス |
|---|---|---|---|
| 利用者 U は Anthropic のキーを持っていない | キーを入力し、外部送信への同意をしないで登録を終える | キーは登録されず、U の Anthropic のキーは無い | |
| 利用者 U は Anthropic のキーを持っていない | 空のキー（空白だけのものを含む）で登録する | キーは登録されず、`listModels` は呼ばれない。入力し直して登録できる | |
| 利用者 U は Anthropic のキーと、そのキーに添えた同意を持っている | 新しいキーを入力して登録し直す | 同意は求められず、`listModels` が成功すると新しいキーが記録済みの同意を添えて保存される | |
| 利用者 U が Anthropic のキーを入力して同意した。`listModels` は `invalidKey` を返す | 登録する | `put` は呼ばれず、U の Anthropic のキーは無い。理由はキーが無効であることとして示される | |
| 利用者 U が OpenAI のキーを入力して同意した。`listModels` は成功するが、モデルファミリーの許可リストに当たるモデルが1件も無い | 登録する | `put` は呼ばれず、U の OpenAI のキーは無い。理由は会話に使えるモデルが無いこととして示される | |
| 利用者 U が Anthropic のキーを入力して同意した。`listModels` は許可リストに当たるモデルを含む一覧を返す | 登録する | U の Anthropic のキーがあり、`listProviders(U)` に `anthropic` が入る。モデルの選択肢は許可リストに当たるものだけである | |
| 利用者 U はキーを持たず、bot は有効でない。`listModels` は成功し、1回目の `enableBot` は通信に失敗する | 使い始める手順を終え、続けて有効にする操作だけをやり直す | 1回目のあと、U のキーはあり、bot は無効のままである。2回目は `listModels` もキーの入力も求めずに `enableBot` が呼ばれ、bot が有効になる | |
| 利用者 U はキーを持たず、bot は有効でない。`listModels` は `invalidKey` を返す | 使い始める手順でキーを入力する | キーは登録されず、`enableBot` は呼ばれない | |
| 利用者 U の Anthropic のキーがあり、会話でモデル M1 を選んでいる。いまの `listModels` は `invalidKey` を返す | モデルを選び直す | `listModels` が呼ばれ、選んでいるモデルは M1 のまま変わらない。理由はキーが無効であることとして示される | |
| 利用者 U の Anthropic のキー K1 がある | 別のキー K2 で登録し直す（`listModels` は成功する） | U の Anthropic のキーは K2 で、K1 は残らない | |
| 利用者 U の Anthropic のキーがある | U のセッションを失効させ、パスワードをリセットし、bot 接続を失効させてから、U で再びログインする | U の Anthropic のキーはそのまま読める | |
| 利用者 U の Anthropic と OpenAI のキーがある | U がログアウトする | U のキーはどちらも無く、`listProviders(U)` は空 | |
| 同じブラウザで、利用者 U の Anthropic のキーがあり、U が前回選んだモデルは M1。利用者 V はこのブラウザでモデルを選んだことが無い | U がログアウトし、V でログインして新しい会話を始める。続けて V がログアウトし、U で再びログインして新しい会話を始める | V の新しい会話でも、再びログインした U の新しい会話でも、モデルは選ばれていない（`ModelPreferenceStore.get` は V にも U にも `null`）。前回選んだモデルは利用者で区切られ、ログアウトでキーと一緒に消える | |
| 同じブラウザで、利用者 U の Anthropic のキーがある | 利用者 V でログインして、V の Anthropic のキーを読む | `get(V, "anthropic")` は `null`。U のキーは返らない | |
| 利用者 U の Anthropic のキーがある。承認モードは `neverAsk` | メッセージを送り、bot がツールを1件実行して返事を終える | ブラウザから fog のサーバーへのどのリクエストにもキーが含まれない | |
| 利用者 U の OpenAI のキーがある。生成 API の応答はブラウザから読めない失敗で、`listModels` は 401 を返す | メッセージを送る | ターンは `invalidKey` で失敗し、キーが無効であることとして示される | |
| 利用者 U の OpenAI のキーがある。生成 API の応答はブラウザから読めない失敗で、`listModels` は成功する | メッセージを送る | ターンは `network` で失敗し、ネットワーク障害として示される | |
| 利用者 U の Anthropic のキーがある。生成 API は、キーに権限が無いことを示す 403 を返す | メッセージを送る | ターンは `invalidKey` で失敗し、キーが無効であることとして示される | |
| 利用者 U の Anthropic のキーがある。生成 API は、選んだモデルが見つからないことを示す 404 を返す | メッセージを送る | ターンは `providerUnavailable` で失敗し、プロバイダの障害として示される | |
| 利用者 U の Anthropic のキーがある。生成 API は本文を途中まで流し、安全上の理由による拒否で終わる | メッセージを送る | ターンは `invalidResponse` で失敗し、発言は会話に残らない | |
| 利用者 U の Anthropic のキーがある。会話に要約があり、送るメッセージは bot の発言から始まる | 要約と `omitsOlderMessages: true` を渡して `streamTurn` を呼ぶ | プロバイダへのリクエストのメッセージは利用者の役のターンから始まり、そのターンは要約、より前のメッセージを省いた印の順に持つ。bot の発言はそのあとに続く | |
| 利用者 U の Anthropic のキーがある。会話の bot の発言は `search` の T1（`completed`）を持つ | `tools` を空にして `streamTurn` を呼ぶ（要約・タイトルの生成） | プロバイダへのリクエストはツールの定義もツールの呼び出し・結果の要素も持たず、T1 の呼び出しと結果はテキストとして含まれる | |
| 利用者 U の Anthropic のキーがある。会話の bot の発言は、理由「まだ消さない」で拒否された T1（`rejected`）と、`TARGET_CHANGED_WHILE_AWAITING` で失敗した T2（`failed`）を持つ | ツールを渡して `streamTurn` を呼ぶ | プロバイダへのリクエストは T1 と T2 の結果を1件ずつ持ち、T1 の結果は拒否と理由を、T2 の結果は失敗とそのエラーを伝える | |
| 利用者 U の Anthropic のキーがある | 登録し直しでモデル一覧を読み、続けてメッセージを送る | `listModels` と `streamTurn` のどちらのリクエストにも `anthropic-dangerous-direct-browser-access: true` が付く | |
| bot の画面を開いている | 応答の CSP を読み、ページから自オリジンと、登録したすべての `LlmProviderClient` 実装の `apiOrigin` 以外のオリジンへ fetch する | CSP の `connect-src` は自オリジンとそれらの `apiOrigin` だけで、ほかのオリジンへの fetch はブラウザが拒否する | |
