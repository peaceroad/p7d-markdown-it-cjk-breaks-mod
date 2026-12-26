import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mdit from 'markdown-it';
import strongJa from '@peaceroad/markdown-it-strong-ja';

import cjkBreaks from '../index.js';

const mdPlain = mdit({ html: true });
const mdHtmlFalse = mdit({ html: false }).use(cjkBreaks);
const mdHtmlFalseEither = mdit({ html: false }).use(cjkBreaks, { either: true });
const md = mdit({ html: true }).use(cjkBreaks);
const mdEither = mdit({ html: true }).use(cjkBreaks, { either: true });
const mdEitherNormalizeSpace = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  normalizeSoftBreaks: true,
  spaceAfterPunctuation: 'half'
});
const mdSpaceHalf = mdit({ html: true }).use(cjkBreaks, { spaceAfterPunctuation: 'half' });
const mdSpaceFull = mdit({ html: true }).use(cjkBreaks, { spaceAfterPunctuation: 'full' });
const mdSpaceHalfEither = mdit({ html: true }).use(cjkBreaks, { either: true, spaceAfterPunctuation: 'half' });
const mdSpaceLiteral = mdit().use(cjkBreaks, { either: true, spaceAfterPunctuation: 'A' });
const mdLinkifySpaceHalfEither = mdit({ html: true, linkify: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half'
});
const mdSpaceCustomTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['??']
});
const mdSpaceCustomLengths = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['...']
});
const mdSpaceCustomFullwidthPairs = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['！！']
});
const mdSpaceCustomMixedTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['...', '🈂!', '', null, 123, '...']
});
const mdSpaceHalfEitherAddTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargetsAdd: ['??']
});
const mdSpaceHalfEitherRemoveTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargetsRemove: ['.', ':']
});
const mdSpaceSurrogateTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['🈂']
});
const mdSpaceInvalidTargets = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: [null, '', 123]
});
const mdSpaceInvalidPlusAdd = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: [null, '', 123],
  spaceAfterPunctuationTargetsAdd: ['??']
});
const mdSpaceSurrogatePairs = mdit({ html: true }).use(cjkBreaks, {
  either: true,
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: ['🈂🈂']
});
const mdSpaceHalfDisabledTargets = mdit({ html: true }).use(cjkBreaks, {
  spaceAfterPunctuation: 'half',
  spaceAfterPunctuationTargets: []
});
const mdEitherNormalize = mdit({ html: true }).use(cjkBreaks, { either: true, normalizeSoftBreaks: true });
const mdStrongJa = mdit({ html: true })
  .use(strongJa)
  .use(cjkBreaks, { either: true, normalizeSoftBreaks: true });
const mdStrongJaSpace = mdit({ html: true })
  .use(strongJa)
  .use(cjkBreaks, {
    either: true,
    normalizeSoftBreaks: true,
    spaceAfterPunctuation: 'half'
  });
const mdStrongJaSpaceLate = mdit({ html: true })
  .use(cjkBreaks, {
    either: true,
    normalizeSoftBreaks: true,
    spaceAfterPunctuation: 'half'
  })
  .use(strongJa);
const collapseTextForTest = (mdInstance) => {
  mdInstance.core.ruler.push('collapse_inline_text_for_test', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'inline' || !token.children) continue;
      const text = new state.Token('text', '', 0);
      text.content = token.children.map(child => child.content).join('');
      token.children = [text];
    }
  });
};
const mdCollapsedSingleTextSurrogateSpace = mdit({ html: true })
  .use(collapseTextForTest)
  .use(cjkBreaks, {
    either: true,
    spaceAfterPunctuation: 'half',
    spaceAfterPunctuationTargets: ['🈂']
  });
const removeSoftbreaksForTest = (mdInstance) => {
  mdInstance.core.ruler.push('remove_softbreaks_for_test', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'inline' || !token.children) continue;
      for (const child of token.children) {
        if (child.type !== 'softbreak') continue;
        child.type = 'text';
        child.content = '';
      }
    }
  });
};
const removedBreaksOptions = { either: true, spaceAfterPunctuation: 'half' };
const mdCollapsedTextSpace = mdit({ html: true })
  .use(collapseTextForTest)
  .use(cjkBreaks, removedBreaksOptions);
const mdRemovedBreaksSpace = mdit({ html: true })
  .use(removeSoftbreaksForTest)
  .use(cjkBreaks, removedBreaksOptions);
const mdRemovedBreaksLinkifySpace = mdit({ html: true, linkify: true })
  .use(removeSoftbreaksForTest)
  .use(cjkBreaks, removedBreaksOptions);

