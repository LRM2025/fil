/* 'videoTranslate' (src/backend/videoTranslate.js): what a read video
   says, put into another language as the captions of a video edit of it.
   quote prices it by the words; start, its price agreed, starts a
   background run into the video edit the studio placed beside
   the video; status says how that run's going. The run has Claude Opus
   translate the reading's lines a call's worth at a time, spreads each
   line's words over its time, and puts them on the edit as its captions
   (server/captions.js putWords: only its captions change), shown; then it
   settles at what Claude cost. With its voice, ElevenLabs dubs the video
   meanwhile (its speaker's own voice, its sounds kept): the dub is kept in
   the library and the edit plays it in the video's place, the captions
   with it; a dub that doesn't come leaves the captions on, and costs
   nothing unless ElevenLabs had taken it on. Keys stay here. */

import { money } from '../src/data/money.js';
import { keyFor, hasKey, missingKey } from './keys.js';
import { randomUUID } from 'node:crypto';
import { take, uuid, updateJob, settleCredits, insertAsset } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { endFailed } from './failedRuns.js';
import { realMs } from './realLength.js';
import { covered, secondsFor, tooLong } from './runLength.js';
import { readVideo, askOpus } from './videoClips.js';
import { putWords } from './captions.js';
import { spoken } from '../src/backend/videoClips.js';
import * as T from '../src/backend/videoTranslate.js';

const fail = (message, status = 400, extra) =>
  Object.assign(new Error(message), { status, ...(extra ? { extra } : {}) });
// Calls at once; a run stops any call still going past HARD_MS (a background
// run has 15 minutes).
const AT_ONCE = 4,
  HARD_MS = 13 * 60 * 1000;
const ELEVEN = 'https://api.elevenlabs.io/';
// How often a dub's asked after while it's made.
const DUB_EVERY = 8000;

/** Where library video `id` is stored. */
const placeOf = async (admin, id) =>
  take(
    await admin
      .from('assets')
      .select('storage_path')
      .eq('id', id)
      .maybeSingle(),
  )?.storage_path || '';
/** How long library video `id` really runs, in seconds. */
async function realSecs(admin, id) {
  const path = await placeOf(admin, id);
  const ms = await realMs(admin, { storage_path: path }, { sound: true });
  if (!ms)
    throw fail(
      'This video’s length can’t be checked, so a voice for it can’t be priced. Its captions can still be translated.',
    );
  return ms / 1000;
}

/** The studio's 'videoTranslate' action for editors of the canvas: quote
    (what translating video node `node` into `lang`, with its `voice` or
    not, costs: { credits, words, secs, voiceMost, quote }), start (into
    video edit `item`, its price agreed: { job }) and status (run `job`'s
    { status, error, words }). */
export async function videoTranslateRequest(
  admin,
  scoped,
  user,
  body,
  { startCode } = {},
) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid translate request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (body.op === 'status') {
    if (!uuid(body.job)) throw fail('Invalid translate request.');
    const job = take(
      await admin
        .from('generation_jobs')
        .select('id,status,error,usage,model')
        .eq('id', body.job)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!job || job.model !== T.TRANSLATE_MODEL)
      throw fail('That translation isn’t here.', 404);
    return {
      status: job.status,
      error: job.error || null,
      words: job.usage?.words || 0,
    };
  }
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op !== 'quote' && body.op !== 'start')
    throw fail('Invalid translate request.');
  if (!hasKey('anthropic')) throw missingKey('anthropic', 'Translating');
  const lang = T.languageOf(body.lang) ? body.lang : null;
  if (!lang) throw fail('Pick a language to translate it into.');
  const voice = body.voice === true;
  if (voice && !hasKey('elevenlabs'))
    throw missingKey('elevenlabs', 'A translated voice');
  const { row, asset, reading } = await readVideo(
    admin,
    ws,
    body.canvasId,
    body.node,
    'Translate',
  );
  // A voice is priced by the second: by what the video really runs.
  const secs = Math.max(
    Math.round((reading.secs || 0) * 1000) / 1000,
    voice ? await realSecs(admin, asset.id) : 0,
  );
  if (voice && secs > T.VOICE_MOST)
    throw fail(
      `A voice is made for videos up to ${T.VOICE_MOST / 60} minutes; captions work on any length.`,
    );
  const words = spoken(reading.words).length;
  const credits = T.translateCredits(words, { secs, voice });
  const fingerprint = generationFingerprint(
    { translate: asset.id, node: row.id, lang, voice, credits },
    user.id,
  );
  if (body.op === 'quote')
    return {
      credits,
      words,
      secs,
      voiceMost: T.VOICE_MOST,
      from: reading.lang || '',
      ...makeQuote(fingerprint, credits),
    };
  if (!uuid(body.item)) throw fail('Invalid translate request.');
  const item = take(
    await admin
      .from('canvas_items')
      .select('id,content,deleted')
      .eq('id', body.item)
      .eq('canvas_id', body.canvasId)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!item || item.deleted || item.content?.type !== 'movie')
    throw fail('That video edit isn’t on this canvas.', 404);
  if (!checkQuote(body.quote, fingerprint, credits))
    throw fail(
      `The price changed to ${money(credits)}. Check it and try again.`,
      409,
      { credits },
    );
  const job = randomUUID();
  take(
    await admin.rpc('reserve_paid_generation', {
      job_id: job,
      w: ws,
      p: null,
      u: user.id,
      medium_name: 'video',
      model_name: T.TRANSLATE_MODEL,
      prompt_text: `“${String(asset.name || 'Video').slice(0, 80)}” in ${T.languageOf(lang)}${voice ? ', with its voice' : ''}`,
      cost: credits,
      source: 'personal',
      fingerprint,
    }),
  );
  await admin
    .from('generation_jobs')
    .update({
      canvas_id: body.canvasId,
      status: 'queued',
      usage: { node: item.id, asset: asset.id, lang, voice },
      updated_at: new Date().toISOString(),
    })
    .eq('id', job)
    .eq('status', 'submitting');
  try {
    await startCode({
      videoTranslate: {
        job,
        ws,
        canvas: body.canvasId,
        node: row.id,
        item: item.id,
        lang,
        ...(voice ? { voice: true } : {}),
      },
    });
  } catch {
    await updateJob(admin, job, {
      status: 'failed',
      error: 'Translate couldn’t start.',
    }).catch(() => {});
    throw fail('Translate couldn’t start. Try again.', 502);
  }
  return { job };
}

