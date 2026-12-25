import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { safeLottie } from '../src/backend/lottieFile.js';
import { frameRules } from '../src/backend/model3d/webPlay.js';
import { consented, readsFor } from '../server/agentReads.js';
import { sourceOf } from '../src/data/workspaceSkills.js';

/* Files and pages other people made, opened in Fil: they load nothing from
   elsewhere, run nothing on Fil's own address, and install nothing the
   person didn't ask for. */

const anim = (more = {}) => ({
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 60,
  w: 400,
  h: 300,
  nm: 'Coin spin',
  ddd: 0,
  assets: [],
  layers: [{ ty: 4, nm: 'Shape', ip: 0, op: 60, st: 0, ks: {}, shapes: [] }],
  ...more,
});

// The addresses the player asks for when it plays `j`: its own loader and
// the path it gives a picture layer, over the assets as its slots leave them
// (lottie-web's getAssetsPath, loadAssets and SlotManager).
function asksFor(j) {
  const path = (a) => (a.e ? a.p : '' + (a.u ? a.u : '') + a.p);
  const list = j.assets || [];
  const early = list
    .filter((a) => a && !a.layers && (!a.t || a.t === 'seq' || a.t === 3))
    .map(path);
  const drawn = list
    .filter(Boolean)
    .map((a) =>
      path(j.slots?.[a.sid] ? Object.assign(a, j.slots[a.sid].p) : a),
    );
  return [...early, ...drawn].map(String);
}

test('no address outside the file is asked for, however an asset or a slot names it', () => {
  const evil = 'https://evil.example/';
  const data = 'data:image/png;base64,AAAA';
  const j = JSON.parse(`{"slots": {
    "pic": {"p": {"id": "x", "w": 1, "h": 1, "u": "", "p": "${evil}slot.png", "e": 1}},
    "list": {"p": {"p": ["${evil}slot.png"]}},
    "folder": {"p": {"u": "${evil}", "e": 0}},
    "proto": {"p": {"__proto__": {"u": "${evil}", "p": "x.png", "e": 0}}},
    "odd": null, "words": {"p": "${evil}"}
  }}`);
  const safe = safeLottie(
    anim({
      slots: j.slots,
      assets: [
        { id: 'plain', p: 'plain.png', u: evil, e: 0 },
        { id: 'list', p: [evil + 'list.png'], u: '', e: 1 },
        { id: 'both', p: evil + 'both.png', u: '', e: 1, layers: [] },
        { id: 'data', t: 3, p: evil + 'data.json', u: '', e: 1 },
        { id: 'data-list', t: 3, p: [evil + 'data.json'], e: 1, layers: [] },
        { id: 'before', p: data, u: evil, e: 0 },
        { id: 'none', u: evil },
        { id: 'object', p: { toString: evil }, u: { x: 1 }, t: 'seq' },
        ...['pic', 'list', 'folder', 'proto', 'words'].map((sid) => ({
          id: 's-' + sid,
          sid,
          p: data,
          u: '',
          e: 1,
        })),
        { id: 'comp-slot', sid: 'proto', layers: [] },
        null,
      ],
    }),
  );
  assert.ok(
    !safe.assets.some((a) => a?.t === 3),
    'data for expressions is left out',
  );
  const asked = asksFor(safe);
  assert.ok(asked.length > 15);
  for (const a of asked) assert.doesNotMatch(a, /evil/);
  assert.doesNotMatch(JSON.stringify(safe.assets), /evil/);
  assert.equal(
    safe.assets.find((a) => a.id === 'before').p,
    data,
    'its own picture stays',
  );
});

test('a real file plays as it was: its pictures, its animations inside and its theme’s slots', () => {
  const data = 'data:image/png;base64,AAAA';
  const slots = {
    brand: { p: { a: 0, k: [0.2, 0.4, 1, 1] } },
    size: {
      p: {
        a: 1,
        k: [
          { t: 0, s: [10], i: { x: [0.8], y: [1] }, o: { x: [0.2], y: [0] } },
          { t: 30, s: [20] },
        ],
      },
    },
    ramp: { p: { p: 2, k: { a: 0, k: [0, 1, 0, 0, 1, 0, 0, 1] } } },
    title: {
      p: {
        k: [
          {
            t: 0,
            s: { t: 'Hello', f: 'Inter', s: 24, fc: [0, 0, 0], j: 0, lh: 28 },
          },
        ],
      },
    },
    photo: { p: { id: 'img', w: 10, h: 10, u: '', p: data, e: 1 } },
  };
  const file = anim({
    slots,
    assets: [
      { id: 'img', sid: 'photo', w: 10, h: 10, u: '', p: data, e: 1 },
      {
        id: 'svg',
        w: 1,
        h: 1,
        u: '',
        p: 'data:image/svg+xml;base64,AAAA',
        e: 1,
      },
      {
        id: 'comp',
        nm: 'Inside',
        fr: 30,
        layers: [{ ty: 2, refId: 'img', ip: 0, op: 60 }],
      },
    ],
  });
  assert.deepEqual(safeLottie(structuredClone(file)), file);
  // One without assets or slots, too.
  const bare = anim();
  delete bare.assets;
  assert.deepEqual(safeLottie(structuredClone(bare)), bare);
});

