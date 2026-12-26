/* A voice recording cleaned up by Cleanvoice (src/backend/video/recNode.js
   CLEAN_OPTIONS, MicRecorder.jsx, RecNode.jsx): its noise taken out, its
   voice made fuller and its level evened out, and, if asked, ums, stutters,
   long pauses and mouth sounds cut. Priced by the length of the sound, held
   when it starts and settled when it's done, as captions are. It runs in
   the background (runBackgroundJob in server/code.js): Cleanvoice
   reads the recording from a signed link, and its clean sound is kept in
   the library as the run's output and put on the node in place of the
   recording, which stays in the library (`rec.raw`) to go back to. The
   node names the run while it's on its way (`rec.job`), so every tab shows
   it, and its trouble (`rec.err`) when it fails. The key stays here.

   Every recording with a voice is cleaned this way once its take is in,
   unless it's turned off on the node (recNode.js autoOpts, `rec.auto`):
   a camera's take (only what keeps its timing) becomes a video of its
   own, the take's picture copied as it is with the clean sound in place
   of its own (withSound); a screen recording's take keeps its picture,
   its clean sound put on it for the video it's made into (recNode.js
   landClean).

   A clip in a video edit is cleaned the same way by its file (Studio
   Sound, video/ClipClean.jsx): a sound or a video's sound, only what
   keeps its timing (recNode.js CLIP_CLEAN). No node is changed: the run
   names the file (`usage.from`) and its clean sound (`usage.asset`), the
   editor puts it on every clip of that file, and a file cleaned before in
   the same way is that clean sound again, free. */

import { money } from '../src/data/money.js';
import { hasKey, keyFor, missingKey } from './keys.js';
import { createHash } from 'node:crypto';
import { take, uuid, updateJob, settleCredits, insertAsset } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { ASSET_COLUMNS, withLengths } from './canvasRead.js';
import { withRealLengths } from './realLength.js';
import { covered, secondsFor, tooLong } from './runLength.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { endFailed } from './failedRuns.js';
import { sniffMedia } from './mediaFiles.js';
import {
  CLEAN_MAX_S,
  CLEAN_MODEL,
  cleanConfig,
  cleanCredits,
  cleanFileOf,
  cleanOpts,
  cleanUsd,
  cleanWords,
  clipOpts,
  landClean,
  recOf,
} from '../src/backend/video/recNode.js';

