/* Every camera of a video edit given Studio Sound and eye contact with no
   editor open: an agent's fix_cameras, as the inspector's Fix N cameras
   (src/backend/video/CamerasSection.jsx). The same quotes and prices
   (server/cleanVoice.js, server/eyeContact.js), one take at a time within
   what it was priced at; Studio Sound starts first, as it's put on the
   clips of a file eye contact then swaps; three eye contact runs at a time.

   runCameraFix goes through them in the background, handing what's left to
   a fresh run before its time is up. What it may spend is in what it was
   started with and nowhere else: `camFix` on the node only says how it's
   going, and any agent that can edit the canvas could write that.

   The last step of eye contact, the take's own irises put back
   (src/backend/video/realEyes.js), needs a browser: it decodes both videos
   and encodes a new one with WebCodecs and finds the eyes with MediaPipe,
   none of which the server has. So a take stops there, its clips still on
   the take as it was, until a tab with the canvas open finishes it
   (video/eyesQueue.js, asked by `camFix.back`), as exports and frames are
   made there. Every read says which takes wait for that. */

import { money } from '../src/data/money.js';
import { take, uuid } from './jobs.js';
import { ASSET_COLUMNS, withLengths } from './canvasRead.js';
import { withRealLengths } from './realLength.js';
import { keepEdit, readQuiet, withClipsOf, writeQuiet } from './videoEdits.js';
import { readTrack, writeTrack } from './captions.js';
import {
  cleanedBefore,
  fileFingerprint,
  filePlan,
  planOfFile,
  startCleanFile,
} from './cleanVoice.js';
import {
  eyePlan,
  fingerprintOf,
  keepRealEyes,
  madeBefore,
  planOfVideo,
  startEyeContact,
} from './eyeContact.js';
import { withAuthor, editedFor } from './itemAuthors.js';
import { CLEAN_MODEL, clipOpts } from '../src/backend/video/recNode.js';
import { EYE_MODEL } from '../src/backend/video/eyeCloud.js';
import { newEdit, unpackEdit } from '../src/backend/video/edit.js';
import { capOf } from '../src/backend/video/captions.js';
import {
  GOING,
  cameraTakes,
  eyesSaid,
  eyesState,
  fixGoing,
  fixQueued,
  soundSaid,
  soundState,
  swappedTake,
  whatCamerasNeed,
} from '../src/backend/video/cameraFixes.js';

// How often it looks, how long a run goes on before handing over, and how long a batch may go on at all, so none outlives
// a run that never ends. (Changed by tests.)
export const FIX_TIMING = {
  every: 4000,
  for: 12 * 60 * 1000,
  most: 12 * 3600 * 1000,
};
// Takes' eye contact runs at once, and Studio Sound runs started at once.
const AT_ONCE = 3;
// Takes a batch can hold, and ids asked for in one request (each a whole
// uuid in its address).
export const MOST_TAKES = 300;
const ID_PAGE = 100;
// Failures kept on the node (it holds 16 KB, its clips up to 8).
const FAILS_KEPT = 12;
// A tab goes on renewing its claim; one that hasn't for this long has closed.
const CLAIM_FOR = 5 * 60 * 1000;
// How often a batch with nothing new to say says it's alive (fixGoing gives
// it 90 seconds).
const BEAT = 30 * 1000;

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nameOf = (s) =>
  String(s || 'A camera')
    .replace(/\.\w{2,5}$/, '')
    .slice(0, 60);

/** Each page of `ids` through `read(page)`, their rows together. */
async function byPages(ids, read) {
  const pages = [];
  for (let i = 0; i < ids.length; i += ID_PAGE)
    pages.push(ids.slice(i, i + ID_PAGE));
  return (
    await Promise.all(pages.map(async (p) => take(await read(p)) || []))
  ).flat();
}
const newestFirst = (a, b) =>
  String(b.created_at).localeCompare(String(a.created_at));
const RUN_COLUMNS = 'id,status,error,usage,created_at,credits';

/** How each camera take of `edit` stands: { takes, by } (by: file → take),
    each take cameraTakes's with its row (`file`), `eyes` (eyesState's) and
    `sound` (soundState's). `eyes` false leaves eye contact unread (for
    people it isn't open to). */
