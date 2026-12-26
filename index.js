import eastAsianWidthModule from 'eastasianwidth';

const { eastAsianWidth } = eastAsianWidthModule;
const ASCII_PRINTABLE_MIN = 0x21;
const ASCII_PRINTABLE_MAX = 0x7E;
const IDEOGRAPHIC_SPACE = '\u3000';
const SPACE_INSERTION_REBUILD_THRESHOLD = 32;
const DEFAULT_PUNCTUATION_TARGETS = ['！', '？', '⁉', '！？', '？！', '!?', '?!', '.', ':'];
const DEFAULT_PUNCTUATION_CONFIG = create_punctuation_config(DEFAULT_PUNCTUATION_TARGETS);
const UNVERIFIED_LFS = Symbol('cjk.unverified');
const ENTITY_NEWLINES = Symbol('cjk.entityNewlines');
const INSTALL_FLAG = Symbol.for('@peaceroad/markdown-it-cjk-breaks-mod/installed');
/* eslint-disable max-len */
// Unicode 10 Script=Hangul ranges.
const HANGUL_RE = /[\u1100-\u11FF\u302E\u302F\u3131-\u318E\u3200-\u321E\u3260-\u327E\uA960-\uA97C\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uFFA0-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC]/;
/* eslint-enable max-len */
const HTML_BOUNDARY_RE = /^<(?:(br|hr)|img|input|embed|audio|video|canvas|iframe|object|svg|math)(?=[\s/>])/i;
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


function is_softbreak(token, lfInfo) {
  if (token.type === 'softbreak') return true;
  if (token.type !== 'text' || token.content !== '\n' || lfInfo === UNVERIFIED_LFS) return false;
  return !lfInfo || !lfInfo.entities.has(lfInfo.offsets.get(token));
}


// Spacing follows visible inline elements. Width checks still use text.
// HTML wrappers, comments and closing delimiters carry no text themselves.
function inline_role(token, lfInfo) {
  if (is_softbreak(token, lfInfo) || token.type === 'hardbreak') return 'break';
  if (token.type === 'text') return token.content ? 'text' : 'markup';
  if (token.hidden || token.nesting === -1) return 'markup';
  if (token.nesting === 1) return 'open';
  if (token.type === 'html_inline') {
    if (token.content[1] === '/') return 'markup';
    var match = HTML_BOUNDARY_RE.exec(token.content);
    if (!match) return 'markup';
    return match[1] ? 'break' : 'atom';
  }
  // Code, images and plugin-defined leaves own their contents.
  return 'atom';
}


// The first visible item must follow the removed break. An intervening
// object ends the match even if the width lookahead reached a later word.
function has_spacing_content(tokens, idx, lfInfo, breakIdx = -1, nextText = tokens.length) {
  for (; idx < nextText; idx++) {
    if (idx === breakIdx) continue;
    var role = inline_role(tokens[idx], lfInfo);
    if (role === 'atom' || role === 'text') return idx > breakIdx;
    // Consecutive soft breaks share a text lookahead in the live pass.
    if (role === 'break') return breakIdx !== -1 && is_softbreak(tokens[idx], lfInfo);
  }
  // The width lookahead already verified this text.
  return nextText < tokens.length;
}


function is_entity_newline(token) {
  return token.type === 'text_special' && token.info === 'entity' && token.content === '\n';
}


// Flatten text and soft breaks, retaining the type and content of every
// intervening element. On replay, compare each run without a second array.
function scan_text_runs(tokens, snapshot, offsets) {
  var runs = snapshot.runs;
  var run = '';
  var idx = 0;
  var offset = 0;
  for (var token of tokens) {
    if (token.type !== 'text' && token.type !== 'text_special' && token.type !== 'softbreak') {
      if (offsets) {
        if (runs[idx] !== run || runs[idx + 1] !== token.type || runs[idx + 2] !== token.content) return false;
        idx += 3;
      } else {
        runs.push(run, token.type, token.content);
      }
      run = '';
      continue;
    }
    var soft = token.type === 'softbreak';
    if (!offsets) {
      if (soft) snapshot.breaks.set(token, offset);
      else if (is_entity_newline(token)) snapshot.entities.set(offset, token.markup);
    } else if (token.type === 'text') {
      // A removed break can survive as empty text at its original position.
      if (!token.content && snapshot.breaks.get(token) === offset) soft = true;
      if (token.content && token.content.includes('\n')) offsets.set(token, offset);
    }
    var part = soft ? '\n' : token.content || '';
    run += part;
    offset += part.length;
  }
  if (offsets) return idx === runs.length - 1 && runs[idx] === run;
  runs.push(run);
}