const API = 'https://api.cleanvoice.ai/v2/';
// A run on its way, and how long one can hold its node (one older has
// stopped: a background run's own limit).
const ACTIVE = ['submitting', 'queued', 'in_progress'];
const HOLDS_FOR = 16 * 60 * 1000;
// Cleanvoice asks for its first look after 30 s, then every 10 s; a short
// recording is done in less (8 s took 11), so the first comes sooner. The
// background run has 15 minutes, less time to save what's made.
// (Changed by tests.)
export const CLEAN_TIMING = { first: 8000, every: 6000, until: 13 * 60 * 1000 };
// The clean sound, at most (the library's largest audio file).
const SOUND_MAX = 200 * 1024 * 1024;
// Its node saved over, out of step with the canvas's own saves.
const PUT_FOR = 20_000;

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const minutes = (s) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const keyOf = () => (hasKey('cleanvoice') ? keyFor('cleanvoice') : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Recording node `nodeId` (a voice, camera or screen recording) on canvas
    `canvasId` (of workspace `ws`): its row, or an error. */
async function nodeOf(admin, ws, canvasId, nodeId) {
  if (!uuid(nodeId) || !uuid(canvasId)) throw fail('Invalid recording.');
  const row = take(
    await admin
      .from('canvas_items')
      .select('id,canvas_id,workspace_id,content,version,deleted')
      .eq('id', nodeId)
      .eq('canvas_id', canvasId)
      .maybeSingle(),
  );
  if (
    !row ||
    row.deleted ||
    row.workspace_id !== ws ||
    row.content?.type !== 'asset' ||
    !recOf(row.content)
  )
    throw fail('That recording isn’t on this canvas any more.', 404);
  return row;
}
/** What node content `c` may be cleaned with, of options `o`: a voice
    recording's any (cleanOpts'), a camera's or a screen's only what keeps
    its timing. */
export const optsFor = (c, o) =>
  recOf(c) === 'mic' ? cleanOpts(o) : clipOpts(o);

// Library file `id`'s row, with the length it really runs: what it's priced by.
const fileRows = async (admin, ws, id) =>
  withRealLengths(
    admin,
    await withLengths(
      admin,
      take(
        await admin
          .from('assets')
          .select(ASSET_COLUMNS)
          .eq('id', id)
          .eq('workspace_id', ws),
      ),
    ),
  );

/** What cleaning node `row` takes: the recording as it was (one cleaned
    before is cleaned again from it), its length, and the price. */
export async function cleanPlan(admin, ws, row) {
  const of = recOf(row.content);
  const id = cleanFileOf(row.content);
  if (!uuid(id)) throw fail('Record something first, then clean it up.');
  const [a] = await fileRows(admin, ws, id);
  if (!a || a.archived)
    throw fail('This recording isn’t in the library any more.', 404);
  if (a.kind !== (of === 'mic' ? 'audio' : 'video'))
    throw fail(
      of === 'mic'
        ? 'Only sounds can be cleaned up.'
        : 'Only a video’s voice can be cleaned here.',
    );
  // A camera's clean voice goes into a video of its own: an MP4's.
  if (of === 'camera' && !/^video\/(mp4|quicktime)$/.test(a.mime_type || ''))
    throw fail(
      'Clean voice works on MP4 takes, as Chrome and Safari record them.',
    );
  const seconds = a.duration_ms > 0 ? a.duration_ms / 1000 : 0;
  if (!(seconds > 0))
    throw fail(
      'This recording’s length isn’t known, so it can’t be priced. Record it again.',
    );
  if (seconds > CLEAN_MAX_S)
    throw fail(
      `Recordings up to ${CLEAN_MAX_S / 60} minutes can be cleaned up.`,
    );
  return { file: a, seconds, credits: cleanCredits(seconds) };
}
export const fingerprintOf = (node, plan, opts, userId) =>
  generationFingerprint(
    {
      clean: node,
      file: plan.file.id,
      opts: opts.join(','),
      credits: plan.credits,
    },
    userId,
  );

/** What cleaning library file `fileId` (a clip's, in a video edit) takes:
    the file, its length, and the price. */
export async function filePlan(admin, ws, fileId) {
  if (!uuid(fileId))
    throw fail('Only a sound or a video from your library can be cleaned up.');
  const [a] = await fileRows(admin, ws, fileId);
  return planOfFile(a);
}
/** What cleaning library row `a` takes (filePlan's, its row read), or why
    it can't be. */
export function planOfFile(a) {
  if (!a || a.archived)
    throw fail('This file isn’t in the library any more.', 404);
  if (a.kind !== 'audio' && a.kind !== 'video')
    throw fail('Only sounds and videos can be cleaned up.');
  const seconds = a.duration_ms > 0 ? a.duration_ms / 1000 : 0;
  if (!(seconds > 0))
    throw fail('This file’s length isn’t known, so it can’t be priced.');
  if (seconds > CLEAN_MAX_S)
    throw fail(`Files up to ${CLEAN_MAX_S / 60} minutes can be cleaned up.`);
  return { file: a, seconds, credits: cleanCredits(seconds) };
}
/** The request a start of cleaning file `plan.file` with `opts` by `userId`
    is known by. */
export const fileFingerprint = (plan, opts, userId) =>
  generationFingerprint(
    {
      clean: plan.file.id,
      file: plan.file.id,
      opts: opts.join(','),
      credits: plan.credits,
    },
    userId,
  );

/** File `file` cleaned before with `opts`, still in the library: its run
    and clean sound ({ job, asset }), or null. */
export async function cleanedBefore(admin, ws, file, opts) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,status,usage,created_at')
      .eq('workspace_id', ws)
      .eq('model', CLEAN_MODEL)
      .eq('status', 'completed'),
  );
  const key = opts.join(',');
  const done = (rows || [])
    .filter(
      (r) =>
        r.usage?.from === file &&
        r.usage?.asset &&
        (r.usage.opts || []).join(',') === key,
    )
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  for (const r of done) {
    const a = take(
      await admin
        .from('assets')
        .select('id,archived')
        .eq('id', r.usage.asset)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (a && !a.archived) return { job: r.id, asset: a.id };
  }
  return null;
}

