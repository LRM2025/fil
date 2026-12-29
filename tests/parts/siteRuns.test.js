import test from 'node:test';
import assert from 'node:assert/strict';
import { splitCodes } from '../../server/jobs.js';
import { openaiRequest, geminiRequest } from '../../server/code.js';
import { generationInput } from '../../server/higgsfield.js';
import { composeData } from '../../src/backend/siteData.js';

const SYSTEM =
  '<!doctype html><html><head><meta name="fil-system" content="1"><title>Mossa</title><style data-fil-tokens>:root{--color-bg:#efe9df;}</style></head><body></body></html>';
const PAGE = '<!doctype html><html><body><h1>Home</h1></body></html>';
const DATA = JSON.stringify({
  site: { name: 'Mossa' },
  products: [{ slug: 'honey', name: 'Honey' }],
});

test('a page run fed by a design system and data reads both, and revises only its page', () => {
  const prepared = {
    codes: [
      { name: 'Home', mime: 'text/html', text: PAGE },
      {
        name: 'Mossa system',
        mime: 'application/vnd.fil.system+html',
        text: SYSTEM,
      },
      { name: 'Mossa data', mime: 'application/json', text: DATA },
      { name: 'Team', mime: 'text/csv', text: 'slug,name\nada,Ada\n' },
    ],
  };
  const out = splitCodes(prepared, 'site');
  assert.deepEqual(
    out.codes.map((c) => c.name),
    ['Home'],
  );
  assert.match(out.system, /--color-bg/);
  const data = JSON.parse(out.data);
  assert.deepEqual(data.products, [{ slug: 'honey', name: 'Honey' }]);
  assert.deepEqual(data.team, [{ slug: 'ada', name: 'Ada' }]);
  assert.deepEqual(
    splitCodes(prepared, 'data').codes.map((c) => c.name),
    ['Home', 'Mossa data', 'Team'],
  );
  assert.equal(splitCodes(prepared, 'data').data, undefined);
  assert.equal(splitCodes(prepared, 'system').system, undefined);
  const plain = { codes: [{ name: 'Home', mime: 'text/html', text: PAGE }] };
  assert.equal(splitCodes(plain, 'site'), plain);
});

test('the data reaches the model before the prompt, from every provider', async () => {
  const refs = splitCodes(
    { codes: [{ name: 'Mossa data', mime: 'application/json', text: DATA }] },
    'site',
  );
  const run = generationInput(
    {
      medium: 'code',
      model: 'gpt-6.3-astra',
      prompt: 'An about page',
      format: 'site',
    },
    refs,
  );
  assert.match(run.input.data, /Honey/);
  const oa = JSON.stringify(openaiRequest(run.input));
  assert.ok(
    oa.indexOf('site-data') > 0 &&
      oa.indexOf('site-data') < oa.indexOf('An about page'),
  );
  const g = JSON.stringify(
    await geminiRequest({ ...run.input, model: 'gemini-3-pro' }),
  );
  assert.match(g, /site-data/);
  const none = generationInput(
    { medium: 'code', model: 'gpt-6.3-astra', prompt: 'x', format: 'site' },
    {},
  );
  assert.doesNotMatch(JSON.stringify(openaiRequest(none.input)), /site-data/);
});

test('long data is shortened for the model, keeping each list’s first entries', () => {
  const big = JSON.stringify({
    site: { name: 'Big' },
    posts: Array.from({ length: 500 }, (_, i) => ({
      slug: 'p' + i,
      title: 'Post ' + i,
      body: 'x'.repeat(200),
    })),
  });
  const out = composeData(
    [{ name: 'Big', mime: 'application/json', text: big }],
    20000,
  );
  assert.ok(out.length <= 20000);
  const v = JSON.parse(out);
  assert.equal(v.site.name, 'Big');
  assert.ok(v.posts.length < 500 && v.posts.at(-1).$more > 0);
  assert.equal(
    composeData([{ name: 'Bad', mime: 'application/json', text: '{' }]),
    '{}',
  );
});
