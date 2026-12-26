/* Captions for a video edit (src/backend/video/captions.js): the words said
   in its sounds and videos, timed to the word. A voiceover made in Fil
   already has its words (the run's prompt), so its script is aligned to it
   (ElevenLabs Forced Alignment); anything else is transcribed by the
   service picked (CAPTION_SERVICES: ElevenLabs Scribe, xAI Grok or Google
   Gemini, word timestamps). Each costs its price by the hour of sound, so
   a run is priced by its files' lengths, held when it starts and settled at
   what it read. It runs in the background (runBackgroundJob in
   server/code.js), then puts the words in a file of the edit's
   (`<workspace>/captions/<node>/<track>.json`, named by what's in it) and
   names that file on the edit's node, where the studio's editor picks it
   up. The words are read and saved through here too: the editor's fixes
   (a word, a split, a nudge) are new files the node names instead.
   Keys stay here. */

import { money } from '../src/data/money.js';
import { keyFor, missingKey } from './keys.js';
import { createHash } from 'node:crypto';
import { take, allItems, uuid, updateJob, settleCredits } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { ASSET_COLUMNS, storedRanges, withLengths } from './canvasRead.js';
import { withRealLengths } from './realLength.js';
import { secondsFor, tooLong } from './runLength.js';
import { sniffRange } from './mediaFiles.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { endFailed } from './failedRuns.js';
import { MODELS, providerOf } from './models.js';
import { providers } from './providers.js';
import { unpackEdit } from '../src/backend/video/edit.js';
import { readQuiet, withClipsOf } from './videoEdits.js';
import { spokenOf } from '../src/backend/video/mix.js';
import * as C from '../src/backend/video/captions.js';

export const CAPTION_MODEL = C.CAPTION_SERVICES.scribe.model;
// Every captions run's model, one a service.
const CAPTION_MODELS = new Set(
  Object.values(C.CAPTION_SERVICES).map((s) => s.model),
);
// The provider each service needs (providers.js).
const PROVIDER = { scribe: 'elevenlabs', grok: 'xai', gemini: 'google' };
const ELEVEN = 'https://api.elevenlabs.io/';
const SCRIBE = 'scribe_v2';
const XAI_STT = 'https://api.x.ai/v1/stt';
const GROK = 'grok-voice-transcribe-2.0';
const GOOGLE = 'https://generativelanguage.googleapis.com/';
const GEMINI = 'gemini-3.5-transcribe';
// Sent inline to Gemini up to this size; bigger goes up its Files API.
const INLINE_MAX = 14 * 1024 * 1024;
// A track saved from the editor: a long video's words, as JSON.
export const TRACK_MAX = 1_500_000;
// Files read at once in a run.
const AT_ONCE = 3;
const LONG = 10 * 60 * 1000;
// Fil's own voice models: their runs' prompts are what's said.
const VOICES = new Set(
  MODELS.audio.filter((m) => m.audio === 'voice').map((m) => m.endpoint),
);

// A run on its way, and how long one can hold its edit (one older has stopped).
const ACTIVE = ['submitting', 'queued', 'in_progress'];
const HOLDS_FOR = 30 * 60 * 1000;

const trackPath = (ws, node, id) => `${ws}/captions/${node}/${id}.json`;
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const minutes = (s) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Video edit `nodeId` on canvas `canvasId` (of workspace `ws`): its row
    and edit, or an error. */
async function movieOf(admin, ws, canvasId, nodeId) {
  if (!uuid(nodeId) || !uuid(canvasId)) throw fail('Invalid video edit.');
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
    row.content?.type !== 'movie'
  )
    throw fail('That video edit isn’t on this canvas any more.', 404);
  // A long edit's clips are in their own file.
  const { timeline, missing } = await withClipsOf(
    admin,
    ws,
    row.content.timeline,
  );
  if (missing)
    throw fail(
      'This video edit’s clips couldn’t be read. Try again in a moment.',
      409,
    );
  return { row, edit: unpackEdit(timeline) };
}

