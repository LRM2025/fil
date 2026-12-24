import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_STYLES,
  PAGE_DEFAULT,
  outlineOf,
  pageClass,
  readPage,
  slashMatches,
  styleOf,
  textStats,
} from '../../src/backend/textBlocks.js';

test('"/" lists every block, and narrows to what is typed after it', () => {
  assert.deepEqual(
    slashMatches('').map((i) => i.id),
    ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'quote', 'code', 'hr'],
  );
  assert.deepEqual(
    slashMatches('head').map((i) => i.id),
    ['h2', 'h1', 'h3'],
  );
  assert.deepEqual(
    slashMatches('list').map((i) => i.id),
    ['ul', 'ol'],
  );
  assert.equal(slashMatches('Div')[0].id, 'hr');
  assert.equal(slashMatches('h1')[0].id, 'h1');
  assert.equal(slashMatches('quo')[0].id, 'quote');
  assert.deepEqual(slashMatches('zzz'), []);
  for (const s of BLOCK_STYLES) assert.equal(!!s.hint, s.id !== 'p', s.id);
});

test('a selection’s style is read from what the editor says it has', () => {
  assert.equal(styleOf({}), 'p');
  assert.equal(styleOf({ block: 'p' }), 'p');
  assert.equal(styleOf({ block: 'h2' }), 'h2');
  assert.equal(styleOf({ block: 'pre' }), 'code');
  assert.equal(styleOf({ block: 'p', quote: true }), 'quote');
  assert.equal(styleOf({ block: 'h1', ul: true }), 'ul');
  assert.equal(styleOf({ ol: true }), 'ol');
  assert.equal(styleOf({ block: 'h4' }), 'p');
});

test('the outline is the headings down to subheadings, as they read', () => {
  const md = `---
name: plan
---
# I Plan a **Week** of Meals

Intro with a # that isn't a heading.

## Ten titles and the [pick](https://x.test)

### The \`thumbnail\`

#### Too deep

> ## Quoted heading

\`\`\`
# not a heading in code
\`\`\`
`;
  assert.deepEqual(outlineOf(md), [
    { level: 1, text: 'I Plan a Week of Meals' },
    { level: 2, text: 'Ten titles and the pick' },
    { level: 3, text: 'The thumbnail' },
    { level: 2, text: 'Quoted heading' },
  ]);
  assert.deepEqual(outlineOf(''), []);
});

test('counts read Markdown as the words it shows, and text as it is', () => {
  const md =
    '# Title here\n\n- **Bold** item with a [link](https://x.test)\n\n```js\nconst a = 1;\n```\n\n---\n';
  const s = textStats(md);
  assert.equal(s.words, 10);
  assert.equal(s.minutes, 1);
  assert.equal(textStats('').words, 0);
  assert.equal(textStats('').minutes, 0);
  assert.equal(textStats('# x', false).words, 1);
  assert.equal(textStats('one\ntwo three', false).lines, 2);
  assert.equal(textStats('word '.repeat(690), false).minutes, 3);
  assert.equal(textStats("It's a well-known week’s plan", false).words, 5);
});

test('page settings fall back to the defaults, and name their classes', () => {
  assert.deepEqual(readPage(), PAGE_DEFAULT);
  assert.equal(pageClass(PAGE_DEFAULT), '');
  assert.equal(
    pageClass({ font: 'serif', small: true, wide: true }),
    ' lv-pg-serif lv-pg-small lv-pg-wide',
  );
  assert.equal(
    pageClass({ font: 'mono', small: false, wide: false }),
    ' lv-pg-mono',
  );
});
