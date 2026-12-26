# 文字参照由来の改行の扱い

**2026-12-26 時点で対応を保留。** `&#10;` などから生成された改行文字（LF）が、同じ段落に実際の改行があると消える場合がある。既知の制約として記録し、プラグインの処理とオプションの既定値は維持する。

## 再現例

cjk-breaks-mod 0.2.1 と markdown-it 15.2.0、15.2.1 の組み合わせで確認した。以下はリポジトリのルートで実行する例。文字列中の `\n` は LF を表す。

```js
import MarkdownIt from 'markdown-it';
import cjkBreaks from './index.js';

const md = new MarkdownIt().use(cjkBreaks, {
  either: true,
  normalizeSoftBreaks: true
});

md.render('*例*文&#10;abc');
// '<p><em>例</em>文\nabc</p>\n'

md.render('*例*文&#10;abc\n\n別');
// '<p><em>例</em>文\nabc</p>\n<p>別</p>\n'

md.render('*例*文&#10;abc\n別');
// '<p><em>例</em>文abc別</p>\n'
```

3つ目の例では、`abc` の後ろの改行に加えて、`文` の後ろの `&#10;` 由来の LF も消える。`&#xA;` や `&NewLine;` でも同じ結果になる。

## 保留した理由

markdown-it の `text_join` が隣接するテキストを結合すると、`文&#10;abc` は `文\nabc` という1つの `text` トークンになり、LF の出所を示す情報が失われる。今回の調査では、markdown-it の処理に不具合は確認できなかった。

`cjk_breaks` は原文の `inline.content` に実際の改行がある場合だけ、そのインラインを処理する。そこで `normalizeSoftBreaks` が有効だと、`text` 内の LF も `softbreak` に変換され、改行削除の対象になる。正規化を無効にしても、`*文*&#10;*a*\n別` のように LF だけの `text` が残る場合は改行として扱われる。

`text_join` の前に文字参照の位置を記録する方法も試した。他のプラグインが本文を書き換えると位置を照合できない場合があり、ルールの実行順にも依存する。現時点では、この仕組みの追加を見送る。

## 再検討の目安

実際の利用で支障が報告されたときや、markdown-it で結合後も LF の出所を確認できるようになったときに再検討する。その際は、文字参照由来の LF を保持しながら、他のプラグインが `text` にまとめた実改行を引き続き正規化できるかを確認する。
