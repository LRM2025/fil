/* Eye contact by NVIDIA Maxine, for a video's Edit tab (src/backend/video/
   VideoLook.jsx): NVIDIA's Eye Contact model redraws the speaker's eyes
   looking into the lens wherever they look within 20° of it (fading out by
   30°), blinks and looks further away kept, on NVIDIA's cloud (NVCF, the
   build.nvidia.com API). The video goes up in 64 KB pieces over gRPC
   and comes back the same way, its sound copied as it is; it's kept in
   the library as the run's output, a video of its own, and the studio
   puts it beside the one it came from. Priced by the minute, as Clean
   voice is (server/cleanVoice.js). NVIDIA redraws the irises flatter than an eye,
   so the browser then puts the speaker's own back where NVIDIA aims them
   (src/backend/video/realEyes.js) and uploads that video, which becomes
   the run's in place of NVIDIA's (keepRealEyes). The key stays here. */

import { money } from '../src/data/money.js';
import { hasKey, keyFor, missingKey } from './keys.js';
import { take, uuid, updateJob, settleCredits, insertAsset } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { ASSET_COLUMNS, withLengths } from './canvasRead.js';
import { lengthOfBytes, withRealLengths } from './realLength.js';
import { covered, tooLong, untold } from './runLength.js';
import { generationFingerprint, makeQuote, checkQuote } from './billing.js';
import { endFailed } from './failedRuns.js';
import {
  EYE_MAX_S,
  EYE_MODEL,
  eyeBitrate,
  eyeCredits,
  eyeName,
  eyeUsd,
} from '../src/backend/video/eyeCloud.js';
import { withKeys } from '../src/backend/video/keyframes.js';
import { withTiming } from '../src/backend/video/h264Timing.js';

const HOST = 'grpc.nvcf.nvidia.com:443';
// NVIDIA's Eye Contact function on NVCF (`ai-eyecontact`; the one in
// NVIDIA's own README is gone). Settable, in case NVIDIA moves it again.
const FUNCTION = () =>
  process.env.NVIDIA_EYE_CONTACT_FUNCTION ||
  '480bffcb-6fea-4571-9741-eb50212c9c0f';
const CHUNK = 64 * 1024;
// A run on its way, and how long one can hold its file (one older has
// stopped: a background run's own limit).
const ACTIVE = ['submitting', 'queued', 'in_progress'];
const HOLDS_FOR = 16 * 60 * 1000;
// What NVIDIA may take: a background run has 15 minutes, less the
// file down and back up. (Changed by tests.)
export const EYE_TIMING = { until: 12 * 60 * 1000, keysMax: 96 * 1024 * 1024 };
// The video sent, at most.
const VIDEO_MAX = 150 * 1024 * 1024;

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const keyOf = () => (hasKey('nvidia') ? keyFor('nvidia') : '');
const minutes = (s) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/* NVIDIA. */
// gRPC and NVIDIA's service, loaded the first time a run needs them (not
// by everything that imports the background runner).
let service = null;
const serviceOf = () =>
  (service ||= Promise.all([
    import('@grpc/grpc-js'),
    import('@grpc/proto-loader'),
    import('./maxineProto.js'),
  ]).then(
    ([{ default: grpc }, { default: loader }, { EYE_CONTACT_PROTO }]) => ({
      grpc,
      Service: grpc.loadPackageDefinition(
        loader.fromJSON(EYE_CONTACT_PROTO, {
          keepCase: true,
          defaults: false,
          oneofs: true,
        }),
      ).nvidia.maxine.eyecontact.v1.MaxineEyeContactService,
    }),
  ));

/** Video `video` (an MP4's bytes, H.264) with its eyes looking into the
    lens, from NVIDIA: the new MP4's bytes. `config` is NVIDIA's
    RedirectGazeConfig (its encoding, say); `until` how long it may take. */
