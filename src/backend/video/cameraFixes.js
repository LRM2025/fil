import { EYE_MODEL } from './eyeCloud.js';
import { capOf, normTrack, trackId, wordCount } from './captions.js';

/* Every camera of a video edit given Studio Sound and eye contact at once
   (CamerasSection.jsx in the inspector, VideoEditor.jsx ops.fixCameras; an
   agent's fix_cameras, server/cameraFix.js): which takes still need what,
   how each stands, and going through them. A take is a camera's file, as
   both are made per file and play in every clip of it. */

/** The camera takes of `edit` in the order they play, each by the first
    clip showing it: its file (`asset`), clip (`clip`), `name`, length
    (`len`) and whether it has Studio Sound made but turned off (`off`). */
export function cameraTakes(edit) {
  const by = new Map();
  // (A camera lifted out of a recording is that whole recording's file, and
  // silent: nothing to fix.)
  const clips = (edit.clips || []).filter(
    (c) => c.rec === 'cam' && c.asset && !c.html && !c.lifted,
  );
  for (const c of [...clips].sort((a, b) => a.at - b.at))
    if (!by.has(c.asset)) by.set(c.asset, c);
  return [...by.values()].map((c) => ({
    asset: c.asset,
    clip: c.id,
    name: c.name || 'A camera',
    len: c.len || c.dur,
    off: !!c.clean?.id && !!c.clean.off,
    c,
  }));
}

/** What `edit`'s cameras still need: how many takes there are (`takes`),
    those without Studio Sound (`sound`) and without eye contact (`eyes`),
    and how many are being given one now (`going`). `model(id)`: what made
    library file `id`; `making(id)`: whether eye contact is being made of
    it; `canSound`, `canEyes`: whether each can be had here (a list stays
    empty otherwise). */
export function whatCamerasNeed(
  edit,
  {
    model = () => '',
    making = () => false,
    canSound = true,
    canEyes = true,
  } = {},
) {
  const takes = cameraTakes(edit);
  const sound = [],
    eyes = [];
  let going = 0;
  for (const t of takes) {
    const k = t.c.clean;
    const soundGoing = !!k?.job && !k.id && !k.err;
    const eyesGoing = making(t.asset);
    if (soundGoing || eyesGoing) going++;
    if (canSound && !soundGoing && !(k?.id && !k.off && k.id !== t.asset))
      sound.push(t);
    if (canEyes && !eyesGoing && model(t.asset) !== EYE_MODEL) eyes.push(t);
  }
  return { takes: takes.length, sound, eyes, going };
}

/** Edit `edit` with take `was`'s clips (those recorded as `rec`) playing
    video `a` ({ id, name }), made from it with the same timing, everything
    else kept; `track`, its words, with `a`'s the same as `was`'s:
    { edit, track } (`track` null when its words haven't changed, otherwise
    what `edit`'s captions now name, to keep). */
export function swappedTake(edit, was, rec, a, track = null) {
  const name = String(a.name || '')
    .replace(/\.\w{2,5}$/, '')
    .slice(0, 60);
  const next = {
    ...edit,
    clips: edit.clips.map((x) =>
      x.asset === was && x.rec === rec
        ? { ...x, asset: a.id, node: undefined, ...(name ? { name } : {}) }
        : x,
    ),
  };
  if (!track?.words?.[was] || track.words[a.id])
    return { edit: next, track: null };
  const kept = normTrack({
    ...track,
    words: { ...track.words, [a.id]: track.words[was] },
    src: { ...(track.src || {}), [a.id]: track.src?.[was] || 'stt' },
  });
  if (!kept) return { edit: next, track: null };
  return {
    edit: {
      ...next,
      cap: { ...capOf(next), file: trackId(kept), n: wordCount(kept) },
    },
    track: kept,
  };
}

// A run on its way (generation_jobs' status).
export const GOING = ['submitting', 'queued', 'in_progress'];

/** How eye contact stands on file `file`, as a video edit's camera plays
    it: `made` what made the file, `runs` the eye contact runs of it, newest
    first ({ id, status, error, usage }), `alive(id)` whether a library file
    is still there. { state, job, asset, from, why }, state one of:
    `on` (it's the video made, with the take's own eyes back), `plain` (the
    same, keeping NVIDIA's irises), `nvidia` (it's NVIDIA's video, the
    take's own eyes still to go back in), `going` (NVIDIA is redrawing it),
    `waiting` (NVIDIA's video is made, the take's own eyes still to go
    back in, in a browser: realEyes.js), `ready` (made with its own eyes,
    not in the clip yet), `failed` (`why`) or `none`. */