/** The words of video edit `node` in track file `file`, or null. */
export async function readTrack(admin, ws, node, file) {
  if (!C.TRACK_ID.test(file || '')) return null;
  const data =
    (await fileAt(admin, trackPath(ws, node, file))) ||
    (await copiedTrack(admin, ws, node, file).catch((e) =>
      console.warn('Captions: a copy’s file not found', node, e?.message),
    ));
  if (!data) return null;
  try {
    return C.normTrack(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}
const fileAt = async (admin, path) => {
  const { data, error } = await admin.storage.from('library').download(path);
  return error || !data ? null : data;
};
// Edits looked in for a copy's file.
const ORIGINALS = 8;
/** Track file `file` of video edit `node` when it isn't in its folder: a
    copy (duplicated, pasted, on a copied canvas or page) names the file
    its original saved in its own. Found with the edits it was copied from
    (cap.from, canvasClipboard.js copiedContent), else with an edit of the
    workspace naming the same file (a copy made before it said where it
    came from), Trash and all, and kept in the copy's folder from then.
    Null when it's nowhere. */
async function copiedTrack(admin, ws, node, file) {
  const own = take(
    await admin
      .from('canvas_items')
      .select('from:content->timeline->cap->from')
      .eq('id', node)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  const naming = take(
    await admin
      .from('canvas_items')
      .select('id')
      .eq('workspace_id', ws)
      .eq('content->timeline->cap->>file', file)
      .neq('id', node)
      .limit(ORIGINALS),
  );
  const from = [
    ...(Array.isArray(own?.from) ? own.from : []),
    ...naming.map((r) => r.id),
  ];
  for (const at of [...new Set(from)]
    .filter((x) => uuid(x) && x !== node)
    .slice(0, ORIGINALS)) {
    const data = await fileAt(admin, trackPath(ws, at, file));
    if (!data) continue;
    // (Best effort: read from the original again next time.)
    const { error } = await admin.storage
      .from('library')
      .copy(trackPath(ws, at, file), trackPath(ws, node, file));
    if (error && !/exists/i.test(error.message || ''))
      console.warn('Captions: a copy’s file not kept', node, error.message);
    return data;
  }
  return null;
}
/** Keeps track `track` as video edit `node`'s; its name. Old ones are let
    go (pruneTracks). */
export async function writeTrack(admin, ws, node, track) {
  const id = C.trackId(track);
  take(
    await admin.storage
      .from('library')
      // The library bucket takes text/plain, not application/json.
      .upload(trackPath(ws, node, id), JSON.stringify(track), {
        contentType: 'text/plain',
        upsert: true,
      }),
  );
  // (Best effort: a file not let go is no harm.)
  await pruneTracks(admin, ws, node, id).catch((e) =>
    console.warn('Captions: old files kept', node, e?.message),
  );
  return id;
}
// A node's caption files kept besides the one just saved: every one saved
// in the last day (what an undo puts back, or a file saved a moment before
// its edit names it), and the newest 40 of the older ones.
const KEEP = 40;
const KEEP_FOR = 24 * 60 * 60 * 1000;
/** Lets go of video edit `node`'s old caption files, never `kept` (just
    saved) nor one an edit names now: its own, or a copy's still read from
    here (readTrack), in the Trash too. */
async function pruneTracks(admin, ws, node, kept) {
  const dir = `${ws}/captions/${node}`;
  const { data } = await admin.storage
    .from('library')
    .list(dir, { limit: 1000 });
  // Saved again (an undo's file) counts from then.
  const at = (f) => f.updated_at || f.created_at || '';
  const before = new Date(Date.now() - KEEP_FOR).toISOString();
  const old = (data || [])
    .filter((f) => at(f) && f.name !== `${kept}.json`)
    .sort((a, b) => at(b).localeCompare(at(a)))
    .slice(KEEP)
    .filter((f) => at(f) < before);
  if (!old.length) return;
  const name = (f) => f.name.replace(/\.json$/, '');
  const names = old.map(name).filter((n) => C.TRACK_ID.test(n));
  const named = new Set(
    names.length
      ? (
          await allItems(() =>
            admin
              .from('canvas_items')
              .select('file:content->timeline->cap->>file')
              .eq('workspace_id', ws)
              .in('content->timeline->cap->>file', names),
          )
        ).map((r) => r.file)
      : [],
  );
  const gone = old.filter((f) => !named.has(name(f)));
  if (gone.length)
    take(
      await admin.storage
        .from('library')
        .remove(gone.map((f) => `${dir}/${f.name}`)),
    );
}

/** What captioning edit `edit` reads: each heard file that can be someone
    speaking (all, or with `only` 'new', those not read yet: one read with
    nothing said is kept with no words; or `only` a list of file ids, those
    of them in it, as a clip recorded again reads its own, video/rerecord.js),
    its length and, for a voiceover made in Fil, its script. With the price,
    the rest transcribed by `service`. Music and effects aren't read (mix.js
    spokenOf), unless they're asked for by id, or `any` (a run, reading the
    files its start named). */
export async function captionPlan(
  admin,
  ws,
  node,
  edit,
  only = 'all',
  service,
  { any = false } = {},
) {
  const svc = C.serviceOr(service);
  const cap = C.capOf(edit);
  const picked = Array.isArray(only) ? new Set(only) : null;
  const voices = !picked && !any;
  // What's read already: left out when only what's new is, and still read
  // when all is (a file the captions have words from, whatever it is now).
  const have =
    (only === 'new' || voices) && cap?.file
      ? await readTrack(admin, ws, node, cap.file).catch(() => null)
      : null;
  let sounds = picked ? soundsIn(edit, picked) : C.soundsOf(edit);
  if (only === 'new') sounds = sounds.filter((s) => !have?.words[s.asset]);
  const ids = sounds.map((s) => s.asset).filter(uuid);
  const rows = ids.length
    ? await withLengths(
        admin,
        take(
          await admin
            .from('assets')
            .select(ASSET_COLUMNS)
            .in('id', ids)
            .eq('workspace_id', ws),
        ),
      )
    : [];
  if (voices) sounds = await spokenIn(admin, ws, edit, sounds, rows, have);
  // (A run measures each as it reads it.)
  if (!any)
    await withRealLengths(
      admin,
      rows.filter((r) => sounds.some((s) => s.asset === r.id)),
    );
  const files = sounds
    .map((s) => {
      const r = rows.find((x) => x.id === s.asset);
      if (!r || r.archived || !['audio', 'video'].includes(r.kind)) return null;
      // What the edit says of it is never what it's priced by.
      if (!any && !(r.duration_ms > 0))
        throw fail(
          `The length of “${String(r.name || 'a file').slice(0, 80)}” can’t be checked, so it can’t be captioned. Save it as an MP4, MP3, WAV or M4A and use that one.`,
        );
      const seconds = r.duration_ms > 0 ? r.duration_ms / 1000 : s.len || 0;
      const script = VOICES.has(r.model) ? C.spokenText(r.prompt) : '';
      return {
        id: r.id,
        name: r.name,
        kind: r.kind,
        path: r.storage_path,
        mime: r.mime_type,
        size: r.size_bytes,
        seconds,
        script,
      };
    })
    .filter(Boolean);
  const seconds = files.reduce((n, f) => n + Math.max(1, f.seconds), 0);
  const credits = files.length
    ? Math.max(1, Math.ceil(C.captionUsd(files, svc) * 100 - 1e-6))
    : 0;
  return {
    files,
    seconds,
    credits,
    scripts: files.filter((f) => f.script).length,
    service: svc,
  };
}
// The files `ids` the edit plays, heard or not (one recorded again is
// muted under its take), each once.
function soundsIn(edit, ids) {
  const seen = new Map();
  for (const c of edit.clips || [])
    if (
      (c.kind === 'video' || c.kind === 'audio') &&
      c.asset &&
      !c.html &&
      ids.has(c.asset) &&
      !seen.has(c.asset)
    )
      seen.set(c.asset, {
        asset: c.asset,
        kind: c.kind,
        len: c.len || 0,
        name: c.name,
        node: c.node,
      });
  return [...seen.values()];
}
// Sounds `sounds` of edit `edit` that can be someone speaking (mix.js
// spokenOf), told from what made each (`rows`, their assets), whether their
// words are read already (`have`, the captions' track) and, for a sound told
// by how it sounds or a video that may have none, where it's quiet, as the
// editor measured it. A video it hasn't (an edit never opened) has its file
// asked whether it has a sound track.
async function spokenIn(admin, ws, edit, sounds, rows, have) {
  const ask = sounds
    .filter(
      (s) =>
        s.kind === 'video' ||
        edit.clips.some((c) => c.asset === s.asset && !c.role && !c.rec),
    )
    .map((s) => s.asset);
  const quiet = ask.length ? await readQuiet(admin, ws, ask) : {};
  const info = {
    model: (id) => rows.find((r) => r.id === id)?.model || '',
    words: (id) => !!have?.words[id]?.length,
    quiet: (id) => (id in quiet ? quiet[id] : undefined),
  };
  const left = () => {
    const keep = new Set(spokenOf(edit, info).map((s) => s.asset));
    return sounds.filter((s) => keep.has(s.asset));
  };
  const unmeasured = left().filter(
    (s) => s.kind === 'video' && !(s.asset in quiet) && !info.words(s.asset),
  );
  for (const id of await trackless(
    admin,
    unmeasured
      .map((s) => rows.find((r) => r.id === s.asset))
      .filter((r) => r && !r.archived),
  ))
    quiet[id] = null;
  return left();
}
// How much of a video is read to find its index (the rest where it is), how
// many are asked at once, and how long for: any not told by then are read,
// as they'd be if nothing were known of them.
const TRACK_HEAD = 64 * 1024;
const TRACKS_AT_ONCE = 12;
const TRACKS_WAIT = 6000;
// The ids of videos `rows` whose stored file says it has no sound track, from
// a few byte ranges of each. One that can't be told isn't among them.
async function trackless(admin, rows) {
  const out = [];
  const one = async (r) => {
    try {
      const s = await storedRanges(admin, r.storage_path, {
        first: TRACK_HEAD,
      });
      const m =
        s?.total && (await sniffRange(s.read, s.total, { first: TRACK_HEAD }));
      if (m?.audio === false) out.push(r.id);
    } catch {
      // Not told: read.
    }
  };
  const stop = Date.now() + TRACKS_WAIT;
  const work = (async () => {
    for (let k = 0; k < rows.length && Date.now() < stop; k += TRACKS_AT_ONCE)
      await Promise.all(rows.slice(k, k + TRACKS_AT_ONCE).map(one));
  })();
  let timer;
  await Promise.race([
    work,
    new Promise((done) => (timer = setTimeout(done, TRACKS_WAIT))),
  ]);
  clearTimeout(timer);
  return [...out];
}
/** A request's `only`: 'new', 'all', or up to 20 file ids. */
export const onlyOf = (v) =>
  Array.isArray(v)
    ? v.length && v.length <= 20 && v.every(uuid)
      ? [...new Set(v)]
      : null
    : v === 'new'
      ? 'new'
      : 'all';
const fingerprintOf = (node, plan, userId) =>
  generationFingerprint(
    {
      caption: node,
      files: plan.files.map((f) => f.id),
      credits: plan.credits,
      ...(plan.service && plan.service !== 'scribe'
        ? { service: plan.service }
        : {}),
    },
    userId,
  );

/** The captions run of video edit `node` on its way, by anyone (its job's
    id), or null. A run notes its edit as it's queued. */
async function runningOn(admin, ws, node) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,status,usage,created_at')
      .eq('workspace_id', ws)
      .in('model', [...CAPTION_MODELS])
      .in('status', ACTIVE)
      .gte('created_at', new Date(Date.now() - HOLDS_FOR).toISOString()),
  );
  return (rows || []).find((r) => r.usage?.node === node)?.id || null;
}
/** The job a start of `user`'s names for video edit `node` as it is
    (`version`, its row's): the same for a start asked twice at once. */
function jobOf(node, version, user) {
  const h = createHash('sha256')
    .update(`captions:${node}:${version}:${user}`)
    .digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Starts captioning video edit `node` (its row's `version`): prices
    the run at `plan`'s cost and sends it to the background (`startCode`).
    One run an edit at a time: asked again while one's on its way (a second
    click, another tab, an agent), it's that run, `again`, at no cost. Its job: { job, again }. */
export async function startCaptions(
  admin,
  {
    user,
    ws,
    canvasId,
    node,
    version,
    name,
    plan,
    source,
    fingerprint,
    startCode,
    hide,
  },
) {
  const running = await runningOn(admin, ws, node);
  if (running) return { job: running, again: true };
  const hold = (job) =>
    admin
      .rpc('reserve_paid_generation', {
        job_id: job,
        w: ws,
        p: null,
        u: user.id,
        medium_name: 'audio',
        model_name: C.CAPTION_SERVICES[C.serviceOr(plan.service)].model,
        prompt_text: `Captions for “${String(name || 'Video edit').slice(0, 80)}”: ${plan.files.length} ${plan.files.length === 1 ? 'sound' : 'sounds'}, ${minutes(plan.seconds)}`,
        cost: plan.credits,
        source,
        fingerprint,
      })
      .then(take);
  // Two starts at once name the same job, so the second holds nothing more
  // and finds the first's run.
  let job =
    version == null ? crypto.randomUUID() : jobOf(node, version, user.id);
  let held;
  try {
    held = await hold(job);
  } catch (e) {
    // The same job asked for another way (other sounds, another service).
    if (version == null || !/conflict/i.test(e.message || '')) throw e;
    const now = await runningOn(admin, ws, node);
    if (now) return { job: now, again: true };
    job = crypto.randomUUID();
    held = await hold(job);
  }
  if (held?.status && held.status !== 'submitting') {
    if (ACTIVE.includes(held.status)) return { job, again: true };
    // That run's over (it failed, say): this is a new one.
    job = crypto.randomUUID();
    await hold(job);
  }
  // On the canvas, for its cost (best effort).
  await admin
    .from('generation_jobs')
    .update({ canvas_id: canvasId })
    .eq('id', job)
    .then(() => {});
  // Queued once, by the start that held it first, noting its edit.
  const queued = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'queued',
        usage: { node },
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'submitting')
      .select('id')
      .maybeSingle(),
  );
  if (!queued) return { job, again: true };
  const svc = C.serviceOr(plan.service);
  const payload = {
    captions: {
      job,
      canvas: canvasId,
      node,
      ws,
      files: plan.files.map((f) => f.id),
      ...(svc !== 'scribe' ? { service: svc } : {}),
      ...(hide ? { hide: true } : {}),
    },
  };
  try {
    await (startCode || ((p) => runBackgroundCaptions(admin, p.captions)))(
      payload,
    );
  } catch (e) {
    console.error('Captions could not start', job, e?.message);
    await updateJob(admin, job, {
      status: 'failed',
      error: 'Captions couldn’t start.',
    }).catch(() => {});
    throw fail('Captions couldn’t start. Try again.', 502);
  }
  return { job, again: false };
}

