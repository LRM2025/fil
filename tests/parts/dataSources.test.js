import test from 'node:test';
import assert from 'node:assert/strict';
import { readData, writeData } from '../../src/backend/siteData.js';
import {
  sheetCsv,
  sourceOf,
  sourceName,
  readSource,
  jsonLists,
  autoMap,
  keyColumn,
  sourceValue,
  dateValue,
  numberValue,
  syncCollection,
  syncSummary,
  cleanSource,
  sourcesOf,
  withSource,
  typeChoice,
  SHEET_PRIVATE,
  SOURCE_ROWS,
} from '../../src/backend/dataSources.js';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
const csvOf = (gid) =>
  `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv${gid ? `&gid=${gid}` : ''}`;

test('a Google Sheet’s share, edit and published links are read as its CSV, its tab kept', () => {
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`),
    csvOf(),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=123`),
    csvOf('123'),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=55#gid=55`),
    csvOf('55'),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}`),
    csvOf(),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}/view`),
    csvOf(),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit#gid=9`),
    csvOf('9'),
  );
  assert.equal(
    sheetCsv(
      `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=4`,
    ),
    csvOf('4'),
  );
  assert.equal(
    sheetCsv(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=abc`),
    csvOf(),
  );
  assert.equal(
    sheetCsv(
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pubhtml',
    ),
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pub?output=csv',
  );
  assert.equal(
    sheetCsv(
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pubhtml?gid=7&single=true',
    ),
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pub?gid=7&single=true&output=csv',
  );
  assert.equal(
    sheetCsv(
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pub?output=csv',
    ),
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vQx_y-Z123/pub?output=csv',
  );
  const gviz = `https://docs.google.com/spreadsheets/d/${ID}/gviz/tq?tqx=out:csv&sheet=Posts`;
  assert.equal(sheetCsv(gviz), gviz);
  assert.equal(sheetCsv('https://example.com/spreadsheets/d/x/edit'), null);
  assert.equal(sheetCsv(`https://docs.google.com/document/d/${ID}/edit`), null);
  assert.equal(sheetCsv('not a link'), null);

  assert.deepEqual(
    sourceOf(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=2`),
    {
      url: `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=2`,
      read: csvOf('2'),
      kind: 'sheet',
    },
  );
  assert.equal(sourceOf('https://cdn.example.com/menu.json').kind, 'json');
  assert.equal(sourceOf('https://cdn.example.com/menu.CSV').kind, 'csv');
  assert.equal(sourceOf('https://api.example.com/v1/menu').kind, null);
  assert.throws(() => sourceOf(''), { plain: true, message: /Paste a link/ });
  assert.throws(() => sourceOf('ftp://example.com/a.csv'), {
    plain: true,
    message: /http and https/,
  });
  assert.throws(() => sourceOf('menu.csv'), {
    plain: true,
    message: /web address/,
  });
  assert.throws(
    () => sourceOf(`https://docs.google.com/document/d/${ID}/edit`),
    { plain: true, message: /Google Doc/ },
  );
  assert.equal(
    sourceName({ kind: 'sheet', url: 'https://docs.google.com/x' }),
    'Google Sheet',
  );
  assert.equal(
    sourceName({ kind: 'json', url: 'https://www.cdn.example.com/a.json' }),
    'cdn.example.com',
  );
});

test('CSV: quoted commas, quotes and line breaks, CRLF, a BOM, tabs or semicolons', () => {
  const t = readSource(
    '﻿slug,title,notes\r\nsecond-steep,"Steep, then steep again","He said ""wait"".\r\nThen poured."\r\n\r\nchai,Chai,\r\n',
    { kind: 'sheet' },
  );
  assert.equal(t.kind, 'csv');
  assert.deepEqual(t.columns, ['slug', 'title', 'notes']);
  assert.deepEqual(t.rows, [
    {
      slug: 'second-steep',
      title: 'Steep, then steep again',
      notes: 'He said "wait".\nThen poured.',
    },
    { slug: 'chai', title: 'Chai', notes: '' },
  ]);
  assert.deepEqual(readSource('name,,name\nA\n').columns, [
    'name',
    'Column 2',
    'name 2',
  ]);
  assert.deepEqual(readSource('name,,name\nA\n').rows, [
    { name: 'A', 'Column 2': '', 'name 2': '' },
  ]);
  assert.deepEqual(readSource('name\tprice\nTea\t4\n', { kind: 'csv' }).rows, [
    { name: 'Tea', price: '4' },
  ]);
  assert.deepEqual(
    readSource('name;price\nTea;"4,50"\n', { kind: 'csv' }).rows,
    [{ name: 'Tea', price: '4,50' }],
  );
});

test('an empty, broken or web-page source is refused', () => {
  assert.throws(() => readSource('slug,title\n', { kind: 'sheet' }), {
    plain: true,
    message: /no rows under its header/,
  });
  assert.throws(() => readSource('   \n', { kind: 'csv' }), {
    plain: true,
    message: /nothing in it/,
  });
  assert.throws(
    () =>
      readSource('<!doctype html><html><title>Sign in</title>', {
        kind: 'sheet',
        type: 'text/html',
      }),
    { message: SHEET_PRIVATE },
  );
  assert.throws(
    () => readSource('<html><body>Hi</body></html>', { kind: null }),
    { plain: true, message: /web page/ },
  );
  assert.throws(() => readSource('{"items": [', { kind: 'json' }), {
    plain: true,
    message: /JSON can’t be read/,
  });
  assert.throws(() => readSource('{"count": 3}', { kind: 'json' }), {
    plain: true,
    message: /no list of entries/,
  });
  const many =
    'n\n' + Array.from({ length: SOURCE_ROWS + 1 }, (_, i) => i).join('\n');
  assert.throws(() => readSource(many), {
    plain: true,
    message: /Up to 5,000/,
  });
  const wide =
    Array.from({ length: 101 }, (_, i) => `c${i}`).join(',') +
    '\n' +
    Array(101).fill('x').join(',');
  assert.throws(() => readSource(wide), {
    plain: true,
    message: /101 columns/,
  });
});

test('JSON: an array, or an object holding one at a path, the largest unless one is chosen', () => {
  const root = readSource(
    '[{"name":"Tea","price":4},{"name":"Cake","tags":["sweet"]}]',
    { type: 'application/json' },
  );
  assert.equal(root.kind, 'json');
  assert.equal(root.path, '');
  assert.deepEqual(root.columns, ['name', 'price', 'tags']);
  assert.deepEqual(root.rows[1], { name: 'Cake', tags: ['sweet'] });
  const v = {
    meta: { count: 2 },
    data: { featured: [{ id: 1 }], items: [{ id: 1 }, { id: 2 }, { id: 3 }] },
    tags: ['a', 'b'],
  };
  assert.deepEqual(jsonLists(v), [
    { path: 'data.featured', rows: 1 },
    { path: 'data.items', rows: 3 },
  ]);
  const text = JSON.stringify(v);
  assert.equal(readSource(text).path, 'data.items');
  assert.equal(readSource(text).rows.length, 3);
  const chosen = readSource(text, { path: 'data.featured' });
  assert.equal(chosen.path, 'data.featured');
  assert.deepEqual(chosen.rows, [{ id: 1 }]);
  assert.deepEqual(
    chosen.paths.map((p) => p.path),
    ['data.featured', 'data.items'],
  );
  assert.equal(readSource(text, { path: 'nope' }).path, 'data.items');
  assert.equal(
    readSource('{"rows":[{"a":1}]}', { kind: null, type: 'text/plain' }).path,
    'rows',
  );
});

test('values are made each field’s type', () => {
  const f = (type, more = {}) => ({ key: 'x', type, ...more });
  assert.equal(numberValue('$1,200.50'), 1200.5);
  assert.equal(numberValue('12%'), 12);
  assert.equal(numberValue('(4)'), -4);
  assert.equal(numberValue('soon'), 'soon');
  assert.equal(sourceValue('', f('number')), '');
  assert.equal(sourceValue('TRUE', f('boolean')), true);
  assert.equal(sourceValue('Yes', f('boolean')), true);
  assert.equal(sourceValue('✓', f('boolean')), true);
  assert.equal(sourceValue('no', f('boolean')), false);
  assert.equal(sourceValue('', f('boolean')), false);
  assert.equal(dateValue('2026-11-03'), '2026-11-03');
  assert.equal(
    dateValue('2026-11-03T17:00:00.000Z'),
    '2026-11-03T17:00:00.000Z',
  );
  assert.equal(dateValue('11/3/2026'), '2026-11-03');
  assert.equal(dateValue('25/12/2026'), '2026-12-25');
  assert.equal(dateValue('3.11.2026'), '2026-11-03');
  assert.equal(dateValue('2026/1/9'), '2026-01-09');
  assert.equal(dateValue('Nov 3, 2026'), '2026-11-03');
  assert.equal(dateValue('next week'), 'next week');
  assert.deepEqual(sourceValue('brewing, blends; farms', f('tags')), [
    'brewing',
    'blends',
    'farms',
  ]);
  assert.deepEqual(sourceValue(['a', 'b'], f('tags')), ['a', 'b']);
  assert.deepEqual(sourceValue('{"a":1}', f('json')), { a: 1 });
  assert.equal(sourceValue({ a: 1 }, f('text')), '{"a":1}');
  assert.equal(sourceValue(['a', 'b'], f('text')), 'a, b');
  assert.equal(sourceValue('  Steep  ', f('text')), 'Steep');
  assert.equal(sourceValue('javascript:alert(1)', f('link')), '');
  assert.equal(sourceValue(' java\tscript:alert(1)', f('link')), '');
  assert.equal(sourceValue('data:text/html,<b>', f('image')), '');
  assert.equal(
    sourceValue('https://cdn.example.com/a.png', f('image')),
    'https://cdn.example.com/a.png',
  );
  const asset = 'facet:asset/0d4c5a8e-1111-4a2b-8c3d-9e8f7a6b5c4d';
  assert.equal(sourceValue(asset, f('image')), '');
  assert.equal(
    sourceValue(asset, f('image'), { known: new Set([asset]) }),
    asset,
  );
  assert.deepEqual(typeChoice('reference:authors'), {
    type: 'reference',
    to: 'authors',
  });
  assert.equal(typeChoice('reference'), null);
  assert.equal(typeChoice('colour'), null);
});

const JOURNAL = () =>
  readData(
    JSON.stringify({
      $fields: {
        posts: {
          author: { type: 'reference', to: 'authors' },
          topics: { type: 'references', to: 'topics' },
          kind: { type: 'option', options: ['Essay'] },
        },
      },
      authors: [
        { slug: 'mira-okafor', name: 'Mira Okafor' },
        { slug: 'ana-lima', name: 'Ana Lima' },
      ],
      topics: [
        { slug: 'brewing', name: 'Brewing' },
        { slug: 'blends', name: 'Blends' },
      ],
      posts: [
        {
          slug: 'second-steep',
          title: 'Second steep',
          minutes: 3,
          kind: 'Essay',
          author: 'mira-okafor',
          topics: ['brewing'],
          photo: 'facet:asset/0d4c5a8e-1111-4a2b-8c3d-9e8f7a6b5c4d',
        },
        {
          slug: 'iced-earl-grey',
          title: 'Iced Earl Grey',
          minutes: 2,
          kind: 'Essay',
          author: 'ana-lima',
          topics: [],
          photo: '',
          $status: 'draft',
        },
        {
          slug: 'old-news',
          title: 'Old news',
          minutes: 1,
          kind: 'Essay',
          author: '',
          topics: [],
          photo: '',
        },
      ],
    }),
  );

test('columns match fields by name; the key is a slug, an id, else a name', () => {
  const d = JOURNAL();
  const posts = d.collections.find((c) => c.key === 'posts');
  const columns = [
    'Slug',
    'Title',
    'Reading minutes',
    'Author ',
    'Price ($)',
    '2026 rank',
    'title',
  ];
  const map = autoMap(columns, posts);
  assert.deepEqual(map, {
    Slug: 'slug',
    Title: 'title',
    'Reading minutes': 'reading_minutes',
    'Author ': 'author',
    'Price ($)': 'price',
    '2026 rank': 'field_2026_rank',
    title: 'title_2',
  });
  assert.deepEqual(autoMap(['Title', 'Notes'], posts, { fresh: false }), {
    Title: 'title',
    Notes: null,
  });
  const rows = [
    { Slug: 'a', Title: 'A' },
    { Slug: 'b', Title: 'B' },
  ];
  assert.equal(
    keyColumn(['Title', 'Slug'], rows, { Title: 'title', Slug: 'slug' }),
    'Slug',
  );
  assert.equal(
    keyColumn(
      ['Slug', 'Title'],
      [
        { Slug: 'a', Title: 'A' },
        { Slug: 'a', Title: 'B' },
      ],
      { Slug: 'slug', Title: 'title' },
    ),
    'Title',
  );
  assert.equal(
    keyColumn(['SKU', 'Name'], [{ SKU: '7', Name: 'Tea' }], {
      SKU: 'sku',
      Name: 'name',
    }),
    'SKU',
  );
  assert.equal(keyColumn(['Notes'], [{ Notes: '' }], { Notes: null }), null);
});

test('a sync keeps each entry by its key: added, changed, removed, kept, in the source’s order', () => {
  const d = JOURNAL();
  const before = writeData(d);
  const table = readSource(
    'slug,title,minutes,kind,author,topics\n' +
      'iced-earl-grey,Iced Earl Grey,4,Recipe,Ana Lima,"Brewing, Blends"\n' +
      'second-steep,Second steep,3,Essay,mira-okafor,brewing\n' +
      ',No slug yet,5,Essay,,\n' +
      'second-steep,A second row with that key,9,Essay,,\n' +
      'autumn-notes,"Tasting notes, autumn",6,Essay,Mira Okafor,blends\n',
    { kind: 'sheet' },
  );
  const src = {
    url: 'https://docs.google.com/spreadsheets/d/x/edit',
    kind: 'sheet',
    key: 'slug',
    map: autoMap(
      table.columns,
      d.collections.find((c) => c.key === 'posts'),
    ),
  };
  const out = syncCollection(d, 'posts', table, src);
  assert.equal(out.changed, true);
  assert.deepEqual(out.added, ['Tasting notes, autumn']);
  assert.deepEqual(out.updated, ['Iced Earl Grey']);
  assert.deepEqual(out.removed, ['Old news']);
  assert.equal(out.same, 1);
  assert.equal(out.moved, true);
  assert.deepEqual(out.skipped, { blank: 1, twice: 1 });
  assert.equal(syncSummary(out), '1 added, 1 changed, 1 removed');
  const items = out.collection.items;
  assert.deepEqual(
    items.map((it) => it.slug),
    ['iced-earl-grey', 'second-steep', 'autumn-notes'],
  );
  assert.deepEqual(items[0], {
    slug: 'iced-earl-grey',
    title: 'Iced Earl Grey',
    minutes: 4,
    kind: 'Recipe',
    author: 'ana-lima',
    topics: ['brewing', 'blends'],
    photo: '',
    $status: 'draft',
  });
  assert.deepEqual(
    out.collection.fields.find((f) => f.key === 'kind').options,
    ['Essay', 'Recipe'],
  );
  assert.equal(items[1], d.collections.find((c) => c.key === 'posts').items[0]);
  assert.equal(items[2].author, 'mira-okafor');
  assert.equal(items[2].photo, '');
  assert.equal(writeData(d), before);
  const again = syncCollection(out.data, 'posts', table, src);
  assert.equal(again.changed, false);
  assert.equal(again.data, out.data);
  assert.equal(syncSummary(again), '');
});

test('new entries get a slug from their name; a key that’s a number matches its text', () => {
  const d = readData(
    JSON.stringify({
      menu: [
        {
          slug: 'tea',
          id: 7,
          name: 'Tea',
          price: 3,
          photo: 'https://cdn.example.com/tea.png',
        },
      ],
    }),
  );
  const table = readSource(
    '[{"id":"7","name":"Tea","price":"3.5"},{"id":8,"name":"Lemon cake","price":4}]',
  );
  const out = syncCollection(d, 'menu', table, {
    url: 'https://api.example.com/menu.json',
    kind: 'json',
    key: 'id',
    map: { id: 'id', name: 'name', price: 'price' },
  });
  assert.deepEqual(out.collection.items, [
    {
      slug: 'tea',
      id: 7,
      name: 'Tea',
      price: 3.5,
      photo: 'https://cdn.example.com/tea.png',
    },
    { slug: 'lemon-cake', id: 8, name: 'Lemon cake', price: 4, photo: '' },
  ]);
  assert.deepEqual(out.updated, ['Tea']);
  assert.deepEqual(out.added, ['Lemon cake']);
});

test('the mapping sets types, makes new fields, and leaves skipped columns out', () => {
  const d = readData(
    JSON.stringify({ posts: [{ slug: 'a', title: 'A', when: 'soon' }] }),
  );
  const table = readSource(
    'slug,title,when,price,secret notes,rating\na,A,11/3/2026,"$1,200",x,5\n',
  );
  const src = {
    url: 'https://example.com/p.csv',
    kind: 'csv',
    key: 'slug',
    map: {
      slug: 'slug',
      title: 'title',
      when: 'when',
      price: 'price',
      'secret notes': null,
      rating: 'stars',
    },
  };
  const out = syncCollection(d, 'posts', table, src, {
    types: { when: 'date', stars: 'text' },
  });
  const c = out.collection;
  assert.deepEqual(
    c.fields.map((f) => [f.key, f.type]),
    [
      ['slug', 'text'],
      ['title', 'text'],
      ['when', 'date'],
      ['price', 'number'],
      ['stars', 'text'],
    ],
  );
  assert.deepEqual(c.items, [
    { slug: 'a', title: 'A', when: '2026-11-03', price: 1200, stars: '5' },
  ]);
  assert.deepEqual(out.unused, []);
  const later = readSource('slug,title,Title,colour\na,B,C,red\n');
  const out2 = syncCollection(out.data, 'posts', later, {
    ...src,
    map: { slug: 'slug' },
  });
  assert.equal(out2.collection.items[0].title, 'B');
  assert.deepEqual(out2.unused, ['Title', 'colour']);
  assert.equal(out2.collection.items[0].price, 1200);
});

test('a source without its key, or whose rows have none, is refused; a big loss is flagged', () => {
  const d = JOURNAL();
  const src = {
    url: 'https://example.com/p.csv',
    kind: 'csv',
    key: 'slug',
    map: { slug: 'slug', title: 'title' },
  };
  assert.throws(
    () => syncCollection(d, 'posts', readSource('title\nA\n'), src),
    { plain: true, message: /no “slug” column any more/ },
  );
  assert.throws(
    () => syncCollection(d, 'posts', readSource('slug,title\n,A\n'), src),
    { plain: true, message: /None of its rows has a “slug”/ },
  );
  assert.throws(
    () =>
      syncCollection(d, 'posts', readSource('slug,title\na,A\n'), {
        ...src,
        map: { slug: null, title: 'title' },
      }),
    { plain: true, message: /must fill a field/ },
  );
  assert.throws(() => syncCollection(d, 'nope', readSource('slug\na\n'), src), {
    plain: true,
  });
  const many = readData(
    JSON.stringify({
      posts: Array.from({ length: 12 }, (_, i) => ({
        slug: `p${i}`,
        title: `P${i}`,
      })),
    }),
  );
  assert.equal(
    syncCollection(many, 'posts', readSource('slug,title\np1,P1\np2,P2\n'), src)
      .drastic,
    true,
  );
  assert.equal(
    syncCollection(
      many,
      'posts',
      readSource(
        'slug,title\n' +
          Array.from({ length: 7 }, (_, i) => `p${i},P${i}`).join('\n'),
      ),
      src,
    ).drastic,
    false,
  );
});

test('the link lives in the data file, under $sources, and survives its round trip', () => {
  const d = JOURNAL();
  const src = {
    url: `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`,
    kind: 'sheet',
    key: 'slug',
    map: { slug: 'slug', Title: 'title', Notes: null },
    syncedAt: '2026-11-03T10:00:00.000Z',
  };
  const linked = withSource(d, 'posts', src);
  const back = readData(writeData(linked));
  assert.deepEqual(sourcesOf(back), { posts: src });
  assert.ok(!back.collections.some((c) => c.key.startsWith('$')));
  const odd = readData(
    JSON.stringify({
      $sources: { gone: src, posts: { url: 'javascript:alert(1)' } },
      posts: [],
    }),
  );
  assert.deepEqual(sourcesOf(odd), {});
  assert.deepEqual(
    cleanSource({
      url: src.url,
      map: { a: '$status', b: 'ok', c: 5 },
      key: 'a',
      syncedAt: 'never',
    }),
    {
      url: src.url,
      kind: 'sheet',
      key: 'a',
      map: { a: null, b: 'ok', c: null },
    },
  );
  const unlinked = withSource(linked, 'posts', null);
  assert.equal(unlinked.extra.$sources, undefined);
  assert.equal(writeData(unlinked), writeData(d));
});

test('a column called __proto__ is never a key of the rows or the map', () => {
  const csv = readSource('slug,__proto__\na,x\n');
  assert.deepEqual(csv.columns, ['slug', 'Column 2']);
  const json = readSource('[{"slug":"a","__proto__":{"polluted":true}}]');
  assert.deepEqual(json.columns, ['slug']);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(
    cleanSource({
      url: 'https://example.com/a.csv',
      key: 'slug',
      map: JSON.parse('{"__proto__":"x","slug":"slug"}'),
    }).map,
    { slug: 'slug' },
  );
});