// Capture the host's decoded LF tokens before text_join loses their origin.
// No token or source changes. Only affected inlines need a snapshot.
function remember_entity_newlines(state) {
  if (!state || !state.src || !state.src.includes('&') || !state.src.includes('\n')) return;
  var records;
  for (var inline of state.tokens) {
    if (inline.type !== 'inline' || !inline.content) continue;
    if (!inline.content.includes('&') || !inline.content.includes('\n')) continue;
    if (!inline.children || !inline.children.some(is_entity_newline)) continue;

    var snapshot = { runs: [], entities: new Map(), breaks: new Map() };
    scan_text_runs(inline.children, snapshot);
    if (!records) records = state[ENTITY_NEWLINES] = new Map();
    records.set(inline, snapshot);
    // Copied blocks can still be verified against a unique source.
    records.set(inline.content, records.has(inline.content) ? null : snapshot);
  }
}


// Match the complete inline before using any offsets. When an earlier
// rule changed the text, process explicit soft breaks only.
function match_entity_newlines(tokens, snapshot) {
  if (!snapshot) return UNVERIFIED_LFS;
  var offsets = new Map();
  if (!scan_text_runs(tokens, snapshot, offsets)) return UNVERIFIED_LFS;
  return { offsets, entities: snapshot.entities };
}


// Use the original spelling only for source checks, never as output.
function source_text(token, lfInfo) {
  var text = token.content;
  if (!lfInfo || lfInfo === UNVERIFIED_LFS) return text;
  var offset = lfInfo.offsets.get(token);
  if (offset === undefined) return text;
  return text.replace(/\n/g, function (lf, i) {
    return lfInfo.entities.get(offset + i) || lf;
  });
}


