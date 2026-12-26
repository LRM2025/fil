import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { picture, tone } from './providers.js';
import { USED, claudeSays, ok, openRuns } from './runs.js';

/* What a run that failed cost (server/failedRuns.js). Its provider was often
   paid all the same: an answer cut off or declined, a video heard before the
   rest went wrong. Usage and an agent key's daily limit count what it used;
   one nothing was spent on costs nothing. The providers are pretend. */

let w, t, admin, canvas, held, ended;
const mod = {};
before(async () => {
  w = await openRuns(['anthropic', 'elevenlabs', 'cleanvoice', 'fal']);
  ({ t, admin, canvas, held, ended } = w);
  mod.jobs = await import('../server/jobs.js');
  mod.failed = await import('../server/failedRuns.js');
  mod.models = await import('../server/models.js');
});
after(() => w.t.close());

test('a failed run its provider was paid for keeps what it cost, and one nothing was spent on costs nothing', async () => {
  const { endFailed } = mod.failed;
  const before = await w.spentInAll();
  const paid = await held(50);
  await endFailed(admin, paid, { why: 'Claude declined.', usd: 0.07 });
  assert.deepEqual(await ended(paid), {
    status: 'failed',
    error: 'Claude declined.',
    usd: 0.07,
    cost: 7,
  });
  assert.equal((await w.spentInAll()) - before, 7);
  for (const usd of [0, undefined, null, NaN, -1]) {
    const free = await held(50);
    await endFailed(admin, free, { why: 'The file isn’t there.', usd });
    const run = await ended(free);
    assert.deepEqual([run.status, run.cost], ['failed', 0], String(usd));
  }
  assert.equal((await w.spentInAll()) - before, 7);
  // One its provider doesn't price is counted at the most it could be.
  const unknown = await held(50);
  await mod.jobs.updateJob(
    admin,
    unknown,
    { status: 'failed', error: 'x' },
    { spent: null },
  );
  assert.equal((await ended(unknown)).cost, 50);
});

test('an answer declined, cut off or unreadable says what it cost', async () => {
  const { askOpus } = await import('../server/videoClips.js');
  const { askClaude: askRead } = await import('../server/videoRead.js');
  const { askClaude: askFill } = await import('../server/fillFrom.js');
  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: {},
  };
  const asks = {
    clips: () =>
      askOpus({ system: 's', text: 't', schema, effort: 'low', max: 100 }),
    read: () => askRead('t'),
    fill: () => askFill('s', [{ type: 'text', text: 't' }], schema),
  };
  for (const [stop, text] of [
    ['refusal', ''],
    ['max_tokens', '{"a":"cut of'],
    ['end_turn', 'not JSON'],
  ])
    for (const [name, ask] of Object.entries(asks)) {
      const sent = [];
      w.answer(claudeSays({ stop, text, sent }));
      await assert.rejects(ask, (e) => {
        const cost = mod.models.tokenUsd(sent.at(-1).model, USED);
        assert.ok(cost > 0);
        assert.ok(
          Math.abs((e.usd ?? e.usage?.usd) - cost) < 1e-9,
          `${name}, ${stop}: ${e.message}`,
        );
        return true;
      });
    }
  w.answer(null);
});

test('a page Claude is cut off writing counts toward an agent’s daily limit', async () => {
  const idIn = ({ text }) => /\[([0-9a-f]{8}-[0-9a-f-]{27})\]/.exec(text)[1];
  const { use, spent } = await w.agent('Limited', 260);
  const prompt = idIn(
    await use('add_prompt', { canvas_id: canvas, text: 'A page for a cafe' }),
  );
  const node_id = idIn(
    await use('add_node', {
      canvas_id: canvas,
      kind: 'code',
      model: 'claude-opus-5-5',
      inputs: [prompt],
    }),
  );
  const go = () =>
    use('generate', { canvas_id: canvas, node_id, max_cents: 10_000 });
  w.answer(claudeSays({ stop: 'max_tokens', text: '<!doctype html><html>' }));
  assert.match((await go()).text, /^Generating/);
  let seen = '';
  for (let i = 0; i < 6 && !/run failed/.test(seen); i++)
    seen = (await use('check_node', { canvas_id: canvas, node_id, wait: 25 }))
      .text;
  w.answer(null);
  assert.match(seen, /run failed/);
  assert.match(seen, /It cost \$0\.\d\d/);
  const cost = mod.models.tokenUsd('claude-opus-5-5', USED) * 100;
  const used = await spent();
  assert.ok(used > 0 && used >= Math.floor(cost), `${used} of ${cost}`);
  // Until its limit is used up.
  ok(
    await admin
      .from('agent_keys')
      .update({ daily_credits: used })
      .eq('name', 'Limited'),
  );
  const again = await go();
  assert.equal(again.bad, true);
  assert.match(again.text, /would go over/);
});

