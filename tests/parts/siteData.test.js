import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readData,
  writeData,
  plainOf,
  getPath,
  setPath,
  typeOfField,
  parseCsv,
  dataKind,
  isDataAsset,
  keyOf,
  mergeData,
} from '../../src/backend/siteData.js';

const SITE = {
  site: { title: 'Mossa', tagline: 'Organic ingredients', logo: 'facet:slot' },
  products: [
    {
      slug: 'honey',
      name: 'Honey',
      price: 12,
      photo: 'facet:asset/0d4c',
      featured: true,
      tags: ['sweet'],
      url: 'honey.html',
      added: '2026-10-01',
    },
    {
      slug: 'oil',
      name: 'Olive oil',
      price: 18.5,
      photo: 'facet:asset/9a1b',
      featured: false,
      tags: [],
      url: 'oil.html',
      added: '2026-09-12',
    },
  ],
};

test('JSON: top-level keys are collections, typed from their values', () => {
  const d = readData(JSON.stringify(SITE), 'json');
  assert.deepEqual(
    d.collections.map((c) => [c.key, c.list, c.items.length]),
    [
      ['site', false, 1],
      ['products', true, 2],
    ],
  );
  const types = Object.fromEntries(
    d.collections[1].fields.map((f) => [f.key, f.type]),
  );
  assert.deepEqual(types, {
    slug: 'text',
    name: 'text',
    price: 'number',
    photo: 'image',
    featured: 'boolean',
    tags: 'tags',
    url: 'link',
    added: 'date',
  });
  assert.equal(
    d.collections[0].fields.find((f) => f.key === 'logo').type,
    'image',
  );
  assert.deepEqual(JSON.parse(writeData(d)), SITE);
  const typed = readData(
    JSON.stringify({
      $fields: { posts: { body: 'richtext' } },
      posts: [{ body: 'Short' }],
    }),
    'json',
  );
  assert.equal(typed.collections[0].fields[0].type, 'richtext');
  assert.deepEqual(JSON.parse(writeData(typed)).$fields, {
    posts: { body: 'richtext' },
  });
  const top = readData('{"title":"Hi","items":[{"a":1}]}', 'json');
  assert.equal(top.collections[0].key, '$top');
  assert.deepEqual(plainOf(top), { title: 'Hi', items: [{ a: 1 }] });
  assert.deepEqual(JSON.parse(writeData(top)), {
    title: 'Hi',
    items: [{ a: 1 }],
  });
  assert.equal(readData('[{"a":1}]', 'json').collections[0].key, 'items');
  assert.deepEqual(JSON.parse(writeData(readData('[{"a":1}]', 'json'))), [
    { a: 1 },
  ]);
  assert.throws(() => readData('{nope', 'json'), /can’t be read/);
});

test('CSV: one collection, quoted cells and numbers as themselves', () => {
  const csv =
    'name,price,notes\n"Honey, raw",12,"Says ""buzz""\nline two"\nOil,18.5,\n';
  assert.equal(parseCsv(csv).length, 3);
  const d = readData(csv, 'csv', 'Products.csv');
  const c = d.collections[0];
  assert.equal(c.key, 'products');
  assert.deepEqual(c.items[0], {
    name: 'Honey, raw',
    price: 12,
    notes: 'Says "buzz"\nline two',
  });
  assert.equal(c.fields.find((f) => f.key === 'price').type, 'number');
  assert.equal(
    writeData(d),
    'name,price,notes\n"Honey, raw",12,"Says ""buzz""\nline two"\nOil,18.5,\n',
  );
  assert.equal(
    readData('zip\n02134\n', 'csv').collections[0].items[0].zip,
    '02134',
  );
  assert.deepEqual(
    readData('a,b,c\n-007,1.50,12\n', 'csv').collections[0].items[0],
    { a: '-007', b: '1.50', c: 12 },
  );
  assert.deepEqual(readData('x,x\n1,2\n', 'csv').collections[0].items[0], {
    x: 1,
    x_2: 2,
  });
});