export async function redirectGaze(
  video,
  {
    config = null,
    until = EYE_TIMING.until,
    key = keyOf(),
    client = null,
    pieces = false,
  } = {},
) {
  const { grpc, Service } = await serviceOf();
  return new Promise((done, failed) => {
    const c =
      client ||
      new Service(HOST, grpc.credentials.createSsl(), {
        'grpc.max_receive_message_length': 16 * 1024 * 1024,
      });
    const meta = new grpc.Metadata();
    meta.set('authorization', `Bearer ${key}`);
    meta.set('function-id', FUNCTION());
    const call = c.RedirectGaze(meta, { deadline: Date.now() + until });
    const parts = [];
    let size = 0;
    call.on('data', (r) => {
      if (!r.video_file_data) return;
      parts.push(r.video_file_data);
      size += r.video_file_data.length;
    });
    call.on('error', (e) => {
      c.close?.();
      const why =
        e?.code === grpc.status.DEADLINE_EXCEEDED
          ? 'NVIDIA took too long with this video.'
          : e?.code === grpc.status.UNAUTHENTICATED ||
              e?.code === grpc.status.PERMISSION_DENIED
            ? 'NVIDIA refused the key.'
            : `NVIDIA couldn’t make it (${String(e?.details || e?.message || e?.code).slice(0, 160)}).`;
      failed(new Error(why));
    });
    call.on('end', () => {
      c.close?.();
      if (!size) return failed(new Error('NVIDIA sent nothing back.'));
      // NVIDIA's video is about six times the take's size, too much to
      // hold twice over: as it came (`pieces`), or joined with each piece
      // let go.
      done(pieces ? { parts, size } : joined({ parts, size }));
    });
    if (config) call.write({ config });
    for (let i = 0; i < video.length; i += CHUNK)
      call.write({ video_file_data: video.subarray(i, i + CHUNK) });
    call.end();
    video = null;
  });
}

/** A video's pieces ({ parts, size }) as one buffer of its own (never
    Node's shared pool), each piece let go as it's copied. */
export function joined({ parts, size }) {
  const whole = Buffer.allocUnsafeSlow(size);
  for (let i = 0, at = 0; i < parts.length; i++) {
    whole.set(parts[i], at);
    at += parts[i].length;
    parts[i] = null;
  }
  return whole;
}

/** A video's pieces as a stream to upload, each let go once it's read,
    so the video is never held a second time. */
export const streamed = ({ parts }) =>
  ReadableStream.from(
    (function* () {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        parts[i] = null;
        yield p;
      }
    })(),
  );

/** Buffer `b`'s bytes as an ArrayBuffer: its own when it fills it (no
    copy, as redirectGaze's does), a copy of its part otherwise. */
export const wholeBuffer = (b) =>
  b.byteOffset === 0 && b.byteLength === b.buffer.byteLength
    ? b.buffer
    : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

/** Whether `video` (an MP4's bytes) is H.264, as NVIDIA takes: its
    length, else why not. */
export async function readable(video) {
  const mb = await import('mediabunny');
  const input = new mb.Input({
    source: new mb.BufferSource(video),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This file has no picture.');
    if (track.codec !== 'avc')
      throw new Error(
        'Eye contact works on H.264 MP4 videos, as Fil, phones and Chrome record them.',
      );
    return { seconds: await input.computeDuration() };
  } finally {
    input.dispose?.();
  }
}

/* Runs. */
/** What eye contact on library video `fileId` takes: the file, its length
    and the price. */
export async function eyePlan(admin, ws, fileId) {
  if (!uuid(fileId))
    throw fail('Only a video from your library can have eye contact.');
  const [a] = await withRealLengths(
    admin,
    await withLengths(
      admin,
      take(
        await admin
          .from('assets')
          .select(ASSET_COLUMNS)
          .eq('id', fileId)
          .eq('workspace_id', ws),
      ),
    ),
  );
  const plan = planOfVideo(a);
  return plan;
}
/** What eye contact on library row `a` takes (eyePlan's, its row read and
    the storage it needs left out), or why it can't have it. */
export function planOfVideo(a) {
  if (!a || a.archived)
    throw fail('This video isn’t in the library any more.', 404);
  if (a.kind !== 'video' || !/^video\/(mp4|quicktime)$/.test(a.mime_type || ''))
    throw fail('Eye contact works on MP4 videos.');
  const seconds = a.duration_ms > 0 ? a.duration_ms / 1000 : 0;
  if (!(seconds > 0))
    throw fail('This video’s length isn’t known, so it can’t be priced.');
  if (seconds > EYE_MAX_S)
    throw fail(`Eye contact takes videos up to ${EYE_MAX_S / 60} minutes.`);
  if (a.size_bytes > VIDEO_MAX)
    throw fail('This video is too large for eye contact.');
  return { file: a, seconds, credits: eyeCredits(seconds) };
}
/** `again`: the eye contact video a new run is to take the place of (a
    redo), so it isn't taken for the run that made that one. */
export const fingerprintOf = (plan, userId, again = null) =>
  generationFingerprint(
    { eyes: plan.file.id, credits: plan.credits, ...(again ? { again } : {}) },
    userId,
  );

/** File `file` given eye contact before, still in the library: its run and
    video ({ job, asset, real }: `real` once its own eyes are back,
    keepRealEyes), or null. */
export async function madeBefore(admin, ws, file) {
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,usage,created_at')
      .eq('workspace_id', ws)
      .eq('model', EYE_MODEL)
      .eq('status', 'completed'),
  );
  const done = (rows || [])
    .filter((r) => r.usage?.from === file && r.usage?.asset)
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
    if (a && !a.archived)
      return { job: r.id, asset: a.id, real: !!r.usage.real };
  }
  return null;
}
/** A run on its way for file `file`: its id, or null. */
async function runningOn(admin, ws, file) {
  const since = new Date(Date.now() - HOLDS_FOR).toISOString();
  const rows = take(
    await admin
      .from('generation_jobs')
      .select('id,status,usage')
      .eq('workspace_id', ws)
      .eq('model', EYE_MODEL)
      .in('status', ACTIVE)
      .gte('created_at', since),
  );
  return (rows || []).find((r) => r.usage?.from === file)?.id || null;
}

