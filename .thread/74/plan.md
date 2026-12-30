# Issue #74: OG画像の背景とAndroidのアイコンを新しいデザインに合わせる

## 目的

OG画像の地の色を今のデザインの `#efedec` にそろえ、Androidのホーム画面でアイコンが端末の形に切り抜かれるようにする。

## 要求の項目と AC

| 要求の項目 | AC |
| --- | --- |
| OG画像の背景が `#efedec` になる | AC-1 |
| OG画像のロゴと文字の形・配置が変わらない | AC-2 |
| OG画像が 1200×630 のまま | AC-1 |
| Androidで、アイコンが端末の形に合わせて切り抜かれる | AC-3、AC-6 |
| 切り抜かれてもロゴが欠けない | AC-4、AC-6 |
| ファビコン・iPhone用のアイコン・通常のアイコンの見た目が変わらない | AC-5 |

| AC | 期待 | 観測方法 |
| --- | --- | --- |
| AC-1 | `/og-image.png` は 1200×630 で、背景が `#efedec` | 自動テスト、`browser` |
| AC-2 | 変更前の画像と、ロゴと文字の範囲・画素ごとの覆い率が一致する（差 0.5% 未満） | コマンド出力（変更前後の比較）、自動テスト、`browser` |
| AC-3 | Chrome が読む manifest に `purpose: maskable` のアイコンが 192 と 512 で載り、画像は端まで不透明 | 自動テスト、`browser`（CDP `Page.getAppManifest`） |
| AC-4 | ロゴが maskable の安全域（中心から半径 40% の円）に収まり、円・角丸・しずく形で切り抜いても欠けない | 自動テスト、`browser` |
| AC-5 | `favicon.ico`・`favicon.svg`・`apple-touch-icon.png`・`icon-192.png`・`icon-512.png` の中身と、それを指すリンク、manifest の purpose なしの 2 件が変わらない | コマンド出力（`git diff`）、`browser` |
| AC-6 | Android の実機のホーム画面で、アイコンが端末の形に切り抜かれ、ロゴが欠けない | 実機。このセッションでは確かめられないので、ユーザーの指示に従い未確認と PR に書く |

## 文言

利用者に見せる文言は変えない。

## 画面幅

画面は変えない。画像とアイコンは寸法が固定で、画面幅に依らない。

## スコープ

- 変える: `apps/web/public/og-image.png`、`apps/web/public/site.webmanifest`、それを固定するテストとその依存（`sharp`）、`docs/test.md` のテストの一覧
- 変えない: アイコンの画像、ロゴの大きさ

## ユーザーの答え

- 画面での確認はこのセッションの Chrome で行い、実機でしか確かめられないものは未確認と PR に書く。AC-6 が未観測でも Ready for review に進める
- main へのマージはしない

## 根拠

| AC | 結果 | 根拠 |
| --- | --- | --- |
| AC-1 | PASS | `publicAssets.test.ts` の `og-image.png`。Chrome で読んだ大きさは 1200×630、(0,0)・(600,300)・(1199,629) は `rgb(239,237,236)` |
| AC-2 | PASS | 変更前後の全画素の比較。ロゴと文字の範囲はどちらも x 389–828、y 250–393、覆い率の差は 0.5% 未満。ロゴと文字は `publicAssets.test.ts` の `holds the lockup as it was drawn` が固定 |
| AC-3 | PASS | `publicAssets.test.ts` の `offers both icons as they are and for masking`。Chrome の `Page.getAppManifest` は `/login` からエラーなしで manifest を読み、`Page.getInstallabilityErrors` は確認用のシークレットウィンドウに由来する `in-incognito` だけを返した |
| AC-4 | PASS | `publicAssets.test.ts` の `survives any mask`。Chrome で 192・512 を円・角丸・しずく形・安全域の円に切り抜いて表示し、ロゴが欠けない |
| AC-5 | PASS | `git diff` で `apps/web/public` の変更は `og-image.png` と `site.webmanifest` の追加行だけ。Chrome で 5 つの画像が表示され、`/login` のリンクは変更前と同じ |
| AC-6 | 未確認 | Android の実機が要る |

変異で赤になることを確かめた（`publicAssets.test.ts`）:

- OG画像: 変更前の画像に戻す／高さを 629 にする／無地にする／地を `#eeeceb` にする／「o」を消す／「g」の穴を前の色にする／橙の点を黒くする／2px ずらす／全体を透明にする／`gAMA`・`cHRM`・`cICP`・`eXIf` のどれかを付ける
- manifest とアイコン: maskable の項目を消す／ロゴを安全域の外まで拡大する／アイコンの角を透明にする／manifest の寸法を画像と食い違わせる／maskable の `type` を `image/foo` にする／`src` を別ホストに解決される `//icon-192.png` にする

OG画像を画素だけの 16bit や RGBA で保存し直した場合と、manifest の項目の順を逆にして `"purpose": "any"` を明記した場合は緑のまま。

変更が届く箇所: `apps/web/app/presentation/head.ts` の `og:image`・`twitter:image` と、`apps/web/app/routes/__root.tsx` の manifest のリンク。どちらもパスは同じで、Chrome で `/login` の出力と配信を確かめた。

自動検証: `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`vitest run --project unit publicAssets` が通る。