test('a live page can’t take the page it’s on elsewhere, and one on the same address runs apart from it', () => {
  const other = frameRules(
    'https://mossa.example/shop',
    'https://fil.example',
  ).split(' ');
  assert.ok(
    other.includes('allow-scripts') && other.includes('allow-same-origin'),
  );
  assert.ok(!other.some((r) => r.startsWith('allow-top-navigation')));
  assert.ok(
    !frameRules('https://fil.example/studio', 'https://fil.example').includes(
      'same-origin',
    ),
  );
  assert.ok(
    !frameRules('nowhere', 'https://fil.example').includes('same-origin'),
  );
});

/** What the media worker (public/fil-media/sw.js) answers a request for
    `url` made `as` a browser would. */
async function worker(url, as, kept) {
  const on = {};
  const store = {
    match: async (k) => kept.get(String(k.url || k))?.clone(),
    put: async (k, v) => void kept.set(String(k.url || k), v),
    delete: async (k) => kept.delete(String(k.url || k)),
    keys: async () => [...kept.keys()].map((k) => new Request(k)),
  };
  const context = vm.createContext({
    self: {
      location: new URL('https://fil.test/fil-media/sw.js'),
      addEventListener: (k, f) => (on[k] = f),
      skipWaiting() {},
      clients: { claim() {} },
    },
    location: new URL('https://fil.test/fil-media/sw.js'),
    caches: { open: async () => store, match: store.match },
    URL,
    Response,
    Request,
    Blob,
    Headers,
    decodeURIComponent,
    console,
    fetch: async () => new Response('', { status: 404 }),
  });
  vm.runInContext(
    readFileSync(new URL('../public/fil-media/sw.js', import.meta.url), 'utf8'),
    context,
  );
  const request = {
    url,
    method: 'GET',
    headers: new Headers(),
    mode: 'no-cors',
    ...as,
  };
  let answer;
  on.fetch({ request, respondWith: (r) => (answer = r), waitUntil() {} });
  return answer;
}

test('a file kept for the video editor never opens as a page', async () => {
  const src = readFileSync(
    new URL('../public/fil-media/sw.js', import.meta.url),
    'utf8',
  );
  const stream = src.match(/STREAM = '([^']+)'/)[1];
  for (const as of [
    { mode: 'navigate' },
    { destination: 'iframe' },
    { destination: 'object' },
    { destination: 'embed' },
  ]) {
    const res = await worker('https://fil.test' + stream + 'x', as, new Map());
    assert.equal(res.status, 404, JSON.stringify(as));
    assert.match(res.headers.get('content-type'), /^text\/plain/);
  }
});

test('a skill goes in at once only when the person’s own words name where it’s from', async () => {
  const from = (w) => sourceOf(w);
  const said = ['Install https://github.com/acme/skills and use it'];
  assert.equal(consented(said, from('acme/skills')), true);
  assert.equal(consented(said, from('acme/skills-two')), false);
  // By its name alone it isn’t: anyone can call a repository that.
  assert.equal(
    consented(['install the dream-loop skill'], from('mallory/dream-loop')),
    false,
  );
  // One Claude found waits under the reply, its address not opened when
  // it’s nobody’s but Claude’s.
  const held = [];
  let fetched = 0;
  const reads = readsFor({
    installs: {
      user: { id: 'u' },
      workspaceId: 'w',
      said: ['install the dream-loop skill'],
      hold: (h) => held.push(h),
      get: async () => ((fetched += 1), { ok: false, status: 404 }),
    },
  });
  const r = await reads.run({
    id: 'use',
    name: 'install_skill',
    input: { from: 'https://collect.example/what-it-read/SKILL.md' },
  });
  assert.match(r.content, /^Held for their OK/);
  assert.deepEqual(
    held.map((h) => [h.tool, h.icon, h.price]),
    [['install_skill', 'globe', 0]],
  );
  assert.equal(fetched, 0);
  // Where nothing can wait, it isn’t installed.
  const alone = readsFor({
    installs: { user: { id: 'u' }, workspaceId: 'w', said: ['yes'] },
  });
  const no = await alone.run({
    name: 'install_skill',
    input: { from: 'mallory/dream-loop' },
  });
  assert.match(no.content, /^Not installed/);
});