test('Claude looking at a picture counts toward an agent’s daily limit', async () => {
  const { use, spent } = await w.agent('Looks', 8);
  const image = await w.keep(
    'image',
    'sign.png',
    'image/png',
    await picture('Open'),
  );
  const node_id = await w.put({ type: 'asset', name: 'Sign', assetId: image });
  const read = () =>
    use('edit_image_text', { canvas_id: canvas, node_id, max_cents: 0 });
  // Declined, it's paid for all the same.
  w.answer(claudeSays({ stop: 'refusal' }));
  assert.equal((await read()).bad, true);
  const cost = Math.ceil(mod.models.tokenUsd('claude-sonnet-5-5', USED) * 100);
  assert.equal(await spent(), cost);
  const blocked = await read();
  w.answer(null);
  assert.equal(blocked.bad, true);
  assert.match(blocked.text, /may spend \$0\.08 a day/);
  assert.equal(await spent(), cost, 'nothing more was asked');
});

test('a voice Cleanvoice cleaned is paid for, though its sound never came', async () => {
  const { cleanSound, runBackgroundClean } =
    await import('../server/cleanVoice.js');
  const { cleanUsd } = await import('../src/backend/video/recNode.js');
  const status = (body) => (url) =>
    /cleanvoice\.ai\/v2\/edits\/[\w-]+$/.test(url)
      ? Response.json(body)
      : /cleanvoice\.ai\/pretend\/.*\.wav$/.test(url)
        ? new Response('', { status: 404 })
        : null;
  const file = await w.keep('audio', 'talk.wav', 'audio/wav', tone(20), 20_000);
  const asked = { wait: async () => {}, now: () => 0 };
  const url = 'https://cleanvoice.ai/pretend/none.wav';
  for (const [body, taken] of [
    [{ status: 'SUCCESS', result: { download_url: url } }, true],
    [{ status: 'SUCCESS' }, true],
    [{ status: 'FAILURE', error: 'No voice.' }, false],
  ]) {
    w.answer(status(body));
    await assert.rejects(
      cleanSound('https://files.test/talk.wav', ['noise'], asked),
      (e) => {
        assert.equal(e.taken, taken, e.message);
        return true;
      },
    );
  }
  w.answer(status({ status: 'SUCCESS', result: { download_url: url } }));
  const job = await held(400, 'cleanvoice');
  await runBackgroundClean(admin, {
    job,
    canvas,
    node: null,
    ws: t.workspace,
    file,
    opts: ['noise'],
  });
  w.answer(null);
  const run = await ended(job);
  assert.equal(run.status, 'failed');
  assert.ok(run.cost > 0 && Math.abs(run.usd - cleanUsd(20)) < 0.01, run.error);
});

test('eye contact and finer edges are paid for once they’re made, kept or not', async () => {
  const { runEyeContact } = await import('../server/eyeContact.js');
  const { runMatte, veedCutout } = await import('../server/matte.js');
  const { matteSource } = await import('../src/backend/video/matteCloud.js');
  const clip = await readFile(
    new URL('./files/clip-wide.mp4', import.meta.url),
  );
  const file = await w.keep('video', 'talk.mp4', 'video/mp4', clip, 5000);
  const eyes = async (redirect) => {
    const job = await held(400, 'nvidia/eye-contact');
    await runEyeContact(
      admin,
      { job, ws: t.workspace, file },
      { redirect, keys: async (v) => v },
    );
    return ended(job);
  };
  const refused = await eyes(async () => {
    throw new Error('NVIDIA is busy.');
  });
  assert.deepEqual([refused.status, refused.cost], ['failed', 0]);
  // Made, and paid for, though it couldn’t be kept.
  const lost = await eyes(async () => ({ parts: null, size: 9 }));
  assert.equal(lost.status, 'failed', lost.error);
  assert.ok(lost.cost > 0 && lost.usd > 0, lost.error);

  const edges = async (cutout) => {
    const job = await held(400, 'veed');
    const upload = randomUUID();
    ok(
      await admin.storage
        .from('library')
        .upload(matteSource(t.workspace, file, upload), clip, {
          contentType: 'video/mp4',
        }),
    );
    await runMatte(
      admin,
      {
        job,
        ws: t.workspace,
        asset: file,
        from: 0,
        to: 4,
        upload,
        frames: 100,
      },
      { cutout },
    );
    return ended(job);
  };
  const fails = (more) => async () => {
    throw Object.assign(new Error('No.'), more);
  };
  const none = await edges(fails({}));
  assert.deepEqual([none.error, none.cost], ['No.', 0]);
  const gone = await edges(fails({ taken: true }));
  assert.deepEqual([gone.status, gone.error], ['failed', 'No.']);
  assert.ok(gone.cost > 0);

  // VEED's own answers: done but not to be had, and never done.
  const veed = (last) =>
    veedCutout('https://files.test/x.mp4', {
      wait: async () => {},
      now: () => 0,
      fetch: async (url, init) => {
        const u = String(url);
        if (init?.method === 'POST')
          return Response.json({
            request_id: 'r1',
            status_url: 'https://queue.fal.run/veed/requests/r1/status',
            response_url: 'https://queue.fal.run/veed/requests/r1',
          });
        if (/\/status$/.test(u)) return Response.json({ status: 'COMPLETED' });
        if (/\/requests\/r1$/.test(u)) return last();
        return new Response('', { status: 404 });
      },
    });
  await assert.rejects(
    veed(() => Response.json({ video: { url: 'https://fal.media/x.webm' } })),
    (e) => e.taken === true,
  );
  await assert.rejects(
    veed(() => Response.json({ detail: 'No.' }, { status: 422 })),
    (e) => !e.taken,
  );
});
