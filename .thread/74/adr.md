# 設計判断

## 通常のアイコンの画像を maskable にも使う

- 案: maskable 用の画像を別に作る／同じ画像を maskable としても載せる
- 選んだ案: 同じ画像を載せる
- 理由: 今の `icon-192.png`・`icon-512.png` は端まで不透明な地で、ロゴが安全域に収まる（`apps/web/app/presentation/__tests__/publicAssets.test.ts` が固定）。別に作っても同じ絵になる

## maskable を別の項目として並べる

- 案: 既存の 2 件を `"purpose": "any maskable"` にする／maskable の 2 件を足す
- 選んだ案: 2 件を足す
- 理由: `any maskable` の併記は Chrome の DevTools が警告する書き方。分ければ既存の 2 件に触れずに済む

## テストの画像の読み取りに `sharp` を使う

- 案: テストの中で PNG を復号する／`sharp` を devDependency に足す
- 選んだ案: `sharp`
- 変更前の案: 16bit の PNG だけを読む復号をテストに書いていた
- 理由: 保存形式を変えただけでテストが落ちる。`sharp` は `wrangler` の依存として lockfile に入っている版を使う

昇格: なし
