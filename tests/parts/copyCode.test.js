import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanMarkup,
  usedTokens,
  rootBlock,
  designClasses,
  sizeRules,
  asHtml,
  asReact,
  asCss,
} from '../../src/backend/design/copyCode.js';

const TOKENS = [
  { name: '--color-text', value: '#111' },
  { name: '--color-title', value: 'var(--color-text)' },
  { name: '--space', value: '8px' },
];
const PARTS = [
  { id: 'tablet', media: 'max-width', px: 1199 },
  { id: 'phone', media: 'max-width', px: 809 },
];
const SHEET = {
  tablet: {},
  phone: { 'fd-a': { 'font-size': '20px' }, 'fd-z': { color: 'red' } },
};
const HTML =
  '<h1 data-fil-id="n1" data-name="Title" data-fil-block="x" class="fd-a" style="color: var(--color-title)">Hi</h1>';

test('what only the editor reads goes', () => {
  assert.equal(
    cleanMarkup(HTML),
    '<h1 class="fd-a" style="color: var(--color-title)">Hi</h1>',
  );
  assert.equal(
    cleanMarkup(
      '<article data-fil-ch="x" data-fil-component="c" data-fil-part="p1" data-fil-click="go; to: a" data-fil-compare>a</article>',
    ),
    '<article>a</article>',
  );
});

test('the variables it uses come, and those they use', () => {
  assert.deepEqual(
    usedTokens('color: var(--color-title)', TOKENS).map((t) => t.name),
    ['--color-title', '--color-text'],
  );
  assert.deepEqual(usedTokens('nothing', TOKENS), []);
  assert.equal(rootBlock([]), '');
});

test('only its own size rules come', () => {
  assert.deepEqual(designClasses(HTML), ['fd-a']);
  assert.equal(
    sizeRules(SHEET, ['fd-a'], PARTS),
    '@media (max-width: 809px) {\n  .fd-a {\n    font-size: 20px;\n  }\n}',
  );
  assert.equal(sizeRules(SHEET, ['fd-q'], PARTS), '');
});

test('as HTML, with what it needs first', () => {
  const out = asHtml(HTML, { sheet: SHEET, tokens: TOKENS, parts: PARTS });
  assert.match(
    out,
    /^<style>\n:root \{\n {2}--color-title: var\(--color-text\);\n {2}--color-text: #111;\n\}\n@media/,
  );
  assert.match(out, /<\/style>\n<h1 class="fd-a"/);
  assert.equal(asHtml('<p>Plain</p>', {}), '<p>Plain</p>');
  const given = asHtml(HTML, {
    tokens: TOKENS,
    rules: '.fd-a { margin: var(--space); }',
  });
  assert.match(given, /--space: 8px/);
  assert.match(given, /\.fd-a \{ margin: var\(--space\); \}/);
});

test('as React, a component named after the layer', () => {
  const out = asReact(HTML, 'Slow mornings, well.', {
    sheet: SHEET,
    tokens: TOKENS,
    parts: PARTS,
    toJsx: (h) => h.replace('class=', 'className='),
  });
  assert.match(out, /^export default function SlowMorningsWell\(\) \{/);
  assert.match(out, /<style>\{`:root/);
  assert.match(out, /<h1 className="fd-a"/);
  assert.match(
    asReact('<p>x</p>', '1 card', { toJsx: (h) => h }),
    /function Layer1Card\(\)/,
  );
  assert.match(
    asReact('<p style="--x: var(--t)">x</p>', 'A', {
      tokens: [{ name: '--t', value: '${boom}' }],
      toJsx: (h) => h,
    }),
    /\\\$\{boom\}/,
  );
});

test('its CSS: what’s on it, and at each size', () => {
  const el = {
    getAttribute: (n) =>
      n === 'style'
        ? 'color: var(--color-title); margin: 0'
        : n === 'class'
          ? 'hero fd-a'
          : null,
  };
  const out = asCss(el, { sheet: SHEET, tokens: TOKENS, parts: PARTS });
  assert.match(
    out,
    /\.layer \{\n {2}color: var\(--color-title\);\n {2}margin: 0;\n\}/,
  );
  assert.match(
    out,
    /@media \(max-width: 809px\) \{\n {2}\.layer \{\n {4}font-size: 20px;/,
  );
  assert.match(out, /--color-text: #111/);
});