export async function cameraState(admin, ws, edit, { eyes = true } = {}) {
  const takes = cameraTakes(edit);
  const files = takes.map((t) => t.asset);
  if (!files.length)
    return {
      takes: [],
      by: new Map(),
      runs: { clean: [], eyes: [] },
      names: new Map(),
    };
  const rows = await byPages(files, (p) =>
    admin
      .from('assets')
      .select(ASSET_COLUMNS)
      .eq('workspace_id', ws)
      .in('id', p),
  );
  await withRealLengths(admin, await withLengths(admin, rows));
  const row = new Map(rows.map((r) => [r.id, r]));
  // Eye contact: the runs that made these files, and those made of them.
  const eyeRuns = !eyes
    ? []
    : (
        await Promise.all([
          byPages(files, (p) =>
            admin
              .from('generation_jobs')
              .select(RUN_COLUMNS)
              .eq('workspace_id', ws)
              .eq('model', EYE_MODEL)
              .in('usage->>from', p),
          ),
          (async () => {
            const made = rows
              .filter((r) => r.model === EYE_MODEL)
              .map((r) => r.id);
            return made.length
              ? byPages(made, (p) =>
                  admin
                    .from('generation_jobs')
                    .select(RUN_COLUMNS)
                    .eq('workspace_id', ws)
                    .eq('model', EYE_MODEL)
                    .in('usage->>asset', p),
                )
              : [];
          })(),
        ])
      )
        .flat()
        .sort(newestFirst);
  // Studio Sound: this take's runs, and those any clip names and waits for
  // (made of the take before eye contact swapped it, or a voice's).
  const named = [
    ...new Set(
      edit.clips
        .map((c) =>
          c.clean?.job && !c.clean.id && !c.clean.err ? c.clean.job : null,
        )
        .filter(uuid),
    ),
  ];
  const cleanRuns = (
    await Promise.all([
      byPages(files, (p) =>
        admin
          .from('generation_jobs')
          .select(RUN_COLUMNS)
          .eq('workspace_id', ws)
          .eq('model', CLEAN_MODEL)
          .in('usage->>from', p),
      ),
      named.length
        ? byPages(named, (p) =>
            admin
              .from('generation_jobs')
              .select(RUN_COLUMNS)
              .eq('workspace_id', ws)
              .in('id', p),
          )
        : [],
    ])
  )
    .flat()
    .sort(newestFirst);
  // What they made, whether it's still there and what it's called.
  const outs = [
    ...new Set(
      [...eyeRuns, ...cleanRuns].map((r) => r.usage?.asset).filter(uuid),
    ),
  ];
  const madeRows = outs.length
    ? await byPages(outs, (p) =>
        admin
          .from('assets')
          .select('id,name,archived')
          .eq('workspace_id', ws)
          .in('id', p),
      )
    : [];
  const live = new Map(
    madeRows.filter((r) => !r.archived).map((r) => [r.id, r]),
  );
  const jobs = new Map(cleanRuns.map((r) => [r.id, r]));
  const full = takes.map((t) => {
    const file = row.get(t.asset) || null;
    return {
      ...t,
      name: nameOf(file?.name || t.name),
      file,
      made: file?.model || '',
      eyes: eyes
        ? eyesState(t.asset, file?.model || '', eyeRuns, (id) => live.has(id))
        : null,
      sound: soundState(t.c.clean, jobs.get(t.c.clean?.job)),
    };
  });
  return {
    takes: full,
    by: new Map(full.map((t) => [t.asset, t])),
    runs: { clean: cleanRuns, eyes: eyeRuns },
    names: live,
  };
}

/** What a clip's camera take says on get_video (describeClip's `camera`),
    from `st` (cameraState's) and its batch `f`, if any: its clips by file,
    each by its own `clean`. */
export const cameraFacts =
  (st, f = null) =>
  (c) => {
    const t = c.rec === 'cam' && !c.lifted && st.by.get(c.asset);
    if (!t) return {};
    return {
      ...(t.eyes ? { eye_contact: eyesSaid(t.eyes, fixQueued(f)) } : {}),
      studio_sound: soundSaid(
        soundState(
          c.clean,
          st.runs.clean.find((r) => r.id === c.clean?.job),
        ),
      ),
    };
  };