export function eyesState(file, made, runs, alive = () => true) {
  if (made === EYE_MODEL) {
    const r = runs.find(
      (x) => x.usage?.asset === file || x.usage?.nvidia === file,
    );
    // (Its own eyes tried in a browser and not put back: failed, so no tab
    // or Mac goes on trying; fix_cameras tries it again, free.)
    if (r && !r.usage.real)
      return r.usage.backErr
        ? {
            state: 'failed',
            why: r.usage.backErr,
            job: r.id,
            asset: file,
            from: r.usage.from,
          }
        : { state: 'nvidia', job: r.id, asset: file, from: r.usage.from };
    return { state: r?.usage?.real && !r.usage.nvidia ? 'plain' : 'on' };
  }
  const mine = runs.filter((x) => x.usage?.from === file);
  const going = mine.find((x) => GOING.includes(x.status));
  if (going) return { state: 'going', job: going.id };
  const done = mine.find(
    (x) => x.status === 'completed' && x.usage?.asset && alive(x.usage.asset),
  );
  if (done) {
    const at = { job: done.id, asset: done.usage.asset, from: file };
    if (done.usage.real) return { state: 'ready', ...at };
    return done.usage.backErr
      ? { state: 'failed', why: done.usage.backErr, ...at }
      : { state: 'waiting', ...at };
  }
  const fell = mine.find((x) => x.status === 'failed');
  return fell
    ? {
        state: 'failed',
        job: fell.id,
        why: fell.error || 'Eye contact couldn’t be made.',
      }
    : { state: 'none' };
}

/** How Studio Sound stands on a clip with `clean` (its field), `run` its
    run where it's named one and has no sound yet. { state, job, id, why },
    state one of `on`, `off` (made, turned off), `going`, `made` (made, not
    on the clip yet), `failed` (`why`) or `none`. */
export function soundState(clean, run = null) {
  if (clean?.id) return { state: clean.off ? 'off' : 'on', id: clean.id };
  if (clean?.err) return { state: 'failed', why: clean.err };
  if (!clean?.job) return { state: 'none' };
  if (run?.status === 'failed')
    return {
      state: 'failed',
      job: clean.job,
      why: run.error || 'Cleanvoice couldn’t clean it.',
    };
  return run?.status === 'completed' && run.usage?.asset
    ? { state: 'made', job: clean.job, id: run.usage.asset }
    : { state: 'going', job: clean.job };
}

/** Whether an agent's batch `f` (a node's `camFix`: server/cameraFix.js) is
    going through its takes: not over, and heard from lately. */
export const fixGoing = (f, now = Date.now()) =>
  !!f && !f.over && now - Date.parse(f.beat || f.at) < 90 * 1000;

/** Whether a tab has been asked to put takes' own eyes back (batch `f`, a
    node's `camFix`). */
export const fixQueued = (f) => f?.back > 0 && !f.stop;

// A tab at a batch's takes renews its claim on them; one that hasn't for
// this long has closed (server/cameraFix.js CLAIM_FOR).
export const EYES_STALE = 5 * 60 * 1000;
/** Whether node content `c` has takes waiting for a browser that no one's
    finishing, or that `tab` (this tab's id) is (eyesQueue.js). */
export const eyesWaiting = (c, tab = null, now = Date.now()) =>
  fixQueued(c?.camFix) &&
  (!c.camFix.claim ||
    (!!tab && c.camFix.claim.tab === tab) ||
    now - Date.parse(c.camFix.claim.at) > EYES_STALE);

/** Eye contact's state (eyesState's) as an agent reads it: `queued`, whether
    a take whose own eyes aren't back has a tab asked to do it. */
export const eyesSaid = (s, queued = false) => {
  const waits = queued
    ? 'waiting for a Fil tab with this canvas open: its own eyes go back in there'
    : 'its own eyes not back: fix_cameras finishes it, free';
  return (
    {
      on: 'on',
      plain: 'on, with NVIDIA’s irises',
      nvidia: `NVIDIA’s video only, ${waits}`,
      going: 'on its way',
      waiting: `NVIDIA’s video is made, ${waits}`,
      ready: 'made, not in this clip yet',
      none: 'none',
    }[s.state] || `failed: ${s.why}`
  );
};
/** Studio Sound's state (soundState's) as an agent reads it. */
export const soundSaid = (s) =>
  ({
    on: 'on',
    off: 'off (its own sound)',
    going: 'being made',
    made: 'made, not on this clip yet',
    none: 'none',
  })[s.state] || `failed: ${s.why}`;

/** `work(item)` on each of `items`, at most `most` at a time, in order. */
export async function inTurns(items, most, work) {
  let next = 0;
  const one = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(most, items.length) }, one));
}

/* What each take costs, as asked once: `s:<file>` for Studio Sound,
   `e:<file>` for eye contact, in cents (0: made before). Forgotten after a run,
   when what's been made has changed. */
export const priced = new Map();

/** The takes in `sound` given Studio Sound (`clean(take)`), then those in
    `eyes` eye contact (`fix(take)`, over once it's in its clip), at most
    `most` of each at a time: { total, done, failed: [{ name, why }] }. Each
    says why it couldn't by throwing, and the rest carry on. Studio Sound
    goes first, as it's put on the clips of a file eye contact then swaps.
    `told({ done, failed })` hears each one end; `stopped()` starts no more. */
export async function fixCameras(
  { sound = [], eyes = [] },
  { clean, fix, stopped = () => false, told = () => {}, most = 3 },
) {
  let done = 0;
  const failed = [];
  const each = (work) => async (t) => {
    if (stopped()) return;
    try {
      await work(t);
      done++;
    } catch (e) {
      failed.push({ name: t.name, why: String(e?.message || '').trim() });
    }
    told({ done, failed: [...failed] });
  };
  await inTurns(sound, most, each(clean));
  await inTurns(eyes, most, each(fix));
  priced.clear();
  return { total: sound.length + eyes.length, done, failed };
}
