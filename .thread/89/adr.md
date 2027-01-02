# Issue #89 の設計判断

## ADR-001: ロゴは PNG で持つ

- Context: Google の配布物は SVG と PNG。SVG の「G」は `foreignObject` の中の CSS の `conic-gradient` と、ぼかした楕円で描かれている
- Decision: 配布物の SVG からボタンの地と枠線を除き、20×20 の枠で切り出して、地が透明な 80×80px の PNG にする
- Consequences: 描画がブラウザの `foreignObject` の対応に左右されない。Google がロゴを変えたら、画像とテストのダイジェストを作り直す

## ADR-002: Google の見た目をボタンの段にする

- Context: ボタンの見た目は `Button/styles.ts` の段だけが決め、画面から `className` で変えられない。Google のボタンは色・書体・間隔のどれも既存の段と違う
- Decision: 段 `google` と、値の出どころが Figma ではないトークンの組を足す。provider から段とロゴを選ぶのは `ProviderButton` だけにする
- Consequences: 3 画面のどこでも同じ見た目になる。ホバーは背景を変えず枠線を濃くする。ガイドラインがロゴを白い背景に置くよう求めているため

## ADR-003: P-13 の Apple のボタンは黒のままにする

- Context: P-13 では Google が白、Apple が黒になる。ガイドラインは Google のボタンをほかの外部ログインと同じくらい目立たせるよう求める。本番に Apple のボタンは無い
- Decision: この Issue では Apple のボタンを変えない
- Consequences: #9 で Apple を出すときに、P-13 の 2 つの見た目をそろえる必要がある

## ADR-004: 余白と高さ

- Context: ガイドラインは文字の幅に合わせたボタンで、左 12px・間 10px・右 12px を示す。fog の外部ログインのボタンは列の幅いっぱいに広がる
- Decision: 余白の指定は 12px と 10px にし、ロゴと文字を中央に寄せる。上下の余白は、行の高さが 1px 違うほかのボタンと高さがそろう値にする
- Consequences: 320px で Apple と並ぶと、文字の左右の余白が 12px より狭くなる。この並びは開発用のスタブでだけ起きる