/** How many takes stand each way: "on 3, on its way 1". */
function tally(list, words) {
  const n = new Map();
  for (const s of list) n.set(s, (n.get(s) || 0) + 1);
  return [...Object.keys(words)]
    .filter((k) => n.get(k))
    .map((k) => `${words[k]} ${n.get(k)}`)
    .join(', ');
}
const SOUND_WORDS = {
  on: 'on',
  off: 'off',
  going: 'being made',
  made: 'made',
  failed: 'failed',
  none: 'none',
};
const EYE_WORDS = {
  on: 'on',
  plain: 'on with NVIDIA’s irises',
  going: 'on its way',
  waiting: 'NVIDIA’s made',
  nvidia: 'NVIDIA’s made',
  ready: 'made',
  failed: 'failed',
  none: 'none',
};
const clockOf = (iso) => `${String(iso).slice(11, 16)} UTC`;

/** Takes whose own eyes aren't back, whatever batch asked for them: any
    finished by NVIDIA goes back when a tab next can. */
export const waitingTakes = (st) =>
  st.takes.filter((t) => ['waiting', 'nvidia'].includes(t.eyes?.state));

/** The lines an agent reads about edit's cameras, from `st` (cameraState's)
    and its batch `f`, if any (a node's `camFix`). */
export function cameraLines(st, f = null, now = Date.now()) {
  if (!st.takes.length) return [];
  const eyes = st.takes[0].eyes !== null;
  const lines = [
    `Cameras: ${st.takes.length} ${st.takes.length === 1 ? 'take' : 'takes'} · Studio Sound ${tally(
      st.takes.map((t) => t.sound.state),
      SOUND_WORDS,
    )}${
      eyes
        ? ` · eye contact ${tally(
            st.takes.map((t) => t.eyes.state),
            EYE_WORDS,
          )}`
        : ''
    }.`,
  ];
  if (f && !f.over) {
    if (fixGoing(f, now))
      lines.push(
        `${f.stop ? 'Stopping' : 'Being fixed'} (${money(f.credits ?? 0)}, asked for by ${f.by || 'an agent'} at ${clockOf(f.at)}): ${f.stop ? 'no more start, and those on their way finish' : `${f.left || 0} still to start`}. check_node with wait follows it.`,
      );
    else
      lines.push(
        `The batch asked for at ${clockOf(f.at)} stopped, with ${f.left || 0} not started. fix_cameras again carries on; what’s made stays free.`,
      );
  }
  const wait = waitingTakes(st);
  if (wait.length && fixQueued(f))
    lines.push(
      `${wait.length === 1 ? '1 take waits' : `${wait.length} takes wait`} for a Fil tab: its own eyes go back in the browser, wherever this canvas is open (at once if it is open now; otherwise when someone who can edit next opens it, so tell them). Their clips stay on the take as it was until then. fix_cameras with keep_nvidia_irises finishes them without a tab, with NVIDIA’s flatter irises.`,
    );
  else if (wait.length)
    lines.push(
      `${wait.length === 1 ? '1 take has' : `${wait.length} takes have`} NVIDIA’s video made and ${wait.length === 1 ? 'its' : 'their'} own eyes not back, so ${wait.length === 1 ? 'its clips stay' : 'their clips stay'} on the take as it was. fix_cameras finishes them, free.`,
    );
  const failed = st.takes.flatMap((t) => [
    ...(t.sound.state === 'failed'
      ? [`“${t.name}” Studio Sound: ${t.sound.why}`]
      : []),
    ...(t.eyes?.state === 'failed'
      ? [
          `“${t.name}” eye contact: ${t.eyes.why}${t.eyes.asset ? ' (NVIDIA’s video stays, free to finish)' : ''}`,
        ]
      : []),
  ]);
  const before = (f?.failed || [])
    .map(
      (x) =>
        `“${x.n}” ${x.w === 'sound' ? 'Studio Sound' : 'eye contact'}: ${x.why}`,
    )
    .filter((x) => !failed.includes(x));
  if (failed.length || before.length)
    lines.push(
      `Failed: ${[...failed, ...before]
        .slice(0, 8)
        .join('; ')
        .replace(
          /\.(?=;|$)/g,
          '',
        )}${failed.length + before.length > 8 ? `; and ${failed.length + before.length - 8} more` : ''}. fix_cameras again tries them.`,
    );
  return lines;
}