/** A captions run (in the background): each file's words, kept
    with the edit's others, the node told, its cost settled. */
export async function runBackgroundCaptions(
  admin,
  { job, canvas, node, ws, files, service, hide },
) {
  const svc = C.serviceOr(service);
  // Named as the stuck-run check knows a background run (server/studio.js
  // advance): one that stopped partway fails after 16 minutes.
  const claimed = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: `${providerOf(C.CAPTION_SERVICES[svc].model)}:${job}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'queued')
      .select('id,credits')
      .maybeSingle(),
  );
  if (!claimed) return;
  // What the files read so far cost, whatever becomes of the run.
  let usd = 0;
  try {
    const { edit } = await movieOf(admin, ws, canvas, node);
    const plan = await captionPlan(admin, ws, node, edit, 'all', svc, {
      any: true,
    });
    const todo = plan.files.filter((f) => files.includes(f.id));
    const got = new Map();
    const missed = [];
    // Voiceovers whose script couldn't be aligned, transcribed instead.
    const unmatched = [];
    let read = 0,
      sent = 0,
      stopped = '';
    // Each file is read to its end before it's sent, and one that would
    // bring the run past what it holds isn't.
    const measure = async (f) => {
      f.seconds = await secondsFor(admin, f.path);
      const cents = C.captionUsd([f], svc) * 100;
      // (A moment's difference let go.)
      if (claimed.credits > 0 && (sent + cents) * 0.98 > claimed.credits)
        throw tooLong();
      sent += cents;
    };
    for (let k = 0; k < todo.length; k += AT_ONCE)
      await Promise.all(
        todo.slice(k, k + AT_ONCE).map(async (f) => {
          try {
            await measure(f);
            const w = await wordsOf(admin, f, svc);
            got.set(f.id, w);
            if (w.unmatched)
              unmatched.push([f.name || 'a voiceover', w.unmatched]);
            read += Math.max(1, f.seconds);
            // At the price of what read it.
            usd += C.captionUsd(
              [{ ...f, script: w.src === 'align' }],
              READER[w.src] || svc,
            );
          } catch (e) {
            console.warn('Captions: a file couldn’t be read', f.id, e?.message);
            missed.push(f.name || 'a file');
            if (e?.priced)
              stopped ||= `“${String(f.name || 'A file').slice(0, 80)}” wasn’t read. ${e.message}`;
          }
        }),
      );
    if (!got.size)
      throw new Error(
        stopped ||
          (missed.length
            ? `${C.CAPTION_SERVICES[svc].label} couldn’t read ${missed.join(', ')}.`
            : 'Nothing in this video is heard.'),
      );
    // Files heard with nothing said (music): kept with no words, so they
    // aren't new.
    const quiet = todo
      .filter((f) => got.get(f.id) && !got.get(f.id).words.length)
      .map((f) => f.name || 'a sound');
    const put = await putWords(admin, ws, canvas, node, got, { hide });
    const { file, words } = put;
    await updateJob(admin, job, {
      status: 'completed',
      // (The edit deleted meanwhile: its sounds were read all the same.)
      error: put.gone
        ? 'The video edit was deleted, so its captions had nowhere to go.'
        : notesOf(missed, unmatched, quiet, put.busy),
      usage: {
        usd,
        seconds: Math.round(read),
        files: got.size,
        file,
        words,
        service: svc,
        unmatched: unmatched.length,
      },
    });
    await settleCredits(admin, job, usd * 100);
  } catch (e) {
    await endFailed(admin, job, {
      why: e?.message || 'Captions couldn’t be made.',
      usd,
    });
  }
}

const few = (names) =>
  `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;
/** What a run that worked says besides: voiceovers heard rather than
    matched to their script (and why), files not captioned, files with
    nothing said, and an edit that kept changing (`busy`). */
function notesOf(missed, unmatched, quiet = [], busy = false) {
  const out = [];
  if (unmatched.length) {
    const names = unmatched.map(([n]) => n);
    out.push(
      `Transcribed, not matched to ${names.length === 1 ? 'its' : 'their'} script: ${few(names)} (${unmatched[0][1].replace(/\.$/, '')}).`,
    );
  }
  if (missed.length) out.push(`Not captioned: ${missed.join(', ')}.`);
  if (quiet.length) out.push(`Nothing said in ${few(quiet)}.`);
  if (busy)
    out.push('The video edit kept changing, so they may not be on it yet.');
  return out.length ? out.join(' ').slice(0, 400) : null;
}

// How long a run keeps trying to put its words on an edit that's being
// changed (the editor saves 0.7 s after a change), and the longest pause
// between tries.
const PUT_FOR = 2 * 60 * 1000;
const PAUSE_MAX = 2000;
/** Puts words `got` (a file's id → { words, src }) on video edit `node`,
    with the words it has, on its newest version: only its `cap` changes,
    so whatever else was saved meanwhile stays. A save that lands between
    the read and the write is read again and tried again, the words
    already made (each base file's merged track saved once, so a try is a
    read and a write). `{ file, words }`; `gone` when the edit is, `busy`
    when it never stood still (the file is saved and named on the run:
    the editor that asked puts it on). They show on the video, but with
    `hide` (words made to find filler words): then only if they showed.
    `more`: other fields of its content put on with them. */
export async function putWords(
  admin,
  ws,
  canvas,
  node,
  got,
  { hide = false, more } = {},
) {
  const merged = new Map();
  const until = Date.now() + PUT_FOR;
  let last = { file: null, words: 0 };
  for (let i = 0; ; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', node)
        .eq('canvas_id', canvas)
        .maybeSingle(),
    );
    if (!row || row.deleted || row.content?.type !== 'movie')
      return { ...last, gone: true };
    // Its look and words' file (the clips may be in a file of their own).
    const cap = C.capOf(row.content.timeline);
    const from = cap?.file || '';
    if (!merged.has(from)) {
      const base = (cap?.file &&
        (await readTrack(admin, ws, node, cap.file))) || {
        v: 1,
        words: {},
        src: {},
      };
      const track = C.normTrack({
        v: 1,
        words: {
          ...base.words,
          ...Object.fromEntries([...got].map(([id, w]) => [id, w.words])),
        },
        src: {
          ...base.src,
          ...Object.fromEntries([...got].map(([id, w]) => [id, w.src])),
        },
      });
      merged.set(from, {
        file: await writeTrack(admin, ws, node, track),
        words: C.wordCount(track),
      });
    }
    last = merged.get(from);
    const content = {
      ...row.content,
      ...more,
      timeline: {
        ...row.content.timeline,
        cap: {
          ...(cap || {}),
          on: hide ? !!(cap?.file && cap.on) : true,
          file: last.file,
          n: last.words,
        },
      },
    };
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
    if (done.length) return last;
    if (Date.now() >= until) return { ...last, busy: true };
    // Out of step with the editor's saves.
    await new Promise((r) =>
      setTimeout(r, Math.min(PAUSE_MAX, 100 * 2 ** i) * (0.5 + Math.random())),
    );
  }
}

