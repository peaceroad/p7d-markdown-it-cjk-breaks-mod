# Working on `@peaceroad/markdown-it-cjk-breaks-mod`

The runtime lives in `index.js`. The development target is markdown-it 15. Keep the runtime independent of markdown-it internals and of the rule order in `@peaceroad/markdown-it-strong-ja`. Coordination between the two plugins belongs in strong-ja.

## Registration and options

- `cjk_breaks_plugin` guards against a missing `md.core.ruler` and installs one `cjk_breaks` core rule per parser. The first successful installation wins. Check the sentinel before reading later options and set it only after registration succeeds.
- Resolve `either`, `normalizeSoftBreaks` and the punctuation options once. `spaceAfterPunctuation` accepts `'half'`, `'full'` or a literal string. If that option is absent, empty or invalid, skip target resolution and source matching.
- The default targets are `['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':']`. Reuse the default configuration when there are no overrides. `spaceAfterPunctuationTargets` replaces the defaults. Apply `spaceAfterPunctuationTargetsAdd` before `spaceAfterPunctuationTargetsRemove`. An explicit `[]`, `''`, `null` or `false` disables targets even when additions are supplied.
- In `endCharMap`, a missing key rejects the ending, `true` matches a standalone code point, and `false` requires a suffix check. The distinct target lengths are UTF-16 lengths in descending order.

## Inline processing

1. `cjk_breaks` skips documents without a newline and inline blocks without children or a source newline. Pass the first newline offset in `inline.content` to `process_inlines`. Offsets in `state.src` can differ because of block syntax.
2. With `normalizeSoftBreaks` enabled, split newlines embedded in text before choosing a spacing path. `append_split_text_token` reuses the original token for one retained segment. Preserve levels, attributes, maps and the metadata prototype when cloning. Clear markup and info on synthetic soft breaks.
3. For a single child, run the merged-text check only when the child is text and spacing is enabled, then return. For multiple children, the loop handles `softbreak` and newline-only `text` tokens. Consecutive breaks share the next nonempty text position and width. Keep track of empty text on both sides of the current break.
4. Remove a break next to ZWSP (`\u200b`) before checking width or Hangul. Otherwise, require East Asian width `F`, `W` or `H` on both sides, or on either side with `either` enabled. `classify_width` caches non-ASCII results for one render. An empty string is neutral and `null` excludes Hangul even in `either` mode.
5. With normalization off, intervening empty text preserves the break when both sides qualify. When both sides are required, this boundary lets the loop skip width lookup. In `either` mode a single qualifying side can still remove the break.

## Punctuation spacing

Decide whether to remove a break before checking punctuation targets.

### Live breaks

Advance the source position on both soft and hard breaks. When removing a break after a target, emit the configured string directly for printable ASCII or wide/fullwidth text. Check unresolved markup against that exact source newline. An intervening code span or image ends the preceding punctuation match.
### Unaccounted source newlines

A code span can absorb a newline, or an earlier rule can remove a break. In this case `find_missing_spaces` replaces the tentative insertion list. Match in source order and consume same-line occurrences so they cannot borrow a later newline. `find_spacing_boundary` stops at active soft and hard breaks. Use visible URL text for `linkify`, literal angle brackets for autolinks, and the delimiter or content for inline code.
The search cursor moves forward within one inline block. Cache an absent left fragment separately from a failed pair. A different right fragment or inline-code alternative may still match. On a cached pair failure, advance past the left fragment just as the full search would.
### Merged text

`apply_single_text_token_spacing` commits edits only if the raw lines concatenate to the entire live token. Entity decoding can move offsets into the middle of a word. While skipping whitespace and closing delimiters, allow a lone low surrogate to join a preceding high surrogate before deciding the suffix.
### Applying queued insertions

Give `apply_space_insertions` sorted, unique indices in the original array. Use descending splices for sparse edits and shift backward once for dense edits. Preserve the children array. Create each space with the following token’s constructor and inherit only its level. Keep `meta.label` on the reference link or image.

## Verification

- Run `npm test`. For behavior changes, add cases under `test/examples-*.txt` and register them in `test/test.js`. Exercise both strong-ja installation orders when coordination is relevant.
- For spacing changes, test repeated same-line and newline occurrences in both orders. Use `removeSoftbreaksForTest` and `collapseTextForTest` to exercise the two earlier-rule transformations. The `removed-breaks-repeated-raw-misses` test counts searches and checks that a later valid match survives.
- For performance changes, compare the same inputs against the working version from the start of the pass. `npm run bench` collects fixtures dynamically. Its `sameLineCode` case exercises ordinary parsing. Measure earlier-rule transformations separately and compare token metadata as well as HTML.