/** Starts eye contact on `plan.file`: priced, then sent to the
    background. One a file at a time; asked again while one's on its way,
    it's that one. */
export async function startEyeContact(
  admin,
  { user, ws, canvasId, plan, source, fingerprint, startCode },
) {
  const file = plan.file.id;
  const running = await runningOn(admin, ws, file);
  if (running) return { job: running, again: true };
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
      model_name: EYE_MODEL,
      prompt_text: `Eye contact on “${name}” · ${minutes(plan.seconds)}`,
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
        usage: { from: file },
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'submitting')
      .select('id')
      .maybeSingle(),
  );
  if (!queued) return { job, again: true };
  const payload = { eyeContact: { job, canvas: canvasId, ws, file } };
  try {
    await (startCode || ((p) => runEyeContact(admin, p.eyeContact)))(payload);
  } catch (e) {
    console.error('Eye contact could not start', job, e?.message);
    await updateJob(admin, job, {
      status: 'failed',
      error: 'Eye contact couldn’t start.',
    }).catch(() => {});
    throw fail('Eye contact couldn’t start. Try again.', 502);
  }
  return { job, again: false };
}

/** A run (in the background): the video sent to NVIDIA, what comes
    back kept as the run's output, its cost settled. `redirect` stands
    in for NVIDIA in tests. */