/** Node `node`'s content changed by `fn` (given it as it is now), saved
    against its version: tried again while the canvas saves it too, for a
    while. Resolves to whether it was saved (false: deleted, or always out
    of step). */
export async function patchNode(admin, canvas, node, fn) {
  const until = Date.now() + PUT_FOR;
  for (let i = 0; ; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', node)
        .eq('canvas_id', canvas)
        .maybeSingle(),
    );
    if (!row || row.deleted || row.content?.type !== 'asset') return false;
    const content = fn(row.content);
    if (!content) return false;
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content,
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', node)
        .eq('version', row.version)
        .eq('deleted', false)
        .select('id'),
    );
    if (done.length) return true;
    if (Date.now() >= until) return false;
    await sleep(Math.min(2000, 100 * 2 ** i) * (0.5 + Math.random()));
  }
}

/** The cleaning of node `node`'s take `file` on its way, by anyone (its
    job's id), or null; with no node, of library file `file`'s. (A take
    recorded again while the one before is cleaned is cleaned too.) */
async function runningOn(admin, ws, node, file = null) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,status,usage,created_at')
      .eq('workspace_id', ws)
      .eq('model', CLEAN_MODEL)
      .in('status', ACTIVE)
      .gte('created_at', new Date(Date.now() - HOLDS_FOR).toISOString()),
  );
  return (
    (rows || []).find((r) =>
      node
        ? r.usage?.node === node &&
          (!file || !r.usage?.from || r.usage.from === file)
        : !r.usage?.node && r.usage?.from === file,
    )?.id || null
  );
}
// The job a start of `user`'s names for node `node` as it is: the same for
// a start asked twice at once.
function jobOf(node, version, user, opts) {
  const h = createHash('sha256')
    .update(`clean:${node}:${version}:${user}:${opts.join(',')}`)
    .digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Starts cleaning node `row` with `opts`: prices the run at
    `plan`'s cost, names it on the node and sends it to the background
    (`startCode`). One a node at a time: asked again while one's on its way,
    it's that one, `again`. Its job: { job, again }. */
export async function startClean(
  admin,
  { user, ws, canvasId, row, plan, opts, source, fingerprint, startCode },
) {
  const node = row.id;
  const running = await runningOn(admin, ws, node, plan.file.id);
  if (running) return { job: running, again: true };
  const name = String(row.content.name || 'Recording').slice(0, 80);
  const hold = (job) =>
    admin
      .rpc('reserve_paid_generation', {
        job_id: job,
        w: ws,
        p: null,
        u: user.id,
        // A camera's is a video, the others' a sound.
        medium_name: recOf(row.content) === 'camera' ? 'video' : 'audio',
        model_name: CLEAN_MODEL,
        prompt_text: `Cleaned up “${name}”: ${cleanWords(opts)} · ${minutes(plan.seconds)}`,
        cost: plan.credits,
        source,
        fingerprint,
      })
      .then(take);
  let job = jobOf(node, row.version, user.id, opts);
  let held;
  try {
    held = await hold(job);
  } catch (e) {
    if (!/conflict/i.test(e.message || '')) throw e;
    const now = await runningOn(admin, ws, node, plan.file.id);
    if (now) return { job: now, again: true };
    job = crypto.randomUUID();
    held = await hold(job);
  }
  if (held?.status && held.status !== 'submitting') {
    if (ACTIVE.includes(held.status)) return { job, again: true };
    job = crypto.randomUUID();
    await hold(job);
  }
  await admin
    .from('generation_jobs')
    .update({ canvas_id: canvasId })
    .eq('id', job)
    .then(() => {});
  const queued = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'queued',
        usage: { node, from: plan.file.id, opts },
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'submitting')
      .select('id')
      .maybeSingle(),
  );
  if (!queued) return { job, again: true };
  // Every tab shows it on its way.
  await patchNode(admin, canvasId, node, (c) => ({
    ...c,
    rec: { ...c.rec, job, err: undefined },
  })).catch(() => false);
  const payload = {
    cleanVoice: { job, canvas: canvasId, node, ws, file: plan.file.id, opts },
  };
  try {
    await (startCode || ((p) => runBackgroundClean(admin, p.cleanVoice)))(
      payload,
    );
  } catch (e) {
    console.error('Clean up could not start', job, e?.message);
    await updateJob(admin, job, {
      status: 'failed',
      error: 'The clean up couldn’t start.',
    }).catch(() => {});
    await patchNode(admin, canvasId, node, (c) =>
      c.rec?.job === job ? { ...c, rec: { ...c.rec, job: undefined } } : null,
    ).catch(() => false);
    throw fail('The clean up couldn’t start. Try again.', 502);
  }
  return { job, again: false };
}