/* ElevenLabs. */
async function elevenError(response) {
  const data = await response.json().catch(() => ({}));
  const raw =
    data.detail?.message ??
    data.detail?.[0]?.msg ??
    data.detail ??
    data.message;
  return new Error(
    `ElevenLabs rejected the request (${response.status})${typeof raw === 'string' ? `: ${raw.slice(0, 160)}` : '.'}`,
  );
}
const eleven = async (path, form) => {
  const response = await fetch(ELEVEN + path, {
    method: 'POST',
    headers: { 'xi-api-key': keyFor('elevenlabs') },
    body: form,
    signal: AbortSignal.timeout(LONG),
    redirect: 'error',
  });
  if (!response.ok) throw await elevenError(response);
  return response.json();
};
async function fileOf(admin, f) {
  const { data, error } = await admin.storage.from('library').download(f.path);
  if (error || !data) throw new Error('The file couldn’t be read.');
  return data;
}
const named = (f, blob) =>
  new File([blob], (f.name || 'sound').replace(/[\\/]+/g, ' ').slice(0, 80), {
    type: f.mime || blob.type || 'audio/mpeg',
  });
// The service each track source was read by (`src`: 'stt' is Scribe's).
const READER = {
  align: 'align',
  stt: 'scribe',
  grok: 'grok',
  gemini: 'gemini',
};
/** File `f`'s words (`{ words: [[text, start, end]], src }`): its script
    aligned when it has one, else transcribed by `service` (Scribe past
    what Gemini reads). A script that couldn't be aligned is transcribed,
    and why is said (`unmatched`). */
