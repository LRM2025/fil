import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mentionAt,
  matchRank,
  matching,
  mentionName,
  noteMentions,
  firstBracket,
} from '../../src/backend/mentions.js';
import { TEMPLATES } from '../../src/backend/templates.js';

test('"/" and "@" open a menu where a word starts', () => {
  assert.deepEqual(mentionAt('/', 1), { trigger: '/', query: '', start: 0 });
  const t = 'cleaner, outline /templ';
  assert.deepEqual(mentionAt(t, t.length), {
    trigger: '/',
    query: 'templ',
    start: 17,
  });
  const a = 'use @hero';
  assert.deepEqual(mentionAt(a, a.length), {
    trigger: '@',
    query: 'hero',
    start: 4,
  });
  assert.equal(mentionAt('use @hero now', 9).query, 'hero');
});

test('links, emails and finished words leave it closed', () => {
  for (const t of [
    'see https://apple.com/mac',
    'mail me@example.com',
    'and/or',
    'use @hero ',
    'cleaner, outline',
  ])
    assert.equal(mentionAt(t, t.length), null, t);
});

test('matches by the start of a name first, ignoring spaces and dashes', () => {
  assert.equal(matchRank('', 'Anything'), 0);
  assert.equal(matchRank('landing-p', 'Landing page'), 0);
  assert.equal(matchRank('page', 'Landing page'), 1);
  assert.equal(matchRank('xyz', 'Landing page'), -1);
  const list = [{ n: 'Pricing page' }, { n: 'Landing page' }, { n: 'Pages' }];
  assert.deepEqual(
    matching(list, 'pag', (x) => [x.n]).map((x) => x.n),
    ['Pages', 'Pricing page', 'Landing page'],
  );
  assert.equal(matching(list, '', (x) => [x.n], 2).length, 2);
});

test('a file named in a prompt says which attached file it is', () => {
  const files = [
    { name: 'Image 1', note: 'attached image 1' },
    { name: 'Image 12', note: 'attached image 2' },
    { name: 'Logo', note: 'attached image 3' },
  ];
  assert.equal(
    noteMentions('put @logo top left, @Image 12 behind, and @Image 1', files),
    'put @logo (attached image 3) top left, @Image 12 (attached image 2) behind, and @Image 1 (attached image 1)',
  );
  assert.equal(noteMentions('me@logo', files), 'me@logo');
  assert.equal(noteMentions('@Logos', files), '@Logos');
  assert.equal(noteMentions('no mentions', files), 'no mentions');
});

test('names and templates read well as typed words', () => {
  assert.equal(mentionName('  Hero\n photo.png '), 'Hero photo.png');
  assert.equal(mentionName('x'.repeat(90)).length, 60);
  const landing = TEMPLATES.flatMap((c) => c.items).find(
    (t) => t.medium === 'code',
  );
  const [a, b] = firstBracket(landing.prompt);
  assert.match(landing.prompt.slice(a, b), /^\[[^\]]+\]$/);
  assert.equal(firstBracket('No brackets'), null);
});
