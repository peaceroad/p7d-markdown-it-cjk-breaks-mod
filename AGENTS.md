# Agents note for @peaceroad/markdown-it-cjk-breaks-mod

This repository powers the `markdown-it-cjk-breaks` plugin. The notes below focus on the runtime workflow inside `index.js`.

## Core processing pipeline (`index.js`)
1. **Option resolution**
   - `resolve_punctuation_space_option` normalizes `spaceAfterPunctuation` (`'half'`, `'full'`, or literal strings). When unset or invalid, spacing logic is skipped.
   - `resolve_punctuation_targets` builds a deduplicated lookup set (tracking the longest target length) based on defaults or `spaceAfterPunctuationTargets` (which replaces defaults), then applies `spaceAfterPunctuationTargetsAdd` and `spaceAfterPunctuationTargetsRemove`; it returns `null` when targets are explicitly disabled (`[]`, `null`, or `false`). Defaults are `['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':']`, and when no target overrides are present the cached default config is reused.
   - Context (`ctx`) stores derived booleans such as `either`, `normalizeSoftBreaks`, and `considerInlineBoundaries` (true only when `normalizeSoftBreaks` is false), plus cached punctuation data (`punctuationSpace`, `punctuationConfig`). `punctuationConfig` carries `maxLength`, an `endCharMap` for fast last-character short-circuit checks, and pre-sorted `lengths` to avoid unnecessary suffix scans.
2. **Rule registration**
   - `cjk_breaks_plugin` guards against missing `md.core.ruler`, installs at most one core rule named `cjk_breaks` per `MarkdownIt` instance, and uses first-install-wins semantics for repeated `.use(...)` calls on the same instance. The install sentinel is set only after rule registration succeeds. All heavy lifting happens during this pass over inline tokens.
   - The current development and compatibility matrix targets markdown-it 15. Runtime code still obtains token constructors from live tokens instead of importing markdown-it internals.
3. **Inline preprocessing**
   - For each inline token list, `process_inlines` optionally calls `normalize_text_tokens`, rebuilding token lists to split newline-containing text nodes back into `softbreak` tokens so downstream logic has consistent boundaries.
   - Utility helpers (`append_split_text_token`, `clone_text_token`, `create_softbreak_token`) preserve token metadata (levels, attrs, meta) when rewriting nodes via `copy_token_base`.
4. **Line-break suppression**
   - The main loop inspects each `softbreak` or newline-only `text` token using a running last-text snapshot plus `build_break_lookahead` (built lazily on the first break). Lookahead arrays are populated only at actual break positions, and skipped-empty flags are allocated only when `considerInlineBoundaries` is enabled.
   - `get_cjk_width_class` short-circuits ASCII ranges, while `process_inlines` caches width classes per pass (lazily initialized when non-ASCII appears) to reduce `eastAsianWidth` calls.
   - Break removal triggers immediately when adjacent to ZWSP (`\u200b`), otherwise removal follows the East Asian width checks (both or either side depending on `either`), excluding Hangul (`is_hangul`).
   - Inline-boundary gaps (caused by removed empty text nodes) can be respected by toggling `considerInlineBoundaries`.
5. **Punctuation spacing injection**
   - When a break is removed, we only then check whether the trailing fragment matched a target sequence and, if the next glyph is printable ASCII or wide/fullwidth, emit the configured spacing token in place of the break.
   - A second pass (`apply_missing_punctuation_spacing`) ensures punctuation followed by inline markup still receives spacing by scanning ahead to the next visible fragment and verifying that the raw source contained a newline boundary, while stopping at active `softbreak` or `hardbreak` tokens.
   - `apply_missing_punctuation_spacing` queues verified insertions, uses descending splices for small edit sets, and grows/shifts the existing token array backward once for dense edit sets. This avoids repeated tail shifts and preserves the children-array identity without an intermediate array.
   - `apply_missing_punctuation_spacing` short-circuits to `apply_single_text_token_spacing` when the inline children already collapsed to one text token, avoiding an unnecessary scan loop.
   - `apply_single_text_token_spacing` handles degenerate cases where the entire inline content collapsed into a single text token, walks raw lines with `indexOf` rather than allocating a full split array, and rebuilds its content once when multiple boundaries need spacing.
6. **Supporting helpers**
   - `raw_boundary_includes_newline` caches newline offsets per inline token, advances its search cursor after verified matches, consumes precomputed boundary fragments instead of rescanning the token range, and fails closed when the raw boundary cannot be proven.
   - `derive_after_fragment` can return candidate fragments (e.g., inline code and link/autolink markup) to improve raw matching; linkified URLs use their following visible text as the raw fragment because `linkify` is token metadata rather than literal source markup.
   - `find_next_visible_token_before_break` stops immediately at an active `softbreak`/`hardbreak`; otherwise it discovers the next visible fragment while collecting intervening markup in one pass.
   - Synthetic spacing tokens use markdown-it token defaults and inherit only the structural `level`; they must not inherit semantic metadata such as markdown-it 15 reference labels from the following token.
   - `clone_token_meta` preserves the source metadata object's prototype, including markdown-it 15's null-prototype reference metadata, while splitting text tokens.
   - `append_split_text_token` can reuse the original `text` token for one retained text segment and appends split results directly into the target array, reducing allocations when `normalizeSoftBreaks` is enabled.

## reminders
- Keep `index.js` independent from strong-ja rule ordering; coordination belongs in `@peaceroad/markdown-it-strong-ja`.
- When changing behavior, add fixtures under `test/examples-*.txt` and wire them through `test/test.js`. Each fixture doubles as living documentation.
