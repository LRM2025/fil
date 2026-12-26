/* Finer edges for a person cut out of a video, by VEED on fal.ai
   (src/backend/video/matteCloud.js): the stretch of a file a clip plays,
   made small in the editor and uploaded beside the file, goes to VEED's
   video background removal (fast, its edges refined, made for a person),
   and the WebM that comes back, the person on a see-through background,
   is kept beside the file as that stretch's mask (`<ws>/mattes/<file>/
   <job>.webm`), which the editor reads by a link from here. Priced by its
   frames, held when it starts and settled when it's done, as eye contact
   is (server/eyeContact.js); a stretch made before is free. What VEED
   makes is deleted from fal once it's here, when the key may (fal's FULL
   permissions: assets:write and models:requests:write); else it's kept
   there as fal's retention says (an hour is asked for, which VEED's
   outputs don't keep to). The key stays here. */

import { money } from '../src/data/money.js';
import { hasKey, keyFor, missingKey } from './keys.js';
import { take, uuid, updateJob, settleCredits } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { endFailed } from './failedRuns.js';
import { withClipsOf } from './videoEdits.js';
import { storedFrames } from './realLength.js';
import { clipOf, unpackEdit } from '../src/backend/video/edit.js';
import {
  MATTE_ENDPOINT,
  MATTE_MAX_S,
  MATTE_MODEL,
  covers,
  matteCredits,
  matteFrames,
  mattePath,
  matteRange,
  matteSource,
  matteUsd,
} from '../src/backend/video/matteCloud.js';

const QUEUE = 'https://queue.fal.run/';
// A finished request's outputs, deleted from fal's CDN.
const PAYLOADS = (id) => `https://api.fal.ai/v1/models/requests/${id}/payloads`;
// A run on its way, and how long one can hold its stretch (one older has
// stopped: a background run's own limit).
const ACTIVE = ['submitting', 'queued', 'in_progress'];
const HOLDS_FOR = 16 * 60 * 1000;
// How often VEED is asked how it's getting on, and for how long: the
// background run has 15 minutes, less the files down and up.
export const MATTE_TIMING = { first: 4000, every: 3000, until: 12 * 60 * 1000 };
// The stretch sent, at most (the library bucket's own limit).
const SOURCE_MAX = 100 * 1024 * 1024;
// How long a link to a mask lasts.
const LINK_S = 6 * 3600;
// What's sent to fal and made there is let go of after this.
const KEEP_ON_FAL = { expiration_duration_seconds: 3600 };

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const keyOf = () => (hasKey('fal') ? keyFor('fal') : '');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const minutes = (s) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/* fal. */
async function falError(response) {
  const data = await response.json().catch(() => ({}));
  const raw = data.detail ?? data.error?.message ?? data.error ?? data.message;
  const said = Array.isArray(raw)
    ? raw
        .map((d) => d?.msg || '')
        .filter(Boolean)
        .join('; ')
    : raw;
  return new Error(
    `VEED couldn’t cut it out (${response.status})${typeof said === 'string' && said ? `: ${said.slice(0, 160)}` : '.'}`,
  );
}
/** Video `link` (an MP4 VEED can fetch) with its background taken away,
    by VEED on fal: the WebM's bytes, its see-through parts the background.
    `until` how long it may take; `now`, `wait` and `fetch` stand in for
    the clock and the network in tests. An error once VEED has made it, or
    is still at it, says so (`taken`: it's paid for). */