/** What fix_cameras would cost on `edit`'s camera takes (`only`: of these
    files), for what's asked and open to the caller (`sound`, `eyes`), each
    take as its own buttons would quote it. { takes: [{ asset, clip, name,
    seconds, sound: { credits, free }, eyes: { credits, free }, cant: [why] }],
    credits, need, st, waiting: takes waiting on a tab already, landing:
    takes whose Studio Sound is made and not on their clips yet, stuck: takes
    on NVIDIA's video whose own eyes couldn't go back }. */
export async function priceCameras(
  admin,
  ws,
  edit,
  { only = null, sound = true, eyes = true, seeEyes = eyes } = {},
) {
  const st = await cameraState(admin, ws, edit, { eyes: seeEyes });
  // A clip naming a run that's over stands as that run left it, landed or
  // not (a batch that stopped): failed is needed again, made only goes on.
  const runs = new Map(st.runs.clean.map((r) => [r.id, r]));
  const settled = (c) => {
    if (!c.clean?.job || c.clean.id || c.clean.err) return c;
    const k = soundState(c.clean, runs.get(c.clean.job));
    return k.state === 'made'
      ? { ...c, clean: { ...c.clean, id: k.id } }
      : k.state === 'failed'
        ? { ...c, clean: { ...c.clean, err: k.why } }
        : c;
  };
  const scoped = {
    ...edit,
    clips: (only
      ? edit.clips.filter((c) => only.includes(c.asset))
      : edit.clips
    ).map(settled),
  };
  const need = whatCamerasNeed(scoped, {
    model: (id) => st.by.get(id)?.made || '',
    making: (id) => st.by.get(id)?.eyes?.state === 'going',
    canSound: sound,
    canEyes: eyes,
  });
  const opts = clipOpts();
  const key = opts.join(',');
  const cleaned = (file) =>
    st.runs.clean.find(
      (r) =>
        r.status === 'completed' &&
        r.usage?.from === file &&
        r.usage?.asset &&
        (r.usage.opts || []).join(',') === key &&
        st.names.has(r.usage.asset),
    );
  const out = new Map();
  const of = (t) => {
    if (!out.has(t.asset))
      out.set(t.asset, {
        asset: t.asset,
        clip: t.clip,
        name: st.by.get(t.asset)?.name || t.name,
        seconds:
          Math.round((st.by.get(t.asset)?.file?.duration_ms || 0) / 100) / 10,
        sound: null,
        eyes: null,
        cant: [],
      });
    return out.get(t.asset);
  };
  for (const t of need.sound) {
    if (t.off) {
      of(t).sound = { credits: 0, free: 'made before' };
      continue;
    }
    try {
      const plan = planOfFile(st.by.get(t.asset)?.file);
      of(t).sound = cleaned(t.asset)
        ? { credits: 0, free: 'made before' }
        : { credits: plan.credits };
    } catch (e) {
      of(t).cant.push(`Studio Sound: ${e.message}`);
    }
  }
  let full = null;
  for (const t of need.eyes) {
    const s = st.by.get(t.asset).eyes;
    if (s.asset) {
      of(t).eyes = {
        credits: 0,
        free: s.state === 'ready' ? 'made before' : 'NVIDIA’s is made',
      };
      continue;
    }
    try {
      const plan = planOfVideo(st.by.get(t.asset)?.file);
      of(t).eyes = { credits: plan.credits };
    } catch (e) {
      of(t).cant.push(`eye contact: ${e.message}`);
    }
  }
  const takes = [...out.values()];
  const credits = takes.reduce(
    (sum, t) => sum + (t.sound?.credits || 0) + (t.eyes?.credits || 0),
    0,
  );
  const landing = sound
    ? st.takes.filter(
        (t) => t.sound.state === 'made' && (!only || only.includes(t.asset)),
      )
    : [];
  // Takes on NVIDIA's video whose own eyes couldn't go back: free to try again.
  const stuck = st.takes.filter(
    (t) =>
      t.eyes?.state === 'failed' &&
      t.eyes.asset &&
      t.eyes.asset === t.asset &&
      (!only || only.includes(t.asset)),
  );
  return {
    takes,
    credits,
    need,
    st,
    waiting: waitingTakes(st),
    landing,
    stuck,
  };
}

/** Batch `fix`'s video edit changed: `fn(edit, content)` says what to save
    ({ edit, patch: its other fields }, or null for nothing), against its
    version, tried again while the canvas saves it too. The node's row after,
    or null when it's gone. */
