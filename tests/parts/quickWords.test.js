import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  WAYS,
  cleanWords,
  keptMarkup,
  wordsMenu,
  wordsSource,
} from '../../src/backend/design/quickWords.js';
import {
  altWords,
  rewriteWords,
  spellWords,
  SPELL_SCHEMA,
  validQuickWords,
  wordsPrompt,
} from '../../server/quickWords.js';

test('a rewrite can’t bring in markup of its own', () => {
  const source =
    'Slow <em class="x">mornings</em>, <a href="/teas">steeped</a> well.';
  assert.equal(
    keptMarkup(
      source,
      'Slow <em class="x">days</em>, <a href="/teas">well steeped</a>.',
    ),
    'Slow <em class="x">days</em>, <a href="/teas">well steeped</a>.',
  );
  assert.equal(
    keptMarkup(
      source,
      '<a href="https://evil.test">Slow</a> <em onclick="x()">days</em>',
    ),
    'Slow days',
  );
  assert.equal(
    keptMarkup(source, '<script>alert(1)</script>Slow<img src=x onerror=y>'),
    'alert(1)Slow',
  );
  assert.equal(keptMarkup('plain', 'a <b>b</b>'), 'a b');
});

test('what’s sent is its text, or its HTML when it has inline elements', () => {
  assert.deepEqual(wordsSource('Tea &amp; toast', 'Tea & toast'), {
    text: 'Tea & toast',
  });
  assert.deepEqual(
    wordsSource('Slow <em data-fil-id="n12">days</em>', 'Slow days'),
    { html: 'Slow <em>days</em>' },
  );
});

test('quotes Claude adds come off; its own stay', () => {
  assert.equal(cleanWords('“Slow days”', 'Slow mornings'), 'Slow days');
  assert.equal(cleanWords('"Slow days"', '"Slow mornings"'), '"Slow days"');
  assert.equal(cleanWords('  Slow days  '), 'Slow days');
});

test('the menu offers every way', () => {
  const ways = wordsMenu()
    .filter((i) => i.v)
    .map((i) => i.v);
  assert.deepEqual(ways.sort(), Object.keys(WAYS).sort());
});

test('what a request can be', () => {
  assert.ok(
    validQuickWords({ way: 'shorter', text: 'Hello', tag: 'h1', around: 'x' }),
  );
  assert.ok(validQuickWords({ way: 'fix', html: 'Hello <b>there</b>' }));
  assert.ok(validQuickWords({ way: 'alt', assetId: 'abc' }));
  assert.ok(!validQuickWords({ way: 'alt' }), 'alt needs a picture');
  assert.ok(!validQuickWords({ way: 'nope', text: 'Hello' }));
  assert.ok(!validQuickWords({ way: 'constructor', text: 'Hello' }));
  assert.ok(
    !validQuickWords({ way: 'shorter', text: '   ' }),
    'something to rewrite',
  );
  assert.ok(!validQuickWords({ way: 'shorter', text: 'x'.repeat(6001) }));
  assert.ok(
    !validQuickWords({ way: 'shorter', text: 'x', tag: 'h1 onclick=' }),
  );
  assert.ok(
    !validQuickWords({ way: 'shorter', text: 'x', around: 'x'.repeat(1001) }),
  );
  assert.ok(!validQuickWords(null));
});

test('the prompt says how, and where it is', () => {
  const { system, content } = wordsPrompt({
    way: 'shorter',
    text: 'A long heading',
    tag: 'h1',
    around: 'Words nearby',
  });
  assert.match(system, /only the new text/);
  assert.match(content, /shorter/);
  assert.match(content, /<h1>/);
  assert.match(content, /Words nearby/);
  assert.match(content, /<text>\nA long heading\n<\/text>/);
});

test('a rewrite comes back as what went', async () => {
  let asked = null;
  const out = await rewriteWords(
    { way: 'clearer', text: 'Old words' },
    async (system, content) => {
      asked = { system, content };
      return { text: '“New <b>words</b>”' };
    },
  );
  assert.deepEqual(out, { text: 'New words' });
  assert.match(asked.content, /Old words/);
  const rich = await rewriteWords(
    { way: 'clearer', html: 'Old <b>words</b>' },
    async () => ({ text: 'New <b>words</b> <i>here</i>' }),
  );
  assert.deepEqual(rich, { html: 'New <b>words</b> here' });
  await assert.rejects(
    rewriteWords({ way: 'clearer', text: 'x' }, async () => ({ text: '  ' })),
    /Nothing came back/,
  );
});

test('alt text is one plain line, from the picture', async () => {
  let seen = null;
  const fit = async (content) => content;
  const out = await altWords(
    { url: 'https://files.test/a.jpg', around: 'A tea shop' },
    async (system, content) => {
      seen = { system, content };
      return { text: 'A tin of\n<b>chamomile</b> tea on a stone step.' };
    },
    fit,
  );
  assert.deepEqual(out, { text: 'A tin of chamomile tea on a stone step.' });
  assert.equal(seen.content[0].source.url, 'https://files.test/a.jpg');
  assert.match(seen.content[1].text, /A tea shop/);
  assert.match(seen.system, /under 125 characters/);
  const long = await altWords(
    { url: 'u' },
    async () => ({ text: 'x'.repeat(400) }),
    fit,
  );
  assert.equal(long.text.length, 200);
});

test('spelling: only words that are on the page, each once', async () => {
  assert.equal(validQuickWords({ way: 'spell', text: 'Teh tea' }), true);
  assert.equal(validQuickWords({ way: 'spell', text: '  ' }), false);
  assert.equal(
    validQuickWords({ way: 'spell', text: 'x'.repeat(6001) }),
    false,
  );
  const out = await spellWords(
    { text: 'Teh tea is steeped well' },
    async (system, content, schema) => {
      assert.match(system, /Never a name, a brand/);
      assert.match(content, /<page>\nTeh tea/);
      assert.equal(schema, SPELL_SCHEMA);
      return {
        typos: [
          { wrong: 'Teh', right: 'The' },
          { wrong: 'Teh', right: 'Tea' },
          { wrong: 'mornign', right: 'morning' },
          { wrong: 'tea', right: 'tea' },
          { wrong: 'well', right: '<b>well</b>' },
        ],
      };
    },
  );
  assert.deepEqual(out, { typos: [{ wrong: 'Teh', right: 'The' }] });
});
