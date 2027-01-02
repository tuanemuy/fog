# Issue #89: Google ログインのボタンに Google のロゴを付ける

## 目的

Google で始めるボタンを、利用者が Google のものだと見分けられるようにし、[Google のブランドガイドライン](https://developers.google.com/identity/branding-guidelines)（2026-07-07 更新）を満たす。

## 要求の項目と AC

| 要求の項目 | AC |
| --- | --- |
| P-01 の Google のボタンに標準の「G」が文字の左に出る | AC-1 |
| P-02 の Google のボタンに標準の「G」が文字の左に出る | AC-1 |
| P-13 の「Google と連携」が、ユーザーの決めたとおりの見た目になる | AC-2 |
| ロゴは Google が配布する今の版で、色と縦横比を変えない | AC-3 |
| ロゴは白い背景に置く | AC-4 |
| 余白・配色・書体がガイドラインに合う | AC-4 |
| ほかの外部ログインのボタンと同じくらい目立つ | AC-5 |
| 読み上げ名が「Google で続行」「Google で登録」「Google と連携」のまま | AC-6 |
| Figma の P-01・P-02 と `fog / Icon / google` が、実装と同じロゴになる | AC-7 |
| `spec/pages/index.md` が Google のボタンの見た目を定める | AC-8 |
| Apple のボタンは変わらない（範囲外） | AC-9 |

| AC | 期待 | 観測方法 |
| --- | --- | --- |
| AC-1 | `/login` と `/signup` の Google のボタンで、20×20px の「G」が文字の左に並ぶ。ほかの provider のボタンには出ない | 自動テスト、`browser` |
| AC-2 | `/settings/login-methods` で Google が未連携のとき、「Google と連携」が P-01 と同じ白いボタンで出る。連携済みなら出ない。押すと「連携中…」になり、ロゴの場所に進行の印が出て、もう一度押しても始まらない。戻ると元に戻る。Apple の連携中は Google のロゴが残る | 自動テスト、`browser` |
| AC-3 | ロゴの画像は 80×80px（表示の4倍）で、Google の配布物（`signin-assets.zip` の `Android + Web/PNG @4x/Light`、文字入りの四角いボタン）の (48, 40) から切り出した 80×80px と、全画素が同じ | コマンド出力（配布物との比較）、自動テスト |
| AC-4 | 背景 `#ffffff`（ホバー・フォーカス・連携中も同じ）、内側の枠線 1px `#747775`、文字 `#1f1f1f`、太さ 500・14px・行の高さ 20px、欧文は Google Sans、和文は Noto Sans JP、ロゴと文字の間 10px。余白の指定は左右 12px で、幅いっぱいのボタンではロゴと文字を中央に寄せる | `browser`（計算後のスタイル、読み込まれた書体、寸法） |
| AC-5 | P-01・P-02 で並ぶ Apple のボタンと、幅・高さが同じ。P-13 でも高さが同じ | `browser`（`SSO_DEV_STUB="true"`） |
| AC-6 | 3 つのリンクの読み上げ名が文言と一致し、ロゴは読み上げられない（連携中の「連携中…」は変更前と同じ） | 自動テスト |
| AC-7 | Figma の P-01・P-02・P-13 の Google のボタンと `fog / Icon / google` が、標準の「G」になる | Figma のスクリーンショット |
| AC-8 | 共通部品の規則に、Google のボタンの見た目とロゴが例外として書いてある | `git diff` |
| AC-9 | Apple のボタンの見た目・文言・リンクは変更前と同じ | 自動テスト、`browser`（`SSO_DEV_STUB="true"`） |

## 文言

| 文言 | 読み手 | 決まり |
| --- | --- | --- |
| Google で続行 | P-01 で外部アカウントを使ってログインする人 | 変えない（`ssoButtonLabel`） |
| Google で登録 | P-02 で外部アカウントを使って登録する人 | 変えない（`ssoButtonLabel`） |
| Google と連携 ／ 連携中… | P-13 でログイン方法を足す人 | 変えない（Figma の画面集） |

## 画面幅

390px（スマホ）と 1280px（PC）。Figma の画面集の 2 つの幅。320px でも文字とロゴが欠けず、横にはみ出さないことを見る。

## スコープ

- 変える: 3 画面の Google のボタン、ボタンの段とトークン、ロゴの画像、書体の依存、`spec/pages/index.md`、`docs/test.md`、Figma
- 変えない: Apple のボタン（#9）、ログイン方法の一覧の行、設定の一覧

## ユーザーの答え

- 見た目は「枠線・文字色・書体も合わせる」。カードの選択肢には、P-13 の「Google と連携」も同じ白いボタンになると書いてある

## 根拠

| AC | 結果 | 根拠 |
| --- | --- | --- |
| AC-1 | PASS | `authForm.dom.test.tsx` の `draws Google's button in its own look with the logo first`。本番ビルドの `/login`・`/signup` を 320・390・1280px で観測 |
| AC-2 | PASS | `credentialList.dom.test.tsx` の `has Google's look and logo on its entry alone`、`links the entry to the provider's start`、`lists the address under the email method`（連携済みなら出ない）。本番ビルドを 320・390・1280px で観測し、2 回押して始まったのは 1 回 |
| AC-3 | PASS | `googleLogo.test.ts`（画素のダイジェスト）。切り出した配布物と画像の画素が一致 |
| AC-4 | PASS | 本番ビルドの 3 画面 × 320・390・1280px で測った。計算後のスタイルは背景 `rgb(255, 255, 255)`（通常・ホバー・フォーカス・連携中）、枠線 `rgb(116, 119, 117)` 1px 内側、文字 `rgb(31, 31, 31)`、500・14px・20px。`document.fonts` で Google Sans の読み込みを確認。ロゴと文字の間は 10px |
| AC-5 | PASS | 本番ビルドにスタブを入れて測った。P-01・P-02 は 320px で 139×53px、390・1280px で 174×53px、P-13 は 290×53px・360×53px・588×53px で、Google と Apple が同じ |
| AC-6 | PASS | `authForm.dom.test.tsx`・`credentialList.dom.test.tsx`（読み上げ名でリンクを引く） |
| AC-7 | PASS | [P-01](https://www.figma.com/design/bSOYdJ9MKO5JyqcRYE8Rjd/fog?node-id=2012-8773)・[P-02](https://www.figma.com/design/bSOYdJ9MKO5JyqcRYE8Rjd/fog?node-id=2012-9435)・[P-13](https://www.figma.com/design/bSOYdJ9MKO5JyqcRYE8Rjd/fog?node-id=2013-30897)・[部品](https://www.figma.com/design/bSOYdJ9MKO5JyqcRYE8Rjd/fog?node-id=2201-44804) のスクリーンショット。差し替えたのは 28 か所 |
| AC-8 | PASS | `spec/pages/index.md` の共通の規則 |
| AC-9 | PASS | `authForm.dom.test.tsx`・`credentialList.dom.test.tsx`（段とロゴの有無）。320・390・1280px の計算後のスタイル |

変異で赤になることを確かめた: 全 provider にロゴを出す／ロゴを消す／ロゴに名前を付ける／連携中の進行の印を消す／Google の段を `secondary` にする／ロゴの色を入れ替える／Google のボタンに画面の段を使う／全 provider に Google の段を使う

変更が届く箇所: `ButtonAnchor` を使っていた `SsoButtons` と `CredentialList`（上のテスト）、`buttonClassName` を使う `Button`・`ButtonAnchor`・`ButtonLink` のほかの段（`button.dom.test.tsx`）、`styles/` のトークン（`lint/designTokens.test.ts`）

Chromium のほかのブラウザでは見ていない。
