import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { mp3Of, mp4Of } from './mediaBytes.js';
import { picture } from './providers.js';
import { ok, openRuns } from './runs.js';

/* What's billed by the second is priced by how long its file really runs
   (server/realLength.js), whatever its library row says, and a file that
   runs longer than its run holds for is never sent (server/runLength.js). */

let w, t, admin, canvas, held, ended;
// A sound and a video of ten minutes, whose rows say a second.
let sound, film;
const LONG = 600;
before(async () => {
  w = await openRuns([
    'anthropic',
    'cleanvoice',
    'elevenlabs',
    'fal',
    'google',
    'heygen',
    'nvidia',
    'openai',
  ]);
  ({ t, admin, canvas, held, ended } = w);
  sound = await w.keep(
    'audio',
    'talk.mp3',
    'audio/mpeg',
    mp3Of(LONG, { says: 14 }),
    1000,
  );
  film = await w.keep(
    'video',
    'talk.mp4',
    'video/mp4',
    mp4Of(LONG, { talk: true }),
    1000,
  );
});
after(() => w.t.close());

const near = (a, b, what) =>
  assert.ok(Math.abs(a - b) <= b * 0.02 + 0.5, `${what}: ${a} is about ${b}`);
/** Every address asked for while `run` goes, outside this computer. */
async function askedDuring(run) {
  const asked = [];
  w.answer(async (url) => {
    asked.push(url);
    return null;
  });
  try {
    await run();
  } finally {
    w.answer(null);
  }
  return asked;
}
/** A video edit on the canvas that plays files `ids`: its node. */
async function movieWith(...ids) {
  const { use } = await w.agent(`Edit ${randomUUID().slice(0, 8)}`, null);
  const node_ids = [];
  for (const id of ids)
    node_ids.push(await w.put({ type: 'asset', name: 'Talk', assetId: id }));
  const name = `Cut ${randomUUID().slice(0, 8)}`;
  const made = await use('make_video', { canvas_id: canvas, node_ids, name });
  assert.equal(made.bad, false, made.text);
  return ok(
    await admin
      .from('canvas_items')
      .select('id,content')
      .eq('canvas_id', canvas),
  ).find((r) => r.content.type === 'movie' && r.content.name === name);
}

test('clean voice, eye contact, captions and reading are priced by the file', async () => {
  const { filePlan } = await import('../server/cleanVoice.js');
  const { cleanCredits } = await import('../src/backend/video/recNode.js');
  const cleaned = await filePlan(admin, t.workspace, sound);
  near(cleaned.seconds, LONG, 'clean voice');
  assert.equal(cleaned.credits, cleanCredits(cleaned.seconds));

  const { eyePlan } = await import('../server/eyeContact.js');
  const { EYE_MAX_S } = await import('../src/backend/video/eyeCloud.js');
  if (LONG > EYE_MAX_S)
    await assert.rejects(eyePlan(admin, t.workspace, film), /takes videos up/);
  else near((await eyePlan(admin, t.workspace, film)).seconds, LONG, 'eyes');

  const movie = await movieWith(film);
  const quote = (action, more) =>
    t.studio({
      action,
      op: 'quote',
      workspaceId: t.workspace,
      canvasId: canvas,
      ...more,
    });
  const captions = await quote('captions', { nodeId: movie.id, only: 'all' });
  assert.equal(captions.status, 200, captions.text);
  near(captions.data.seconds, LONG, 'captions');

  const node = await w.put({ type: 'asset', name: 'Talk', assetId: film });
  const read = await quote('videoRead', { node });
  assert.equal(read.status, 200, read.text);
  near(read.data.seconds, LONG, 'reading');
});

test('an agent’s talking photo is priced by the sound it says', async () => {
  const { use } = await w.agent('Photos', 100);
  const face = await w.keep(
    'image',
    'face.png',
    'image/png',
    await picture('Face'),
  );
  const inputs = [
    await w.put({ type: 'asset', name: 'Face', assetId: face }),
    await w.put({ type: 'asset', name: 'Words', assetId: sound }),
  ];
  const added = await use('add_node', {
    canvas_id: canvas,
    kind: 'video',
    model: 'heygen-avatar-iv',
    inputs,
  });
  const node_id = /\[([0-9a-f]{8}-[0-9a-f-]{27})\]/.exec(added.text)?.[1];
  assert.ok(node_id, added.text);
  let answer;
  const asked = await askedDuring(async () => {
    answer = await use('generate', {
      canvas_id: canvas,
      node_id,
      max_cents: 10_000,
    });
  });
  // Ten minutes of it is far over the dollar this key may spend.
  assert.equal(answer.bad, true, answer.text);
  assert.match(answer.text, /would go over/);
  assert.deepEqual(
    asked.filter((u) => /heygen/.test(u)),
    [],
  );
});