export async function veedCutout(
  link,
  {
    key = keyOf(),
    until = MATTE_TIMING.until,
    now = Date.now,
    wait = sleep,
    fetch: get = fetch,
  } = {},
) {
  const auth = { Authorization: `Key ${key}` };
  const sent = await get(QUEUE + MATTE_ENDPOINT, {
    method: 'POST',
    headers: {
      ...auth,
      'Content-Type': 'application/json',
      'x-fal-object-lifecycle-preference': JSON.stringify(KEEP_ON_FAL),
    },
    body: JSON.stringify({
      video_url: link,
      output_codec: 'vp9',
      refine_foreground_edges: true,
      subject_is_person: true,
    }),
  });
  if (!sent.ok) throw await falError(sent);
  const {
    request_id: requestId,
    status_url: statusUrl,
    response_url: resultUrl,
  } = await sent.json();
  if (!statusUrl || !resultUrl) throw new Error('VEED didn’t take the video.');
  const end = now() + until;
  await wait(MATTE_TIMING.first);
  for (;;) {
    const s = await get(statusUrl, { headers: auth });
    if (!s.ok && s.status !== 202) throw await falError(s);
    const st = await s.json().catch(() => ({}));
    if (st.status === 'COMPLETED') break;
    if (now() > end)
      throw Object.assign(new Error('VEED took too long, so it was stopped.'), {
        taken: true,
      });
    await wait(MATTE_TIMING.every);
  }
  // (A request VEED couldn't do ends the same way, its result an error.)
  const r = await get(resultUrl, { headers: auth });
  if (!r.ok) throw await falError(r);
  const out = await r.json();
  const file = [out.video].flat().find((f) => f?.url);
  if (!file) throw new Error('VEED sent nothing back.');
  let body;
  try {
    const got = await get(file.url);
    if (!got.ok) throw new Error(String(got.status));
    body = Buffer.from(await got.arrayBuffer());
  } catch {
    throw Object.assign(new Error('What VEED made couldn’t be read.'), {
      taken: true,
    });
  }
  // Here now: gone from fal (best effort: a key without the permission is
  // refused, and fal's retention lets it go later).
  if (requestId)
    await get(PAYLOADS(requestId), { method: 'DELETE', headers: auth }).then(
      (r) =>
        r.ok ||
        console.warn(
          'Finer edges: fal kept VEED’s output',
          requestId,
          r.status,
        ),
      () => {},
    );
  return body;
}

/* Plans. */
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
/** What finer edges on clip `clipId` of video edit `nodeId` take: the
    clip, its file, the stretch it plays and the price. */
export async function mattePlan(admin, ws, canvasId, nodeId, clipId) {
  const { edit } = await movieOf(admin, ws, canvasId, nodeId);
  const c = typeof clipId === 'string' ? clipOf(edit, clipId) : null;
  if (!c) throw fail('That clip isn’t in the video edit any more.', 404);
  if (
    c.kind !== 'video' ||
    !uuid(c.asset) ||
    c.html ||
    c.rec === 'screen' ||
    c.scr
  )
    throw fail('Finer edges are for a video of a person from your library.');
  const a = take(
    await admin
      .from('assets')
      .select('id,name,kind,archived,workspace_id')
      .eq('id', c.asset)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!a || a.archived || a.kind !== 'video')
    throw fail('This video isn’t in the library any more.', 404);
  const [from, to] = matteRange(c);
  const seconds = to - from;
  if (!(seconds > 0)) throw fail('This clip has no length to cut out.');
  if (seconds > MATTE_MAX_S)
    throw fail(
      `Finer edges take ${MATTE_MAX_S / 60} minutes of a clip at most. Split it, and give each part its own.`,
    );
  return {
    clip: c,
    file: a,
    from,
    to,
    seconds,
    credits: matteCredits(seconds),
  };
}
const fingerprintOf = (plan, userId) =>
  generationFingerprint(
    {
      matte: plan.file.id,
      from: plan.from,
      to: plan.to,
      credits: plan.credits,
    },
    userId,
  );

/** A stretch of file `asset` made before that covers clip `c`'s, its
    mask still kept: { job, file, asset, from, to }, or null. */
export async function madeBefore(admin, ws, asset, c) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,usage,created_at')
      .eq('workspace_id', ws)
      .eq('model', MATTE_MODEL)
      .eq('status', 'completed'),
  );
  const done = (rows || [])
    .map((r) => ({ job: r.id, at: r.created_at, ...r.usage }))
    .filter((m) => m.asset === asset && m.file && covers(m, c))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  for (const m of done) {
    const { data } = await admin.storage
      .from('library')
      .list(`${ws}/mattes/${asset}`, { search: `${m.file}.webm`, limit: 1 });
    if (data?.some((f) => f.name === `${m.file}.webm`))
      return { job: m.job, file: m.file, asset, from: m.from, to: m.to };
  }
  return null;
}
/** A run on its way for file `asset`'s stretch `from`–`to`: its id, or
    null. */