async function patchEdit(admin, fix, fn, { wait = sleep } = {}) {
  for (let i = 0; ; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', fix.node)
        .eq('canvas_id', fix.canvas)
        .maybeSingle(),
    );
    if (!row || row.deleted || row.content?.type !== 'movie') return null;
    const { timeline, missing } = await withClipsOf(
      admin,
      fix.ws,
      row.content.timeline,
    );
    if (missing) throw new Error('This video edit’s clips couldn’t be read.');
    const out = await fn(unpackEdit(timeline) || newEdit(), row.content);
    if (!out) return row;
    const content = {
      ...row.content,
      ...(out.edit
        ? { timeline: await keepEdit(admin, fix.ws, out.edit) }
        : {}),
      ...(out.patch || {}),
    };
    for (const k of Object.keys(content))
      if (content[k] === undefined) delete content[k];
    const done = take(
      await withAuthor((named) =>
        admin
          .from('canvas_items')
          // As whoever asked, every save: a node's history keeps saves by one
          // person minutes apart as one version, and a batch makes many.
          .update({
            content,
            version: row.version + 1,
            updated_at: new Date().toISOString(),
            ...editedFor(fix.user, named),
          })
          .eq('id', fix.node)
          .eq('version', row.version)
          .eq('deleted', false)
          .select('id,content,version'),
      ),
    );
    if (done.length) return done[0];
    if (i >= 8) throw new Error('This video edit keeps changing.');
    await wait(Math.min(2000, 100 * 2 ** i) * (0.5 + Math.random()));
  }
}

/** `swaps` ([{ was, to: { id, name } }]) put in the clips of `edit`, the
    takes' words copied over and kept: the edit. */
async function swapped(admin, fix, edit, swaps) {
  const file = capOf(edit)?.file;
  let track = file ? await readTrack(admin, fix.ws, fix.node, file) : null;
  let next = edit;
  let changed = false;
  for (const { was, to } of swaps) {
    const r = swappedTake(next, was, 'cam', to, track);
    next = r.edit;
    if (r.track) {
      track = r.track;
      changed = true;
    }
  }
  if (changed) await writeTrack(admin, fix.ws, fix.node, track);
  return next;
}
/** Where a swapped take's sound is quiet is where its new file's is too: its
    sound is copied as it is. (Best effort: Fil's editor measures it again.) */
async function quietCopied(admin, ws, swaps) {
  try {
    const known = await readQuiet(
      admin,
      ws,
      swaps.map((s) => s.was),
    );
    const files = Object.fromEntries(
      swaps.filter((s) => known[s.was]).map((s) => [s.to.id, known[s.was]]),
    );
    if (Object.keys(files).length) await writeQuiet(admin, ws, files);
  } catch (e) {
    console.warn('Cameras: a take’s quiet not copied', e?.message);
  }
}

/** Starts Studio Sound on file `file`, within `promised` cents: the `clean`
    its clips get. Throws why it couldn't. */
async function startSound(admin, fix, file, promised, startCode) {
  const opts = clipOpts();
  const plan = await filePlan(admin, fix.ws, file);
  const before = await cleanedBefore(admin, fix.ws, file, opts);
  if (before) return { job: before.job, id: before.asset, opts };
  if (plan.credits > promised)
    throw new Error(
      `It would cost ${money(plan.credits)}, not the ${money(promised)} it was priced at.`,
    );
  const { job } = await startCleanFile(admin, {
    user: { id: fix.user },
    ws: fix.ws,
    canvasId: fix.canvas,
    plan,
    opts,
    source: fix.source,
    fingerprint: fileFingerprint(plan, opts, fix.user),
    startCode,
  });
  return { job, opts };
}
/** Starts eye contact on file `file`, within `promised` cents (made
    before, nothing to start). Throws why it couldn't. */
async function startEyes(admin, fix, file, promised, startCode) {
  const before = await madeBefore(admin, fix.ws, file);
  if (before) return;
  const plan = await eyePlan(admin, fix.ws, file);
  if (plan.credits > promised)
    throw new Error(
      `It would cost ${money(plan.credits)}, not the ${money(promised)} it was priced at.`,
    );
  await startEyeContact(admin, {
    user: { id: fix.user },
    ws: fix.ws,
    canvasId: fix.canvas,
    plan,
    source: fix.source,
    fingerprint: fingerprintOf(plan, fix.user),
    startCode,
  });
}