// Convert the source before the core pass. Only the inline rule knows the
// original extent, including any newlines inside the delimiters.
const sampleInline = (mdInstance, marker = '$', keepMarker = true) => {
  mdInstance.inline.ruler.before('text', 'sample', (state, silent) => {
    if (state.src[state.pos] !== marker) return false;
    const end = state.src.indexOf(marker, state.pos + 1);
    if (end <= state.pos + 1 || end >= state.posMax) return false;
    if (!silent) {
      const token = state.push('sample', 'var', 0);
      if (keepMarker) token.markup = marker;
      const value = state.src.slice(state.pos + 1, end).replaceAll('\n', ' ');
      token.content = '<var>' + mdInstance.utils.escapeHtml(value) + '</var>';
    }
    state.pos = end + 1;
    return true;
  });
  mdInstance.renderer.rules.sample = (tokens, idx) => tokens[idx].content;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = (...parts) => path.join(__dirname, ...parts);

const testData = {
  entityNewlines: fixturePath('examples-entity-newlines.txt'),
  standard: fixturePath('examples-standard.txt'),
  htmlFalse: fixturePath('html-false', 'examples-html-false.txt'),
  htmlFalseEither: fixturePath('html-false', 'examples-html-false-either.txt'),
  either: fixturePath('examples-either.txt'),
  spaceHalf: fixturePath('examples-space-half.txt'),
  spaceFull: fixturePath('examples-space-full.txt'),
  spaceHalfEither: fixturePath('examples-space-half-either.txt'),
  spaceInline: fixturePath('examples-space-inline-elements.txt'),
  spaceLiteral: fixturePath('examples-space-literal.txt'),
  spaceCustom: fixturePath('examples-space-custom.txt'),
  spaceCustomLengths: fixturePath('examples-space-custom-lengths.txt'),
  spaceCustomFullwidthPairs: fixturePath('examples-space-custom-fullwidth-pairs.txt'),
  spaceCustomMixedTargets: fixturePath('examples-space-custom-mixed-targets.txt'),
  spaceAddTargets: fixturePath('examples-space-add-targets.txt'),
  spaceRemoveTargets: fixturePath('examples-space-remove-targets.txt'),
  spaceSurrogateTargets: fixturePath('examples-space-surrogate-targets.txt'),
  spaceSurrogatePairs: fixturePath('examples-space-surrogate-pairs.txt'),
  spaceInvalidTargets: fixturePath('examples-space-invalid-targets.txt'),
  spaceInvalidPlusAdd: fixturePath('examples-space-invalid-plus-add.txt'),
  spaceDisabledTargets: fixturePath('examples-space-disabled-targets.txt'),
  spaceCollapsed: fixturePath('examples-space-collapsed-text.txt'),
  spaceRemovedBreaksLinkify: fixturePath('examples-space-removed-breaks-linkify.txt'),
  eitherNormalize: fixturePath('examples-eithere-and-normalizeSoftBreaks.txt'),
  strongJa: fixturePath('examples-strongJa-and-normalizeSoftBreaks.txt'),
  strongJaSpace: fixturePath('examples-strongJa-all-options.txt'),
  strongJaSpaceLate: fixturePath('examples-strongJa-all-options.txt'),
  astralDefault: fixturePath('examples-astral-default.txt'),
  astralEither: fixturePath('examples-astral-either.txt'),
  astralNormalizeSpace: fixturePath('examples-astral-normalize-space.txt')
};

const getTestData = (pat) => {
  const exampleCont = fs.readFileSync(pat, 'utf-8').replace(/\r\n/g, '\n').trim();
  const blocks = exampleCont.split(/\n*\[Markdown\]\n/).slice(1);
  assert.ok(blocks.length, 'No Markdown cases in ' + pat);

  return blocks.map((block) => {
    const parts = block.split(/\n+\[HTML\]\n/);
    assert.strictEqual(parts.length, 2, 'Expected one HTML block per example in ' + pat);
    const markdown = parts[0] || '';
    let html = parts[1] || '';
    if (html && !/\n$/.test(html)) {
      html += '\n';
    }
    return { markdown, html };
  });
};

const runTest = (processor, pat, pass) => {
  console.log('===========================================================');
  console.log(pat);
  const cases = getTestData(pat);

  cases.forEach((testCase, index) => {
    const rendered = processor.render(testCase.markdown);
    console.log('Test: ' + (index + 1) + ' >>>');
    try {
      assert.strictEqual(rendered, testCase.html);
    } catch (e) {
      pass = false;
      console.log(testCase.markdown);
      console.log('incorrect:');
      console.log('H: ' + rendered + 'C: ' + testCase.html);
      console.log('H length:', rendered.length, 'C length:', testCase.html.length);
    }
  });
  return pass;
};

const runDirectTest = (name, processor, markdown, html, pass) => {
  console.log('===========================================================');
  console.log(name);
  const rendered = processor.render(markdown);
  try {
    assert.strictEqual(rendered, html);
  } catch (e) {
    pass = false;
    console.log(markdown);
    console.log('incorrect:');
    console.log('H: ' + rendered + 'C: ' + html);
    console.log('H length:', rendered.length, 'C length:', html.length);
  }
  return pass;
};

const runAssertionTest = (name, assertion, pass) => {
  console.log('===========================================================');
  console.log(name);
  try {
    assertion();
  } catch (e) {
    pass = false;
    console.log(e && e.stack ? e.stack : e);
  }
  return pass;
};

const runParityTest = (name, processors, cases, pass) => {
  return runAssertionTest(name, () => {
    for (const testCase of cases) {
      const expected = mdPlain.render(testCase);
      for (const processor of processors) {
        assert.strictEqual(processor.render(testCase), expected, testCase);
      }
    }
  }, pass);
};

let pass = true;
pass = runTest(md, testData.standard, pass);
pass = runTest(mdHtmlFalse, testData.htmlFalse, pass);
pass = runTest(mdHtmlFalseEither, testData.htmlFalseEither, pass);
pass = runTest(mdEither, testData.either, pass);
pass = runTest(md, testData.astralDefault, pass);
pass = runTest(mdEither, testData.astralEither, pass);
pass = runTest(mdEitherNormalizeSpace, testData.astralNormalizeSpace, pass);
pass = runTest(mdEitherNormalizeSpace, testData.entityNewlines, pass);
pass = runTest(mdSpaceHalf, testData.spaceHalf, pass);
pass = runTest(mdSpaceFull, testData.spaceFull, pass);
pass = runTest(mdSpaceHalfEither, testData.spaceHalfEither, pass);
for (const removed of [false, true]) {
  const processor = mdit({ html: true });
  if (removed) processor.use(removeSoftbreaksForTest);
  processor.use(sampleInline).use(cjkBreaks, removedBreaksOptions);
  pass = runTest(processor, testData.spaceInline, pass);
}
pass = runTest(mdSpaceLiteral, testData.spaceLiteral, pass);
pass = runTest(mdSpaceCustomTargets, testData.spaceCustom, pass);
pass = runTest(mdSpaceCustomLengths, testData.spaceCustomLengths, pass);
pass = runTest(mdSpaceCustomFullwidthPairs, testData.spaceCustomFullwidthPairs, pass);
pass = runTest(mdSpaceCustomMixedTargets, testData.spaceCustomMixedTargets, pass);
pass = runTest(mdSpaceHalfEitherAddTargets, testData.spaceAddTargets, pass);
pass = runTest(mdSpaceHalfEitherRemoveTargets, testData.spaceRemoveTargets, pass);
pass = runTest(mdSpaceSurrogateTargets, testData.spaceSurrogateTargets, pass);
pass = runTest(mdSpaceSurrogatePairs, testData.spaceSurrogatePairs, pass);
pass = runTest(mdSpaceInvalidTargets, testData.spaceInvalidTargets, pass);
pass = runTest(mdSpaceInvalidPlusAdd, testData.spaceInvalidPlusAdd, pass);
pass = runTest(mdSpaceHalfDisabledTargets, testData.spaceDisabledTargets, pass);
pass = runTest(mdCollapsedTextSpace, testData.spaceCollapsed, pass);
pass = runTest(mdRemovedBreaksLinkifySpace, testData.spaceRemovedBreaksLinkify, pass);
pass = runTest(mdEitherNormalize, testData.eitherNormalize, pass);
pass = runTest(mdStrongJa, testData.strongJa, pass);
pass = runTest(mdStrongJaSpace, testData.strongJaSpace, pass);
pass = runTest(mdStrongJaSpaceLate, testData.strongJaSpaceLate, pass);
pass = runDirectTest(
  'direct-crlf-inline-html-spacing',
  mdSpaceHalfEither,
  '漢！\r\n<span class="note">メモ</span>',
  '<p>漢！ <span class="note">メモ</span></p>\n',
  pass
);
pass = runDirectTest(
  'direct-repeated-inline-html-spacing',
  mdSpaceHalfEither,
  '漢！\n<span>甲</span>\n漢？\n<span>乙</span>',
  '<p>漢！ <span>甲</span>漢？ <span>乙</span></p>\n',
  pass
);
pass = runDirectTest(
  'direct-repeated-inline-code-spacing',
  mdSpaceHalfEither,
  '漢！\n`a`\n漢？\n`b`',
  '<p>漢！ <code>a</code>漢？ <code>b</code></p>\n',
  pass
);
pass = runDirectTest(
  'direct-crlf-normalize-softbreaks',
  mdEitherNormalize,
  '**漢**\r\nb',
  '<p><strong>漢</strong>b</p>\n',
  pass
);
pass = runDirectTest(
  'direct-mixed-line-endings-strong-ja-space',
  mdStrongJaSpace,
  '**Hello!?**\r\n漢？\n終',
  '<p><strong>Hello!?</strong> 漢？ 終</p>\n',
  pass
);
pass = runDirectTest(
  'direct-single-text-surrogate-tail-spacing',
  mdCollapsedSingleTextSurrogateSpace,
  '🈂\nA',
  '<p>🈂 A</p>\n',
  pass
);
pass = runAssertionTest('inline-elements-with-and-without-inline-rules', () => {
  const literal = mdit().use(cjkBreaks, removedBreaksOptions);
  assert.strictEqual(literal.renderInline('注意！\n$x$'), '注意！ $x$');
  assert.strictEqual(literal.renderInline('注意！$x$\n次'), '注意！$x$次');
  assert.strictEqual(literal.renderInline('注意！\n<br>次'), '注意！ &lt;br&gt;次');
  assert.strictEqual(literal.renderInline('注意！\n\n次'), '注意！ 次');
  assert.strictEqual(literal.renderInline('漢\n'), '漢');
  assert.strictEqual(literal.renderInline('\n漢'), '漢');
  assert.strictEqual(literal.renderInline('A\n'), 'A\n');
  assert.strictEqual(literal.renderInline('$注意！\n上$'), '$注意！ 上$');
  assert.strictEqual(literal.renderInline('&amp;！\nabcdef'), '&amp;！ abcdef');

  const markerless = mdit().use(sampleInline, '$', false).use(cjkBreaks, removedBreaksOptions);
  assert.strictEqual(markerless.renderInline('注意！\n$x$'), '注意！ <var>x</var>');
  assert.strictEqual(markerless.renderInline('注意！$x$\n次'), '注意！<var>x</var>次');
  assert.strictEqual(markerless.renderInline('$注意！\n上$注意！`上`'), '<var>注意！ 上</var>注意！<code>上</code>');

  const source = '注意！\n%x%注意！%x%\n次';
  for (const first of [true, false]) {
    const parser = mdit();
    if (first) parser.use(sampleInline, '%');
    parser.use(cjkBreaks, { ...removedBreaksOptions, normalizeSoftBreaks: true });
    if (!first) parser.use(sampleInline, '%');
    assert.strictEqual(parser.renderInline(source), '注意！ <var>x</var>注意！<var>x</var>次');
    assert.strictEqual(parser.renderInline('注意！\n$x$'), '注意！ $x$');
    assert.strictEqual(parser.renderInline('%注意！\n上%注意！`上`'), '<var>注意！ 上</var>注意！<code>上</code>');
  }
}, pass);
pass = runAssertionTest('inline-element-boundaries-use-source-only-for-recovery', () => {
  let skips = 0;
  const parser = mdit({ html: true }).use(sampleInline).use(cjkBreaks, removedBreaksOptions);
  const skipToken = parser.inline.skipToken;
  parser.inline.skipToken = function (state) {
    skips++;
    return skipToken.call(this, state);
  };
  assert.strictEqual(parser.renderInline('注意！\n$x$'), '注意！ <var>x</var>');
  assert.strictEqual(skips, 0);
  const tail = '注意！$x$'.repeat(100);
  assert.strictEqual(parser.renderInline('$上\n下$' + tail), '<var>上 下</var>' + '注意！<var>x</var>'.repeat(100));
  assert.strictEqual(skips, 1);
  assert.strictEqual(parser.renderInline('\\$5 $注意！\n上$注意！`上`'), '$5 <var>注意！ 上</var>注意！<code>上</code>');
  assert.strictEqual(parser.renderInline('注意！\n<i>`x`</i>'), '注意！ <i><code>x</code></i>');
  assert.strictEqual(parser.renderInline('注意！![図](x)\n`a`'), '注意！<img src="x" alt="図"><code>a</code>');
}, pass);
const repeatedInlineCodeSource = '漢！\n`A`'.repeat(40);
const repeatedInlineCodeHtml = '<p>' + '漢！ <code>A</code>'.repeat(40) + '</p>\n';
pass = runAssertionTest('batched-inline-token-spacing', () => {
  for (const count of [1, 31, 32, 33]) {
    const source = '前文' + '漢！\n`A`'.repeat(count);
    const expected = '<p>前文' + '漢！ <code>A</code>'.repeat(count) + '</p>\n';
    assert.strictEqual(mdRemovedBreaksSpace.render(source), expected);
    assert.strictEqual(mdSpaceHalfEither.render(source), expected);
  }
}, pass);
pass = runAssertionTest('spacing-recovery-distinguishes-inserted-and-original-text', () => {
  const mixed = mdit().use((mdInstance) => {
    mdInstance.core.ruler.push('erase_first_break', (state) => {
      const children = state.tokens.find(t => t.type === 'inline').children;
      children.find(t => t.type === 'softbreak').type = 'text';
    });
  }).use(cjkBreaks, { either: true, spaceAfterPunctuation: 'A' });
  const source = '漢！\nA漢！\nA`上\n下`';
  assert.strictEqual(mixed.render(source), '<p>漢！AA漢！AA<code>上 下</code></p>\n');

  // The inserted text itself may match a target on the left of a boundary.
  const punctuation = mdit().use(cjkBreaks, { either: true, spaceAfterPunctuation: '！' });
  assert.strictEqual(punctuation.render('&amp;！\nA`上\n下`'), '<p>&amp;！！A<code>上 下</code></p>\n');
  const spaceTarget = mdit().use(cjkBreaks, {
    either: true, spaceAfterPunctuation: 'half', spaceAfterPunctuationTargetsAdd: [' ']
  });
  assert.strictEqual(spaceTarget.render('漢！\nA`上 \nA`'), '<p>漢！ A<code>上  A</code></p>\n');
}, pass);
// Count source lookups independently of clock speed.
const trackSourceSearches = (processor, onSearch) => {
  class TrackedSource extends String {
    indexOf(needle, start) {
      onSearch(needle);
      return super.indexOf(needle, start);
    }
  }
  processor.core.ruler.before('cjk_breaks', 'track_raw_searches', (state) => {
    const inline = state.tokens.find(token => token.type === 'inline');
    inline.content = new TrackedSource(inline.content);
  });
};
pass = runAssertionTest('spacing-recovery-stops-after-last-source-newline', () => {
  let searches = 0;
  const processor = mdit().use(cjkBreaks, removedBreaksOptions);
  trackSourceSearches(processor, (needle) => {
    if (needle !== '\n') searches++;
  });
  const tail = '漢！`A`'.repeat(100);
  for (const prefix of ['`上\n下`', '![上\n下](x)', '[図](x "上\n下")']) {
    searches = 0;
    assert.strictEqual(processor.render(prefix + tail), mdPlain.render(prefix + tail));
    assert.ok(searches < 10, 'Unexpected searches in the same-line tail: ' + searches);
  }
}, pass);
pass = runAssertionTest('removed-breaks-reuse-verified-html', () => {
  const processor = mdit({ html: true }).use(removeSoftbreaksForTest).use(cjkBreaks, removedBreaksOptions);
  let repeatedSearches = 0;
  trackSourceSearches(processor, (needle) => {
    if (needle === '</em>' || needle === '</span>' || needle === '<i>') repeatedSearches++;
  });
  const source = '<span><em>注意！</em></span>\n<i>次</i>'.repeat(40);
  assert.strictEqual(processor.renderInline(source), source.replaceAll('\n', ' '));
  assert.strictEqual(repeatedSearches, 0);
}, pass);
pass = runAssertionTest('removed-breaks-repeated-raw-misses', () => {
  let searches = 0;
  const processor = mdit().use(removeSoftbreaksForTest).use(cjkBreaks, removedBreaksOptions);
  trackSourceSearches(processor, (needle) => {
    if (needle === '漢！' || needle === '&！') searches++;
  });

  const count = 80;
  const repeated = '漢！ \n`A`'.repeat(count);
  const source = repeated + '漢！\n[末尾](url)';
  const expected = '<p>' + '漢！<code>A</code>'.repeat(count) + '漢！ <a href="url">末尾</a></p>\n';
  assert.strictEqual(processor.render(source), expected);
  assert.ok(searches <= count * 3, 'Repeated scans of the remaining source, count ' + searches);

  searches = 0;
  const entities = '&amp;！\n`B`'.repeat(count);
  assert.strictEqual(processor.render(entities), '<p>' + '&amp;！<code>B</code>'.repeat(count) + '</p>\n');
  assert.ok(searches <= 1, 'Repeated lookups for an absent fragment, count ' + searches);
  assert.strictEqual(processor.render('漢！\n`A`'), '<p>漢！ <code>A</code></p>\n');
}, pass);
pass = runAssertionTest('dense-spacing-preserves-children-array-identity', () => {
  let originalChildren;
  let transformedChildren;
  const identityProcessor = mdit({ html: true })
    .use((mdInstance) => {
      mdInstance.core.ruler.push('prepare_dense_spacing_identity_test', (state) => {
        const inline = state.tokens.find((token) => token.type === 'inline');
        originalChildren = inline.children;
        for (const child of inline.children) {
          if (child.type !== 'softbreak') continue;
          child.type = 'text';
          child.content = '';
        }
      });
    })
    .use(cjkBreaks, { either: true, spaceAfterPunctuation: 'half' })
    .use((mdInstance) => {
      mdInstance.core.ruler.push('capture_dense_spacing_identity_test', (state) => {
        transformedChildren = state.tokens.find((token) => token.type === 'inline').children;
      });
    });

  assert.strictEqual(identityProcessor.render(repeatedInlineCodeSource), repeatedInlineCodeHtml);
  assert.strictEqual(transformedChildren, originalChildren);
}, pass);
const repeatedCollapsedSource = Array.from({ length: 40 }, () => '🈂\nA').join('\n');
const repeatedCollapsedHtml = '<p>' + Array.from({ length: 40 }, () => '🈂 A').join('') + '</p>\n';
pass = runDirectTest(
  'direct-batched-single-text-spacing',
  mdCollapsedSingleTextSurrogateSpace,
  repeatedCollapsedSource,
  repeatedCollapsedHtml,
  pass
);
pass = runDirectTest(
  'direct-backslash-space-hardbreak-parity',
  mdSpaceHalfEither,
  '漢！\\  \nB',
  '<p>漢！\\<br>\nB</p>\n',
  pass
);
pass = runDirectTest(
  'direct-trailing-space-hardbreak-no-punctuation-space',
  mdSpaceHalfEither,
  '漢！  \nB',
  '<p>漢！<br>\nB</p>\n',
  pass
);
pass = runDirectTest(
  'direct-backslash-newline-hardbreak-no-punctuation-space',
  mdSpaceHalfEither,
  '漢！\\\nB',
  '<p>漢！<br>\nB</p>\n',
  pass
);
pass = runDirectTest(
  'direct-linkify-backslash-space-hardbreak',
  mdLinkifySpaceHalfEither,
  '漢！\\  \nhttps://example.com',
  '<p>漢！\\<br>\n<a href="https://example.com">https://example.com</a></p>\n',
  pass
);
pass = runParityTest(
  'astral-delimiter-parity',
  [md, mdEither, mdEitherNormalize, mdSpaceHalfEither],
  [
    'a*😀*a',
    '😀_a_',
    'a*🈂*a',
    '🈂_a_',
    'a*𠀋*a',
    '𠀋_a_',
    'a**🂡**a',
    '🂡__a__'
  ],
  pass
);
pass = runParityTest(
  'non-inline-and-non-cjk-boundary-parity',
  [md, mdEitherNormalize],
  [
    'A\nB',
    '😀\n😃',
    '```js {#demo}\n𠀋\n漢\n```',
    '# 𠀋\n\nA\nB'
  ],
  pass
);
pass = runAssertionTest('duplicate-use-first-install-wins', () => {
  const mdDuplicateUse = mdit({ html: true }).use(cjkBreaks);
  const ruleCountAfterFirstUse = mdDuplicateUse.core.ruler.getRules('').length;

  mdDuplicateUse.use(cjkBreaks, { either: true, spaceAfterPunctuation: 'half' });

  assert.strictEqual(mdDuplicateUse.core.ruler.getRules('').length, ruleCountAfterFirstUse);
  assert.strictEqual(mdDuplicateUse.render('漢！\nA'), '<p>漢！\nA</p>\n');
}, pass);
pass = runAssertionTest('punctuation-option-resolution-matrix', () => {
  const source = '漢！\nA';
  const renderWith = (options) => mdit({ html: true })
    .use(cjkBreaks, { either: true, ...options })
    .render(source);
  const withoutSpace = '<p>漢！A</p>\n';

  assert.strictEqual(renderWith({}), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: false }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 1 }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: '--' }), '<p>漢！--A</p>\n');
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'A' }), '<p>漢！AA</p>\n');
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half' }), '<p>漢！ A</p>\n');
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'full' }), '<p>漢！　A</p>\n');
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: '！' }), '<p>漢！ A</p>\n');
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: '' }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: [] }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: null }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: false }), withoutSpace);
  assert.strictEqual(renderWith({
    spaceAfterPunctuation: 'half',
    spaceAfterPunctuationTargets: [],
    spaceAfterPunctuationTargetsAdd: '！'
  }), withoutSpace);
  assert.strictEqual(renderWith({
    spaceAfterPunctuation: 'half',
    spaceAfterPunctuationTargets: null,
    spaceAfterPunctuationTargetsAdd: '！'
  }), withoutSpace);
  assert.strictEqual(renderWith({ spaceAfterPunctuation: 'half', spaceAfterPunctuationTargets: ['?'] }), withoutSpace);
  assert.strictEqual(renderWith({
    spaceAfterPunctuation: 'half',
    spaceAfterPunctuationTargets: ['?'],
    spaceAfterPunctuationTargetsAdd: '！'
  }), '<p>漢！ A</p>\n');
  assert.strictEqual(renderWith({
    spaceAfterPunctuation: 'half',
    spaceAfterPunctuationTargets: ['！'],
    spaceAfterPunctuationTargetsAdd: ['！'],
    spaceAfterPunctuationTargetsRemove: '！'
  }), withoutSpace);
}, pass);
pass = runAssertionTest('boundary-classification-matrix', () => {
  const defaultProcessor = mdit({ html: true }).use(cjkBreaks);
  const eitherProcessor = mdit({ html: true }).use(cjkBreaks, { either: true });

  assert.strictEqual(defaultProcessor.render('漢\n字'), '<p>漢字</p>\n');
  assert.strictEqual(defaultProcessor.render('ｱ\n漢'), '<p>ｱ漢</p>\n');
  assert.strictEqual(defaultProcessor.render('𠀋\n漢'), '<p>𠀋漢</p>\n');
  assert.strictEqual(defaultProcessor.render('A\n漢'), '<p>A\n漢</p>\n');
  assert.strictEqual(eitherProcessor.render('A\n漢'), '<p>A漢</p>\n');
  assert.strictEqual(defaultProcessor.render('A\u200b\nB'), '<p>A\u200bB</p>\n');
  assert.strictEqual(defaultProcessor.render('A\n\u200bB'), '<p>A\u200bB</p>\n');
  assert.strictEqual(defaultProcessor.render('漢\n가'), '<p>漢\n가</p>\n');
  assert.strictEqual(defaultProcessor.render('가\n漢'), '<p>가\n漢</p>\n');
  assert.strictEqual(eitherProcessor.render('가\nA'), '<p>가\nA</p>\n');
  assert.strictEqual(eitherProcessor.render('😀\nA'), '<p>😀\nA</p>\n');
}, pass);
pass = runAssertionTest('adjacent-breaks-and-empty-text', () => {
  const src = '漢\n\n字';
  assert.strictEqual(md.renderInline(src), '漢\n字');
  assert.strictEqual(mdEitherNormalize.renderInline(src), '漢字');
  assert.strictEqual(mdEitherNormalize.renderInline('漢\n' + '\n'.repeat(2000) + '字'), '漢字');
  assert.strictEqual(md.renderInline('漢\n\n'), '漢\n\n');
}, pass);
pass = runAssertionTest('reference-label-parity', () => {
  for (const space of ['　', '\u00a0']) {
    for (const label of ['図 A', '図' + space + 'A']) {
      const suffix = '[章][' + label + ']\n\n[図' + space + 'A]: /a';
      assert.strictEqual(mdSpaceHalfEither.render('漢！\n' + suffix), mdPlain.render('漢！ ' + suffix));
    }
  }
}, pass);
pass = runAssertionTest('markdown-it-15-public-api-and-reference-metadata', () => {
  const mdInstance = mdit({ html: true });
  assert.strictEqual(typeof mdit.Token, 'function');
  assert.strictEqual(typeof mdit.StateCore, 'function');
  assert.strictEqual(mdInstance.inline.State, mdit.StateInline);
  assert.strictEqual(typeof mdInstance.utils.isWhiteSpace, 'function');

  const source = '漢！\n[label][ref]\n\n[ref]: /url';
  const inline = mdRemovedBreaksSpace.parse(source, {}).find((token) => token.type === 'inline');
  const linkOpenIndex = inline.children.findIndex((token) => token.type === 'link_open');
  const linkOpen = inline.children[linkOpenIndex];
  const insertedSpace = inline.children[linkOpenIndex - 1];

  assert.strictEqual(linkOpen.meta.label, 'REF');
  assert.strictEqual(Object.getPrototypeOf(linkOpen.meta), null);
  assert.strictEqual(insertedSpace.type, 'text');
  assert.strictEqual(insertedSpace.content, ' ');
  assert.strictEqual(insertedSpace.meta, null);
  assert.strictEqual(insertedSpace.level, linkOpen.level);
  assert.strictEqual(mdRemovedBreaksSpace.render(source), '<p>漢！ <a href="/url">label</a></p>\n');
}, pass);
pass = runAssertionTest('entity-lf-is-text-with-or-without-normalization', () => {
  assert.strictEqual(md.renderInline('*漢*&#10;*字*\n次'), '<em>漢</em>\n<em>字</em>次');
  for (const normalizeSoftBreaks of [false, true]) {
    const parser = mdit({ breaks: true }).use(cjkBreaks, {
      either: true, normalizeSoftBreaks, spaceAfterPunctuation: 'full'
    });
    for (const ref of ['&#10;', '&#0000010;', '&#xA;', '&#X00000a;', '&NewLine;']) {
      assert.strictEqual(parser.renderInline('A' + ref + 'B\r\nC'), 'A\nB<br>\nC');
      assert.strictEqual(parser.renderInline('文！' + ref + 'A\\\n別'), '文！\nA<br>\n別');
      assert.strictEqual(parser.renderInline('文！' + ref + 'A  \n別'), '文！\nA<br>\n別');
      assert.strictEqual(parser.renderInline('**文**' + ref + '**a**\n別'), '<strong>文</strong>\n<strong>a</strong>別');
      assert.strictEqual(parser.renderInline('文' + ref + 'A\n文！\n![図](x)'), '文\nA文！　<img src="x" alt="図">');
    }
    assert.strictEqual(parser.renderInline('日\n本'), '日本');
    assert.strictEqual(parser.renderInline('日&#10;本\n語'), '日\n本語');
  }
  for (const parser of [mdStrongJaSpace, mdStrongJaSpaceLate]) {
    assert.strictEqual(parser.renderInline('**文**&#10;**a**\n別'), '<strong>文</strong>\n<strong>a</strong>別');
  }
}, pass);