/* ---------- the voice (ElevenLabs dubbing) ---------- */

async function elevenError(r) {
  const data = await r.json().catch(() => ({}));
  const raw =
    data.detail?.message ??
    data.detail?.[0]?.msg ??
    data.detail ??
    data.message;
  // A key made without Dubbing's permission (its fix is in ElevenLabs).
  if (
    (r.status === 401 || r.status === 403) &&
    /missing.{0,12}permission|missing_permissions/i.test(
      `${data.detail?.status || ''} ${typeof raw === 'string' ? raw : ''}`,
    )
  )
    return new Error(
      `ElevenLabs couldn’t dub it (${r.status}): your key isn’t allowed to dub yet. Turn on Dubbing for it in ElevenLabs.`,
    );
  return new Error(
    `ElevenLabs couldn’t dub it (${r.status})${typeof raw === 'string' ? `: ${raw.slice(0, 160)}` : '.'}`,
  );
}
/** Video `asset` (its file at storage path `path`) dubbed into `lang` by
    ElevenLabs, in its speaker's own voice, its sounds kept: the dub's file
    ({ data, mime, secs }). `get` stands in for fetch, `wait` for a pause,
    in tests; `signal` stops it. An error after ElevenLabs took it on says so
    (`taken`: it's paid for), but for its own that it failed. */
export async function dubOf(
  admin,
  { path, name, lang },
  {
    get = fetch,
    wait = (ms) => new Promise((r) => setTimeout(r, ms)),
    signal,
  } = {},
) {
  const headers = { 'xi-api-key': keyFor('elevenlabs') };
  const video = take(await admin.storage.from('library').download(path));
  const tl = T.dubLang(lang);
  const form = new FormData();
  form.set(
    'file',
    new File([video], 'video.mp4', { type: video.type || 'video/mp4' }),
  );
  form.set('target_lang', tl);
  form.set('num_speakers', '0');
  form.set('watermark', 'false');
  form.set('highest_resolution', 'true');
  form.set(
    'name',
    `${String(name || 'Video').slice(0, 80)} · ${T.languageOf(lang)}`,
  );
  const made = await get(ELEVEN + 'v1/dubbing', {
    method: 'POST',
    headers,
    body: form,
    signal,
    redirect: 'error',
  });
  if (!made.ok) throw await elevenError(made);
  const { dubbing_id: id } = await made.json();
  if (!id) throw new Error('ElevenLabs didn’t start the dub.');
  let failed = false;
  try {
    for (;;) {
      if (signal?.aborted) throw new Error('It ran out of time.');
      const r = await get(ELEVEN + `v1/dubbing/${encodeURIComponent(id)}`, {
        headers,
        signal,
        redirect: 'error',
      });
      if (!r.ok) throw await elevenError(r);
      const d = await r.json();
      if (d.status === 'dubbed') {
        const f = await get(
          ELEVEN +
            `v1/dubbing/${encodeURIComponent(id)}/audio/${encodeURIComponent(tl)}`,
          { headers, signal, redirect: 'error' },
        );
        if (!f.ok) throw await elevenError(f);
        const mime = (f.headers.get('content-type') || 'video/mp4').split(
          ';',
        )[0];
        const data = Buffer.from(await f.arrayBuffer());
        if (!data.byteLength) throw new Error('ElevenLabs sent an empty dub.');
        return { data, mime, secs: Number(d.media_metadata?.duration) || null };
      }
      failed = d.status === 'failed' || !!d.error;
      if (failed)
        throw new Error(
          `ElevenLabs couldn’t dub it${d.error ? `: ${String(d.error).slice(0, 160)}` : '.'}`,
        );
      await wait(DUB_EVERY);
    }
  } catch (e) {
    throw Object.assign(e, { taken: !failed });
  }
}
/** Video edit `node` playing video `asset` `from` as `to` instead (the dub,
    `len` seconds long): only its clips of it change, on its newest
    version; false when it's gone or it never stood still. */
