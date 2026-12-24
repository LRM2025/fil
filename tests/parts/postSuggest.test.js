import test from 'node:test';
import assert from 'node:assert/strict';
import {
  postSuggestPrompt,
  resolvePostSuggest,
  suggestPost,
  validPostSuggest,
  SUGGEST_SCHEMAS,
} from '../../server/postSuggest.js';

const body = (o) => ({
  mode: 'rewrite',
  platform: 'x',
  index: 0,
  text: 'Ok so I shipped it.',
  ...o,
});

test('a post suggestion request says what to suggest for which item', () => {
  assert.equal(validPostSuggest(body()), true);
  assert.equal(
    validPostSuggest(body({ mode: 'hashtags', text: '', title: 'A video' })),
    true,
  );
  assert.equal(
    validPostSuggest(body({ thread: ['a', 'b'], instruction: 'Shorter' })),
    true,
  );
  for (const bad of [
    { mode: 'translate' },
    { platform: 'myspace' },
    { index: -1 },
    { index: 1.5 },
    { text: '  ' },
    { text: 7 },
    { thread: 'x' },
    { instruction: 'x'.repeat(1001) },
    { mode: 'hashtags', text: '', title: '' },
  ])
    assert.equal(validPostSuggest(body(bad)), false, JSON.stringify(bad));
});

test('Claude reads the item, the post around it and its platform’s ways', () => {
  const x = postSuggestPrompt(
    body({
      thread: ['Ok so I shipped it.', 'Here is how.'],
      instruction: 'More casual',
    }),
  );
  assert.match(x.system, /fits in 280 characters as X counts them/);
  assert.match(x.system, /Every one also does what they want/);
  assert.match(x.content, /This is the original post of the post\./);
  assert.match(x.content, /<item name="Reply 1">\nHere is how\.\n<\/item>/);
  assert.match(x.content, /What they want: More casual/);
  assert.doesNotMatch(x.content, /<item name="Original post">/);
  const c = postSuggestPrompt(
    body({ platform: 'tiktok', index: 1, text: 'Link in bio' }),
  );
  assert.match(c.system, /fits in 150 characters\./);
  assert.match(c.system, /the author's own comment under their post/);
  assert.match(c.content, /This is the pinned comment\./);
  assert.match(
    postSuggestPrompt(body({ platform: 'instagram' })).system,
    /keeps that line first, word for word/,
  );
  const h = postSuggestPrompt(body({ mode: 'hashtags', platform: 'linkedin' }));
  assert.match(h.system, /up to three hashtags at the end/);
  assert.match(h.system, /counting the hashtags the post already has/);
});

test('hashtags come back as real tags, once each, none the post has', () => {
  const out = resolvePostSuggest(
    {
      tags: [
        { tag: '#ClaudeCode', why: 'devs using it.' },
        { tag: 'claudecode', why: 'again' },
        { tag: 'AI tools', why: 'spaces join' },
        { tag: 'shipped', why: 'already there' },
        { tag: '2026', why: 'no letter' },
        { tag: 'design-systems', why: 'not a tag' },
        ...Array.from({ length: 10 }, (_, i) => ({ tag: `tag${i}`, why: '' })),
      ],
      advice: 'Add one.',
    },
    { mode: 'hashtags', platform: 'x', text: 'I #shipped it' },
  );
  assert.deepEqual(out.tags.slice(0, 2), [
    { tag: 'ClaudeCode', why: 'devs using it' },
    { tag: 'AItools', why: 'spaces join' },
  ]);
  assert.equal(out.tags.length, 8);
  assert.equal(out.advice, 'Add one.');
  assert.throws(
    () =>
      resolvePostSuggest(
        { tags: [{ tag: 'shipped' }] },
        { mode: 'hashtags', platform: 'x', text: '#shipped' },
      ),
    /no hashtags/,
  );
});

test('rewrites come back different, fitting and three at most', () => {
  const text = 'Ok so I shipped it.';
  const out = resolvePostSuggest(
    {
      options: [
        { text: 'Ok so I shipped it.', note: 'Same' },
        { text: 'I shipped it.', note: 'Cut filler.' },
        { text: 'I shipped it.', note: 'Again' },
        { text: 'x'.repeat(300), note: 'Too long for X' },
        { text: '```\nShipped it today.\n```', note: '' },
        { text: 'Shipped.', note: 'Shorter' },
        { text: 'Done.', note: 'Shortest' },
      ],
    },
    { mode: 'rewrite', platform: 'x', text },
  );
  assert.deepEqual(out.options, [
    { text: 'I shipped it.', note: 'Cut filler' },
    { text: 'Shipped it today.', note: 'Rewritten' },
    { text: 'Shipped.', note: 'Shorter' },
  ]);
  const long = 'y'.repeat(400);
  assert.equal(
    resolvePostSuggest(
      { options: [{ text: long + '!', note: 'Louder' }] },
      { mode: 'rewrite', platform: 'x', text: long },
    ).options.length,
    1,
  );
  assert.throws(
    () =>
      resolvePostSuggest(
        { options: [{ text, note: 'Same' }] },
        { mode: 'rewrite', platform: 'x', text },
      ),
    /didn’t fit/,
  );
});

test('suggestions are asked for with their own shape', async () => {
  let seen;
  const out = await suggestPost(
    body({ mode: 'hashtags' }),
    async (system, content, schema) => {
      seen = schema;
      return { tags: [{ tag: 'gamedev', why: 'game makers' }], advice: '' };
    },
  );
  assert.equal(seen, SUGGEST_SCHEMAS.hashtags);
  assert.deepEqual(out, {
    tags: [{ tag: 'gamedev', why: 'game makers' }],
    advice: '',
  });
});

test('picking an item asks once for three edits and five hashtags together', async () => {
  const body = {
    mode: 'auto',
    platform: 'x',
    index: 0,
    text: 'Fil now shows your posts the way people will see them. #buildinpublic',
    title: '',
    thread: [],
    instruction: '',
  };
  assert.ok(validPostSuggest(body));
  assert.ok(
    validPostSuggest({ ...body, text: '', title: 'A video' }),
    'a title alone gets hashtags',
  );
  const { system } = postSuggestPrompt(body);
  assert.match(system, /3 rewrites/);
  assert.match(system, /Suggest 5 hashtags/);
  const tags = [
    'buildinpublic',
    'ProductDesign',
    'AItools',
    'indiehackers',
    'design',
    'ux',
    'startups',
  ].map((tag) => ({ tag, why: 'reach.' }));
  const options = [
    {
      text: 'Fil shows your posts the way people will see them. #buildinpublic',
      note: 'Tighter first line',
    },
  ];
  let schema;
  const out = await suggestPost(
    body,
    async (s, c, sc) => ((schema = sc), { options, tags }),
  );
  assert.deepEqual(Object.keys(schema.properties), ['options', 'tags']);
  assert.equal(out.options.length, 1);
  assert.deepEqual(
    out.tags.map((t) => t.tag),
    ['ProductDesign', 'AItools', 'indiehackers', 'design', 'ux'],
    'five, none the post has',
  );
  assert.deepEqual(
    resolvePostSuggest({ options, tags: [] }, body).tags,
    [],
    'edits without hashtags still come',
  );
  assert.throws(
    () => resolvePostSuggest({ options: [], tags: [] }, body),
    /nothing to suggest/,
  );
});