test('SQL: each table and its rows, written back as statements', () => {
  const sql = `-- seed
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price NUMERIC(6,2),
  featured BOOLEAN DEFAULT false,
  CONSTRAINT price_ok CHECK (price > 0)
);
INSERT INTO products (id, name, price, featured) VALUES (1, 'Honey', 12, TRUE), (2, 'Grandma''s oil; cold', 18.5, false);
CREATE TABLE posts (title TEXT, body TEXT);
INSERT INTO posts VALUES ('Hello', 'First post'), ('Again', NULL);`;
  const d = readData(sql, 'sql');
  assert.deepEqual(
    d.collections.map((c) => [c.key, c.items.length]),
    [
      ['products', 2],
      ['posts', 2],
    ],
  );
  assert.deepEqual(d.collections[0].items[1], {
    id: 2,
    name: "Grandma's oil; cold",
    price: 18.5,
    featured: false,
  });
  assert.deepEqual(
    Object.fromEntries(d.collections[0].fields.map((f) => [f.key, f.type])),
    { id: 'number', name: 'text', price: 'number', featured: 'boolean' },
  );
  assert.deepEqual(d.collections[1].items[1], { title: 'Again', body: null });
  const out = writeData(d);
  assert.match(out, /CREATE TABLE IF NOT EXISTS products \(/);
  assert.match(out, /\(2, 'Grandma''s oil; cold', 18\.5, FALSE\)/);
  assert.deepEqual(
    readData(out, 'sql').collections.map((c) => c.items),
    d.collections.map((c) => c.items),
  );
  const more = {
    ...d,
    collections: [
      {
        ...d.collections[0],
        fields: [
          ...d.collections[0].fields,
          { key: 'stock', name: 'Stock', type: 'number' },
        ],
      },
    ],
  };
  const added = writeData(more);
  assert.match(
    added,
    /CREATE TABLE IF NOT EXISTS products \(\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,[\s\S]*  stock NUMERIC,\n  CONSTRAINT price_ok CHECK \(price > 0\)\n\);/,
  );
  const fewer = {
    ...d,
    collections: [
      {
        ...d.collections[0],
        fields: d.collections[0].fields.filter((f) => f.key !== 'featured'),
      },
      d.collections[1],
    ],
  };
  const gone = readData(writeData(fewer), 'sql');
  assert.deepEqual(
    gone.collections[0].fields.map((f) => f.key),
    ['id', 'name', 'price'],
  );
  const named = {
    kind: 'sql',
    collections: [
      {
        key: 'orders (old)',
        list: true,
        fields: [{ key: 'order', type: 'number' }],
        items: [{ order: 1 }],
      },
    ],
  };
  const out2 = writeData(named);
  assert.match(
    out2,
    /CREATE TABLE "orders \(old\)" \(\n  "order" NUMERIC\n\);/,
  );
  assert.deepEqual(readData(out2, 'sql').collections[0].items, [{ order: 1 }]);
  assert.throws(
    () => readData('SELECT 1;', 'sql'),
    /CREATE TABLE and INSERT statements; this has SELECT/,
  );
  assert.throws(
    () => readData('CREATE TABLE t (a TEXT); DROP TABLE users;', 'sql'),
    /this has DROP/,
  );
  assert.equal(
    readData(
      "BEGIN; CREATE TABLE t (a TEXT); CREATE INDEX i ON t (a); INSERT INTO t VALUES ('x'); COMMIT;",
      'sql',
    ).collections[0].items.length,
    1,
  );
  assert.throws(() => readData('<!doctype html><p>x</p>', 'csv'), /isn’t CSV/);
});

test('Markdown: front matter and body as one entry', () => {
  const md =
    '---\ntitle: "Spring: the harvest"\ndate: 2026-04-01\ntags:\n  - news\n  - farm\ndraft: false\n---\n\n# Hello\n\nThe first post.\n';
  const d = readData(md, 'md', 'Spring post.md');
  const c = d.collections[0];
  assert.equal(c.key, 'spring_post');
  assert.deepEqual(c.items[0], {
    title: 'Spring: the harvest',
    date: '2026-04-01',
    tags: ['news', 'farm'],
    draft: false,
    body: '# Hello\n\nThe first post.',
  });
  assert.equal(c.fields.find((f) => f.key === 'body').type, 'markdown');
  assert.deepEqual(
    readData(writeData(d), 'md', 'Spring post.md').collections[0].items[0],
    c.items[0],
  );
  const tricky = {
    kind: 'md',
    collections: [
      {
        key: 'p',
        list: false,
        fields: [],
        items: [{ title: 'A "quoted" C:\\path: here', body: 'x' }],
      },
    ],
  };
  let round = writeData(tricky);
  for (let i = 0; i < 3; i++) round = writeData(readData(round, 'md', 'p'));
  assert.equal(
    readData(round, 'md', 'p').collections[0].items[0].title,
    'A "quoted" C:\\path: here',
  );
});

test('paths read and set values for pages and the CMS', () => {
  const d = readData(JSON.stringify(SITE), 'json');
  const p = plainOf(d);
  assert.equal(getPath(p, 'products.1.name'), 'Olive oil');
  assert.equal(getPath(p, 'site.title'), 'Mossa');
  assert.equal(getPath(p.products[0], 'name', p), 'Honey');
  assert.equal(getPath(p.products[0], 'site.title', p), 'Mossa');
  assert.equal(getPath(p, 'nope.x'), undefined);
  assert.equal(getPath(p, 'constructor'), undefined);
  assert.equal(getPath(p.products[0], 'toString', p), undefined);
  assert.equal(
    getPath({ badge: 'New' }, 'name', { name: 'Site name' }),
    undefined,
  );
  const next = setPath(d, 'products.1.price', 20);
  assert.equal(plainOf(next).products[1].price, 20);
  assert.equal(plainOf(d).products[1].price, 18.5);
  assert.equal(
    plainOf(setPath(d, 'site.title', 'Mossa Farm')).site.title,
    'Mossa Farm',
  );
  assert.equal(typeOfField('body', ['<p>Hi</p>']), 'richtext');
  assert.equal(typeOfField('email', ['mailto:a@b.c']), 'link');
  assert.equal(dataKind('text/csv'), 'csv');
  assert.ok(
    isDataAsset({ kind: 'code', mime_type: 'application/json' }) &&
      !isDataAsset({ kind: 'code', mime_type: 'text/html' }),
  );
  assert.equal(keyOf('Team members.csv'), 'team_members');
});

test('changes made in two places come together', () => {
  const base = readData(JSON.stringify(SITE), 'json');
  let mine = setPath(base, 'products.0.name', 'Wild honey');
  mine = {
    ...mine,
    collections: mine.collections.map((c) =>
      c.key === 'products'
        ? {
            ...c,
            items: [...c.items, { slug: 'salt', name: 'Sea salt', price: 6 }],
          }
        : c,
    ),
  };
  const theirs = setPath(
    setPath(base, 'site.title', 'Mossa Farm'),
    'products.1.price',
    20,
  );
  const { data, conflicts } = mergeData(base, mine, theirs);
  const p = plainOf(data);
  assert.equal(conflicts, 0);
  assert.equal(p.site.title, 'Mossa Farm');
  assert.deepEqual(
    p.products.map((x) => [x.name, x.price]),
    [
      ['Wild honey', 12],
      ['Olive oil', 20],
      ['Sea salt', 6],
    ],
  );
  const both = mergeData(
    base,
    setPath(base, 'site.title', 'Mine'),
    setPath(base, 'site.title', 'Theirs'),
  );
  assert.equal(plainOf(both.data).site.title, 'Mine');
  assert.equal(both.conflicts, 1);
  const moved = {
    ...theirs,
    collections: theirs.collections.map((c) =>
      c.key === 'products'
        ? {
            ...c,
            items: [c.items[1], c.items[0], { slug: 'jam', name: 'Jam' }],
          }
        : c,
    ),
  };
  const m2 = mergeData(
    base,
    setPath(base, 'products.1.name', 'Cold oil'),
    moved,
  );
  assert.deepEqual(
    plainOf(m2.data).products.map((x) => x.name),
    ['Honey', 'Cold oil', 'Jam'],
  );
  assert.deepEqual(
    plainOf(mergeData(base, base, theirs).data),
    plainOf(theirs),
  );
});