export async function wordsOf(admin, f, service) {
  if (!f.script) return heard(admin, f, service);
  let why;
  try {
    const form = new FormData();
    form.append('file', named(f, await fileOf(admin, f)));
    form.append('text', f.script);
    const out = await eleven('v1/forced-alignment', form);
    const words = (out.words || [])
      .map((w) => [w.text, w.start, w.end])
      .filter((w) => String(w[0]).trim());
    if (words.length) return { words, src: 'align' };
    why = 'no words came back';
  } catch (e) {
    console.warn('Captions: alignment failed, transcribing', f.id, e?.message);
    why = e?.message || 'it failed';
  }
  return { ...(await heard(admin, f, service)), unmatched: why };
}
/** File `f` transcribed by `service`. */
async function heard(admin, f, service) {
  const by = C.readerOf({ ...f, script: '' }, service);
  if (by === 'grok') return { words: await grokWords(admin, f), src: 'grok' };
  if (by === 'gemini')
    return { words: await geminiWords(admin, f), src: 'gemini' };
  const form = new FormData();
  form.append('model_id', SCRIBE);
  form.append('timestamps_granularity', 'word');
  form.append('tag_audio_events', 'false');
  form.append('file', named(f, await fileOf(admin, f)));
  const out = await eleven('v1/speech-to-text', form);
  const words = (out.words || [])
    .filter((w) => (w.type || 'word') === 'word' && Number.isFinite(w.start))
    .map((w) => [String(w.text || '').trim(), w.start, w.end ?? w.start]);
  return { words, src: 'stt' };
}

