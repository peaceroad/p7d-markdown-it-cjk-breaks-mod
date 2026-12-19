import eastAsianWidthModule from 'eastasianwidth';

const { eastAsianWidth } = eastAsianWidthModule;
const ASCII_PRINTABLE_MIN = 0x21;
const ASCII_PRINTABLE_MAX = 0x7E;
const IDEOGRAPHIC_SPACE = '\u3000';
const SPACE_INSERTION_REBUILD_THRESHOLD = 32;
const DEFAULT_PUNCTUATION_TARGETS = ['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':'];
const DEFAULT_PUNCTUATION_CONFIG = create_punctuation_config(DEFAULT_PUNCTUATION_TARGETS);
const INSTALL_FLAG = Symbol.for('@peaceroad/markdown-it-cjk-breaks-mod/installed');
/* eslint-disable max-len */
// require('unicode-10.0.0/Script/Hangul/regex')
const HANGUL_RE = /[\u1100-\u11FF\u302E\u302F\u3131-\u318E\u3200-\u321E\u3260-\u327E\uA960-\uA97C\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uFFA0-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC]/;
/* eslint-enable max-len */
const WHITESPACE_RE = /\s/;
const IGNORED_TAIL_RE = /[\s*_~`]/;


function get_char_before(text, pos = text.length) {
  // codePointAt must start on the high surrogate of a pair.
  if (pos > 1 && text.codePointAt(pos - 2) > 0xFFFF) return text.slice(pos - 2, pos);
  return pos ? text.slice(pos - 1, pos) : '';
}


function get_char_after(text, pos) {
  return text.slice(pos, pos + (text.codePointAt(pos) > 0xFFFF ? 2 : 1));
}


function create_punctuation_config(targets, removed) {
  var sequences = new Set();
  var endCharMap = Object.create(null);
  var lengths = new Set();

  for (var value of targets) {
    if (typeof value !== 'string' || !value || (removed && removed.has(value))) continue;
    sequences.add(value);
    lengths.add(value.length);
    var last = get_char_before(value);
    // True means the final code point is a target on its own.
    endCharMap[last] = endCharMap[last] || value === last;
  }

  if (!sequences.size) return null;
  return {
    sequences: sequences,
    endCharMap: endCharMap,
    lengths: Array.from(lengths).sort(function (a, b) { return b - a; })
  };
}


function resolve_punctuation_space_option(option) {
  if (option === 'half') return ' ';
  if (option === 'full') return IDEOGRAPHIC_SPACE;
  return typeof option === 'string' ? option : '';
}


function normalize_punctuation_target_list(value) {
  if (typeof value === 'string' && value) return [ value ];
  return Array.isArray(value) ? value : [];
}


function resolve_punctuation_targets(opts) {
  var targets = DEFAULT_PUNCTUATION_TARGETS;
  if (Object.prototype.hasOwnProperty.call(opts, 'spaceAfterPunctuationTargets')) {
    var custom = opts.spaceAfterPunctuationTargets;
    if (custom === null || custom === false) return null;
    if (typeof custom === 'string' || Array.isArray(custom)) {
      targets = normalize_punctuation_target_list(custom);
      if (!targets.length) return null;
    }
  }

  var add = opts.spaceAfterPunctuationTargetsAdd;
  var remove = opts.spaceAfterPunctuationTargetsRemove;
  if (targets === DEFAULT_PUNCTUATION_TARGETS && add === undefined && remove === undefined) {
    return DEFAULT_PUNCTUATION_CONFIG;
  }
  if (add !== undefined) targets = targets.concat(normalize_punctuation_target_list(add));
  var removed = remove === undefined ? null : new Set(normalize_punctuation_target_list(remove));
  return create_punctuation_config(targets, removed);
}


function matches_punctuation_sequence(trailing, config, last = get_char_before(trailing)) {
  var single = config.endCharMap[last];
  if (single === undefined) return false;
  if (single) return true;
  var lengths = config.lengths;
  for (var i = 0; i < lengths.length; i++) {
    var len = lengths[i];
    if (len <= trailing.length && config.sequences.has(trailing.slice(-len))) return true;
  }
  return false;
}


function allows_spacing(ch, width) {
  if (!ch) return false;
  var code = ch.charCodeAt(0);
  if (code <= ASCII_PRINTABLE_MAX) return code >= ASCII_PRINTABLE_MIN;
  if (width === undefined || width === null) width = eastAsianWidth(ch);
  return width === 'F' || width === 'W';
}


function process_inlines(tokens, ctx, source, newlinePos, classify_width) {
  var either = ctx.either;
  var normalize = ctx.normalizeSoftBreaks;
  var config = ctx.punctuationConfig;
  if (normalize) normalize_text_tokens(tokens);
  if (tokens.length === 1) {
    if (config && tokens[0].type === 'text') {
      apply_single_text_token_spacing(tokens[0], source, newlinePos, ctx.punctuationSpace, config);
    }
    return;
  }

  if (!config) newlinePos = -1;
  var lastText = '';
  var punctuationIdx = -1;
  var sawEmpty = false;
  var nextIdx = -1;
  var next, nextWidth;
  var lastEmptyAhead = -1;
  var insertions = null;

  for (var i = 0; i < tokens.length; i++) {
    var token = tokens[i];
    var isBreak = token.type === 'softbreak' || (token.type === 'text' && token.content === '\n');
    if (isBreak) {
      // Consecutive breaks share the same following text. Scan each gap once.
      if (nextIdx <= i) {
        for (nextIdx = i + 1; nextIdx < tokens.length; nextIdx++) {
          var candidate = tokens[nextIdx];
          if (candidate.type !== 'text') continue;
          if (candidate.content) break;
          lastEmptyAhead = nextIdx;
        }
        next = nextIdx < tokens.length ? get_char_after(tokens[nextIdx].content, 0) : '';
        nextWidth = undefined;
      }

      var last = get_char_before(lastText);
      var remove = last === '\u200b' || next === '\u200b';
      // With both sides required, an empty-text boundary already rules out removal.
      var boundary = !normalize && (sawEmpty || lastEmptyAhead > i);
      if (!remove && (either || !boundary)) {
        var lastWidth = classify_width(last);
        if (nextWidth === undefined && (either || lastWidth)) nextWidth = classify_width(next);
        var both = lastWidth && nextWidth;
        var eligible = either ? lastWidth || nextWidth : both;
        remove = eligible && !(both && boundary) && lastWidth !== null && nextWidth !== null;
      }

      if (remove) {
        token.type = 'text';
        token.content = '';
        if (config && punctuationIdx !== -1 && matches_punctuation_sequence(lastText, config, last)) {
          if (allows_spacing(next, nextWidth)) {
            token.content = ctx.punctuationSpace;
          } else if (newlinePos !== -1) {
            // Match this exact break. A later line can have the same punctuation and markup.
            var info = find_spacing_boundary(tokens, punctuationIdx);
            if (info && info.index > i && matches_raw_newline_boundary(source, newlinePos, info)) {
              if (!insertions) insertions = [];
              insertions.push(info.index);
            }
          }
        }
      }
    }

    if (newlinePos !== -1 && (isBreak || token.type === 'hardbreak')) {
      newlinePos = source.indexOf('\n', newlinePos + 1);
    }
    if (token.type === 'text' && token.content) {
      lastText = token.content;
      punctuationIdx = i;
      sawEmpty = false;
    } else {
      if (token.type === 'text') sawEmpty = true;
      if (isBreak || token.type === 'hardbreak' || token.type === 'code_inline' || token.type === 'image') {
        punctuationIdx = -1;
      }
    }
  }

  // Unaccounted newlines mean an earlier rule removed breaks or a code
  // span contains a newline. Recheck against the original source in order.
  if (newlinePos !== -1) insertions = find_missing_spaces(tokens, source, config);
  if (insertions) apply_space_insertions(tokens, insertions, ctx.punctuationSpace);
}


function normalize_text_tokens(tokens) {
  var normalized = null;
  var start;
  for (var idx = 0; idx < tokens.length; idx++) {
    var token = tokens[idx];
    var pos = token.type === 'text' && token.content ? token.content.indexOf('\n') : -1;
    if (pos === -1) {
      if (normalized) normalized.push(token);
      continue;
    }

    if (!normalized) {
      start = idx;
      normalized = [];
    }
    append_split_text_token(normalized, token, pos);
  }

  if (normalized) {
    for (var j = 0; j < normalized.length; j++) tokens[start + j] = normalized[j];
  }
}


function append_split_text_token(target, token, pos) {
  var TokenConstructor = token.constructor;
  var content = token.content;
  var start = 0;
  var reusedToken = false;

  function push_text_part(text) {
    if (!reusedToken) {
      token.content = text;
      target.push(token);
      reusedToken = true;
      return;
    }
    target.push(clone_text_token(TokenConstructor, token, text));
  }

  for (; pos !== -1; pos = content.indexOf('\n', start)) {
    if (pos > start) push_text_part(content.slice(start, pos));

    target.push(create_softbreak_token(TokenConstructor, token));
    start = pos + 1;
  }

  if (start < content.length) push_text_part(content.slice(start));
}


function clone_text_token(TokenConstructor, source, text) {
  var cloned = new TokenConstructor('text', source.tag, 0);
  copy_token_base(cloned, source);
  cloned.markup = source.markup;
  cloned.info = source.info;
  cloned.content = text;
  return cloned;
}


function create_softbreak_token(TokenConstructor, source) {
  var softbreak = new TokenConstructor('softbreak', '', 0);
  copy_token_base(softbreak, source);
  softbreak.content = '';
  softbreak.markup = '';
  softbreak.info = '';
  return softbreak;
}


function copy_token_base(target, source) {
  target.level = source.level;
  target.meta = clone_token_meta(source.meta);
  target.block = source.block;
  target.hidden = source.hidden;
  target.children = source.children;
  target.attrs = source.attrs ? source.attrs.slice() : source.attrs;
  target.map = source.map ? source.map.slice() : source.map;
}


function clone_token_meta(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  if (Array.isArray(meta)) return meta.slice();
  return Object.assign(Object.create(Object.getPrototypeOf(meta)), meta);
}


function find_missing_spaces(tokens, source, config) {
  var cursor = 0;
  var insertions = null;
  var misses;
  for (var idx = 0; idx < tokens.length; idx++) {
    var current = tokens[idx];
    if (current.type === 'code_inline' && current.markup) {
      // The code may contain the same punctuation as the following text.
      var open = source.indexOf(current.markup, cursor);
      if (open !== -1) {
        var close = source.indexOf(current.markup, open + current.markup.length);
        if (close !== -1) cursor = close + current.markup.length;
      }
      continue;
    }
    if (current.type !== 'text' || !current.content) continue;
    if (!matches_punctuation_sequence(current.content, config)) continue;

    var info = find_spacing_boundary(tokens, idx);
    var before = info ? info.before : current.content;

    // The cursor only advances. A failed search is still a miss for every
    // shorter suffix. Null means the left fragment itself was absent.
    var failed = misses && misses.get(before);
    if (failed === null) continue;
    var pos = source.indexOf(before, cursor);
    if (pos === -1) {
      if (!misses) misses = new Map();
      misses.set(before, null);
      continue;
    }
    cursor = pos + before.length;
    if (!info) continue;
    idx = info.index - 1;
    if (failed && failed.has(info.after) && (!info.alt || failed.has(info.alt))) continue;

    // A short target can also occur inside an earlier token (e.g. the colon
    // in a URL). Consume the first matching pair, including same-line pairs.
    for (; pos !== -1; pos = source.indexOf(before, pos + 1)) {
      var end = pos + before.length;
      if (source.charCodeAt(end) === 0x0A && matches_after_fragment(source, end + 1, info)) {
        if (!insertions) insertions = [];
        insertions.push(info.index);
        cursor = end + 1;
        break;
      }
      if (matches_after_fragment(source, end, info)) {
        cursor = end;
        break;
      }
    }
    if (pos === -1) {
      if (!misses) misses = new Map();
      if (!failed) {
        failed = new Set();
        misses.set(before, failed);
      }
      failed.add(info.after);
      if (info.alt) failed.add(info.alt);
    }
  }
  return insertions;
}


function find_spacing_boundary(tokens, startIdx) {
  var before = tokens[startIdx].content;
  for (var idx = startIdx + 1; idx < tokens.length; idx++) {
    var token = tokens[idx];
    if (token.type === 'softbreak' || token.type === 'hardbreak' ||
      (token.type === 'text' && token.content === '\n')) return null;

    if (token.type === 'link_open' && token.markup === 'linkify') {
      // "linkify" is metadata. The raw source starts with the visible URL.
      token = tokens[idx + 1];
      if (!token || token.type !== 'text' || !token.content) return null;
    }
    if (token.type === 'text' && token.content && WHITESPACE_RE.test(token.content[0])) return null;
    var after = derive_after_fragment(token);
    if (after) {
      var alt = token.type === 'code_inline' && token.markup ? token.content : '';
      return { index: idx, before: before, after: after, alt: alt };
    }

    if (token.type === 'link_close' && token.markup === 'autolink') {
      before += '>';
    } else if (token.markup && token.markup !== 'linkify') {
      before += token.markup;
    }
  }
  return null;
}


function matches_raw_newline_boundary(source, newlinePos, info) {
  return source.endsWith(info.before, newlinePos) &&
    matches_after_fragment(source, newlinePos + 1, info);
}


function matches_after_fragment(source, pos, info) {
  return source.startsWith(info.after, pos) || (info.alt && source.startsWith(info.alt, pos));
}


function derive_after_fragment(token) {
  if (token.type === 'text' || token.type === 'html_inline' || token.type === 'inline') return token.content;
  if (token.type === 'code_inline') return token.markup || token.content;
  if (token.type === 'image') return '![';
  if (token.type === 'link_open') return token.markup === 'autolink' ? '<' : token.markup || '[';
  return token.nesting === 1 ? token.markup : '';
}


function create_space_token(referenceToken, punctuationSpace) {
  var TokenConstructor = referenceToken.constructor;
  var spaceToken = new TokenConstructor('text', '', 0);
  spaceToken.content = punctuationSpace;
  spaceToken.level = referenceToken.level;
  return spaceToken;
}


function apply_space_insertions(tokens, insertions, punctuationSpace) {
  // Descending splices are cheaper for a few local edits; dense edits shift
  // in place so each remaining token is moved at most once.
  if (insertions.length < SPACE_INSERTION_REBUILD_THRESHOLD) {
    for (var reverseIdx = insertions.length - 1; reverseIdx >= 0; reverseIdx--) {
      var index = insertions[reverseIdx];
      tokens.splice(index, 0, create_space_token(tokens[index], punctuationSpace));
    }
    return;
  }

  // Grow once and shift from the end so dense edits retain the token-array
  // identity without allocating and copying through an intermediate array.
  var readIdx = tokens.length - 1;
  var writeIdx = tokens.length + insertions.length - 1;
  var insertionIdx = insertions.length - 1;
  tokens.length = writeIdx + 1;
  for (; readIdx >= insertions[0]; readIdx--) {
    var token = tokens[readIdx];
    tokens[writeIdx--] = token;
    if (insertions[insertionIdx] === readIdx) {
      tokens[writeIdx--] = create_space_token(token, punctuationSpace);
      insertionIdx--;
    }
  }
}


function apply_single_text_token_spacing(token, source, pos, punctuationSpace, punctuationConfig) {
  var content = token.content;
  if (!content || content.length >= source.length) return;

  // Raw offsets are safe only when removing the newlines accounts for the
  // whole change. Entities and other rewrites can move every later boundary.
  var parts = null;
  var lastSplit = 0;
  var offset = 0;
  var start = 0;
  for (; pos !== -1; pos = source.indexOf('\n', start)) {
    var line = source.slice(start, pos);
    if (!content.startsWith(line, offset)) return;
    offset += line.length;
    start = pos + 1;

    if (!matches_visible_tail(line, punctuationConfig)) continue;
    var next = get_char_after(source, start);
    if (WHITESPACE_RE.test(next) || !allows_spacing(next)) continue;

    if (!parts) parts = [];
    parts.push(content.slice(lastSplit, offset));
    lastSplit = offset;
  }

  if (!parts || source.slice(start) !== content.slice(offset)) return;
  parts.push(content.slice(lastSplit));
  token.content = parts.join(punctuationSpace);
}


function matches_visible_tail(line, config) {
  var tail = '';
  for (var pos = line.length; pos > 0 && tail.length < config.lengths[0];) {
    var ch = get_char_before(line, pos);
    pos -= ch.length;
    if (IGNORED_TAIL_RE.test(ch)) continue;
    // Skipping markup can join a lone low surrogate to an earlier high one.
    var code = ch.charCodeAt(0);
    if (!tail && (code < 0xDC00 || code > 0xDFFF)) {
      var single = config.endCharMap[ch];
      if (single !== false) return single === true;
    }
    tail = ch + tail;
  }
  return matches_punctuation_sequence(tail, config);
}


export default function cjk_breaks_plugin(md, opts) {
  if (!md || !md.core || !md.core.ruler) return;
  if (md[INSTALL_FLAG]) return;

  var options = opts || {};
  var punctuationSpace = resolve_punctuation_space_option(options.spaceAfterPunctuation);
  var punctuationConfig = punctuationSpace ? resolve_punctuation_targets(options) : null;
  var ctx = {
    either: !!options.either,
    normalizeSoftBreaks: !!options.normalizeSoftBreaks,
    punctuationSpace: punctuationSpace,
    punctuationConfig: punctuationConfig
  };

  function cjk_breaks(state) {
    if (!state || !state.src || state.src.indexOf('\n') === -1) return;
    // Width and Hangul classification are shared only within this render.
    // An empty string is neutral. Null vetoes removal even in either mode.
    var widths;
    function classify_width(ch) {
      if (!ch || ch.charCodeAt(0) <= ASCII_PRINTABLE_MAX) return '';
      if (!widths) widths = Object.create(null);
      var width = widths[ch];
      if (width !== undefined) return width;
      if (HANGUL_RE.test(ch)) {
        width = null;
      } else {
        width = eastAsianWidth(ch);
        if (width !== 'F' && width !== 'W' && width !== 'H') width = '';
      }
      widths[ch] = width;
      return width;
    }

    for (var blkIdx = state.tokens.length - 1; blkIdx >= 0; blkIdx--) {
      var inlineToken = state.tokens[blkIdx];
      if (inlineToken.type !== 'inline') continue;
      if (!inlineToken.children || inlineToken.children.length === 0) continue;
      var source = inlineToken.content;
      if (!source) continue;
      var newlinePos = source.indexOf('\n');
      if (newlinePos !== -1) process_inlines(inlineToken.children, ctx, source, newlinePos, classify_width);
    }
  }

  md.core.ruler.push('cjk_breaks', cjk_breaks);
  md[INSTALL_FLAG] = true;
}