/** Starts cleaning library file `plan.file` (a clip's) with `opts`, as
    startClean does a node's: priced, then sent to the background. One
    a file at a time; asked again while one's on its way, it's that one. */
export async function startCleanFile(
  admin,
  { user, ws, canvasId, plan, opts, source, fingerprint, startCode },
) {
  const file = plan.file.id;
  const running = await runningOn(admin, ws, null, file);
  if (running) return { job: running, again: true };
  const name = String(plan.file.name || 'Sound')
    .replace(/\.\w{2,5}$/, '')
    .slice(0, 80);
  const hold = (job) =>
    admin
      .rpc('reserve_paid_generation', {
        job_id: job,
        w: ws,
        p: null,
        u: user.id,
        medium_name: 'audio',
        model_name: CLEAN_MODEL,
        prompt_text: `Studio Sound on “${name}”: ${cleanWords(opts)} · ${minutes(plan.seconds)}`,
        cost: plan.credits,
        source,
        fingerprint,
      })
      .then(take);
  // One a minute for the same file, asked twice at once.
  let job = jobOf(file, Math.floor(Date.now() / 60_000), user.id, opts);
  let held;
  try {
    held = await hold(job);
  } catch (e) {
    if (!/conflict/i.test(e.message || '')) throw e;
    const now = await runningOn(admin, ws, null, file);
    if (now) return { job: now, again: true };
    job = crypto.randomUUID();
    held = await hold(job);
  }
  if (held?.status && held.status !== 'submitting') {
    if (ACTIVE.includes(held.status)) return { job, again: true };
    job = crypto.randomUUID();
    await hold(job);
  }
  await admin
    .from('generation_jobs')
    .update({ canvas_id: canvasId })
    .eq('id', job)
    .then(() => {});
  const queued = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'queued',
        usage: { from: file, opts },
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'submitting')
      .select('id')
      .maybeSingle(),
  );
  if (!queued) return { job, again: true };
  const payload = { cleanVoice: { job, canvas: canvasId, ws, file, opts } };
  try {
    await (startCode || ((p) => runBackgroundClean(admin, p.cleanVoice)))(
      payload,
    );
  } catch (e) {
    console.error('Studio Sound could not start', job, e?.message);
    await updateJob(admin, job, {
      status: 'failed',
      error: 'Studio Sound couldn’t start.',
    }).catch(() => {});
    throw fail('Studio Sound couldn’t start. Try again.', 502);
  }
  return { job, again: false };
}

/* Cleanvoice. */
async function cleanvoice(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      'X-API-Key': keyOf(),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const raw =
      data.detail?.[0]?.msg ?? data.detail ?? data.message ?? data.error;
    throw new Error(
      `Cleanvoice rejected the request (${res.status})${typeof raw === 'string' ? `: ${raw.slice(0, 160)}` : '.'}`,
    );
  }
  return data;
}
/** Cleanvoice's clean version of the sound at `link`, with options
    `opts`: its bytes and type, once it's made (`now()` the clock, `wait`
    the pause between looks; both for tests). An error after Cleanvoice took
    it on says so (`taken`: it's paid for), but for its own that it failed. */
