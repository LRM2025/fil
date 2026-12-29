import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { USED, claudeSays, ok, openRuns } from './runs.js';

/* Runs of words that end without what was asked for (a video read, its
   clips, captions and translation, a chat reply, a node filled from others)
   cost what was used on them (server/failedRuns.js), and one that's filled
   from others never sends or asks for more than its price pays for. */

let w, t, admin, canvas, held, ended, tokenUsd;
let video; // a clip in the library, five seconds long
before(async () => {
  w = await openRuns(['anthropic', 'openai', 'google', 'elevenlabs']);
  ({ t, admin, canvas, held, ended } = w);
  ({ tokenUsd } = await import('../server/models.js'));
  video = await w.keep(
    'video',
    'talk.mp4',
    'video/mp4',
    await readFile(new URL('./files/clip-wide.mp4', import.meta.url)),
    5000,
  );
});
after(() => w.t.close());

const cents = (usd) => Math.ceil(usd * 100 - 1e-6);
/** A stand-in that fails with `message`, `more` on its error. */
const fails = (message, more) => async () => {
  throw Object.assign(new Error(message), more);
};
const HEARD = {
  words: Array.from({ length: 40 }, (_, i) => [
    i % 8 === 7 ? 'today.' : 'word',
    i * 0.12,
    i * 0.12 + 0.1,
    'speaker_0',
  ]),
  events: [],
  lang: 'en',
};

test('a video heard and watched before Claude declines costs all three', async () => {
  const { runVideoRead } = await import('../server/videoRead.js');
  const read = async (more) => {
    const job = await held(400, 'fil/video-read');
    const node = await w.put({
      type: 'asset',
      assetId: video,
      read: { job, status: 'queued' },
    });
    await runVideoRead(
      admin,
      { job, ws: t.workspace, canvas, node, asset: video },
      {
        scribe: async () => HEARD,
        look: async () => ({
          look: { kind: 'talk', people: 1, cuts: 0, seen: 'A desk', shots: [] },
          usd: 0.02,
        }),
        ask: fails('Claude declined to summarize this video.', { usd: 0.01 }),
        ...more,
      },
    );
    return ended(job);
  };
  const all = await read({});
  assert.equal(all.error, 'Claude declined to summarize this video.');
  assert.ok(all.usd > 0.03 && all.usd < 0.04, String(all.usd));
  assert.equal(all.cost, cents(all.usd));
  // Never heard, though it was watched meanwhile.
  const watched = await read({ scribe: fails('It couldn’t be heard.') });
  assert.deepEqual(
    [watched.error, watched.usd, watched.cost],
    ['It couldn’t be heard.', 0.02, 2],
  );
  const none = await read({
    scribe: fails('It couldn’t be heard.'),
    look: fails('It couldn’t be watched.'),
  });
  assert.deepEqual([none.status, none.cost], ['failed', 0]);
});

/** The video's reading, kept as one that worked is. */
async function heardBefore() {
  const { readPath } = await import('../src/backend/videoRead.js');
  ok(
    await admin.storage
      .from('library')
      .upload(
        readPath(t.workspace, video),
        JSON.stringify({ ...HEARD, secs: 5, summary: {}, look: null }),
        { contentType: 'application/json', upsert: true },
      ),
  );
}

test('clips Claude won’t find cost what it used', async () => {
  await heardBefore();
  const { runVideoClips } = await import('../server/videoClips.js');
  const job = await held(400, 'fil/video-clips');
  const node = await w.put({ type: 'asset', assetId: video });
  const item = await w.put({
    type: 'clips',
    run: { job, status: 'queued' },
    opts: { count: 1 },
  });
  let asked = 0;
  await runVideoClips(
    admin,
    { job, ws: t.workspace, canvas, node, item },
    {
      ask: async () => {
        asked++;
        return fails('Claude declined.', { usd: 0.03 })();
      },
    },
  );
  const run = await ended(job);
  assert.equal(run.status, 'failed');
  assert.ok(asked > 0, run.error);
  assert.equal(run.cost, 3 * asked, run.error);
});

