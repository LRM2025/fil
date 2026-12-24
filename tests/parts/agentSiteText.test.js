import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { editedParts } from '../../src/backend/siteFinish.js';
import { syncData } from '../../src/backend/design/dataBind.js';
import { readData, plainOf } from '../../src/backend/siteData.js';

withDom();

const page = ({
  hero,
  intro = '<p>Every <strong>model</strong>.</p>',
  stat = '300',
  posts,
  limit = '',
}) => `<!doctype html>
<html lang="en"><head><title>SpaceXSI</title></head><body>
<section class="hero"><h1 data-fil-bind="site.headline">${hero}</h1><div data-fil-bind-html="site.intro">${intro}</div><b data-fil-bind="stats.queries">${stat}</b></section>
<ul data-fil-each="posts"${limit}>${posts.map(([i, t]) => `<li${i == null ? '' : ` data-fil-i="${i}"`}><img data-fil-bind-src="photo" src="facet:asset/p${i}"><b data-fil-bind="title">${t}</b></li>`).join('')}</ul>
</body></html>`;
const DATA = JSON.stringify(
  {
    site: { headline: 'One API. Every modality.', intro: 'Every **model**.' },
    stats: { queries: 300 },
    posts: [
      { slug: 'grok', title: 'Grok 4.7 is here', photo: 'facet:asset/p0' },
      { slug: 'colossus', title: 'Colossus 2', photo: 'facet:asset/p1' },
      { slug: 'voice', title: 'Voice mode', photo: 'facet:asset/p2' },
    ],
  },
  null,
  2,
);
const BEFORE = page({
  hero: 'One API. Every modality.',
  posts: [
    [0, 'Grok 4.7 is here'],
    [1, 'Colossus 2'],
    [2, 'Voice mode'],
  ],
});
const finish = (after, before = BEFORE, data = DATA) => {
  const r = editedParts(after, before, {
    data: { text: data, kind: 'json', name: 'Orbit data' },
  });
  return {
    data: r.data && JSON.parse(r.data),
    page: syncData(
      after,
      plainOf(readData(r.data || data, 'json', 'Orbit data')),
    ),
  };
};

test('an agent’s new words on a bound page stay once the page is in step with its data', () => {
  const after = page({
    hero: 'The browser that thinks with you.',
    intro: '<p>Tabs that <strong>tidy</strong> themselves.</p>',
    stat: '12',
    posts: [
      [0, 'Introducing Orbit'],
      [1, 'Tab Stacks'],
      [2, 'Orbit Assist'],
    ],
  });
  const { data, page: out } = finish(after);
  assert.match(out, /The browser that thinks with you\./);
  assert.match(out, /Introducing Orbit/);
  assert.match(out, /Orbit Assist/);
  assert.equal(data.site.headline, 'The browser that thinks with you.');
  assert.equal(data.site.intro, 'Tabs that **tidy** themselves.');
  assert.equal(data.stats.queries, 12);
  assert.deepEqual(
    data.posts.map((p) => p.slug),
    ['grok', 'colossus', 'voice'],
  );
});

test('entries reordered, taken out and added on the page are the collection’s', () => {
  const after = page({
    hero: 'One API. Every modality.',
    posts: [
      [2, 'Voice mode'],
      [1, 'Colossus 2'],
      [null, 'Agent mode'],
    ],
  });
  const { data, page: out } = finish(after);
  assert.deepEqual(
    data.posts.map((p) => p.title),
    ['Voice mode', 'Colossus 2', 'Agent mode'],
  );
  assert.equal(data.posts[2].slug, 'agent-mode');
  assert.equal(data.posts[2].photo, 'facet:asset/pnull');
  assert.match(out, /Agent mode/);
  assert.doesNotMatch(out, /Grok 4\.7/);
});

test('a list showing some entries only adds, and what changed in the data meanwhile stays', () => {
  const limited = (posts) =>
    page({
      hero: 'One API. Every modality.',
      posts,
      limit: ' data-fil-limit="2"',
    });
  const before = limited([
    [0, 'Grok 4.7 is here'],
    [1, 'Colossus 2'],
  ]);
  const meanwhile = DATA.replace('Voice mode', 'Voice mode 2');
  const { data } = finish(limited([[1, 'Colossus 3']]), before, meanwhile);
  assert.deepEqual(
    data.posts.map((p) => p.title),
    ['Grok 4.7 is here', 'Colossus 3', 'Voice mode 2'],
  );
});

test('a page the edit left as it was changes nothing, and a stale value isn’t taken back', () => {
  assert.equal(
    editedParts(BEFORE, BEFORE, { data: { text: DATA, kind: 'json' } }).data,
    null,
  );
  const stale = BEFORE.replace('One API. Every modality.', 'One API.');
  assert.equal(
    editedParts(stale.replace('Colossus 2', 'Colossus 3'), stale, {
      data: { text: DATA, kind: 'json' },
    }).data.includes('"One API."'),
    false,
  );
});
