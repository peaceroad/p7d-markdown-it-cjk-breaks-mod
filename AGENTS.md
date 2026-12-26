# Working on `@peaceroad/markdown-it-cjk-breaks-mod`

The runtime lives in `index.js`. The development target is markdown-it 15. Keep the runtime independent of markdown-it internals and of the rule order in `@peaceroad/markdown-it-strong-ja`. Coordination between the two plugins belongs in strong-ja. CJK preserves the native `token.attrs` field and has no dependency on `markdown-it-attrs`. Treat `{.x}` as ordinary text unless another plugin consumes it.

## Registration and options

- `cjk_breaks_plugin` guards against a missing `md.core.ruler`. Register `cjk_entity_newlines` before `text_join` and append `cjk_breaks` once per parser. The first successful installation wins. Check the sentinel before reading later options and set it only after registration succeeds. A retry after a failed `push` must reuse the observer.
- Resolve `either`, `normalizeSoftBreaks` and the punctuation options once. `spaceAfterPunctuation` accepts `'half'`, `'full'` or a literal string. If that option is absent, empty or invalid, skip target resolution and source matching.
- The default targets are `['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':']`. Reuse the default configuration when there are no overrides. `spaceAfterPunctuationTargets` replaces the defaults. Apply `spaceAfterPunctuationTargetsAdd` before `spaceAfterPunctuationTargetsRemove`. An explicit `[]`, `''`, `null` or `false` disables targets even when additions are supplied.
- In `endCharMap`, a missing key rejects the ending, `true` matches a standalone code point, and `false` requires a suffix check. The distinct target lengths are UTF-16 lengths in descending order.

## Character references and line breaks

- Before `text_join`, record line feeds (LF) decoded from `text_special` tokens with `info === 'entity'` and `content === '\n'`. Keep positions and spellings local to this render. Moving `text_join` ahead of the observer loses that evidence.
- `scan_text_runs` counts UTF-16 units of text and soft breaks. Verify the whole inline, including the type and content of intervening elements, before using offsets. A soft break folded into text can still match. An empty text token counts as an earlier break only at the recorded position with the same token identity.
- Keep decoded LF as text even when it occupies a token by itself. Use its original spelling only for source comparisons. If a recorded inline can no longer be matched, leave LF in its text alone and continue handling explicit `softbreak` tokens. Never recreate an LF already replaced by another rule.

## Inline processing

1. `cjk_breaks` skips documents without a newline and inline blocks without children or a source newline. Pass the first newline offset in `inline.content` to `process_inlines`. Offsets in `state.src` can differ because of block syntax.
2. With `normalizeSoftBreaks` enabled, split eligible line feeds in text before choosing a spacing path. Preserve the children array and reuse each split token for its first retained segment. Adjust recorded offsets when a segment starts partway through the original text. `clone_split_token` preserves levels, attributes, maps and the metadata prototype. Clear markup and info on synthetic soft breaks.
3. For a single child, run the merged-text check only when the child is text and spacing is enabled, then return. For multiple children, use `is_softbreak` for both explicit breaks and eligible newline-only `text` tokens. Consecutive breaks share the next nonempty text position and width. Keep track of empty text on both sides of the current break.
4. Remove a break next to ZWSP (`\u200b`) before checking width or Hangul. Otherwise, require East Asian width `F`, `W` or `H` on both sides, or on either side with `either` enabled. `classify_width` caches non-ASCII results for one render. An empty string is neutral and `null` excludes Hangul even in `either` mode.
5. With normalization off, intervening empty text preserves the break when both sides qualify. When both sides are required, this boundary lets the loop skip width lookup. In `either` mode a single qualifying side can still remove the break.

## Punctuation spacing

Decide whether to remove a break before checking punctuation targets.

### Live breaks

`spacing_limit` scans backward to the first break or punctuation target. A positive result is the exclusive upper bound for left fragments. Zero keeps the width pass and disables source tracking. A negative result skips the whole pass because there is no soft break or potential spacing edit. Check the last token for a trailing soft break even though it cannot be a left fragment.

