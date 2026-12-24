import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { MODELS, settingsFor } from '../server/models.js';
import { sendFiles } from '../server/outgoing.js';
import { KEY_PROVIDERS } from '../src/data/providerKeys.js';
import { openTestFil } from './fil.js';
import { picture, pretend, tone } from './providers.js';

/* Every model in the catalogue, from Generate to a file in the library, on
   pretend providers: priced, sent, followed until it's done and saved. Runs
   that work from a file are given a file from the library, which a provider
   can't open by its link: it's on this computer. */

const own = (path) => readFile(new URL(path, import.meta.url));
const keyOf = (id) => `pretend-${id}-${'k'.repeat(24)}`;
let t;
const files = {};
const links = {}; // the same files, as links to this computer
const sent = []; // every request to a provider: { url, headers, body }

/** The pretend providers, what they were sent kept for the checks below. */
async function world(input, init = {}) {
  const body =
    typeof init.body === 'string'
      ? init.body
      : init.body instanceof URLSearchParams
        ? String(init.body)
        : '';
  sent.push({
    url: String(input?.url || input),
    headers: JSON.stringify([...new Headers(init.headers)]),
    body,
  });
  return pretend(input, init);
}

/** Puts a file in the library, as the page does. */
async function keep(kind, name, type, body, more = {}) {
  const path = `${t.workspace}/${randomUUID()}/${name}`;
  const asked = (url, init) =>
    t.fil.data(
      new Request(t.origin + url, {
        ...init,
        headers: { authorization: `Bearer ${t.token}`, ...init.headers },
      }),
    );
  const stored = await asked(`/storage/v1/object/library/${path}`, {
    method: 'POST',
    headers: { 'content-type': type },
    body,
  });
  assert.ok(stored.ok, await stored.text());
  const row = {
    workspace_id: t.workspace,
    name,
    kind,
    storage_path: path,
    mime_type: type,
    size_bytes: body.length,
    created_by: t.fil.owner,
    ...more,
  };
  const added = await asked('/rest/v1/assets?select=id', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  assert.ok(added.ok, await added.clone().text());
  const signed = await asked(`/storage/v1/object/sign/library/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"expiresIn":7200}',
  });
  links[kind] = `${t.origin}/storage/v1${(await signed.json()).signedURL}`;
  return (await added.json())[0].id;
}

before(
  async () => {
    t = await openTestFil(world);
    for (const p of KEY_PROVIDERS) {
      const r = await t.keys('save', { id: p.id, key: keyOf(p.id) });
      assert.equal(r.status, 200, `${p.id}: ${r.text}`);
    }
    files.image = await keep(
      'image',
      'person.png',
      'image/png',
      await picture('A person', { w: 1024, h: 1024 }),
    );
    files.video = await keep(
      'video',
      'clip.mp4',
      'video/mp4',
      await own('./files/clip-wide.mp4'),
      { duration_ms: 5000 },
    );
    files.audio = await keep('audio', 'voice.wav', 'audio/wav', tone(6), {
      duration_ms: 6000,
    });
    files['3d'] = await keep(
      '3d',
      'fox.glb',
      'model/gltf-binary',
      await own('../public/templates/3d/char-fox.glb'),
    );
  },
  { timeout: 600_000 },
);

after(() => t.close());

// Where each provider's key may go.
const MINE = {
  anthropic: /^api\.anthropic\.com$/,
  openai: /^api\.openai\.com$/,
  google: /^generativelanguage\.googleapis\.com$/,
  elevenlabs: /^api\.elevenlabs\.io$/,
  xai: /^api\.x\.ai$/,
  bfl: /^api(\.\w+)?\.bfl\.ai$/,
  byteplus: /^ark\.ap-southeast\.bytepluses\.com$/,
  kling: /^api-singapore\.klingai\.com$/,
  minimax: /^api\.minimax\.io$/,
  moonshot: /^api\.moonshot\.ai$/,
  higgsfield: /^api\.higgsfield\.ai$/,
  ideogram: /^api\.ideogram\.ai$/,
  magnific: /^api\.magnific\.com$/,
  openrouter: /^openrouter\.ai$/,
  meta: /^api\.meta\.ai$/,
  tripo: /^openapi\.tripo3d\.ai$/,
  meshy: /^api\.meshy\.ai$/,
  heygen: /^api\.heygen\.com$/,
  cleanvoice: /^api\.cleanvoice\.ai$/,
  fal: /^(queue\.fal\.run|rest\.fal\.ai|api\.fal\.ai)$/,
  nvidia: /^[\w.-]+\.nvidia\.com$/,
};

/** What a run of model `m` starts from, by kind; null for its prompt alone. */
const needs = (m) =>
  m.post
    ? ['3d']
    : m.upscale || m.cutout || m.layers || m.avatar
      ? ['image']
      : null;

/** One run of `m` (of `medium`) with `references`: its finished files. */
async function run(medium, m, references = []) {
  const id = randomUUID();
  const body = {
    workspaceId: t.workspace,
    id,
    medium,
    model: m.id,
    prompt: m.words === false ? '' : 'A paper boat on a still lake',
    ...settingsFor(m, {}),
    ...(m.voiceList ? { voice: 'JBFqnCBsd6RMkjVDRZzb' } : {}),
    ...(medium === 'code' ? { format: 'website' } : {}),
    references,
  };
  const quote = await t.studio({ action: 'quote', ...body });
  assert.equal(quote.status, 200, `priced: ${quote.text}`);
  assert.ok(quote.data.maximum >= 0, `a price: ${quote.text}`);
  const started = await t.studio({
    action: 'generate',
    ...body,
    quote: quote.data.token,
  });
  assert.ok(started.status < 300, `sent: ${started.text}`);
  let job = started.data.job;
  // By the clock, not by a count: a busy computer is slow, not wrong.
  const giveUp = Date.now() + 180_000;
  while (
    Date.now() < giveUp &&
    !['completed', 'failed', 'nsfw', 'canceled', 'unknown'].includes(job.status)
  ) {
    await new Promise((done) => setTimeout(done, 60));
    const now = await t.studio({ action: 'status', id });
    assert.equal(now.status, 200, `followed: ${now.text}`);
    job = now.data.job;
  }
  assert.equal(
    job.status,
    'completed',
    `finished: ${job.status} ${job.error || ''}`,
  );
  const { rows } = await t.fil.db.query(
    'select kind, size_bytes from public.assets where storage_path like $1',
    [`%/${id}/%`],
  );
  assert.ok(rows.length > 0, 'saved in the library');
  assert.ok(rows.every((r) => r.size_bytes > 0));
}

for (const [medium, models] of Object.entries(MODELS))
  for (const m of models.filter((x) => !x.retired && x.post !== 'agent')) {
    const from = needs(m);
    if (!from) test(`${medium}: ${m.name}`, () => run(medium, m));
    const kinds = from || (m.images ? ['image'] : null);
    if (kinds)
      test(`${medium}: ${m.name}, from ${kinds.join(' and ')}`, () =>
        run(
          medium,
          m,
          kinds.map((k) => files[k]),
        ));
    if (!from && m.videos)
      test(`${medium}: ${m.name}, from a clip`, () =>
        run(medium, m, [files.video]));
    if ((!from || m.avatar) && m.audios)
      test(`${medium}: ${m.name}, with a sound`, () =>
        run(medium, m, [files.image, files.audio]));
  }

/** `body` as it reaches the provider at `host`. */
const asSent = async (host, body) => {
  assert.equal(await sendFiles(`https://${host}/`, body), true);
  return body;
};
const PNG = /^data:image\/png;base64,iVBOR/;

test('a file goes to each provider in the form it reads', async () => {
  const { image, video, audio } = links;
  const claude = await asSent('api.anthropic.com', {
    messages: [
      { content: [{ type: 'image', source: { type: 'url', url: image } }] },
    ],
  });
  const { source } = claude.messages[0].content[0];
  assert.deepEqual(Object.keys(source).sort(), ['data', 'media_type', 'type']);
  assert.equal(source.type, 'base64');
  assert.match(source.data, /^iVBOR/);

  for (const host of [
    'api.openai.com',
    'api.x.ai',
    'ark.ap-southeast.bytepluses.com',
    'api.meshy.ai',
    'api.minimax.io',
    'api.meta.ai',
  ])
    assert.match(
      (await asSent(host, { images: [image] })).images[0],
      PNG,
      host,
    );
  for (const host of ['api-singapore.klingai.com', 'api.bfl.ai'])
    assert.match(
      (await asSent(host, { images: [image] })).images[0],
      /^iVBOR/,
      host,
    );
  assert.match(
    (await asSent('api.minimax.io', { video_url: { url: video } })).video_url
      .url,
    /^mm_file:\/\/./,
  );
  assert.match(
    (await asSent('api.minimax.io', { audio_url: { url: audio } })).audio_url
      .url,
    /^data:audio\/wav;base64,/,
  );
  assert.deepEqual(
    Object.keys(
      (
        await asSent('api.meta.ai', {
          reference_videos: [{ video_url: video }],
        })
      ).reference_videos[0],
    ),
    ['file_id'],
  );
  const heygen = await asSent('api.heygen.com', {
    image: { type: 'url', url: image },
    audio_url: audio,
  });
  assert.deepEqual(Object.keys(heygen).sort(), ['audio_asset_id', 'image']);
  assert.deepEqual(Object.keys(heygen.image).sort(), ['asset_id', 'type']);
  for (const host of [
    'api.higgsfield.ai',
    'api.magnific.com',
    'queue.fal.run',
    'api.cleanvoice.ai',
  ])
    assert.match(
      (await asSent(host, { file: host === 'queue.fal.run' ? video : image }))
        .file,
      /^https:\/\/[^?]+$/,
      host,
    );
  assert.match(
    (await asSent('openapi.tripo3d.ai', { input: image })).input,
    /^[\w-]+$/,
  );
});

test('a file a provider can’t be given is refused in plain words', async () => {
  await assert.rejects(
    sendFiles('https://ark.ap-southeast.bytepluses.com/', { url: links.video }),
    /only from the web, and this one is on your computer/,
  );
  await assert.rejects(
    sendFiles('https://example.com/', { url: links.image }),
    /can’t read files from your computer/,
  );
  await assert.rejects(
    sendFiles('https://api.openai.com/', { url: links.audio }),
    /couldn’t be read/,
  );
  await assert.rejects(
    sendFiles('https://api.openai.com/', {
      url: links.image.replace(/token=.*/, 'token=made-up'),
    }),
    /couldn’t be read from your library/,
  );
});

test('no provider was sent a link to this computer, or another’s key', () => {
  const hosts = {};
  for (const r of sent) {
    assert.ok(!/127\.0\.0\.1|localhost/.test(r.url), r.url);
    assert.ok(
      !/(127\.0\.0\.1|localhost)[^"]*(\/|%2F)storage/i.test(r.body),
      `a link to a file here went to ${r.url}`,
    );
    for (const p of KEY_PROVIDERS) {
      if (!(r.headers + r.body + r.url).includes(keyOf(p.id))) continue;
      assert.ok(
        r.headers.includes(keyOf(p.id)),
        `${p.id}: a key outside its header, to ${r.url}`,
      );
      (hosts[p.id] ||= new Set()).add(new URL(r.url).hostname);
    }
    if (/pretend-upload/.test(r.url))
      assert.ok(
        !r.headers.includes('pretend-'),
        `a key went with a file to ${r.url}`,
      );
  }
  for (const p of KEY_PROVIDERS)
    for (const host of hosts[p.id] || [])
      assert.ok(MINE[p.id].test(host), `${p.id}’s key went to ${host}`);
  assert.ok(
    Object.keys(hosts).length > 15,
    'the runs above reached their providers',
  );
});