// Model an earlier rule that joins adjacent text and soft breaks, keeping
// each real line ending in the resulting text. Leave opaque tokens alone.
const foldSoftbreaksForTest = (parser) => {
  parser.core.ruler.push('fold_softbreaks_for_test', (state) => {
    for (const inline of state.tokens) {
      if (inline.type !== 'inline') continue;
      const children = [];
      for (const child of inline.children) {
        if (child.type === 'softbreak') {
          child.type = 'text';
          child.content = '\n';
        }
        const last = children[children.length - 1];
        if (child.type === 'text' && last && last.type === 'text') last.content += child.content;
        else children.push(child);
      }
      inline.children = children;
    }
  });
};
pass = runAssertionTest('entity-lf-and-folded-softbreaks', () => {
  const parser = mdit().use(foldSoftbreaksForTest).use(cjkBreaks, {
    either: true, normalizeSoftBreaks: true, spaceAfterPunctuation: 'half'
  });
  assert.strictEqual(parser.renderInline('日&#10;本\n語'), '日\n本語');
  assert.strictEqual(parser.renderInline('日\n本&#10;語'), '日本\n語');
  assert.strictEqual(parser.renderInline('日\n&#10;\n語'), '日\n語');
  assert.strictEqual(parser.renderInline('𠀋&#10;字！\nA&#xA;字\n漢'), '𠀋\n字！ A\n字漢');
  assert.strictEqual(parser.renderInline('日&#10;本 *例* 語\n句'), '日\n本 <em>例</em> 語句');
  assert.strictEqual(parser.renderInline('\\&#10;日\n本'), '&amp;#10;日本');
  assert.strictEqual(parser.renderInline('`&#10;`日\n本'), '<code>&amp;#10;</code>日本');
  assert.strictEqual(parser.renderInline('![&#10;](x)日\n本'), '<img src="x" alt="\n">日本');
  assert.strictEqual(parser.renderInline('日&#10;本\n語\n\n日&#10;本\n語'), '日\n本語日\n本語');
  assert.strictEqual(parser.render('日&#10;本\n語\n\n日&#10;本\n語'), '<p>日\n本語</p>\n<p>日\n本語</p>\n');
}, pass);
pass = runAssertionTest('normalize-multiple-text-tokens-in-place', () => {
  const parser = mdit({ breaks: true }).use(foldSoftbreaksForTest);
  let children, original;
  parser.core.ruler.push('capture_folded_text', (state) => {
    children = state.tokens[0].children;
    original = children.slice();
  });
  parser.use(cjkBreaks, { normalizeSoftBreaks: true });
  const source = '`x`A\nB&#10;C`y`D\nE`z`';
  const tokens = parser.parseInline(source, {})[0].children;
  assert.strictEqual(tokens, children);
  assert.deepStrictEqual(tokens.map(t => t.content), ['x', 'A', '', 'B\nC', 'y', 'D', '', 'E', 'z']);
  [0, 1, 4, 5, 8].forEach((idx, i) => assert.strictEqual(tokens[idx], original[i]));
  assert.strictEqual(parser.renderInline(source), '<code>x</code>A<br>\nB\nC<code>y</code>D<br>\nE<code>z</code>');
  assert.strictEqual(parser.renderInline('`x`\nA&#10;B\n`y`'), '<code>x</code><br>\nA\nB<br>\n<code>y</code>');
  assert.strictEqual(parser.renderInline('`x`\n\n`y`'), '<code>x</code><br>\n<br>\n<code>y</code>');
}, pass);
pass = runAssertionTest('entity-lf-matches-the-whole-inline', () => {
  const parser = mdit().use(foldSoftbreaksForTest);
  parser.core.ruler.push('copy_inline_for_test', (state) => {
    for (let i = 0; i < state.tokens.length; i++) {
      const inline = state.tokens[i];
      if (inline.type !== 'inline') continue;
      state.tokens[i] = Object.assign(new state.Token('inline', '', 0), inline);
      const code = inline.children.find(t => t.type === 'code_inline');
      if (code) code.content = 'changed';
    }
  });
  parser.use(cjkBreaks, { normalizeSoftBreaks: true });
  const source = '日&#10;本\n語';
  assert.strictEqual(parser.renderInline(source), '日\n本語');
  assert.strictEqual(parser.renderInline(source + '`x`'), '日\n本\n語<code>changed</code>');
  assert.strictEqual(parser.render(source + '\n\n' + source), '<p>日\n本\n語</p>\n<p>日\n本\n語</p>\n');
}, pass);
pass = runAssertionTest('entity-lf-with-changed-text-and-removed-breaks', () => {
  const opts = { ...removedBreaksOptions, normalizeSoftBreaks: true };
  const parser = mdit().use((instance) => {
    instance.core.ruler.push('prefix_text_for_test', (state) => {
      const inline = state.tokens.find(t => t.type === 'inline');
      inline.children[0].content = '前' + inline.children[0].content;
    });
  }).use(cjkBreaks, opts);
  assert.strictEqual(parser.renderInline('日&#10;本\n語'), '前日\n本語');
  const removed = mdit().use(removeSoftbreaksForTest).use(cjkBreaks, opts);
  assert.strictEqual(removed.renderInline('文&#10;abc *例* 終！\n![図](x)'), '文\nabc <em>例</em> 終！ <img src="x" alt="図">');
  const collapsed = mdit().use(collapseTextForTest).use(cjkBreaks, opts);
  assert.strictEqual(collapsed.renderInline('文！&#10;abc\n別'), '文！\nabc別');
}, pass);
pass = runAssertionTest('entity-lf-spacing-at-the-source-break', () => {
  const left = '日&#10;本！';
  const image = '![図](x)';
  const html = '<img src="x" alt="図">';
  const joined = '日\n本！' + html;
  const spaced = '日\n本！ ' + html;
  const code = '`' + left + '\n' + image + '`';
  const codeHtml = '<code>日&amp;#10;本！ ![図](x)</code>';
  for (const plugin of [null, foldSoftbreaksForTest, removeSoftbreaksForTest]) {
    const parser = mdit();
    if (plugin) parser.use(plugin);
    parser.use(cjkBreaks, { ...removedBreaksOptions, normalizeSoftBreaks: true });
    assert.strictEqual(parser.renderInline(left + image + left + '\n' + image), joined + spaced);
    assert.strictEqual(parser.renderInline(left + '\n' + image + left + image), spaced + joined);
    assert.strictEqual(parser.renderInline(code + left + '\n' + image + code), codeHtml + spaced + codeHtml);
    assert.strictEqual(parser.renderInline('前\n' + left + '\n' + image), '前' + spaced);
    assert.strictEqual(parser.renderInline(left + '\n`A`'), '日\n本！ <code>A</code>');
    assert.strictEqual(parser.renderInline('文！\nA&#10;字'), '文！ A\n字');
    assert.strictEqual(parser.renderInline('日&amp;本！\n' + image), '日&amp;本！' + html);
  }
}, pass);
pass = runAssertionTest('entity-lf-observer-on-install-retry', () => {
  const parser = mdit();
  const ruler = parser.core.ruler;
  const originalPush = ruler.push;
  const originalCount = ruler.getRules('').length;
  ruler.push = () => { throw new Error('registration failed'); };
  assert.throws(() => parser.use(cjkBreaks), /registration failed/);
  ruler.push = originalPush;
  parser.use(cjkBreaks, { either: true, normalizeSoftBreaks: true });
  assert.strictEqual(ruler.getRules('').length, originalCount + 2);
  const source = '日&#10;本\n語';
  assert.strictEqual(parser.disable('cjk_breaks').renderInline(source), mdPlain.renderInline(source));
  assert.strictEqual(parser.enable('cjk_breaks').renderInline(source), '日\n本語');
}, pass);
pass = runAssertionTest('normalize-softbreak-token-metadata', () => {
  const metadataProcessor = mdit({ html: true })
    .use((mdInstance) => {
      mdInstance.core.ruler.push('inject_newline_text_for_test', (state) => {
        const inline = state.tokens.find((token) => token.type === 'inline');
        const text = new state.Token('text', 'source-tag', 0);
        text.content = 'A\nB';
        text.level = 3;
        text.meta = Object.assign(Object.create(null), { source: 'test', label: 'REF' });
        text.attrs = [['data-source', 'test']];
        text.map = [4, 6];
        text.block = true;
        text.hidden = true;
        text.markup = 'source-markup';
        text.info = 'source-info';
        inline.children = [text];
      });
    })
    .use(cjkBreaks, { normalizeSoftBreaks: true });

  const inline = metadataProcessor.parse('A\nB').find((token) => token.type === 'inline');
  assert.deepStrictEqual(inline.children.map((token) => token.type), ['text', 'softbreak', 'text']);
  assert.deepStrictEqual(inline.children.map((token) => token.tag), ['source-tag', '', 'source-tag']);
  assert.deepStrictEqual(inline.children.map((token) => token.nesting), [0, 0, 0]);
  assert.deepStrictEqual(inline.children.map((token) => token.content), ['A', '', 'B']);
  assert.deepStrictEqual(inline.children.map((token) => token.markup), ['source-markup', '', 'source-markup']);
  assert.deepStrictEqual(inline.children.map((token) => token.info), ['source-info', '', 'source-info']);
  for (const token of inline.children) {
    assert.strictEqual(token.level, 3);
    assert.deepStrictEqual({ ...token.meta }, { source: 'test', label: 'REF' });
    assert.strictEqual(Object.getPrototypeOf(token.meta), null);
    assert.deepStrictEqual(token.attrs, [['data-source', 'test']]);
    assert.deepStrictEqual(token.map, [4, 6]);
    assert.strictEqual(token.block, true);
    assert.strictEqual(token.hidden, true);
  }
  assert.notStrictEqual(inline.children[0].meta, inline.children[1].meta);
  assert.notStrictEqual(inline.children[0].attrs, inline.children[1].attrs);
  assert.notStrictEqual(inline.children[0].map, inline.children[1].map);
}, pass);

if (pass) {
  console.log('Passed all test.');
} else {
  process.exitCode = 1;
}