function process_inlines(tokens, ctx, source, newlinePos, classify_width, env, lfInfo) {
  var either = ctx.either;
  var normalize = ctx.normalizeSoftBreaks;
  var config = ctx.punctuationConfig;
  if (normalize && lfInfo !== UNVERIFIED_LFS) normalize_text_tokens(tokens, lfInfo);
  if (tokens.length === 1) {
    if (config && tokens[0].type === 'text') {
      apply_single_text_token_spacing(tokens[0], source, newlinePos, ctx.punctuationSpace, config);
    }
    return;
  }

  var limit = config ? spacing_limit(tokens, config, lfInfo) : 0;
  if (limit < 0) return;
  if (!limit) newlinePos = -1;
  var lastText = '';
  var punctuationIdx = -1;
  var sawEmpty = false;
  var nextIdx = -1;
  var next, nextWidth;
  var lastEmptyAhead = -1;
  var insertions = null;
  var replacements = null;
  var link;

  for (var i = 0; i < tokens.length; i++) {
    var token = tokens[i];
    var isBreak = is_softbreak(token, lfInfo);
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
        if (limit && punctuationIdx !== -1 && matches_punctuation_sequence(lastText, config, last)) {
          if (allows_spacing(next, nextWidth)) {
            if ((punctuationIdx === i - 1 && nextIdx === i + 1) ||
                has_spacing_content(tokens, punctuationIdx + 1, lfInfo, i, nextIdx)) {
              token.content = ctx.punctuationSpace;
            }
          } else if (newlinePos !== -1) {
            // Match this exact break. A later line can have the same punctuation and markup.
            var info = find_spacing_boundary(tokens, punctuationIdx, null, lfInfo, i);
            if (info && !info.after) {
              // Only a live break can locate an unmarked leaf.
              token.content = ctx.punctuationSpace;
            } else if (info && source.endsWith(info.before, newlinePos) &&
                       matches_after_fragment(source, newlinePos + 1, info)) {
              if (!insertions) insertions = [];
              insertions.push(info.index);
            }
          }
        }
      }
    }

    if (newlinePos !== -1) {
      if (isBreak || token.type === 'hardbreak') {
        newlinePos = source.indexOf('\n', newlinePos + 1);
      } else if (token.type === 'link_open') {
        link = token;
      } else if (token.type === 'link_close') {
        if (link) newlinePos = skip_title_newlines(source, newlinePos, link);
        link = null;
      } else if (token.type === 'image' || token.type === 'html_inline') {
        newlinePos = skip_embedded_newlines(source, newlinePos, token.content);
        if (token.type === 'image' && newlinePos !== -1) {
          newlinePos = skip_title_newlines(source, newlinePos, token);
        }
      }
    }
    if (token.type === 'text' && token.content) {
      // A literal replacement can look exactly like the next source fragment.
      if (isBreak && newlinePos !== -1 && ctx.trackReplacements) {
        if (!replacements) replacements = new Uint8Array(tokens.length);
        replacements[i] = 1;
      }
      lastText = token.content;
      punctuationIdx = i;
      sawEmpty = false;
    } else {
      if (token.type === 'text') sawEmpty = true;
      if (isBreak) punctuationIdx = -1;
    }
  }

  // A rule removed breaks or an inline element absorbed newlines.
  // Recheck tentative insertions against the original source in order.
  if (newlinePos !== -1) insertions = find_missing_spaces(tokens, source, ctx, replacements, limit, env, lfInfo);
  if (insertions) apply_space_insertions(tokens, insertions, ctx.punctuationSpace);
}


// A reference title belongs to its definition, outside this inline source.
function is_inline_link(token) {
  return !token.markup && !(token.meta && token.meta.label);
}


function skip_title_newlines(source, pos, token) {
  var title = is_inline_link(token) && token.attrGet && token.attrGet('title');
  return title ? skip_embedded_newlines(source, pos, title, true) : pos;
}


