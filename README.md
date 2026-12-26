# @peaceroad/markdown-it-cjk-breaks-mod

`@peaceroad/markdown-it-cjk-breaks-mod` is a markdown-it plugin that suppresses line breaks between CJK text and optionally injects spacing after configured punctuation when a break is removed. It is designed for mixed Japanese/CJK + ASCII documents where default newline handling often produces unwanted spaces or breaks.

This package is a fork lineage of [`markdown-it-cjk-breaks`](https://github.com/markdown-it/markdown-it-cjk-breaks) and [`@sup39/markdown-it-cjk-breaks`](https://www.npmjs.com/package/@sup39/markdown-it-cjk-breaks). It keeps the original CJK break suppression behavior, adds the `either` mode introduced by `@sup39`, and extends it with punctuation-spacing controls and softbreak normalization for plugin-heavy markdown-it pipelines.

## Install

```
npm i @peaceroad/markdown-it-cjk-breaks-mod
```

## Quick Start

```js
import MarkdownIt from 'markdown-it';
import cjkBreaks from '@peaceroad/markdown-it-cjk-breaks-mod';

const md = MarkdownIt({ html: true }).use(cjkBreaks);

md.render('あおえ\nうい');
// <p>あおえうい</p>
```

## Options

- `either`  
  Type: `boolean`  
  Default: `false`  
  Remove a break when either side (instead of both sides) is CJK-width (`F/W/H`), still excluding Hangul.  
  Origin: inherited from `@sup39/markdown-it-cjk-breaks`.

The options below are extensions added by this project:

- `normalizeSoftBreaks`  
  Type: `boolean`  
  Default: `false`  
  Split `text` tokens at line endings that an earlier rule folded into the text. Ignore empty `text` tokens when checking the characters on either side of a break. Line feeds decoded from character references stay in the text.
- `spaceAfterPunctuation`  
  Type: `'half' | 'full' | string`  
  Default: disabled  
  Insert spacing at a removed line break after a target sequence. `'half'` => `' '`, `'full'` => `\u3000`.
- `spaceAfterPunctuationTargets`  
  Type: `string | string[] | [] | null | false`  
  Default: `['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':']`  
  Replace the default targets. Set this option to `[]`, `''`, `null` or `false` to disable punctuation spacing, even when `spaceAfterPunctuationTargetsAdd` supplies targets. Break removal still follows the usual rules.
- `spaceAfterPunctuationTargetsAdd`  
  Type: `string | string[]`  
  Default: unset  
  Append target sequences after base resolution.
- `spaceAfterPunctuationTargetsRemove`  
  Type: `string | string[]`  
  Default: unset  
  Remove sequences after applying `spaceAfterPunctuationTargetsAdd`.

## Punctuation Spacing Examples

```js
import MarkdownIt from 'markdown-it';
import cjkBreaks from '@peaceroad/markdown-it-cjk-breaks-mod';

const mdHalf = MarkdownIt({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half'
});

mdHalf.render('こんにちは！\nWorld');
// <p>こんにちは！ World</p>

const mdFull = MarkdownIt({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'full'
});

mdFull.render('こんにちは！\nWorld');
// <p>こんにちは！　World</p>

const mdCustom = MarkdownIt({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['??']
});

mdCustom.render('Hello??\n世界');
// <p>Hello?? 世界</p>
```

## Softbreak Normalization Example

In `**漢**\n字`, markdown-it leaves an empty `text` token between the closing `**` and the soft break. Both visible characters are CJK. With normalization off, the empty token preserves the break even with `either: true`.

```js
import MarkdownIt from 'markdown-it';
import cjkBreaks from '@peaceroad/markdown-it-cjk-breaks-mod';

const source = '**漢**\n字';
const basic = MarkdownIt().use(cjkBreaks, { either: true });
const normalized = MarkdownIt().use(cjkBreaks, {
  either: true,
  normalizeSoftBreaks: true
});

basic.render(source);
// '<p><strong>漢</strong>\n字</p>\n'

normalized.render(source);
// '<p><strong>漢</strong>字</p>\n'

normalized.render('文&#10;abc\n別');
// '<p>文\nabc別</p>\n'
```

## Behavior Notes

- `&#10;`, `&#xA;` and `&NewLine;` produce literal line feeds in the HTML, even when `breaks: true`. Only the Markdown line ending after `abc` is removed in the example above. This distinction also applies with `normalizeSoftBreaks: false`.
- Break suppression follows CSS Text Level 3 style rules used by upstream: ZWSP-adjacent breaks are removed first; otherwise width-class checks are applied with Hangul exclusion.
- Emphasis/strike delimiter parsing is left to upstream markdown-it, including its code-point-aware astral-character flanking checks. This plugin runs later as a core token transform and keeps parity with plain markdown-it whenever no CJK break is removed.
- Adjacent inline characters are read as Unicode code points, not as isolated UTF-16 code units. Astral Han characters such as `𠀋` are treated through their East Asian Width class and therefore participate in CJK break suppression. Emoji/symbols are not treated as Japanese/CJK context unconditionally; only the existing `F`/`W`/`H` width-class rule can make them participate.
- Punctuation targets control spacing after break removal. They do not change which breaks are removed. For example, `Hello??\nWorld` retains the newline even with `either: true` and `??` as a target.
- Inline code, images and standalone tokens from other plugins end a punctuation match. With `either: true` and `spaceAfterPunctuation: 'half'`, `注意！\n$x$` gets a space before the formula, while `注意！$x$\n次` gets no space after it. The math plugin is optional. Without one, markdown-it treats `$x$` as ordinary text.
- With `html: true`, spacing can cross wrapping tags and comments. For example, `<em>注意！</em>\n次` becomes `<em>注意！</em> 次` with the options above. An inline `<img>` behaves like a Markdown image. An explicit `<br>` blocks punctuation spacing on either side. With `html: false`, these tags remain ordinary escaped text.
- If an earlier rule removed a break, the plugin checks the original Markdown before adding missing spacing. An active `softbreak` or `hardbreak` blocks this check. If the source range of a plugin token cannot be verified, recovery stops at that token. For text merged into one token, the content must match the original source with only the newlines removed.

## Compatibility

- Keep `cjk_entity_newlines` before markdown-it's `text_join` rule. Moving `text_join` ahead of it can erase the information needed to distinguish a decoded line feed from a Markdown line ending.
- If another rule changes the text or inline structure after the plugin records these positions, the plugin checks the mapping again. When it cannot verify the positions, it preserves line feeds in the affected text and still processes explicit `softbreak` tokens.
- Module format: ESM (`"type": "module"`).
- The current development and compatibility matrix targets markdown-it 15.
- Runtime: works in Node.js ESM environments and browser/VSCode bundling setups that support ESM dependencies.
- Runtime plugin code uses no Node-only APIs (`fs`, `path`, etc.); those are confined to tests.
- Plugin installation is `first-install-wins`: repeated `.use(cjkBreaks, newOptions)` on the same `MarkdownIt` instance is ignored. Recreate the instance to change options.
- Use `normalizeSoftBreaks: true` when an earlier plugin folds `softbreak` tokens into `text` as line feeds (`\n`). Normalization cannot recover a line ending that another plugin already replaced with a space or deleted.

## Upstream And Credits

- Original: [markdown-it/markdown-it-cjk-breaks](https://github.com/markdown-it/markdown-it-cjk-breaks)
- Fork enhancement (`either`): [@sup39/markdown-it-cjk-breaks](https://www.npmjs.com/package/@sup39/markdown-it-cjk-breaks)
- Current package: [@peaceroad/markdown-it-cjk-breaks-mod](https://github.com/peaceroad/p7d-markdown-it-cjk-breaks-mod)

## License

- markdown-it/markdown-it-cjk-breaks: [MIT](https://github.com/markdown-it/markdown-it-cjk-breaks/blob/master/LICENSE)
- @sup39/markdown-it-cjk-breaks: [MIT](https://www.npmjs.com/package/@sup39/markdown-it-cjk-breaks?activeTab=code)
- @peaceroad/markdown-it-cjk-breaks-mod: [MIT](https://github.com/peaceroad/p7d-markdown-it-cjk-breaks-mod/blob/main/LICENSE)