export async function cleanSound(
  link,
  opts,
  { now = Date.now, wait = sleep, until = CLEAN_TIMING.until } = {},
) {
  const made = await cleanvoice('edits', {
    method: 'POST',
    body: JSON.stringify({
      input: { files: [link], config: cleanConfig(opts) },
    }),
  });
  const id = made.id || made.task_id;
  if (!id) throw new Error('Cleanvoice didn’t take the recording.');
  const end = now() + until;
  let failed = false;
  try {
    await wait(CLEAN_TIMING.first);
    for (;;) {
      const got = await cleanvoice(`edits/${encodeURIComponent(id)}`);
      const status = String(got.status || '').toUpperCase();
      if (status === 'SUCCESS') {
        const url = got.result?.download_url;
        if (!url) throw new Error('Cleanvoice finished without a sound.');
        const res = await fetch(url);
        if (!res.ok) throw new Error('The clean sound couldn’t be fetched.');
        const body = Buffer.from(await res.arrayBuffer());
        if (body.length > SOUND_MAX)
          throw new Error('The clean sound is bigger than the library takes.');
        // Its own label, else what it is (an M4A was asked for).
        const sniff = sniffMedia(body);
        return { body, id, seconds: sniff?.duration || null };
      }
      failed = status === 'FAILURE';
      if (failed)
        throw new Error(
          got.error
            ? `Cleanvoice couldn’t clean it: ${String(got.error).slice(0, 160)}`
            : 'Cleanvoice couldn’t clean it.',
        );
      if (now() >= end) throw new Error('Cleanvoice took too long. Try again.');
      await wait(CLEAN_TIMING.every);
    }
  } catch (e) {
    throw Object.assign(e, { taken: !failed });
  }
}

// Video `video`'s input and picture, in an MP4 it can go into, or throws.
async function videoOf(mb, video) {
  const vin = new mb.Input({
    source: new mb.BufferSource(video),
    formats: mb.ALL_FORMATS,
  });
  const vt = await vin.getPrimaryVideoTrack().catch(() => null);
  const format = new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  // (What browsers play in an MP4: not VP8, Firefox's WebM.)
  if (
    !vt ||
    !['avc', 'hevc', 'vp9', 'av1'].includes(vt.codec) ||
    !format.getSupportedVideoCodecs().includes(vt.codec)
  )
    throw new Error('This take’s video can’t carry a clean voice.');
  return { vin, vt, format };
}
/** Whether video `video` (its bytes) can carry a clean voice (withSound):
    throws when it can't. */
export const canCarry = async (video) => (
  await videoOf(await import('mediabunny'), video),
  true
);
/** Video `video` (an MP4's or a MOV's bytes) with sound `sound` (an M4A's,
    Cleanvoice's clean one of its own, as long and in step) in place of its
    own: its picture copied as it is, never made again, into an MP4 (its
    bytes). Throws when it can't carry it. */
export async function withSound(video, sound) {
  const mb = await import('mediabunny');
  const { vin, vt, format } = await videoOf(mb, video);
  const ain = new mb.Input({
    source: new mb.BufferSource(sound),
    formats: mb.ALL_FORMATS,
  });
  const at = await ain.getPrimaryAudioTrack();
  if (!at || !format.getSupportedAudioCodecs().includes(at.codec))
    throw new Error('The clean voice couldn’t be read.');
  const output = new mb.Output({ format, target: new mb.BufferTarget() });
  const vs = new mb.EncodedVideoPacketSource(vt.codec);
  const as = new mb.EncodedAudioPacketSource(at.codec);
  output.addVideoTrack(vs, { rotation: vt.rotation });
  output.addAudioTrack(as);
  await output.start();
  const [vcfg, acfg] = [
    await vt.getDecoderConfig(),
    await at.getDecoderConfig(),
  ];
  // The clean sound starts where the take's own did.
  const was = await vin.getPrimaryAudioTrack();
  const shift =
    (was &&
      (await new mb.EncodedPacketSink(was).getFirstPacket())?.timestamp) ||
    0;
  // Both in time order, as an MP4 keeps them.
  const vi = new mb.EncodedPacketSink(vt).packets();
  const ai = new mb.EncodedPacketSink(at).packets();
  let v = await vi.next();
  let s = await ai.next();
  const first = { v: true, s: true };
  while (!v.done || !s.done) {
    if (!v.done && (s.done || v.value.timestamp <= s.value.timestamp + shift)) {
      await vs.add(v.value, first.v ? { decoderConfig: vcfg } : undefined);
      first.v = false;
      v = await vi.next();
    } else {
      await as.add(
        shift
          ? s.value.clone({ timestamp: s.value.timestamp + shift })
          : s.value,
        first.s ? { decoderConfig: acfg } : undefined,
      );
      first.s = false;
      s = await ai.next();
    }
  }
  vs.close();
  as.close();
  await output.finalize();
  return Buffer.from(output.target.buffer);
}

/** A clean up (in the background): Cleanvoice's clean sound kept
    as the run's output (a camera's, the video with it in), put on the node
    (recNode.js landClean), its cost settled. */