/** A failure `{ n, w, why }` kept on the node: the newest few. */
const keepFail = (list, x) =>
  [...list.filter((o) => !(o.n === x.n && o.w === x.w)), x].slice(-FAILS_KEPT);

/** The batch, in the background: each look lands what's made, starts what
    comes next and says how it's going on the node (`camFix`), until nothing
    is on its way. Handed to a fresh run (`again`) before this one's time
    is up. It ends when the node's batch is another's (fix_cameras again), or
    the node's gone. */
export async function runCameraFix(
  admin,
  fix,
  { again, now = Date.now, wait = sleep } = {},
) {
  const until = now() + FIX_TIMING.for;
  const s = {
    sound: fix.sound,
    eyes: fix.eyes,
    started: new Map(),
    off: new Set(),
    failed: [],
    tries: 0,
  };
  for (;;) {
    let more;
    try {
      more = await look(admin, fix, s, { again, now });
      s.tries = 0;
    } catch (e) {
      // A database that's away for a moment doesn't end a long batch.
      if (++s.tries >= 6) throw e;
      console.warn('Cameras: a look failed', e?.message);
      more = true;
    }
    if (!more) return;
    if (now() >= until)
      return void (await again?.({
        cameraFix: { ...fix, sound: s.sound, eyes: s.eyes },
      }));
    await wait(FIX_TIMING.every);
  }
}

/** One look of batch `fix` (`s`: what's left to start, and what's started
    and not yet on the clips): whether there's more to look at. */