Advance the source position on both soft and hard breaks. Account for embedded newlines in image labels, inline HTML and inline titles only when the content matches the raw source. Process link titles at the closing token, after any breaks in the label. Reference titles belong to their definitions.

Keep the width lookahead independent of `inline_role`. Only check intervening elements when a punctuation target matches. Text and standalone leaves (including code, images and plugin tokens) are visible. Wrappers and comments are transparent. Raw HTML line breaks block spacing and consume no source newline of their own. Classify parsed `html_inline` tokens only.

When removing a break after a target, emit the configured string directly for printable ASCII or wide/fullwidth text if the first visible item follows the break. Check unresolved markup against that exact source newline. A live break can establish a boundary before a leaf without a source marker.

### Unaccounted source newlines

An inline element can absorb a newline, or an earlier rule can remove a break. In this case `find_missing_spaces` replaces the tentative insertion list. Match in source order and consume same-line occurrences so they cannot borrow a later newline.

- Keep directly inserted text out of both sides of source matches. When the configured string could match, `process_inlines` records the token indices in `replacements`. Matching by value alone would also exclude genuine source text.
- Skip code spans, raw HTML, image labels and inline link destinations and titles before matching subsequent text. Match whole backtick runs. Use the host's `parseLinkDestination` and `parseLinkTitle` offsets because normalized URLs and decoded titles can differ from the source. Stop once the cursor reaches the last source newline.
- For other standalone tokens with a source marker, use the host's `inline.skipToken` in silent mode during recovery. Keep its state local to the inline block. Stop when the span cannot be verified. Never infer formula syntax from dollar signs in text or use generated output as source.
- `match_wrapped_boundary` follows literal tags in the source to distinguish a break before a wrapper from one after it. Resume at the token and source offsets returned by the matcher so verified tags are consumed once. A newline inside a tag or comment cannot justify spacing.
- `find_spacing_boundary` stops at active soft and hard breaks and ordinary Markdown link closers. A link label cannot establish a newline after the omitted destination syntax. Use visible URL text for `linkify`, literal angle brackets for autolinks, and the delimiter or content for inline code.

The search cursor moves forward within one inline block. Cache an absent left fragment separately from a failed pair. A different right fragment or inline-code alternative may still match. On a cached pair failure, advance past the left fragment just as the full search would.

### Merged text

`apply_single_text_token_spacing` commits edits only if the raw lines concatenate to the entire live token. Entity decoding can move offsets into the middle of a word. While skipping whitespace and closing delimiters, allow a lone low surrogate to join a preceding high surrogate before deciding the suffix.

### Applying queued insertions

Give `apply_space_insertions` sorted, unique indices in the original array. Use descending splices for sparse edits and shift backward once for dense edits. Preserve the children array. Create each space with the following token’s constructor and inherit only its level. Keep `meta.label` on the reference link or image.

## Verification

- Run `npm test`. For behavior changes, add cases under `test/examples-*.txt` and register them in `test/test.js`. Exercise both strong-ja installation orders when coordination is relevant.
- Use `test/examples-entity-newlines.txt` for decoded LF. Cover embedded and standalone references, both normalization settings and `breaks: true`. Use `foldSoftbreaksForTest` to mix real line endings with decoded LF in one text token. Check token identity as well as rendered output.
- For spacing changes, test repeated same-line and newline occurrences in both orders. Use `removeSoftbreaksForTest` and `collapseTextForTest` to exercise the two earlier-rule transformations. The `removed-breaks-repeated-raw-misses` test counts searches and checks that a later valid match survives.
- Repeat spacing cases with multiline markup before and after the boundary. Put identical punctuation and markup inside the code span or image label and in the surrounding text. Include a replacement identical to the following text.
- For performance changes, compare the same inputs against the working version from the start of the pass. `npm run bench` collects fixtures dynamically. Its `sameLineCode` case exercises ordinary parsing. Measure earlier-rule transformations separately and compare token metadata as well as HTML.