async function runningOn(admin, ws, asset, from, to) {
  const since = new Date(Date.now() - HOLDS_FOR).toISOString();
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,usage')
      .eq('workspace_id', ws)
      .eq('model', MATTE_MODEL)
      .in('status', ACTIVE)
      .gte('created_at', since),
  );
  return (
    (rows || []).find(
      (r) =>
        r.usage?.asset === asset && r.usage.from === from && r.usage.to === to,
    )?.id || null
  );
}
/** The stretch uploaded as `upload` beside file `asset`: its size, or 0
    when it isn't there. */
async function sourceSize(admin, ws, asset, upload) {
  const { data } = await admin.storage
    .from('library')
    .list(`${ws}/mattes/${asset}`, { search: `${upload}.src.mp4`, limit: 1 });
  const f = data?.find((x) => x.name === `${upload}.src.mp4`);
  return f ? Number(f.metadata?.size) || 1 : 0;
}
const dropSource = (admin, ws, asset, upload) =>
  admin.storage
    .from('library')
    .remove([matteSource(ws, asset, upload)])
    .then(
      () => {},
      () => {},
    );

/** Starts finer edges for `plan`'s stretch, made small as `upload` with
    `frames` frames: priced, then sent to the background. One a
    stretch at a time; asked again while one's on its way, it's that one. */
export async function startMatte(
  admin,
  { user, ws, canvasId, plan, upload, frames, source, fingerprint, startCode },
) {
  const { from, to } = plan;
  const asset = plan.file.id;
  const running = await runningOn(admin, ws, asset, from, to);
  if (running) {
    await dropSource(admin, ws, asset, upload);
    return { job: running, again: true };
  }
  const name = String(plan.file.name || 'Video')
    .replace(/\.\w{2,5}$/, '')
    .slice(0, 80);
  const job = crypto.randomUUID();
  take(
    await admin.rpc('reserve_paid_generation', {
      job_id: job,
      w: ws,
      p: null,
      u: user.id,
      medium_name: 'video',
      model_name: MATTE_MODEL,
      prompt_text: `Finer edges on “${name}” · ${minutes(from)}–${minutes(to)}`,
      cost: plan.credits,
      source,
      fingerprint,
    }),
  );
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
        usage: { asset, from, to },
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'submitting')
      .select('id')
      .maybeSingle(),
  );
  if (!queued) return { job, again: true };
  const payload = {
    matte: { job, canvas: canvasId, ws, asset, from, to, upload, frames },
  };
  try {
    await (startCode || ((p) => runMatte(admin, p.matte)))(payload);
  } catch (e) {
    console.error('Finer edges could not start', job, e?.message);
    await updateJob(admin, job, {
      status: 'failed',
      error: 'Finer edges couldn’t start.',
    }).catch(() => {});
    await dropSource(admin, ws, asset, upload);
    throw fail('Finer edges couldn’t start. Try again.', 502);
  }
  return { job, again: false };
}

/** A run (in the background): the stretch sent to VEED, its mask
    kept beside the file, the stretch let go of, its cost settled at its
    frames. `cutout` stands in for VEED in tests. */