test('a translation Claude won’t do costs what it used, and the dub made for it', async () => {
  await heardBefore();
  const { runVideoTranslate } = await import('../server/videoTranslate.js');
  const { voiceUsd } = await import('../src/backend/videoTranslate.js');
  const node = await w.put({ type: 'asset', assetId: video });
  const translate = async (more, voice = false) => {
    const job = await held(400, 'fil/video-translate');
    await runVideoTranslate(
      admin,
      {
        job,
        ws: t.workspace,
        canvas,
        node,
        item: randomUUID(),
        lang: 'es',
        voice,
      },
      more,
    );
    return ended(job);
  };
  const ask = fails('Claude declined to translate this video.', { usd: 0.02 });
  const words = await translate({ ask });
  assert.deepEqual(
    [words.error, words.cost],
    ['Claude declined to translate this video.', 2],
  );
  const dubbed = await translate(
    {
      ask,
      dub: async () => ({
        data: Buffer.from('mp4'),
        mime: 'video/mp4',
        secs: 5,
      }),
    },
    true,
  );
  assert.equal(dubbed.status, 'failed');
  assert.equal(dubbed.cost, cents(0.02 + voiceUsd(5)));
  // ElevenLabs never took it: only Claude's.
  const turned = await translate({ ask, dub: fails('Busy.') }, true);
  assert.equal(turned.cost, 2);
  // Taken on and lost on its way: paid for.
  const lost = await translate(
    { ask, dub: fails('Lost.', { taken: true }) },
    true,
  );
  assert.equal(lost.cost, cents(0.02 + voiceUsd(5)));
  // Translated, its video edit deleted meanwhile: done, and paid for.
  const gone = await translate({
    ask: async ({ text }) => ({
      out: {
        lines: [...text.matchAll(/^\D*(\d+)/gm)].map((m) => ({
          n: Number(m[1]),
          i: Number(m[1]),
          text: 'palabra hoy.',
        })),
      },
      usd: 0.02,
    }),
  });
  assert.deepEqual([gone.status, gone.cost], ['completed', 2], gone.error);
});

test('captions read for a video edit deleted meanwhile are paid for', async () => {
  const { use } = await w.agent('Editor', null);
  const node = await w.put({ type: 'asset', name: 'Talk', assetId: video });
  const made = await use('make_video', {
    canvas_id: canvas,
    node_ids: [node],
    name: 'Cut',
  });
  assert.equal(made.bad, false, made.text);
  const movie = ok(
    await admin
      .from('canvas_items')
      .select('id,content')
      .eq('canvas_id', canvas),
  ).find((r) => r.content.type === 'movie').id;
  const asked = {
    action: 'captions',
    workspaceId: t.workspace,
    canvasId: canvas,
    nodeId: movie,
    only: 'all',
  };
  const quote = await t.studio({ ...asked, op: 'quote' });
  assert.equal(quote.status, 200, quote.text);
  // Deleted while ElevenLabs listens.
  let listened = 0;
  w.answer(async (url) => {
    if (!/speech-to-text/.test(url)) return null;
    listened++;
    ok(
      await admin
        .from('canvas_items')
        .update({ deleted: true })
        .eq('id', movie),
    );
    return null;
  });
  const started = await t.studio({
    ...asked,
    op: 'start',
    quote: quote.data.token,
  });
  assert.equal(started.status, 200, started.text);
  const run = await settled(started.data.job);
  w.answer(null);
  assert.equal(listened, 1);
  assert.deepEqual(
    [run.status, run.error],
    [
      'completed',
      'The video edit was deleted, so its captions had nowhere to go.',
    ],
  );
  assert.ok(run.cost > 0);
});

/** Run `id`, once it's over. */
async function settled(id) {
  for (let i = 0; i < 100; i++) {
    const run = await ended(id).catch(() => null);
    if (run && ['completed', 'failed', 'nsfw'].includes(run.status)) return run;
    await new Promise((done) => setTimeout(done, 100));
  }
  return ended(id);
}

test('a chat reply Claude declines costs what it used', async () => {
  w.answer(claudeSays({ stop: 'refusal' }));
  const sent = await t.studio({
    action: 'chat',
    workspaceId: t.workspace,
    canvasId: randomUUID(),
    newCanvas: true,
    chatId: randomUUID(),
    messageId: randomUUID(),
    text: 'Write three names for a cafe.',
  });
  assert.ok(sent.status < 300, sent.text);
  const { rows } = await t.fil.db.query(
    `select id from public.canvas_chat_messages where role = 'assistant' order by created_at desc limit 1`,
  );
  const run = await settled(rows[0].id);
  w.answer(null);
  assert.equal(run.status, 'failed');
  const cost = tokenUsd('claude-sonnet-5-6', USED);
  assert.ok(run.usd >= cost - 1e-9, `${run.usd}: ${run.error}`);
  assert.ok(run.cost >= Math.floor(cost * 100) && run.cost > 0);
});