async function playAs(admin, canvas, node, from, to, len) {
  for (let i = 0; i < 20; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', node)
        .eq('canvas_id', canvas)
        .maybeSingle(),
    );
    if (
      !row ||
      row.deleted ||
      row.content?.type !== 'movie' ||
      !Array.isArray(row.content.timeline?.clips)
    )
      return false;
    const clips = row.content.timeline.clips.map((c) =>
      c.asset === from
        ? {
            ...c,
            asset: to.id,
            name: to.name.slice(0, 60),
            ...(len > 0 ? { len: Math.round(len * 1000) / 1000 } : {}),
            node: undefined,
          }
        : c,
    );
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content: {
            ...row.content,
            timeline: {
              ...row.content.timeline,
              clips: JSON.parse(JSON.stringify(clips)),
            },
          },
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', node)
        .eq('version', row.version)
        .eq('deleted', false)
        .select('id'),
    );
    if (done.length) return true;
    await new Promise((r) => setTimeout(r, 200 * (i + 1)));
  }
  return false;
}

/** A translation (in the background): the reading's lines put into
    `lang` by Claude, a call's worth at a time, as video edit `item`'s
    captions, shown; settled at what it cost.
    `ask` stands in for Claude in tests. */
export async function runVideoTranslate(
  admin,
  { job, ws, canvas, node, item, lang, voice = false },
  { ask = askOpus, hardMs = HARD_MS, dub = dubOf } = {},
) {
  const claimed = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: `anthropic:${job}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'queued')
      .select('id,created_by,credits')
      .maybeSingle(),
  );
  if (!claimed) return;
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), hardMs);
  // What Claude came to, and the dub: counted as soon as ElevenLabs is paid
  // for it, `made` once it's in the library.
  let usd = 0,
    dubUsd = 0,
    dubbing = null,
    made = null;
  try {
    const { asset, reading } = await readVideo(
      admin,
      ws,
      canvas,
      node,
      'Translate',
    );
    const lines = T.linesOf(spoken(reading.words));
    if (!lines.length) throw new Error('Nothing is said in this video.');
    // Its voice, made meanwhile: what it came to, or why it didn't.
    const file = voice
      ? take(
          await admin
            .from('assets')
            .select('storage_path,created_by')
            .eq('id', asset.id)
            .maybeSingle(),
        )
      : null;
    // It's billed by the second, so the video is read to its end first.
    const voiced = async (path) => {
      const secs = await secondsFor(admin, path);
      const words = spoken(reading.words).length;
      const cents = (s) => T.translateCredits(words, { secs: s, voice });
      if (!covered(claimed.credits, cents, secs)) throw tooLong();
      try {
        const got = await dub(
          admin,
          { path, name: asset.name, lang },
          { signal: stop.signal },
        );
        dubUsd = T.voiceUsd(got.secs || secs);
        return { got };
      } catch (e) {
        if (e?.taken) dubUsd = T.voiceUsd(secs);
        throw e;
      }
    };
    dubbing = voice
      ? voiced(file?.storage_path || '').catch((e) => ({
          err: String(e?.message || 'ElevenLabs couldn’t dub it.'),
        }))
      : null;
    const said = [];
    const title = reading.summary?.title || asset.name;
    // One call's lines, asked once more when some come back missing.
    const translate = async ([first, part]) => {
      for (let tries = 0; tries < 2; tries++) {
        const todo = part
          .map((l, i) => [first + i, l])
          .filter(([k]) => said[k] == null);
        if (!todo.length) return;
        const { out, usd: cost } = await ask({
          system: T.TRANSLATE_SYSTEM,
          text: T.translateText({
            lang,
            title,
            lines: todo.map(([k, l]) => [k + 1, l.text]),
          }),
          schema: T.TRANSLATE_SCHEMA,
          effort: 'low',
          max: 16000,
          signal: stop.signal,
          declined: 'Claude declined to translate this video.',
        }).catch((e) => {
          // Cut off or declined, it was paid for all the same.
          usd += e?.usd || 0;
          throw e;
        });
        usd += cost || 0;
        for (const l of out?.lines || []) {
          const k = Number(l.n) - 1;
          if (
            k >= first &&
            k < first + part.length &&
            String(l.text || '').trim()
          )
            said[k] = String(l.text).trim();
        }
      }
    };
    const chunks = T.chunksOf(lines);
    for (let k = 0; k < chunks.length; k += AT_ONCE) {
      // (Each waited for even when one fails, so what they cost is known.)
      const ended = await Promise.allSettled(
        chunks.slice(k, k + AT_ONCE).map(translate),
      );
      const bad = ended.find((x) => x.status === 'rejected');
      if (bad) throw bad.reason;
    }
    const missed = lines.filter((_, k) => said[k] == null).length;
    // Mostly not translated: not worth keeping.
    if (missed * 4 > lines.length)
      throw new Error('Claude couldn’t translate most of it.');
    const words = T.timedWords(lines, said, lang);
    // The dub kept beside the video in the library, and played in its place.
    let played = asset.id,
      voiceErr = null;
    if (dubbing) {
      const { got, err } = await dubbing;
      voiceErr = err || null;
      if (got) {
        const user = claimed.created_by || file?.created_by;
        const ext = /audio/.test(got.mime) ? 'mp3' : 'mp4';
        const name = `${String(asset.name || 'Video')
          .replace(/\.[a-z0-9]{2,4}$/i, '')
          .slice(0, 120)} (${T.languageOf(lang)}).${ext}`;
        const path = `${ws}/${randomUUID()}/${name.replace(/[^\w.() -]+/g, '_')}`;
        const up = await admin.storage
          .from('library')
          .upload(path, got.data, { contentType: got.mime });
        if (up.error) voiceErr = 'The dub couldn’t be kept.';
        else {
          const secs = got.secs || reading.secs;
          made = take(
            await insertAsset(
              admin,
              {
                workspace_id: ws,
                project_id: null,
                name,
                kind: /audio/.test(got.mime) ? 'audio' : 'video',
                storage_path: path,
                mime_type: got.mime,
                size_bytes: got.data.byteLength,
                created_by: user,
                ...(secs ? { duration_ms: Math.round(secs * 1000) } : {}),
              },
              { select: 'id,name' },
            ),
          );
          if (
            /audio/.test(got.mime) ||
            !(await playAs(admin, canvas, item, asset.id, made, secs))
          )
            voiceErr =
              'The dub is in your library, but the video edit couldn’t take it.';
          else played = made.id;
        }
      }
    }
    // What's left to say kept on the edit too, for its editor to show
    // until it's read (video/TranslateNote.jsx).
    const translated = {
      lang,
      ...(missed ? { missed } : {}),
      ...(voiceErr ? { voice: voiceErr.replace(/\.$/, '').slice(0, 240) } : {}),
    };
    const put = await putWords(
      admin,
      ws,
      canvas,
      item,
      new Map([[played, { words }]]),
      { more: { translated } },
    );
    // (The edit deleted meanwhile: the work was done all the same, and a dub
    // is there to keep.)
    const notes = put.gone
      ? made
        ? 'The video edit was deleted: the dub is in your library.'
        : 'The video edit was deleted, so its captions had nowhere to go.'
      : [
          missed
            ? `${missed} ${missed === 1 ? 'line' : 'lines'} kept as said.`
            : '',
          voiceErr
            ? `${voiceErr.replace(/\.$/, '')}: the captions are on it.`
            : '',
        ]
          .filter(Boolean)
          .join(' ');
    const cost = usd + dubUsd;
    await updateJob(admin, job, {
      status: 'completed',
      error: notes || null,
      usage: {
        usd: cost,
        words: words.length,
        lines: lines.length,
        lang,
        file: put.file,
        ...(voice ? { voice: !voiceErr, played } : {}),
      },
    });
    await settleCredits(admin, job, cost * 100);
  } catch (e) {
    const why = stop.signal.aborted
      ? 'It ran out of time: this video is too long to translate in one go.'
      : e?.message || 'It couldn’t be translated.';
    // Its dub is stopped, and counted when ElevenLabs was paid for it.
    stop.abort();
    await dubbing;
    const cost = usd + dubUsd;
    // A dub already in the library is there to keep.
    if (made) {
      await updateJob(admin, job, {
        status: 'completed',
        error:
          'The captions couldn’t go on the video edit: the dub is in your library.',
        usage: { usd: cost, lang, voice: true, played: made.id },
      }).catch(() => {});
      await settleCredits(admin, job, cost * 100);
      return;
    }
    await endFailed(admin, job, { why, usd: cost });
  } finally {
    clearTimeout(late);
  }
}