async function look(admin, fix, s, { again, now }) {
  const asked = new Set(fix.asked);
  const row = take(
    await admin
      .from('canvas_items')
      .select('id,content,deleted')
      .eq('id', fix.node)
      .eq('canvas_id', fix.canvas)
      .maybeSingle(),
  );
  const f = row?.content?.camFix;
  if (!row || row.deleted || f?.id !== fix.id) return false;
  const tooLong = now() - fix.began > FIX_TIMING.most;
  if (f.stop || tooLong) s.sound = s.eyes = [];
  const failedOn = (n, w, e) =>
    s.failed.push({
      n,
      w,
      why: String(e?.message || 'It couldn’t start.').slice(0, 200),
    });
  const { timeline, missing } = await withClipsOf(
    admin,
    fix.ws,
    row.content.timeline,
  );
  if (missing) throw new Error('This video edit’s clips couldn’t be read.');
  const seen = unpackEdit(timeline) || newEdit();
  const st = await cameraState(admin, fix.ws, seen);
  // The next takes' Studio Sound, a few at a time.
  const round = s.sound.slice(0, AT_ONCE);
  s.sound = s.sound.slice(round.length);
  await Promise.all(
    round.map(async ([file, promised]) => {
      const t = st.by.get(file);
      if (!t) return;
      if (t.c.clean?.id && t.c.clean.off) return s.off.add(file);
      try {
        s.started.set(
          file,
          await startSound(admin, fix, file, promised, again),
        );
      } catch (e) {
        failedOn(t.name, 'sound', e);
      }
    }),
  );
  // Once every take's is under way, eye contact: Studio Sound goes on clips
  // by their file, and this swaps the file.
  let startedEyes = 0;
  if (!s.sound.length && s.eyes.length) {
    const running = st.takes.filter(
      (t) => asked.has(t.asset) && t.eyes.state === 'going',
    ).length;
    const next = s.eyes.slice(0, Math.max(0, AT_ONCE - running));
    s.eyes = s.eyes.slice(next.length);
    startedEyes = next.length;
    await Promise.all(
      next.map(async ([file, promised]) => {
        const t = st.by.get(file);
        if (!t) return;
        try {
          // Tried again, its own eyes may go back in after all.
          if (t.eyes.state === 'failed' && t.eyes.asset)
            await clearBack(admin, t.eyes.job);
          await startEyes(admin, fix, file, promised, again);
        } catch (e) {
          failedOn(t.name, 'eyes', e);
        }
      }),
    );
  }
  // Asked to keep NVIDIA's irises: nothing for a tab to do.
  const plain = fix.plain
    ? st.takes.filter(
        (t) =>
          t.eyes.state === 'nvidia' ||
          (asked.has(t.asset) && t.eyes.state === 'waiting'),
      )
    : [];
  await Promise.all(
    plain.map((t) =>
      keepRealEyes(admin, { id: fix.user }, fix.ws, {
        job: t.eyes.job,
        asset: null,
      }).catch((e) => failedOn(t.name, 'eyes', e)),
    ),
  );
  // What's made: Studio Sound on its clips by its run, eye contact made with
  // its own eyes in its take's clips.
  const land =
    round.length || startedEyes || plain.length
      ? await cameraState(admin, fix.ws, seen)
      : st;
  // (Only once every take's Studio Sound is under way: it's put on clips by
  // their file, and this swaps the file.)
  const swaps = s.sound.length
    ? []
    : land.takes
        .filter((t) => asked.has(t.asset) && t.eyes.state === 'ready')
        .map((t) => ({
          was: t.asset,
          to: { id: t.eyes.asset, name: land.names.get(t.eyes.asset)?.name },
        }));
  const going = land.takes.filter(
    (t) => asked.has(t.asset) && t.eyes.state === 'going',
  ).length;
  const left = s.sound.length + s.eyes.length;
  const back = f.stop ? 0 : waitingTakes(land).length;
  const runs = new Map(land.runs.clean.map((r) => [r.id, r]));
  const at = new Date(now()).toISOString();
  let over = false;
  const saved = await patchEdit(admin, fix, async (edit, content) => {
    const c = content.camFix;
    if (c?.id !== fix.id) return null;
    const clips = edit.clips.map((x) => {
      if (s.started.has(x.asset))
        return { ...x, clean: s.started.get(x.asset) };
      if (s.off.has(x.asset))
        return { ...x, clean: { ...x.clean, off: undefined } };
      const k =
        !x.clean?.id && !x.clean?.err && x.clean?.job
          ? soundState(x.clean, runs.get(x.clean.job))
          : null;
      if (k?.state === 'made') return { ...x, clean: { ...x.clean, id: k.id } };
      if (k?.state === 'failed')
        return {
          ...x,
          clean: { ...x.clean, err: String(k.why).slice(0, 200) },
        };
      return x;
    });
    const changed =
      swaps.length > 0 || clips.some((x, i) => x !== edit.clips[i]);
    const next = swaps.length
      ? await swapped(admin, fix, { ...edit, clips }, swaps)
      : { ...edit, clips };
    // (Waiting to be finished with NVIDIA's irises, or to go in its clips:
    // that's the next look's.)
    const owed =
      plain.length > 0 ||
      (fix.plain &&
        land.takes.some(
          (t) =>
            t.eyes.state === 'nvidia' ||
            (asked.has(t.asset) && t.eyes.state === 'waiting'),
        ));
    // A run no one can read isn't one to wait for.
    const soundGoing = next.clips.some((x) => {
      const k = x.clean;
      return (
        k?.job &&
        !k.id &&
        !k.err &&
        (s.started.get(x.asset)?.job === k.job ||
          GOING.includes(runs.get(k.job)?.status))
      );
    });
    over = tooLong || (!left && !going && !owed && !soundGoing);
    // Saved when something's changed, or now and then to say it's alive:
    // every tab on the canvas hears each save.
    if (
      !changed &&
      !over &&
      !s.failed.length &&
      left === c.left &&
      back === c.back &&
      now() - Date.parse(c.beat || c.at) < BEAT
    )
      return null;
    const failed = s.failed.reduce(keepFail, c.failed || []);
    const camFix = {
      ...c,
      beat: at,
      left,
      back,
      ...(failed.length ? { failed } : {}),
      ...(over ? { over: at } : {}),
      ...(back ? {} : { claim: undefined }),
    };
    return {
      ...(changed ? { edit: next } : {}),
      patch: { camFix: over && !back && !failed.length ? undefined : camFix },
    };
  });
  if (!saved) return false;
  s.started.clear();
  s.off.clear();
  s.failed.length = 0;
  if (swaps.length) await quietCopied(admin, fix.ws, swaps);
  return !over;
}

/** Takes `stuck` (priceCameras'), on NVIDIA's video, their own eyes tried
    again: waiting for a browser once more. */
export const retryOwnEyes = (admin, stuck) =>
  Promise.all(stuck.map((t) => clearBack(admin, t.eyes.job)));

/** A run's own eyes tried again: why they couldn't go back in forgotten. */
async function clearBack(admin, job) {
  const row = take(
    await admin
      .from('generation_jobs')
      .select('usage')
      .eq('id', job)
      .maybeSingle(),
  );
  if (!row?.usage?.backErr) return;
  const { backErr, ...usage } = row.usage;
  take(
    await admin
      .from('generation_jobs')
      .update({ usage, updated_at: new Date().toISOString() })
      .eq('id', job),
  );
}