test('a page OpenAI couldn’t finish says what it used', async () => {
  const { openaiState } = await import('../server/code.js');
  const r = {
    model: 'gpt-5.6-sol',
    usage: { input_tokens: 1000, output_tokens: 4000 },
    output: [],
    metadata: { format: 'site' },
  };
  for (const more of [
    { status: 'failed', error: { message: 'No.' } },
    {
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    },
    { status: 'completed' },
  ]) {
    const state = openaiState({ ...r, ...more });
    assert.equal(state.status, 'failed');
    assert.equal(state.usage.output_tokens, 4000, JSON.stringify(state));
  }
  assert.equal(
    openaiState({ status: 'failed', output: [] }).usage,
    undefined,
    'nothing used',
  );
});

/* A node filled from what's connected. */
/** A document filled from `docs`, asked of `ask`: how its run ended. */
async function fill(docs, ask) {
  const { runMake } = await import('../server/fillFrom.js');
  const { FILL_CREDITS } = await import('../server/fillPrice.js');
  const from = [];
  for (const [i, text] of docs.entries())
    from.push(
      await w.put({
        type: 'doc',
        name: `d${i}`,
        mime: 'text/markdown',
        text,
        y: i * 10,
      }),
    );
  const node = await w.put({ type: 'doc', text: '', filling: {} });
  const job = await held(FILL_CREDITS, 'claude-opus-5-6');
  await runMake(
    admin,
    {
      user: t.fil.owner,
      workspace: t.workspace,
      canvas,
      node,
      kind: 'txt',
      from,
      job,
      ask: '',
    },
    ask,
  );
  return ended(job);
}

test('a node filled from others: an answer with nothing in it costs what it used', async () => {
  const { tokenUsage } = await import('../server/code.js');
  const { FILL_MODEL } = await import('../server/fillPrice.js');
  const usage = tokenUsage(FILL_MODEL, { input: 20_000, output: 10_000 });
  const empty = await fill(['word and '.repeat(990)], async () => ({
    json: { name: 'x', text: ' ' },
    usage,
  }));
  assert.deepEqual([empty.status, empty.cost], ['failed', cents(usage.usd)]);
  const declined = await fill(
    ['Some words.'],
    fails('no', { safe: true, usage }),
  );
  assert.deepEqual([declined.error, declined.cost], ['no', cents(usage.usd)]);
  const never = await fill(['Some words.'], fails('no', { safe: true }));
  assert.deepEqual([never.status, never.cost], ['failed', 0]);
});

test('a node filled from others sends no more than its price pays for, and an ordinary document whole', async () => {
  const { answerMax, fitWords } = await import('../server/fillFrom.js');
  const { tokenUsage } = await import('../server/code.js');
  const { FILL_CREDITS, FILL_MODEL } = await import('../server/fillPrice.js');
  const seen = [];
  const ask = async (system, content, schema, max) => {
    seen.push({ text: content.map((b) => b.text || '').join('\n'), max });
    return {
      json: { name: 'x', text: 'Written.' },
      usage: tokenUsage(FILL_MODEL, { input: 1000, output: 100 }),
    };
  };
  // Twelve documents of Chinese: more than a token a character.
  await fill(
    Array.from({ length: 12 }, () => '语言'.repeat(2400)),
    ask,
  );
  const most =
    tokenUsd(FILL_MODEL, {
      input: Math.ceil(seen[0].text.length * 1.2),
      output: seen[0].max,
    }) * 100;
  assert.ok(most <= FILL_CREDITS, String(most));
  assert.ok(seen[0].max >= 8000);
  const words = 'An ordinary document, as people keep them. '.repeat(200);
  await fill([words], ask);
  assert.ok(seen[1].text.includes(words.trim()));
  assert.ok(seen[1].max > 28_000);
  // The first in order are kept; the last ones give way.
  assert.deepEqual(
    fitWords(
      [{ text: 'a'.repeat(600) }, { text: 'b'.repeat(600) }, { text: 'c' }],
      300,
    ).map((x) => x.text.length),
    [600, 300],
  );
  assert.equal(answerMax(0), 32_000);
});