export async function runMatte(
  admin,
  { job, ws, asset, from, to, upload, frames },
  { cutout = veedCutout } = {},
) {
  // Named as the stuck-run check knows a background run (server/studio.js
  // advance): one that stopped partway fails after 16 minutes.
  const claimed = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: `fal:${job}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'queued')
      .select('id')
      .maybeSingle(),
  );
  if (!claimed) return;
  // What VEED was paid, once it's made it: by the frames sent, never more
  // than it was priced at.
  const cost = matteUsd(Math.min(frames, matteFrames(to - from)));
  let usd = 0;
  try {
    const link = take(
      await admin.storage
        .from('library')
        .createSignedUrl(matteSource(ws, asset, upload), 3600),
    )?.signedUrl;
    if (!link) throw new Error('The stretch to cut out couldn’t be read.');
    const body = await cutout(link);
    usd = cost;
    take(
      await admin.storage
        .from('library')
        .upload(mattePath(ws, asset, job), body, {
          contentType: 'video/webm',
          upsert: true,
        }),
    );
    await updateJob(admin, job, {
      status: 'completed',
      error: null,
      usage: {
        usd,
        seconds: Math.round((to - from) * 10) / 10,
        frames,
        asset,
        from,
        to,
        file: job,
      },
    });
    await settleCredits(admin, job, usd * 100);
  } catch (e) {
    await endFailed(admin, job, {
      why: e?.message || 'Finer edges couldn’t be made.',
      usd: usd || (e?.taken ? cost : 0),
    });
  } finally {
    await dropSource(admin, ws, asset, upload);
  }
}

/* The studio's requests (`action: 'matte'`). */
/** Answers the studio's finer edges request `body` for `user`: `op`
    quote or start (clip `clip` of video edit `nodeId`; start with the
    stretch uploaded as `upload`), status (run `job`) or
    link (mask `file` of library video `asset`, which video edit `nodeId`
    plays, for anyone on the canvas). */
export async function matteRequest(admin, scoped, user, body, { startCode }) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid finer edges request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (body.op === 'link') {
    if (!uuid(body.asset) || !uuid(body.file))
      throw fail('Invalid finer edges request.');
    // Only for a video that edit `nodeId` on this canvas plays.
    const { edit } = await movieOf(admin, ws, body.canvasId, body.nodeId);
    if (!edit.clips.some((c) => c.asset === body.asset))
      throw fail('These finer edges couldn’t be found.', 404);
    const got = await admin.storage
      .from('library')
      .createSignedUrl(mattePath(ws, body.asset, body.file), LINK_S);
    if (got.error || !got.data?.signedUrl)
      throw fail('These finer edges couldn’t be found.', 404);
    return { url: got.data.signedUrl, expires: Date.now() + LINK_S * 1000 };
  }
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'status') {
    if (!uuid(body.job)) throw fail('Invalid finer edges request.');
    const job = take(
      await admin
        .from('generation_jobs')
        .select('id,status,error,usage,credits,model,workspace_id')
        .eq('id', body.job)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!job || job.model !== MATTE_MODEL)
      throw fail('That finer edges run isn’t here.', 404);
    const u = job.usage || {};
    return {
      status: job.status,
      error: job.error,
      file: u.file || null,
      asset: u.asset || null,
      from: u.from ?? null,
      to: u.to ?? null,
      credits: job.credits,
    };
  }
  if (body.op !== 'quote' && body.op !== 'start')
    throw fail('Invalid finer edges request.');
  if (!hasKey('fal')) throw missingKey('fal', 'Cutting out finer edges');
  const plan = await mattePlan(
    admin,
    ws,
    body.canvasId,
    body.nodeId,
    body.clip,
  );
  const before = await madeBefore(admin, ws, plan.file.id, plan.clip);
  const summary = {
    credits: before ? 0 : plan.credits,
    seconds: Math.round(plan.seconds * 10) / 10,
    from: plan.from,
    to: plan.to,
    ...(before ? { done: before } : {}),
  };
  // Made before: that mask again, free.
  if (before) {
    if (body.op === 'start' && uuid(body.upload))
      await dropSource(admin, ws, plan.file.id, body.upload);
    return body.op === 'quote'
      ? summary
      : { job: before.job, again: true, ...summary };
  }
  const fingerprint = fingerprintOf(plan, user.id);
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
  if (!uuid(body.upload)) throw fail('Invalid finer edges request.');
  const size = await sourceSize(admin, ws, plan.file.id, body.upload);
  if (!size)
    throw fail('The stretch to cut out didn’t arrive. Try again.', 409);
  if (size > SOURCE_MAX) {
    await dropSource(admin, ws, plan.file.id, body.upload);
    throw fail('The stretch to cut out is too large.');
  }
  // VEED charges for the frames it's sent, so they're counted in the file:
  // no more than the stretch priced has (and half a second).
  let frames;
  try {
    frames = await storedFrames(
      admin,
      matteSource(ws, plan.file.id, body.upload),
    );
  } catch {
    throw fail('The stretch to cut out couldn’t be read. Try again.', 502);
  }
  if (!frames || frames > matteFrames(plan.seconds) + matteFrames(0.5)) {
    await dropSource(admin, ws, plan.file.id, body.upload);
    throw fail(
      'The stretch to cut out isn’t the one that was priced. Try again.',
    );
  }
  const { job, again } = await startMatte(admin, {
    user,
    ws,
    canvasId: body.canvasId,
    plan,
    upload: body.upload,
    frames,
    source: 'personal',
    fingerprint,
    startCode,
  });
  return { job, ...(again ? { again: true } : {}), ...summary };
}