/** After a take's landed or failed in a tab: how many wait now (`back`), the
    batch gone once nothing's left of it. */
const afterBack = (c, back) => ({
  camFix:
    c.over && !back && !c.failed?.length
      ? undefined
      : { ...c, back, ...(back ? {} : { claim: undefined }) },
});

/* A tab's requests (`action: 'eyeContact'`, op `waiting` and `land`:
   video/eyesQueue.js), as eyeContactRequest has checked who's asking. */
/** op `waiting`: the takes of video edit `nodeId` waiting for a tab, this
    tab's (`tab`) to finish unless another's is at it; `claimed` false when
    another's is. op `land`: run `job`'s take finished in that tab, put in
    its clips; or, with `why`, why it couldn't be. */
export async function eyesBackRequest(admin, user, ws, body) {
  const canvas = body.canvasId;
  if (!uuid(body.nodeId) || typeof (body.tab ?? '') !== 'string')
    throw fail('Invalid eye contact request.');
  const fix = { node: body.nodeId, canvas, ws, user: user.id };
  if (body.op === 'waiting') {
    let takes = [];
    let claimed = true;
    await patchEdit(admin, fix, async (edit, content) => {
      const c = content.camFix;
      takes = [];
      if (!c) return null;
      const at = c.claim && Date.parse(c.claim.at);
      claimed =
        !c.claim || c.claim.tab === body.tab || Date.now() - at > CLAIM_FOR;
      if (!claimed || c.stop) return null;
      const st = await cameraState(admin, ws, edit);
      takes = waitingTakes(st).map((t) => ({
        from: t.eyes.from || t.asset,
        job: t.eyes.job,
        name: t.name,
      }));
      const back = takes.length;
      return {
        patch: {
          camFix: {
            ...c,
            back,
            ...(back
              ? {
                  claim: {
                    tab: String(body.tab).slice(0, 20),
                    at: new Date().toISOString(),
                  },
                }
              : { claim: undefined }),
          },
        },
      };
    });
    return { takes, claimed };
  }
  if (!uuid(body.job)) throw fail('Invalid eye contact request.');
  const job = take(
    await admin
      .from('generation_jobs')
      .select('id,status,usage,model')
      .eq('id', body.job)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!job || job.model !== EYE_MODEL || job.status !== 'completed')
    throw fail('That eye contact run isn’t here.', 404);
  if (body.why) {
    const why = String(body.why).slice(0, 300);
    take(
      await admin
        .from('generation_jobs')
        .update({
          usage: { ...job.usage, backErr: why },
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id),
    );
    await patchEdit(admin, fix, async (edit, content) => {
      const c = content.camFix;
      if (!c) return null;
      const st = await cameraState(admin, ws, edit);
      return { patch: afterBack(c, waitingTakes(st).length) };
    });
    return { failed: true };
  }
  if (!job.usage?.real || !job.usage.asset)
    throw fail('That eye contact video isn’t finished.', 409);
  const to = take(
    await admin
      .from('assets')
      .select('id,name,archived')
      .eq('id', job.usage.asset)
      .eq('workspace_id', ws)
      .maybeSingle(),
  );
  if (!to || to.archived)
    throw fail('That eye contact video isn’t in the library any more.', 404);
  const swaps = [];
  let put = 0;
  await patchEdit(admin, fix, async (edit, content) => {
    const was = [job.usage.from, job.usage.nvidia].filter(
      (id) => id && edit.clips.some((x) => x.asset === id && x.rec === 'cam'),
    );
    swaps.length = 0;
    swaps.push(
      ...was.map((w) => ({ was: w, to: { id: to.id, name: to.name } })),
    );
    put = edit.clips.filter(
      (x) => was.includes(x.asset) && x.rec === 'cam',
    ).length;
    const next = swaps.length ? await swapped(admin, fix, edit, swaps) : edit;
    const c = content.camFix;
    const st = c ? await cameraState(admin, ws, next) : null;
    return {
      ...(swaps.length ? { edit: next } : {}),
      patch: c ? afterBack(c, waitingTakes(st).length) : {},
    };
  });
  if (swaps.length) await quietCopied(admin, ws, swaps);
  return { asset: to.id, clips: put };
}