export async function runBackgroundClean(
  admin,
  { job, canvas, node, ws, file, opts },
) {
  // Named as the stuck-run check knows a background run (server/studio.js
  // advance): one that stopped partway fails after 16 minutes.
  const claimed = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: `cleanvoice:${job}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'queued')
      .select('id,workspace_id,project_id,created_by,prompt,model,credits')
      .maybeSingle(),
  );
  if (!claimed) return;
  // What Cleanvoice was paid, once it's cleaned it.
  let usd = 0;
  try {
    const [a] = await withLengths(
      admin,
      take(
        await admin
          .from('assets')
          .select(ASSET_COLUMNS)
          .eq('id', file)
          .eq('workspace_id', ws),
      ),
    );
    if (!a || a.archived)
      throw new Error('The recording isn’t in the library any more.');
    // Cleanvoice bills by the second, so the file is read to its end first.
    const seconds = await secondsFor(admin, a.storage_path);
    if (!covered(claimed.credits, cleanCredits, seconds)) throw tooLong();
    // A camera's take: its video, read first so one that can't carry the
    // clean voice costs nothing.
    const of = node
      ? recOf(
          take(
            await admin
              .from('canvas_items')
              .select('content')
              .eq('id', node)
              .maybeSingle(),
          )?.content,
        )
      : null;
    const camera = of === 'camera' && a.kind === 'video';
    let video = null;
    if (camera) {
      const got = await admin.storage.from('library').download(a.storage_path);
      if (got.error) throw new Error('The take couldn’t be read.');
      video = Buffer.from(await got.data.arrayBuffer());
      await canCarry(video);
    }
    const link = take(
      await admin.storage.from('library').createSignedUrl(a.storage_path, 3600),
    ).signedUrl;
    const got = await cleanSound(link, opts).catch((e) => {
      if (e?.taken) usd = cleanUsd(seconds);
      throw e;
    });
    usd = cleanUsd(seconds);
    // Kept as the run's output (its folder, its prompt and model): an M4A,
    // or a camera's video with it in.
    const body = camera ? await withSound(video, got.body) : got.body;
    const type = camera ? 'video/mp4' : 'audio/mp4';
    const path = `${ws}/${job}/output-0`;
    take(
      await admin.storage
        .from('library')
        .upload(path, body, { contentType: type, upsert: true }),
    );
    const base = String(a.name || (node ? 'Recording' : 'Sound')).replace(
      /\.\w{2,5}$/,
      '',
    );
    const saved = await insertAsset(
      admin,
      {
        workspace_id: ws,
        project_id: claimed.project_id ?? a.project_id ?? null,
        created_by: claimed.created_by,
        name: (camera
          ? `${base} · clean voice.mp4`
          : `${base} · clean.m4a`
        ).slice(0, 200),
        kind: camera ? 'video' : 'audio',
        storage_path: path,
        mime_type: type,
        size_bytes: body.length,
        prompt: claimed.prompt,
        model: CLEAN_MODEL,
        ...(camera && a.duration_ms > 0
          ? { duration_ms: a.duration_ms }
          : got.seconds
            ? { duration_ms: Math.round(got.seconds * 1000) }
            : {}),
      },
      { select: 'id' },
    );
    let clean = saved.data?.id;
    if (saved.error) {
      // Saved by an earlier try of this run.
      if (saved.error.code !== '23505') throw saved.error;
      clean = take(
        await admin
          .from('assets')
          .select('id')
          .eq('storage_path', path)
          .maybeSingle(),
      )?.id;
    }
    if (!clean) throw new Error('The clean sound couldn’t be kept.');
    // On the node, the recording as it was kept to go back to (unless it's
    // been recorded again meanwhile: then it's in the library only). A
    // clip's file has no node: the editor puts it on its clips.
    const at = new Date().toISOString();
    const put = !node
      ? null
      : await patchNode(
          admin,
          canvas,
          node,
          (c) =>
            landClean(c, { file, id: clean, opts, job, at }) || {
              ...c,
              rec: {
                ...c.rec,
                job: c.rec?.job === job ? undefined : c.rec?.job,
              },
            },
        ).catch(() => false);
    await updateJob(admin, job, {
      status: 'completed',
      error: null,
      usage: {
        usd,
        seconds: Math.round(seconds),
        ...(node ? { node, put } : {}),
        from: file,
        asset: clean,
        opts,
        cleanvoice: got.id,
      },
    });
    await settleCredits(admin, job, usd * 100);
  } catch (e) {
    const error = String(e?.message || 'The clean up couldn’t be made.').slice(
      0,
      400,
    );
    await endFailed(admin, job, { why: error, usd });
    if (node)
      await patchNode(admin, canvas, node, (c) =>
        c.rec?.job === job
          ? { ...c, rec: { ...c.rec, job: undefined, err: error } }
          : null,
      ).catch(() => false);
  }
}

/* The studio's requests (`action: 'cleanVoice'`). */
/** Answers the studio's clean up request `body` (`op`: quote, start or
    status) for `user`. */
export async function cleanVoiceRequest(
  admin,
  scoped,
  user,
  body,
  { startCode },
) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid clean up request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'status') {
    if (!uuid(body.job)) throw fail('Invalid clean up request.');
    const job = take(
      await admin
        .from('generation_jobs')
        .select('id,status,error,usage,credits,model,workspace_id')
        .eq('id', body.job)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!job || job.model !== CLEAN_MODEL)
      throw fail('That clean up isn’t here.', 404);
    return {
      status: job.status,
      error: job.error,
      asset: job.usage?.asset || null,
      from: job.usage?.from || null,
      opts: job.usage?.opts || null,
      put: job.usage?.put ?? null,
      credits: job.credits,
    };
  }
  if (body.op !== 'quote' && body.op !== 'start')
    throw fail('Invalid clean up request.');
  if (!hasKey('cleanvoice'))
    throw missingKey('cleanvoice', 'Cleaning up a voice');
  // A clip's file, in a video edit (Studio Sound).
  if (body.fileId !== undefined && body.nodeId === undefined) {
    const opts = clipOpts(Array.isArray(body.opts) ? body.opts : undefined);
    if (!opts.length) throw fail('Pick what to clean up first.');
    const plan = await filePlan(admin, ws, body.fileId);
    const before = await cleanedBefore(admin, ws, plan.file.id, opts);
    const summary = {
      credits: before ? 0 : plan.credits,
      seconds: Math.round(plan.seconds * 10) / 10,
      opts,
      ...(before ? { done: before } : {}),
    };
    // Cleaned the same way before: that clean sound again, free.
    if (before)
      return body.op === 'quote'
        ? summary
        : { job: before.job, again: true, ...summary };
    const fingerprint = fileFingerprint(plan, opts, user.id);
    const now = Date.now();
    if (body.op === 'quote')
      return { ...summary, ...makeQuote(fingerprint, plan.credits, now), now };
    if (!checkQuote(body.quote, fingerprint, plan.credits))
      throw Object.assign(
        fail(
          `The price changed to ${money(plan.credits)}. Check it and try again.`,
          409,
        ),
        { extra: summary },
      );
    const { job, again } = await startCleanFile(admin, {
      user,
      ws,
      canvasId: body.canvasId,
      plan,
      opts,
      source: 'personal',
      fingerprint,
      startCode,
    });
    return { job, ...(again ? { again: true } : {}), ...summary };
  }
  const row = await nodeOf(admin, ws, body.canvasId, body.nodeId);
  const opts = optsFor(
    row.content,
    Array.isArray(body.opts) ? body.opts : undefined,
  );
  if (!opts.length) throw fail('Pick what to clean up first.');
  const plan = await cleanPlan(admin, ws, row);
  const fingerprint = fingerprintOf(row.id, plan, opts, user.id);
  const summary = {
    credits: plan.credits,
    seconds: Math.round(plan.seconds * 10) / 10,
    opts,
  };
  const now = Date.now();
  if (body.op === 'quote')
    return { ...summary, ...makeQuote(fingerprint, plan.credits, now), now };
  if (!checkQuote(body.quote, fingerprint, plan.credits))
    throw Object.assign(
      fail(
        `The price changed to ${money(plan.credits)}. Check it and try again.`,
        409,
      ),
      { extra: summary },
    );
  const { job, again } = await startClean(admin, {
    user,
    ws,
    canvasId: body.canvasId,
    row,
    plan,
    opts,
    source: 'personal',
    fingerprint,
    startCode,
  });
  return { job, ...(again ? { again: true } : {}), ...summary };
}