// Advance only over embedded LFs that still match the inline source.
function skip_embedded_newlines(source, newlinePos, content, title) {
  var first = content.indexOf('\n');
  if (first === -1 || first > newlinePos) return newlinePos;
  var start = newlinePos - first;
  if (title && !/["'(]/.test(source[start - 1])) return newlinePos;
  return source.startsWith(content, start) ? source.indexOf('\n', start + content.length) : newlinePos;
}


function normalize_text_tokens(tokens, lfInfo) {
  var input = tokens;
  var idx = 0;
  while (idx < input.length) {
    var token = input[idx++];
    var pos = token.type === 'text' && token.content ? token.content.indexOf('\n') : -1;
    var offset = 0;
    if (pos !== -1 && lfInfo) {
      offset = lfInfo.offsets.get(token);
      pos = skip_entity_newlines(token.content, pos, lfInfo, offset);
    }
    if (pos === -1) {
      if (input !== tokens) tokens.push(token);
      continue;
    }

    // Keep the prefix in place. Save only the unread input, never the
    // expanded output, and keep writing into the original children array.
    if (input === tokens) {
      input = tokens.slice(idx);
      tokens.length = idx - 1;
      idx = 0;
    }
    append_split_text_token(tokens, token, pos, lfInfo, offset);
  }
}


function skip_entity_newlines(text, pos, lfInfo, offset) {
  while (pos !== -1 && lfInfo.entities.has(offset + pos)) pos = text.indexOf('\n', pos + 1);
  return pos;
}


function append_split_text_token(target, token, pos, lfInfo, offset) {
  var content = token.content;
  var start = 0;
  var reused = false;
  for (;;) {
    var end = pos === -1 ? content.length : pos;
    if (end > start) {
      var part = reused ? clone_split_token(token, false) : token;
      part.content = content.slice(start, end);
      if (lfInfo && start && part.content.includes('\n')) lfInfo.offsets.set(part, offset + start);
      target.push(part);
      reused = true;
    }
    if (pos === -1) return;
    target.push(clone_split_token(token, true));
    start = pos + 1;
    if (start === content.length) return;
    pos = content.indexOf('\n', start);
    if (lfInfo) pos = skip_entity_newlines(content, pos, lfInfo, offset);
  }
}


function clone_split_token(source, soft) {
  var target = new source.constructor(soft ? 'softbreak' : 'text', soft ? '' : source.tag, 0);
  target.markup = soft ? '' : source.markup;
  target.info = soft ? '' : source.info;
  if (soft) target.content = '';
  target.level = source.level;
  target.meta = clone_token_meta(source.meta);
  target.block = source.block;
  target.hidden = source.hidden;
  target.children = source.children;
  target.attrs = source.attrs ? source.attrs.slice() : source.attrs;
  target.map = source.map ? source.map.slice() : source.map;
  return target;
}


function clone_token_meta(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  if (Array.isArray(meta)) return meta.slice();
  return Object.assign(Object.create(Object.getPrototypeOf(meta)), meta);
}


// Only needed when some source newlines are unaccounted for. Ask the
// installed inline rules to skip a marked leaf in silent mode. A delimiter
// alone cannot tell us which occurrences are literal or how the span ends.
function skip_inline_atom(state, cursor, marker, lastNewline) {
  for (var pos = state.src.indexOf(marker, cursor);
       pos !== -1 && pos < lastNewline;
       pos = state.src.indexOf(marker, pos + 1)) {
    if (is_escaped(state.src, pos)) continue;
    state.pos = pos;
    state.md.inline.skipToken(state);
    if (state.pos > pos + marker.length) return state.pos;
  }
  return -1;
}


function is_escaped(source, pos) {
  var slash = pos;
  while (source.charCodeAt(slash - 1) === 0x5C) slash--;
  return (pos - slash) % 2 !== 0;
}


// Match whole delimiter runs. An escaped first backtick is literal text,
// while backslashes inside a code span cannot escape the closing marker.
function skip_code_span(source, cursor, marker) {
  var opened = false;
  var end = cursor;
  for (;;) {
    var pos = source.indexOf(marker, end);
    if (pos === -1) return cursor;
    end = pos + marker.length;
    while (source.charCodeAt(end) === 0x60) end++;
    if (!opened && is_escaped(source, pos)) pos++;
    if (end - pos !== marker.length) continue;
    if (opened) return end;
    opened = true;
  }
}


function skip_link_space(source, pos) {
  while (source[pos] === ' ' || source[pos] === '\t' || source[pos] === '\n') pos++;
  return pos;
}


// Use the host's raw offsets. The href and title attributes may already
// contain decoded character references or normalized URLs.
function skip_link_tail(source, pos, helpers) {
  if (source[pos] !== '(' || !helpers) return pos;
  var dest = helpers.parseLinkDestination(source, skip_link_space(source, pos + 1), source.length);
  if (!dest.ok) return pos;
  var end = skip_link_space(source, dest.pos);
  if (end !== dest.pos && source[end] !== ')') {
    var title = helpers.parseLinkTitle(source, end, source.length);
    if (!title.ok) return pos;
    end = skip_link_space(source, title.pos);
  }
  return source[end] === ')' ? end + 1 : pos;
}


// Exclusive upper bound for possible left fragments. Stop at the last
// break or target. With neither, even the main pass can be skipped unless
// the final token itself is a soft break.
function spacing_limit(tokens, config, lfInfo) {
  for (var i = tokens.length - 2; i >= 0; i--) {
    var token = tokens[i];
    if (is_softbreak(token, lfInfo) || token.type === 'hardbreak') return i;
    if (token.type === 'text' && token.content && matches_punctuation_sequence(token.content, config)) return i + 1;
  }
  return is_softbreak(tokens[tokens.length - 1], lfInfo) ? 0 : -1;
}


function find_missing_spaces(tokens, source, ctx, replacements, limit, env, lfInfo) {
  var config = ctx.punctuationConfig;
  var cursor = 0;
  var lastNewline = source.lastIndexOf('\n');
  var insertions = null;
  var misses, inlineLink, inlineState, resume;
  for (var idx = 0; idx < limit && cursor < lastNewline; idx++) {
    var current = tokens[idx];
    if (current.type !== 'text') {
      if (current.type === 'code_inline' && current.markup) {
        cursor = skip_code_span(source, cursor, current.markup);
      } else if (current.type === 'image' || current.type === 'html_inline') {
        var raw = current.type === 'image' ? '![' + current.content + ']' : current.content;
        var start = source.indexOf(raw, cursor);
        if (start === -1) continue;
        cursor = start + raw.length;
        if (current.type === 'image' && is_inline_link(current)) cursor = skip_link_tail(source, cursor, ctx.md.helpers);
      } else if (current.type === 'link_open') {
        inlineLink = is_inline_link(current);
      } else if (current.type === 'link_close' && inlineLink) {
        var labelEnd = source.indexOf('](', cursor);
        if (labelEnd !== -1) cursor = skip_link_tail(source, labelEnd + 1, ctx.md.helpers);
        inlineLink = false;
      } else if (inline_role(current, lfInfo) === 'atom') {
        if (!current.markup) break;
        if (!inlineState) inlineState = new ctx.md.inline.State(source, ctx.md, env, []);
        cursor = skip_inline_atom(inlineState, cursor, current.markup, lastNewline);
        if (cursor === -1) break;
      }
      continue;
    }
    if (!current.content || (replacements && replacements[idx])) continue;
    if (!matches_punctuation_sequence(current.content, config)) continue;

    var info = find_spacing_boundary(tokens, idx, replacements, lfInfo);
    var before = info ? info.before : source_text(current, lfInfo);

    // The cursor only advances. A failed search is still a miss for every
    // shorter suffix. Null means the left fragment itself was absent.
    var failed = misses && misses.get(before);
    if (failed === null) continue;
    var pos = source.startsWith(before, cursor) ? cursor : source.indexOf(before, cursor);
    if (pos === -1) {
      if (!misses) misses = new Map();
      misses.set(before, null);
      continue;
    }
    cursor = pos + before.length;
    if (!info) continue;
    if (info.firstTag !== -1) {
      if (!resume) resume = {};
      resume.cursor = cursor;
      resume.idx = idx;
      var wrapped = match_wrapped_boundary(tokens, source, info, resume);
      cursor = resume.cursor;
      idx = resume.idx;
      if (wrapped !== -1) {
        if (!insertions) insertions = [];
        insertions.push(wrapped);
      }
      continue;
    }
    idx = info.index - 1;
    if (failed && failed.has(info.after) && (!info.alt || failed.has(info.alt))) continue;

    // A short target can also occur inside an earlier token (e.g. the colon
    // in a URL). Consume the first matching pair, including same-line pairs.
    for (; pos !== -1; pos = source.indexOf(before, pos + 1)) {
      var end = pos + before.length;
      var newline = source.charCodeAt(end) === 0x0A;
      var after = newline ? end + 1 : end;
      if (!matches_after_fragment(source, after, info)) continue;
      if (newline) {
        if (!insertions) insertions = [];
        insertions.push(info.index);
      }
      cursor = after;
      break;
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


function markup_fragment(token) {
  if (token.type === 'html_inline') return token.content;
  if (token.type === 'link_close') return token.markup === 'autolink' ? '>' : '';
  return token.markup;
}


function find_spacing_boundary(tokens, startIdx, replacements, lfInfo, breakIdx = -1) {
  var before = source_text(tokens[startIdx], lfInfo);
  var firstTag = -1;
  for (var idx = startIdx + 1; idx < tokens.length; idx++) {
    var token = tokens[idx];
    if (token.type === 'text' && !token.content) continue;
    if (replacements && replacements[idx]) return null;
    var role = inline_role(token, lfInfo);
    if (role === 'break') return null;

    if (role === 'markup') {
      // An ordinary link's omitted destination cannot prove a newline.
      if (token.type === 'link_close' && !token.markup) return null;
      if (token.type === 'html_inline' && idx > breakIdx && firstTag === -1) firstTag = idx;
      if (firstTag === -1) before += markup_fragment(token);
      continue;
    }
    if (idx < breakIdx || (role === 'open' && !has_spacing_content(tokens, idx + 1, lfInfo))) return null;
    if (firstTag !== -1 && breakIdx !== -1) {
      return { index: firstTag, before: before, after: tokens[firstTag].content };
    }
    if (token.type === 'link_open' && token.markup === 'linkify') {
      // "linkify" is metadata. The raw source starts with the visible URL.
      token = tokens[idx + 1];
      if (!token || token.type !== 'text' || !token.content) return null;
    }
    if (token.type === 'text' && WHITESPACE_RE.test(token.content[0])) return null;
    var after = token.type === 'text' ? source_text(token, lfInfo) : derive_after_fragment(token);
    if (!after && (role !== 'atom' || breakIdx === -1)) return null;
    var alt = token.type === 'code_inline' && token.markup ? token.content : '';
    return { index: idx, before: before, after: after, alt: alt, firstTag: firstTag };
  }
  return null;
}


// Advance past verified tags on either side of a missing break. Keep
// Markdown closing delimiters in the match without treating them as tags.
function match_wrapped_boundary(tokens, source, info, resume) {
  var pos = resume.cursor;
  for (var i = info.firstTag; i < info.index; i++) {
    var raw = markup_fragment(tokens[i]);
    if (!raw) continue;
    var newline = source.charCodeAt(pos) === 0x0A;
    if (newline) pos++;
    if (!source.startsWith(raw, pos)) return -1;
    pos += raw.length;
    if (tokens[i].type === 'html_inline') {
      resume.cursor = pos;
      resume.idx = i;
    }
    if (newline) return i;
  }
  return source.charCodeAt(pos) === 0x0A && matches_after_fragment(source, pos + 1, info) ? info.index : -1;
}


function matches_after_fragment(source, pos, info) {
  return source.startsWith(info.after, pos) || (info.alt && source.startsWith(info.alt, pos));
}


function derive_after_fragment(token) {
  if (token.type === 'html_inline' || token.type === 'inline') return token.content;
  if (token.type === 'image') return '![';
  if (token.type === 'link_open') return token.markup === 'autolink' ? '<' : token.markup || '[';
  return token.markup;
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
    md: md,
    either: !!options.either,
    normalizeSoftBreaks: !!options.normalizeSoftBreaks,
    // Leading whitespace already stops a search unless the replacement
    // itself can act as a punctuation target on the left.
    trackReplacements: punctuationConfig && (!WHITESPACE_RE.test(punctuationSpace[0]) ||
      matches_punctuation_sequence(punctuationSpace, punctuationConfig)),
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

    var records = state[ENTITY_NEWLINES];
    for (var blkIdx = state.tokens.length - 1; blkIdx >= 0; blkIdx--) {
      var inlineToken = state.tokens[blkIdx];
      if (inlineToken.type !== 'inline') continue;
      if (!inlineToken.children || inlineToken.children.length === 0) continue;
      var source = inlineToken.content;
      if (!source) continue;
      var newlinePos = source.indexOf('\n');
      if (newlinePos === -1) continue;
      var saved = records && (records.get(inlineToken) || records.get(source));
      var lfInfo = saved === undefined ? null : match_entity_newlines(inlineToken.children, saved);
      process_inlines(inlineToken.children, ctx, source, newlinePos, classify_width, state.env, lfInfo);
    }
  }

  var ruler = md.core.ruler;
  // A failed push can leave the observer installed on a retry.
  if (ruler.before && (!ruler.getRules || !ruler.getRules('').includes(remember_entity_newlines))) {
    ruler.before('text_join', 'cjk_entity_newlines', remember_entity_newlines);
  }
  ruler.push('cjk_breaks', cjk_breaks);
  md[INSTALL_FLAG] = true;
}
