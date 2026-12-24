import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kindSuggestPrompt,
  kindSuggestSchema,
  resolveKindSuggest,
  suggestKind,
  validKindSuggest,
  SUGGEST_FORMATS,
} from '../../server/kindSuggest.js';

const body = (o) => ({
  text: 'A landing page for a small bakery',
  kind: 'image',
  format: null,
  references: { docs: 1 },
  ...o,
});

test('a kind suggestion request carries the words, the node’s kind and what’s wired in', () => {
  assert.equal(validKindSuggest(body()), true);
  assert.equal(
    validKindSuggest(body({ kind: 'prompt', references: undefined })),
    true,
  );
  assert.equal(validKindSuggest(body({ kind: 'code', format: 'react' })), true);
  for (const bad of [
    { text: '  ' },
    { text: 7 },
    { text: 'x'.repeat(4001) },
    { kind: 'doc' },
    { format: 'Site!' },
    { references: [] },
    { references: { images: -1 } },
    { references: { files: 2 } },
  ])
    assert.equal(validKindSuggest(body(bad)), false, JSON.stringify(bad));
});

test('Claude reads the words with the node’s kind, and is offered only the kinds the server makes', () => {
  const x = kindSuggestPrompt(body({ references: { docs: 1, images: 2 } }), [
    'image',
    'code',
  ]);
  assert.match(x.content, /The node is an Image node\./);
  assert.match(x.content, /Wired into it: 1 doc, 2 images\./);
  assert.match(
    x.content,
    /<words>\nA landing page for a small bakery\n<\/words>/,
  );
  assert.match(x.system, /- code: anything built from code/);
  assert.doesNotMatch(x.system, /- video:/);
  assert.match(
    x.system,
    /Answer that same kind when it fits, or when the words are too short/,
  );
  assert.deepEqual(kindSuggestSchema(['image', 'code']).properties.kind.enum, [
    'prompt',
    'image',
    'code',
  ]);
  assert.deepEqual(kindSuggestSchema().properties.format.enum, [
    'none',
    ...SUGGEST_FORMATS,
  ]);
  assert.match(
    kindSuggestPrompt(body({ kind: 'code', format: 'slides' })).content,
    /a Code node making slides/,
  );
});

test('another kind comes back with its label; the same kind, or an unsure one, offers nothing', () => {
  assert.deepEqual(
    resolveKindSuggest(
      { kind: 'code', format: 'site', label: 'A website.', sure: true },
      body(),
    ),
    { kind: 'code', format: 'site', label: 'a website' },
  );
  assert.deepEqual(
    resolveKindSuggest(
      { kind: 'prompt', format: 'none', label: 'a set of pieces', sure: true },
      body(),
    ),
    { kind: 'prompt', format: null, label: 'a set of pieces' },
  );
  assert.deepEqual(
    resolveKindSuggest(
      { kind: 'code', format: 'deck', label: 'a deck', sure: true },
      body({ kind: 'code', format: 'site' }),
    ),
    { kind: 'code', format: 'deck', label: 'a deck' },
  );
  for (const raw of [
    { kind: 'image', format: 'none', label: 'a poster', sure: true },
    { kind: 'code', format: 'site', label: 'a website', sure: false },
    { kind: 'video', format: 'none', label: 'a clip', sure: true },
    { kind: 'doc', format: 'none', label: 'a doc', sure: true },
    null,
  ])
    assert.deepEqual(
      resolveKindSuggest(raw, body(), ['image', 'code']),
      { kind: null },
      JSON.stringify(raw),
    );
  assert.deepEqual(
    resolveKindSuggest(
      { kind: 'code', format: 'site', label: 'a website', sure: true },
      body({ kind: 'code', format: 'site' }),
    ),
    { kind: null },
  );
  assert.equal(
    resolveKindSuggest(
      {
        kind: 'video',
        format: 'none',
        label: 'You probably want a video of this!',
        sure: true,
      },
      body(),
    ).label,
    '',
  );
  assert.equal(
    resolveKindSuggest(
      { kind: 'video', format: 'site', label: 'a clip', sure: true },
      body(),
    ).format,
    null,
  );
  assert.equal(
    resolveKindSuggest(
      { kind: '3d', format: 'none', label: 'A 3D model', sure: true },
      body(),
    ).label,
    'a 3D model',
  );
});

test('suggestKind asks once and resolves what comes back', async () => {
  let asked = 0;
  const out = await suggestKind(
    body(),
    ['image', 'video', 'code'],
    async (system, content, schema) => {
      asked++;
      assert.match(content, /bakery/);
      assert.deepEqual(schema.properties.kind.enum, [
        'prompt',
        'image',
        'video',
        'code',
      ]);
      return { kind: 'code', format: 'site', label: 'a website', sure: true };
    },
  );
  assert.equal(asked, 1);
  assert.deepEqual(out, { kind: 'code', format: 'site', label: 'a website' });
});