/* xAI Grok Voice Transcribe: ums kept (filler_words), as Scribe keeps
   them, so a cut by the words lands on what's said. */
async function grokWords(admin, f) {
  const form = new FormData();
  form.append('model', GROK);
  form.append('filler_words', 'true');
  // The file last (xAI reads the fields before it).
  form.append('file', named(f, await fileOf(admin, f)));
  const response = await fetch(XAI_STT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${keyFor('xai')}` },
    body: form,
    signal: AbortSignal.timeout(LONG),
    redirect: 'error',
  });
  if (!response.ok) throw await vendorError(response, 'xAI');
  const out = await response.json();
  return (out.words || [])
    .map((w) => [
      String(w.text || '').trim(),
      Number(w.start),
      Number(w.end ?? w.start),
    ])
    .filter((w) => w[0] && Number.isFinite(w[1]) && Number.isFinite(w[2]));
}

/* Google Gemini 3.5 Transcribe, verbatim with word times (Interactions
   API): the sound inline when it's small, else up its Files API first and
   let go after. */
async function geminiWords(admin, f) {
  const blob = await fileOf(admin, f);
  const mime = f.mime || blob.type || 'audio/mpeg';
  let up = null;
  const media =
    blob.size <= INLINE_MAX
      ? { data: Buffer.from(await blob.arrayBuffer()).toString('base64') }
      : { uri: (up = await geminiUpload(blob, mime, f.name)).uri };
  try {
    const response = await fetch(GOOGLE + 'v1beta/interactions', {
      method: 'POST',
      headers: {
        'x-goog-api-key': keyFor('google'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GEMINI,
        input: [{ type: 'audio', mime_type: mime, ...media }],
        generation_config: {
          transcription_config: {
            mode: { type: 'verbatim', timestamp_granularities: ['word'] },
          },
        },
      }),
      signal: AbortSignal.timeout(LONG),
      redirect: 'error',
    });
    if (!response.ok) throw await vendorError(response, 'Google');
    const out = await response.json();
    const words = [];
    for (const step of out.steps || [])
      for (const c of step.content || [])
        for (const a of c.annotations || [])
          if (a.type === 'word_info')
            words.push([
              String(a.text || '').trim(),
              parseFloat(a.start_offset),
              parseFloat(a.end_offset),
            ]);
    return words.filter(
      (w) => w[0] && Number.isFinite(w[1]) && Number.isFinite(w[2]),
    );
  } finally {
    if (up?.name)
      await fetch(GOOGLE + 'v1beta/' + up.name, {
        method: 'DELETE',
        headers: { 'x-goog-api-key': keyFor('google') },
      }).catch(() => {});
  }
}
/** `blob` up Gemini's Files API (resumable, one go), once it's ready. */
async function geminiUpload(blob, mime, name) {
  const key = { 'x-goog-api-key': keyFor('google') };
  const start = await fetch(GOOGLE + 'upload/v1beta/files', {
    method: 'POST',
    headers: {
      ...key,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(blob.size),
      'X-Goog-Upload-Header-Content-Type': mime,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      file: { display_name: String(name || 'sound').slice(0, 80) },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const url = start.headers.get('x-goog-upload-url');
  if (!start.ok || !url) throw await vendorError(start, 'Google');
  const done = await fetch(url, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: blob,
    signal: AbortSignal.timeout(LONG),
  });
  if (!done.ok) throw await vendorError(done, 'Google');
  let file = (await done.json()).file;
  for (let i = 0; i < 60 && file?.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    file = await (
      await fetch(GOOGLE + 'v1beta/' + file.name, { headers: key })
    ).json();
  }
  if (!file?.uri || file.state === 'FAILED')
    throw new Error('Google couldn’t take the file.');
  return file;
}
async function vendorError(response, who) {
  const data = await response.json().catch(() => ({}));
  const raw = data.error?.message ?? data.error ?? data.message ?? data.detail;
  return new Error(
    `${who} rejected the request (${response.status})${typeof raw === 'string' ? `: ${raw.slice(0, 160)}` : '.'}`,
  );
}

/* The studio's requests (`action: 'captions'`). */
/** Answers the studio's captions request `body` (`op`: quote, start,
    status, load or save) for `user`. */
export async function captionsRequest(
  admin,
  scoped,
  user,
  body,
  { startCode },
) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid captions request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  const node = body.nodeId;
  if (body.op === 'load') {
    if (!uuid(node) || !C.TRACK_ID.test(body.file || ''))
      throw fail('Invalid captions request.');
    await movieOf(admin, ws, body.canvasId, node);
    const track = await readTrack(admin, ws, node, body.file);
    if (!track) throw fail('These captions couldn’t be found.', 404);
    return { track };
  }
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'save') {
    const { row } = await movieOf(admin, ws, body.canvasId, node);
    const track = C.normTrack(body.track);
    if (!track) throw fail('These captions can’t be saved.');
    return { file: await writeTrack(admin, ws, row.id, track) };
  }
  if (body.op === 'status') {
    if (!uuid(body.job)) throw fail('Invalid captions request.');
    const job = take(
      await admin
        .from('generation_jobs')
        .select('id,status,error,usage,credits,model,workspace_id')
        .eq('id', body.job)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!job || !CAPTION_MODELS.has(job.model))
      throw fail('That captions run isn’t here.', 404);
    return {
      status: job.status,
      error: job.error,
      file: job.usage?.file || null,
      words: job.usage?.words || 0,
      credits: job.credits,
    };
  }
  if (body.op !== 'quote' && body.op !== 'start')
    throw fail('Invalid captions request.');
  const on = providers();
  const services = Object.fromEntries(
    Object.keys(C.CAPTION_SERVICES).map((k) => [
      k,
      !!on.elevenlabs && !!on[PROVIDER[k]],
    ]),
  );
  const service = C.serviceOr(body.service);
  if (!services.scribe) throw missingKey('elevenlabs', 'Captions');
  if (!services[service])
    throw missingKey(PROVIDER[service], C.CAPTION_SERVICES[service].label);
  const { row, edit } = await movieOf(admin, ws, body.canvasId, node);
  const only = onlyOf(body.only);
  if (!only) throw fail('Invalid captions request.');
  const plan = await captionPlan(admin, ws, node, edit, only, service);
  if (!plan.files.length)
    throw fail(
      only === 'new'
        ? C.NOTHING_NEW
        : Array.isArray(only)
          ? 'Those clips have nothing to read.'
          : 'Nothing in this video is heard: add a voiceover, a sound or a video with sound first.',
    );
  const fingerprint = fingerprintOf(node, plan, user.id);
  const summary = {
    credits: plan.credits,
    seconds: Math.round(plan.seconds),
    sounds: plan.files.length,
    scripts: plan.scripts,
    service,
    services,
  };
  // `now` with it: the studio fetches the price again before it runs out,
  // on this clock (CaptionServices.jsx useCapQuote).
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
  const { job, again } = await startCaptions(admin, {
    user,
    access,
    ws,
    canvasId: body.canvasId,
    node,
    version: row.version,
    name: row.content.name,
    plan,
    source: 'personal',
    fingerprint,
    startCode,
    hide: body.hide === true,
  });
  return { job, ...(again ? { again: true } : {}), ...summary };
}
export { fingerprintOf as captionFingerprint };