test('a file that runs longer than its run holds for isn’t sent, and costs nothing', async () => {
  const { runBackgroundClean } = await import('../server/cleanVoice.js');
  const { runBackgroundCaptions } = await import('../server/captions.js');
  const { runEyeContact } = await import('../server/eyeContact.js');
  const { runVideoRead } = await import('../server/videoRead.js');
  const { cleanCredits } = await import('../src/backend/video/recNode.js');
  const movie = await movieWith(film);
  const clip = await w.keep(
    'video',
    'clip.mp4',
    'video/mp4',
    await readFile(new URL('./files/clip-wide.mp4', import.meta.url)),
    1,
  );
  const never = async () => assert.fail('it was sent');
  const base = { ws: t.workspace, canvas };
  const runs = {
    clean: [
      'cleanvoice',
      1,
      (job) =>
        runBackgroundClean(admin, {
          ...base,
          job,
          node: null,
          file: sound,
          opts: ['noise'],
        }),
    ],
    captions: [
      'elevenlabs/scribe',
      1,
      (job) =>
        runBackgroundCaptions(admin, {
          ...base,
          job,
          node: movie.id,
          files: [film],
        }),
    ],
    read: [
      'fil/video-read',
      3,
      async (job) => {
        const node = await w.put({
          type: 'asset',
          assetId: film,
          read: { job, status: 'queued' },
        });
        await runVideoRead(
          admin,
          { ...base, job, node, asset: film },
          { scribe: never, look: never, ask: never },
        );
      },
    ],
    eyes: [
      'nvidia/eye-contact',
      0,
      (job) =>
        runEyeContact(
          admin,
          { job, ws: t.workspace, file: clip },
          { redirect: never },
        ),
    ],
  };
  for (const [name, [model, cents, go]] of Object.entries(runs)) {
    const job = await held(cents, model);
    const asked = await askedDuring(() => go(job));
    const run = await ended(job);
    assert.deepEqual(
      [run.status, run.cost],
      ['failed', 0],
      `${name}: ${run.error}`,
    );
    assert.match(run.error, /runs longer than it says/, name);
    assert.deepEqual(asked, [], name);
  }
  // Held for what it runs, it's cleaned, and counted at that.
  const job = await held(cleanCredits(LONG) + 1, 'cleanvoice');
  await runBackgroundClean(admin, {
    ...base,
    job,
    node: null,
    file: sound,
    opts: ['noise'],
  });
  const run = await ended(job);
  assert.equal(run.status, 'completed', run.error);
  near(run.cost, cleanCredits(LONG), 'cost');
});

test('a voice in another language is priced by the video, not by an old reading', async () => {
  const { readPath } = await import('../src/backend/videoRead.js');
  const T = await import('../src/backend/videoTranslate.js');
  const words = Array.from({ length: 20 }, (_, i) => [
    'word',
    i * 0.04,
    i * 0.04 + 0.03,
    'speaker_0',
  ]);
  ok(
    await admin.storage.from('library').upload(
      readPath(t.workspace, film),
      JSON.stringify({
        words,
        events: [],
        lang: 'en',
        secs: 1,
        summary: {},
        look: null,
      }),
      { contentType: 'application/json', upsert: true },
    ),
  );
  const node = await w.put({ type: 'asset', name: 'Talk', assetId: film });
  const quote = await t.studio({
    action: 'videoTranslate',
    op: 'quote',
    workspaceId: t.workspace,
    canvasId: canvas,
    node,
    lang: 'es',
    voice: true,
  });
  assert.equal(quote.status, 200, quote.text);
  near(quote.data.secs, LONG, 'voice');
  assert.equal(
    quote.data.credits,
    T.translateCredits(quote.data.words, {
      secs: quote.data.secs,
      voice: true,
    }),
  );
  // One held for a second's voice makes no voice.
  const { runVideoTranslate } = await import('../server/videoTranslate.js');
  const job = await held(5, 'fil/video-translate');
  await runVideoTranslate(
    admin,
    {
      job,
      ws: t.workspace,
      canvas,
      node,
      item: randomUUID(),
      lang: 'es',
      voice: true,
    },
    {
      dub: async () => assert.fail('it was sent'),
      ask: async () => {
        throw Object.assign(new Error('No.'), { usd: 0.02 });
      },
    },
  );
  assert.equal((await ended(job)).cost, 2);
});

test('finer edges are priced by the frames in the stretch sent', async () => {
  const { matteSource } = await import('../src/backend/video/matteCloud.js');
  const movie = await movieWith(film);
  const { withClipsOf } = await import('../server/videoEdits.js');
  const { timeline } = await withClipsOf(
    admin,
    t.workspace,
    movie.content.timeline,
  );
  const [clip] = timeline.clips;
  const asked = {
    action: 'matte',
    workspaceId: t.workspace,
    canvasId: canvas,
    nodeId: movie.id,
    clip: clip.id,
  };
  const quote = await t.studio({ ...asked, op: 'quote' });
  assert.equal(quote.status, 200, quote.text);
  const start = async (body) => {
    const upload = randomUUID();
    ok(
      await admin.storage
        .from('library')
        .upload(matteSource(t.workspace, film, upload), body, {
          contentType: 'video/mp4',
        }),
    );
    return t.studio({
      ...asked,
      op: 'start',
      upload,
      frames: 1,
      quote: quote.data.token,
    });
  };
  const more = await start(mp4Of(quote.data.seconds + 60));
  assert.equal(more.status, 400, more.text);
  assert.match(more.text, /isn’t the one that was priced/);
  const none = await start(Buffer.from('not a video'));
  assert.equal(none.status, 400, none.text);
  const right = await start(mp4Of(quote.data.seconds));
  assert.equal(right.status, 200, right.text);
});