export async function runEyeContact(
  admin,
  { job, ws, file },
  { redirect = redirectGaze, keys = withKeys } = {},
) {
  // Named as the stuck-run check knows a background run (server/studio.js
  // advance): one that stopped partway fails after 16 minutes.
  const claimed = take(
    await admin
      .from('generation_jobs')
      .update({
        status: 'in_progress',
        provider_request_id: `nvidia:${job}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job)
      .eq('status', 'queued')
      .select('id,workspace_id,project_id,created_by,prompt,model,credits')
      .maybeSingle(),
  );
  if (!claimed) return;
  // What NVIDIA was paid, once it's made it.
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
      throw new Error('The video isn’t in the library any more.');
    const got = await admin.storage.from('library').download(a.storage_path);
    if (got.error) throw new Error('The video couldn’t be read.');
    let video = Buffer.from(await got.data.arrayBuffer());
    await readable(video);
    // NVIDIA bills by the second, so what's sent is measured first.
    const seconds = (await lengthOfBytes(video))?.seconds;
    if (!seconds) throw untold();
    if (!covered(claimed.credits, eyeCredits, seconds)) throw tooLong();
    const config = {
      detect_closure: 1,
      output_video_encoding: {
        lossy: { bitrate: eyeBitrate(video.length, seconds) },
      },
    };
    // Fil's camera takes say no frame rate in their H.264 headers, and
    // NVIDIA fails on those ("Internal Server Error"): sent with one
    // (h264Timing.js), every frame as it is.
    const timed = await withTiming(
      await import('mediabunny'),
      video.buffer.slice(video.byteOffset, video.byteOffset + video.byteLength),
    );
    // Blinks found and left as they are, as NVIDIA advises for redirecting
    // (it changes no look: the same irises moved on the same takes).
    // NVIDIA sends back about 30 Mbit/s whatever rate is asked for (a 33 s
    // take of 22 MB came back as 125 MB, a 54 s one of 36 MB as 205 MB),
    // and a function has 1 GB: one that passes it stops without a word
    // ("This took too long to generate", 16 minutes on). So the take is let
    // go once it's sent, and NVIDIA's video is held once, as it came.
    const asked = redirect(timed ? Buffer.from(timed) : video, {
      config,
      pieces: true,
    });
    video = null;
    const back = await asked;
    usd = eyeUsd(seconds);
    const got2 = Buffer.isBuffer(back)
      ? { parts: [back], size: back.length }
      : back;
    const path = `${ws}/${job}/output-0`;
    let size = got2.size;
    if (size > EYE_TIMING.keysMax) {
      // A large one goes up as it came, a piece at a time, never joined;
      // the editor marks its key frames when it reads it (media.js).
      take(
        await admin.storage.from('library').upload(path, streamed(got2), {
          contentType: 'video/mp4',
          upsert: true,
          duplex: 'half',
        }),
      );
    } else {
      // NVIDIA's fragments mark only the first frame key: kept as a plain
      // MP4 with its key frames marked, so editors can seek it
      // (keyframes.js). Marking them holds the video three times over.
      let sent = joined(got2);
      const fixed = await keys(await import('mediabunny'), wholeBuffer(sent));
      const body = fixed ? Buffer.from(fixed) : sent;
      sent = null;
      size = body.length;
      take(
        await admin.storage
          .from('library')
          .upload(path, body, { contentType: 'video/mp4', upsert: true }),
      );
    }
    const saved = await insertAsset(
      admin,
      {
        workspace_id: ws,
        project_id: claimed.project_id ?? a.project_id ?? null,
        created_by: claimed.created_by,
        name: eyeName(a.name),
        kind: 'video',
        storage_path: path,
        mime_type: 'video/mp4',
        size_bytes: size,
        prompt: claimed.prompt,
        model: EYE_MODEL,
        ...(a.duration_ms > 0 ? { duration_ms: a.duration_ms } : {}),
      },
      { select: 'id' },
    );
    let made = saved.data?.id;
    if (saved.error) {
      // Saved by an earlier try of this run.
      if (saved.error.code !== '23505') throw saved.error;
      made = take(
        await admin
          .from('assets')
          .select('id')
          .eq('storage_path', path)
          .maybeSingle(),
      )?.id;
    }
    if (!made) throw new Error('The video couldn’t be kept.');
    await updateJob(admin, job, {
      status: 'completed',
      error: null,
      usage: { usd, seconds: Math.round(seconds), from: file, asset: made },
    });
    await settleCredits(admin, job, usd * 100);
  } catch (e) {
    await endFailed(admin, job, {
      why: e?.message || 'Eye contact couldn’t be made.',
      usd,
    });
  }
}

/** The video with the speaker's own eyes put back on run `job`'s
    (src/backend/video/realEyes.js, in `user`'s browser): library file
    `asset`, uploaded there, kept as the run's video, named and filed as
    NVIDIA's was, and NVIDIA's taken out of the library (unless a canvas
    shows it already); without `asset`, NVIDIA's is kept as it is (there
    were no eyes to put back). Once a run: asked again (another tab), the
    first one's stays and this one's upload goes. */
export async function keepRealEyes(admin, user, ws, { job: id, asset = null }) {
  if (!uuid(id) || (asset != null && !uuid(asset)))
    throw fail('Invalid eye contact request.');
  const read = () =>
    admin
      .from('generation_jobs')
      .select('id,status,usage,model,updated_at')
      .eq('id', id)
      .eq('workspace_id', ws)
      .maybeSingle();
  const job = take(await read());
  if (
    !job ||
    job.model !== EYE_MODEL ||
    job.status !== 'completed' ||
    !job.usage?.asset
  )
    throw fail('That eye contact run isn’t here.', 404);
  const nvidia = job.usage.asset;
  // A library file of the workspace's taken out, its stored file too.
  const drop = async (fileId, { shown = false } = {}) => {
    const f = take(
      await admin
        .from('assets')
        .select('id,storage_path')
        .eq('id', fileId)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!f) return;
    if (
      shown &&
      take(
        await admin
          .from('canvas_items')
          .select('id')
          .eq('workspace_id', ws)
          .eq('deleted', false)
          .eq('content->>assetId', f.id)
          .limit(1),
      )?.length
    )
      return;
    take(await admin.from('assets').delete().eq('id', f.id));
    await admin.storage
      .from('library')
      .remove([f.storage_path])
      .catch(() => {});
  };
  const mine =
    asset && asset !== nvidia
      ? take(
          await admin
            .from('assets')
            .select('id,kind,created_by,archived')
            .eq('id', asset)
            .eq('workspace_id', ws)
            .maybeSingle(),
        )
      : null;
  if (
    asset &&
    asset !== nvidia &&
    (!mine ||
      mine.archived ||
      mine.kind !== 'video' ||
      mine.created_by !== user.id)
  )
    throw fail('That video isn’t in the library.', 404);
  if (job.usage.real) {
    if (mine) await drop(mine.id);
    return { asset: job.usage.asset, real: true };
  }
  const kept = mine ? mine.id : nvidia;
  const moved = take(
    await admin
      .from('generation_jobs')
      .update({
        usage: {
          ...job.usage,
          asset: kept,
          real: true,
          ...(mine ? { nvidia } : {}),
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('updated_at', job.updated_at)
      .select('id')
      .maybeSingle(),
  );
  if (!moved) {
    if (mine) await drop(mine.id);
    return { asset: take(await read())?.usage?.asset || nvidia, real: true };
  }
  if (mine) {
    const was = take(
      await admin
        .from('assets')
        .select('name,project_id,prompt,duration_ms')
        .eq('id', nvidia)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    take(
      await admin
        .from('assets')
        .update({
          model: EYE_MODEL,
          ...(was
            ? {
                name: was.name,
                project_id: was.project_id ?? null,
                prompt: was.prompt ?? null,
              }
            : {}),
          ...(was?.duration_ms > 0 ? { duration_ms: was.duration_ms } : {}),
        })
        .eq('id', mine.id),
    );
    await drop(nvidia, { shown: true });
  }
  return { asset: kept, real: true };
}

/* The studio's requests (`action: 'eyeContact'`). */
/** Answers the studio's eye contact request `body` (`op`: quote, start,
    status or real, for library video `fileId` on canvas `canvasId`) for
    `user`. */
export async function eyeContactRequest(
  admin,
  scoped,
  user,
  body,
  { startCode },
) {
  const ws = body.workspaceId;
  if (!uuid(ws) || !uuid(body.canvasId))
    throw fail('Invalid eye contact request.');
  const access = await accessIn(scoped, admin, user, ws);
  if (!access.role) throw fail('You don’t have access to this canvas.', 403);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  if (body.op === 'status') {
    if (!uuid(body.job)) throw fail('Invalid eye contact request.');
    const job = take(
      await admin
        .from('generation_jobs')
        .select('id,status,error,usage,credits,model,workspace_id,created_at')
        .eq('id', body.job)
        .eq('workspace_id', ws)
        .maybeSingle(),
    );
    if (!job || job.model !== EYE_MODEL)
      throw fail('That eye contact run isn’t here.', 404);
    return {
      status: job.status,
      error: job.error,
      asset: job.usage?.asset || null,
      from: job.usage?.from || null,
      real: !!job.usage?.real,
      credits: job.credits,
      since: job.created_at,
    };
  }
  if (body.op === 'real') return keepRealEyes(admin, user, ws, body);
  // Takes an agent's batch left for a tab to finish (server/cameraFix.js).
  if (body.op === 'waiting' || body.op === 'land')
    return (await import('./cameraFix.js')).eyesBackRequest(
      admin,
      user,
      ws,
      body,
    );
  // The take an eye contact video was made from, to go back to it.
  if (body.op === 'source') {
    if (!uuid(body.fileId)) throw fail('Invalid eye contact request.');
    const rows = take(
      await admin
        .from('generation_jobs')
        .select('usage')
        .eq('workspace_id', ws)
        .eq('model', EYE_MODEL)
        .eq('status', 'completed'),
    );
    const from = (rows || []).find(
      (r) => r.usage?.asset === body.fileId || r.usage?.nvidia === body.fileId,
    )?.usage?.from;
    const own = from
      ? take(
          await admin
            .from('assets')
            .select('id,name')
            .eq('id', from)
            .eq('workspace_id', ws)
            .maybeSingle(),
        )
      : null;
    return { from: own || null };
  }
  if (body.op !== 'quote' && body.op !== 'start')
    throw fail('Invalid eye contact request.');
  if (!hasKey('nvidia')) throw missingKey('nvidia', 'Eye contact');
  const plan = await eyePlan(admin, ws, body.fileId);
  // Made again (`again`: the eye contact video made of this take before,
  // which the new one takes the place of in its clip): a new run at its
  // price, not the one made before.
  if (body.again != null && !uuid(body.again))
    throw fail('Invalid eye contact request.');
  const redo = body.again || null;
  const before = redo ? null : await madeBefore(admin, ws, plan.file.id);
  const summary = {
    credits: before ? 0 : plan.credits,
    seconds: Math.round(plan.seconds * 10) / 10,
    ...(before ? { done: before } : {}),
  };
  // Made before: that video again, free.
  if (before)
    return body.op === 'quote'
      ? summary
      : { job: before.job, again: true, ...summary };
  const fingerprint = fingerprintOf(plan, user.id, redo);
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
  const { job, again } = await startEyeContact(admin, {
    user,
    ws,
    canvasId: body.canvasId,
    plan,
    source: 'personal',
    fingerprint,
    startCode,
  });
  return { job, ...(again ? { again: true } : {}), ...summary };
}
