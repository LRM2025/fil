import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { zipNames, zipWriter, zipFolder } from '../../src/backend/driveZip.js';
import { crc32, unzipFiles } from '../../src/backend/designSystem.js';

const entry = (path, body) => ({
  id: randomUUID(),
  path,
  size: body.length,
  body,
});
const kit = [
  entry('html-demo-kit.zip', 'zip bytes'),
  entry('demo/index.html', '<h1>Demo</h1>'),
  entry('demo/assets/hero.png', 'png bytes'),
  entry('demo/assets/logo.svg', '<svg/>'),
  entry('demo/prompts.md', '# Prompts'),
];
const linksOf = (files) =>
  new Map(
    files.map((f) => [
      f.id,
      `/d/${f.id}/${encodeURIComponent(f.path.split('/').pop())}?k=t`,
    ]),
  );
function fakeFetch(files, status = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(url);
    if (init?.signal?.aborted) throw init.signal.reason;
    const f = files.find((x) => url.includes(x.id));
    return new Response(status[f.id] ? 'no' : f.body, {
      status: status[f.id] || 200,
    });
  };
  return { fetch, calls };
}

test('the checksum reads a file in pieces as it does whole', () => {
  const b = new TextEncoder().encode(
    'The quick brown fox jumps over the lazy dog',
  );
  assert.equal(crc32(b), 0x414fa339);
  assert.equal(crc32(b.subarray(10), crc32(b.subarray(0, 10))), 0x414fa339);
});

test('a folder’s files are named from the folder’s own name, its folders listed', () => {
  const { dirs, files } = zipNames(kit, 'demo');
  assert.deepEqual(
    files.map((x) => x.name),
    [
      'demo/assets/hero.png',
      'demo/assets/logo.svg',
      'demo/index.html',
      'demo/prompts.md',
    ],
  );
  assert.deepEqual(dirs, ['demo/', 'demo/assets/']);
  assert.deepEqual(
    zipNames(kit, 'demo/assets').files.map((x) => x.name),
    ['assets/hero.png', 'assets/logo.svg'],
  );
  assert.deepEqual(
    zipNames([...kit, entry('demo-2/a.txt', 'a')], 'demo').files.length,
    4,
  );
});

test('a folder zips with its tree, each file whole', async () => {
  const { fetch, calls } = fakeFetch(kit);
  const seen = [];
  const { blob, zipped, skipped } = await zipFolder(kit, 'demo', {
    links: linksOf(kit),
    fetch,
    onProgress: (p) => seen.push(p),
  });
  assert.equal(zipped, 4);
  assert.deepEqual(skipped, []);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((u) => u.includes('?k=')));
  const back = await unzipFiles(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(back, {
    'demo/assets/hero.png': 'png bytes',
    'demo/assets/logo.svg': '<svg/>',
    'demo/index.html': '<h1>Demo</h1>',
    'demo/prompts.md': '# Prompts',
  });
  const last = seen.at(-1);
  assert.equal(last.done, 4);
  assert.equal(last.got, last.total);
  const text = new TextDecoder().decode(
    new Uint8Array(await blob.arrayBuffer()),
  );
  assert.ok(text.includes('demo/assets/'));
});

test('files with no link, or gone, are left out and said', async () => {
  const links = linksOf(kit);
  const priv = kit.find((f) => f.path === 'demo/prompts.md');
  const gone = kit.find((f) => f.path === 'demo/index.html');
  links.delete(priv.id);
  const { fetch } = fakeFetch(kit, { [gone.id]: 404 });
  const { blob, zipped, skipped } = await zipFolder(kit, 'demo', {
    links,
    fetch,
  });
  assert.equal(zipped, 2);
  assert.deepEqual(skipped.sort(), ['demo/index.html', 'demo/prompts.md']);
  assert.deepEqual(
    Object.keys(
      await unzipFiles(new Uint8Array(await blob.arrayBuffer())),
    ).sort(),
    ['demo/assets/hero.png', 'demo/assets/logo.svg'],
  );
});

test('over the month’s bandwidth, nothing is saved and nothing more fetched', async () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    entry(`kit/file-${i}.txt`, `file ${i}`),
  );
  const { fetch, calls } = fakeFetch(many, { [many[0].id]: 429 });
  await assert.rejects(
    zipFolder(many, 'kit', { links: linksOf(many), fetch }),
    /bandwidth/,
  );
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(calls.length <= 3, String(calls.length));
});

test('Stop stops it', async () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    entry(`kit/file-${i}.txt`, `file ${i}`),
  );
  const stop = new AbortController();
  const { fetch, calls } = fakeFetch(many);
  const slow = async (url, init) => {
    await new Promise((r) => setTimeout(r, 5));
    return fetch(url, init);
  };
  const going = zipFolder(many, 'kit', {
    links: linksOf(many),
    fetch: slow,
    signal: stop.signal,
  });
  setTimeout(() => stop.abort(), 8);
  await assert.rejects(going);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(calls.length < 12, String(calls.length));
});

test('a folder over 2 GB isn’t zipped', async () => {
  const big = [{ id: randomUUID(), path: 'film/a.mov', size: 3 * 1024 ** 3 }];
  const { fetch, calls } = fakeFetch(big);
  await assert.rejects(
    zipFolder(big, 'film', { links: linksOf(big), fetch }),
    /too big/,
  );
  assert.equal(calls.length, 0);
});

test('names are UTF-8 and a folder entry is marked as one', async () => {
  const zip = zipWriter();
  zip.add('Café/', null, 0, new Date(2026, 9, 21, 12, 30));
  const body = new TextEncoder().encode('hi');
  zip.add(
    'Café/naïve.txt',
    new Blob([body]),
    crc32(body),
    new Date(2026, 9, 21, 12, 30),
  );
  const b = new Uint8Array(await zip.blob().arrayBuffer());
  const view = new DataView(b.buffer);
  assert.equal(view.getUint16(6, true) & 0x0800, 0x0800);
  const back = await unzipFiles(b);
  assert.deepEqual(back, { 'Café/naïve.txt': 'hi' });
});
