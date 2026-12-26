# 文字参照由来の改行の扱い

文字参照 `&#10;`、`&#xA;`、`&NewLine;` から得た改行文字（LF）は、同じ段落に実際の改行があっても、HTML のテキストに残す。`breaks: true` のときも、この LF は `<br>` に変換しない。

## 再現例

cjk-breaks-mod 0.2.1 と 0.2.2 の動作を、markdown-it 15.2.0 と 15.2.1 で比較した。以下はリポジトリのルートで実行する例。コメントは 0.2.2 の結果で、文字列中の `\n` は LF を表す。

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
// '<p><em>例</em>文\nabc別</p>\n'
```

0.2.1 では3つ目の例だけが `<p><em>例</em>文abc別</p>\n` になった。`either: true` で削除するのは `abc` と `別` の間の実改行だけである。

## 保留を見直した理由

markdown-it は文字参照をデコードし、`text_join` で隣接するテキストを結合する。たとえば `文&#10;abc` は `文\nabc` という1つの `text` トークンになる。[CommonMark 0.31.2 の例39](https://spec.commonmark.org/0.31.2/#example-39) でも、文字参照による LF は同じ段落に残っている。

`cjk_breaks` は、原文の `inline.content` に実際の改行がある場合だけ処理する。従来は `normalizeSoftBreaks: true` で `text` 内の LF を一律に分割していたため、別の行が段落に加わると、文字参照による LF まで削除することがあった。

2026年12月26日には、他のプラグインが本文を書き換えた場合に LF の位置を確かめられないため、対応を保留した。その後、`*漢*&#10;*字*\n次` では、既定設定でも強調の間に残った LF だけの `text` を改行と判定し、削除することを確認した。そこで、位置を確認できない場合の扱いを決め、CJK 側で修正した。

## 判定方法と限界

- `text_join` の直前に、markdown-it が文字参照として解析した LF の位置と元の表記を記録する。記録はその解析中だけ保持する。コード内やエスケープされた `&#10;` は対象に含めない。
- `cjk_breaks` でテキストとインライン要素の境界を照合する。先行ルールが `softbreak` をテキスト内の LF に変えていても、照合できれば、`normalizeSoftBreaks: true` でその改行だけを分割できる。句読点後の空白を入れる位置を原文と照合するときには、記録した文字参照の表記を使う。
- 記録した位置を確認できない場合は、そのインラインの `text` 内の LF を保持し、残っている `softbreak` は通常どおり処理する。この場合、他のプラグインがテキストに移した実改行も残りうる。
- 記録より前に文字参照の情報が失われた場合や、他のプラグインがすでに LF を空白に置き換えた場合は、元の文字を推測して復元しない。
