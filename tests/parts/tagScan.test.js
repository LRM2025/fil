import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocks, firstTag, openTags } from '../../src/backend/tagScan.js';
import {
  pageFacts,
  pageHeadBound,
  withPageHead,
} from '../../src/backend/siteRules.js';

/* A page's tags are found in one pass (src/backend/tagScan.js), so reading a
   page takes time that grows with the page, not with its square: tags that
   never close ("<meta <meta <meta…") once held Fil up for minutes. */

const CHANGES = {
  title: 'A & B',
  description: 'Says "hi" for $1',
  image: 'https://a.test/i.png',
  noindex: true,
};

test('finds what the expressions it stands in for find, on pages broken every way', () => {
  const bits = [
    '<meta ',
    '<meta',
    '>',
    '/>',
    '<',
    ' content="x"',
    "'",
    '"',
    '<title>',
    '<title ',
    '</title>',
    '</title >',
    'T',
    '<head>',
    '</head>',
    ' ',
    '\n',
    '<meta-b ',
  ];
  let seed = 11;
  const next = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 4000; i++) {
    const s = Array.from(
      { length: 2 + Math.floor(next() * 20) },
      () => bits[Math.floor(next() * bits.length)],
    ).join('');
    for (const names of ['title|meta', 'meta', 'head'])
      assert.deepEqual(
        [...openTags(s, names)].map((t) => [t.index, t.text]),
        [...s.matchAll(new RegExp(`<(?:${names})\\b[^>]*>`, 'gi'))].map((m) => [
          m.index,
          m[0],
        ]),
        s,
      );
    assert.equal(
      firstTag(s, 'head')?.index,
      /<head\b[^>]*>/i.exec(s)?.index,
      s,
    );
    assert.deepEqual(
      [...blocks(s, 'title')].map((b) => [
        b.index,
        b.open,
        b.inner,
        b.close,
        b.end,
      ]),
      [...s.matchAll(/(<title\b[^>]*>)([\s\S]*?)(<\/title\s*>)/gi)].map((m) => [
        m.index,
        m[1],
        m[2],
        m[3],
        m.index + m[0].length,
      ]),
      s,
    );
  }
});

test('a page’s settings are read and changed as ever', () => {
  const page = `<!doctype html>
<html lang="en">
<head>
  <title data-fil-bind="name">Old &amp; new</title>
  <meta name="description" data-fil-bind-content="about" content="Was this">
  <meta name="robots" content="noindex, nofollow">
  <meta name="fil-path" content="/About.html"/>
</head>
<body>Hi</body>
</html>`;
  assert.deepEqual(pageFacts(page), {
    title: 'Old & new',
    description: 'Was this',
    image: '',
    noindex: true,
    path: 'about',
    lang: 'en',
  });
  assert.deepEqual(pageHeadBound(page), {
    title: 'name',
    description: 'about',
  });
  assert.equal(
    withPageHead(page, CHANGES),
    page
      .replace('Old &amp; new', 'A &amp; B')
      .replace('Was this', 'Says &quot;hi&quot; for $1')
      .replace(
        '"/About.html"/>',
        '"/About.html"/>\n  <meta property="og:image" content="https://a.test/i.png">',
      ),
  );
  assert.equal(
    withPageHead(page, { title: '', description: '', noindex: false }),
    page
      .replace(/\n {2}<title.*/, '')
      .replace(/\n {2}<meta name="desc.*/, '')
      .replace('noindex, nofollow', 'nofollow'),
  );
  assert.equal(
    withPageHead('<!doctype html><p>Hi</p>', { title: 'T' }),
    '<!doctype html><head>\n<title>T</title></head><p>Hi</p>',
  );
});

test('a page of tags that never close is read at once', () => {
  const timed = (run) => {
    const from = performance.now();
    run();
    return performance.now() - from;
  };
  for (const start of ['', '<head>', '<head><title>x</title>'])
    for (const seed of [
      '<meta ',
      '<title ',
      '<title>',
      '<html ',
      '<head ',
      ' ',
    ])
      for (const end of ['', '</head>']) {
        const page =
          start + seed.repeat(Math.ceil(300_000 / seed.length)) + end;
        for (const [name, read] of Object.entries({
          pageFacts,
          pageHeadBound,
          withPageHead: (s) => withPageHead(s, CHANGES),
        })) {
          const ms = Math.min(
            timed(() => read(page)),
            timed(() => read(page)),
          );
          assert.ok(
            ms < 500,
            `${name}, ${start}${seed}…${end}: ${Math.round(ms)} ms`,
          );
        }
      }
});
