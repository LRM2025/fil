import { endOf, isFreeze, trackOf } from './edit.js';
import { fileEnd, timeAt } from './speedMap.js';
import { valueAt } from './keys.js';
import { isKit } from './inserts.js';
import { nothingHeard, quietSpans } from './quiet.js';
import { capOf, getTrack, heardClip, soundsOf } from './captions.js';
import { soundEdit } from './splits.js';

/* How a video edit's sounds play together, worked out once here so the
   preview (player.js) and the export (render.js) put the very same curve
   on each clip's sound:

   - its volume, or its volume keyframes (`keys.vol`, eased as a picture's
     are), faded in from its start and out to its end;
   - music made quieter while someone speaks (ducking): each sound is a
     voice, music or an effect (`role`, or told from what made it and how
     it sounds), and music plays at `duck` of itself (DUCK to start with)
     from a moment before a voice speaks to a moment after, the voices'
     own quiet records (quiet.js) saying when that is, so it comes back up
     between sentences but not between words;
   - the file it's heard from: its own, or the clean sound Studio Sound
     made of it (`clean`, server/cleanVoice.js).

   A clip's loudness is a list of points [timeline time, gain] joined by
   straight lines, as an AudioParam ramps between them. */

const EPS = 1e-6;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r4 = (n) => Math.round(n * 1e4) / 1e4;

/** What a sound can be: [role, label, tip]. */
export const ROLES = [
  ['voice', 'Voice', 'Someone speaking: music goes quieter under it'],
  ['music', 'Music', 'Goes quieter while someone speaks'],
  ['effect', 'Effect', 'Plays as it is, and music stays up under it'],
];
const ROLE_IDS = ROLES.map(([r]) => r);
// What made a file says what it is: music and sound effects from Fil's
// models, voices read from a script.
const MUSIC = /(^|\/)music(\/|_|$)|lyria|suno|udio|stable-audio/i;
const EFFECT = /(^|\/)sound(\/|_|$)|text_to_sound|sfx/i;
const SPEECH = /tts|speech/i;
// A sound with this much of it quiet is someone speaking (people pause
// between phrases); music is hardly ever quiet.
const TALK_QUIET = 0.08;

/** Music under a voice plays at this much of itself to start with (about
    10 dB quieter), going down over ATTACK seconds before the voice and
    back up over RELEASE once it's HOLD past its last word; pauses shorter
    than JOIN keep it down. */
export const DUCK = 0.3;
export const DUCK_RANGE = [0, 0.9];
const ATTACK = 0.25,
  HOLD = 0.15,
  RELEASE = 0.7,
  JOIN = 1;
// Curved stretches (fades, eased keyframes, ducking) are drawn as points
// this far apart.
const STEP = 0.04;

/** Whether clip `c` is heard: a video or sound, on a lane that isn't
    muted, not muted itself, louder than nothing somewhere. */
export function heard(edit, c) {
  // A scene is silent, and a freeze frame (freeze.js).
  if (
    !(c.kind === 'video' || c.kind === 'audio') ||
    c.mute ||
    c.html ||
    !c.asset ||
    isFreeze(c)
  )
    return false;
  const lane = trackOf(edit, c.track);
  if (!lane || lane.mute) return false;
  return volKeys(c) ? c.keys.vol.some(([, v]) => v > 0) : (c.vol ?? 1) > 0;
}
const volKeys = (c) => (c.keys?.vol?.length ? c.keys.vol : null);

/** The file clip `c` is heard from: the clean sound Studio Sound made of
    its file when there is one (and `has(id)`: it can be read here), else
    its own. */
export function soundOf(c, has = () => true) {
  return studioOn(c) && has(c.clean.id) ? c.clean.id : c.asset;
}
/** Whether clip `c` has Studio Sound on: a clean sound made of its file,
    not turned off. An export plays it or stops (render.js settleSounds);
    only the preview plays its recording while the clean one's link comes. */
export const studioOn = (c) =>
  !!(c?.clean?.id && !c.clean.off && c.clean.id !== c.asset);

/** How much of quiet record `rec` is quiet (0–1). */
export function quietShare(rec) {
  if (!rec?.len) return 1;
  let n = 0;
  for (const [a, b] of quietSpans(rec))
    n += Math.max(0, Math.min(b, rec.len) - a);
  return clamp(n / rec.len, 0, 1);
}

// Whether file `id`, a sound or video, is a video known to have nothing to
// hear: no sound track, or one with silence on it. Not measured yet
// (undefined), it could hold anything.
function silentVideo(kind, id, info) {
  if (kind !== 'video') return false;
  const rec = info.quiet?.(id);
  return rec !== undefined && nothingHeard(rec);
}

/** What clip `c` is heard as: 'voice', 'music' or 'effect' (its `role`,
    else told from its file), or null while that isn't known yet (a file
    whose sound hasn't been measured). `info`: `model(asset)` (what made
    it), `words(asset)` (whether its captions have words), `quiet(asset)`
    (its quiet record, null with no sound, undefined until measured). */
export function roleOf(c, info = {}) {
  if (ROLE_IDS.includes(c.role)) return c.role;
  const id = c.asset;
  if (isKit(id)) return 'effect';
  const model = info.model?.(id) || '';
  if (MUSIC.test(model)) return 'music';
  if (EFFECT.test(model)) return 'effect';
  if (SPEECH.test(model) || c.rec || info.words?.(id)) return 'voice';
  // Nothing to hear (a scene rendered silent): no one speaks in it.
  if (silentVideo(c.kind, id, info)) return 'effect';
  // A video made by a model: its sound is the scene's (waves, a street).
  // Any other video (a camera, a screen take, a call) has someone in it.
  if (c.kind === 'video') return model ? 'effect' : 'voice';
  const rec = info.quiet?.(id);
  if (rec === undefined) return null;
  if (rec === null || rec.none) return 'effect';
  return quietShare(rec) >= TALK_QUIET ? 'voice' : 'music';
}

/** The files heard in edit `edit` that captions are made from (captions.js
    soundsOf): each with a clip that can be someone speaking, a voice or not
    known yet (roleOf, with `info`), and any whose words are read already.
    Music and effects aren't, nor is a video with nothing to hear, whatever
    it's set as. */
export function spokenOf(edit, info = {}) {
  const may = new Set();
  for (const c of edit.clips)
    if (
      !may.has(c.asset) &&
      heardClip(edit, c) &&
      !['music', 'effect'].includes(roleOf(c, info))
    )
      may.add(c.asset);
  return soundsOf(edit).filter(
    (s) =>
      info.words?.(s.asset) ||
      (may.has(s.asset) && !silentVideo(s.kind, s.asset, info)),
  );
}

/** The files heard in edit `edit` with something to hear (captions.js
    soundsOf, less the videos with none). */
export function audibleOf(edit, info = {}) {
  return soundsOf(edit).filter((s) => !silentVideo(s.kind, s.asset, info));
}

/** What media store `store` (media.js) knows of edit `edit`'s files, as
    roleOf takes it: what made each, whether its captions have words, and
    its quiet record (asked to be measured unless `measure` is false). */
export function mixInfo(store, edit, { measure = true } = {}) {
  const words = getTrack(capOf(edit)?.file)?.words || null;
  return {
    model: (id) => store.asset?.(id)?.model || '',
    words: (id) => !!words?.[id]?.length,
    quiet: (id) => (measure ? store.quietNow?.(id) : store.quietIf?.(id)),
    // Why a file's sound couldn't be read, and whether a file can be had
    // here (the sound check's: soundCheck.js).
    unread: (id) => store.soundError?.(id) || null,
    has: (id) => !!store.url?.(id),
  };
}

/** How much of itself clip `c` plays at under voices (0–1), or null when
    it isn't made quieter: its `duck` (false never), else DUCK for music. */
export function duckOf(c, role) {
  if (c.duck === false) return null;
  if (typeof c.duck === 'number' && Number.isFinite(c.duck))
    return clamp(c.duck, DUCK_RANGE[0], DUCK_RANGE[1]);
  return role === 'music' ? DUCK : null;
}

/* Stretches of time, [a, b] each. */
function union(list, join = 0) {
  const s = list.filter(([a, b]) => b > a + EPS).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of s) {
    const last = out.at(-1);
    if (last && a <= last[1] + join + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
// Where voice clip `c` speaks on the timeline, from its file's quiet record
// (all of it until that's measured; past the file's end it says nothing).
function talkOf(c, rec) {
  if (rec === null || rec?.none) return [];
  const end = endOf(c);
  if (!rec) return [[c.at, end]];
  // (At its speed as it goes: speedMap.js.)
  const f0 = c.in || 0,
    f1 = fileEnd(c);
  const tl = (f) => c.at + timeAt(c, f);
  const out = [];
  let from = f0;
  for (const [a, b] of quietSpans(rec)) {
    if (b <= f0) continue;
    if (a >= f1) break;
    if (a > from) out.push([tl(from), tl(Math.min(a, f1))]);
    from = Math.max(from, b);
  }
  if (from < Math.min(f1, rec.len))
    out.push([tl(from), tl(Math.min(f1, rec.len))]);
  return out.filter(([a, b]) => b > a + EPS && a < end);
}

/** How edit `edit` sounds together (`info` as roleOf's): `spans`, where
    someone speaks (joined across short pauses), `levels`, each clip made
    quieter under them and how much (clip id → 0–1), `roles` (clip id →
    role), and `key`, which changes when any of that does. */
export function mixPlan(edit, info = {}) {
  // (Each scene's sound where its J and L cuts put it.)
  edit = soundEdit(edit);
  const roles = new Map(),
    levels = new Map();
  const voices = [];
  for (const c of edit?.clips || []) {
    if (!heard(edit, c)) continue;
    const role = roleOf(c, info);
    roles.set(c.id, role);
    const lv = duckOf(c, role);
    if (lv != null) levels.set(c.id, lv);
    else if (role === 'voice') voices.push(c);
  }
  // (Where they speak only matters when something goes quieter under it.)
  const talk = levels.size
    ? voices.flatMap((c) => talkOf(c, info.quiet?.(c.asset)))
    : [];
  const spans = levels.size
    ? union(talk, JOIN).map(([a, b]) => [r4(a), r4(b)])
    : [];
  return { spans, levels, roles, key: JSON.stringify([spans, [...levels]]) };
}
/** An empty plan: nothing made quieter. */
export const NO_MIX = {
  spans: [],
  levels: new Map(),
  roles: new Map(),
  key: '',
};

// How much clip `c` (ducked to `lv`) plays at, at timeline time `t`, under
// the voices in `spans`: down from ATTACK before each, back up after.
function duckAt(spans, lv, t) {
  let g = 1;
  for (const [a, b] of spans) {
    if (a - ATTACK > t) break;
    const up = b + HOLD;
    if (t > up + RELEASE) continue;
    let k;
    if (t < a) k = 1 - (t - (a - ATTACK)) / ATTACK;
    else if (t <= up) k = 0;
    else k = (t - up) / RELEASE;
    g = Math.min(g, lv + (1 - lv) * clamp(k, 0, 1));
  }
  return g;
}

/** Clip `c`'s loudness from timeline time `from` to `to` (within it), as
    points [t, gain] to join with straight lines: its volume or volume
    keyframes, times its fades, times its ducking under `plan`'s voices. */
export function gainPoints(c, plan = NO_MIX, from = c.at, to = endOf(c)) {
  const start = c.at,
    end = endOf(c);
  const a = Math.max(start, from),
    b = Math.min(end, to);
  if (!(b > a)) return [];
  const fi = Math.min(c.fadeIn || 0, c.dur / 2),
    fo = Math.min(c.fadeOut || 0, c.dur / 2);
  const keys = volKeys(c);
  const lv = plan.levels?.get(c.id);
  const spans = lv != null ? plan.spans || [] : [];
  const level = (t) => {
    let k = 1;
    if (fi > 0 && t < start + fi) k = Math.min(k, (t - start) / fi);
    if (fo > 0 && t > end - fo) k = Math.min(k, (end - t) / fo);
    const vol = keys ? valueAt(c, 'vol', t - start) : (c.vol ?? 1);
    return (
      Math.max(0, vol) *
      clamp(k, 0, 1) *
      (spans.length ? duckAt(spans, lv, t) : 1)
    );
  };
  const times = [a, b];
  const curve = (t0, t1) => {
    const x0 = Math.max(a, t0),
      x1 = Math.min(b, t1);
    if (!(x1 > x0)) return;
    times.push(x0, x1);
    for (let t = x0 + STEP; t < x1 - EPS; t += STEP) times.push(t);
  };
  if (fi > 0) curve(start, start + fi);
  if (fo > 0) curve(end - fo, end);
  if (keys) {
    for (let i = 0; i < keys.length; i++) {
      const t0 = start + keys[i][0];
      if (t0 > a && t0 < b) times.push(t0);
      const next = keys[i + 1];
      if (!next) continue;
      const ease = keys[i][2];
      if (ease === 'hold') {
        // Held, then a jump to the next one's.
        const t1 = start + next[0];
        if (t1 - 0.002 > a && t1 - 0.002 < b) times.push(t1 - 0.002);
      } else if (ease !== 'linear') curve(t0, start + next[0]);
    }
  }
  for (const [s, e] of spans) {
    if (s - ATTACK > b) break;
    if (e + HOLD + RELEASE < a) continue;
    curve(s - ATTACK, s);
    times.push(Math.max(a, Math.min(b, e + HOLD)));
    curve(e + HOLD, e + HOLD + RELEASE);
  }
  times.sort((x, y) => x - y);
  const out = [];
  for (const t of times) {
    if (out.length && t - out.at(-1)[0] < 5e-4) continue;
    out.push([t, level(t)]);
  }
  // Its very end, as it is (a fade ends on 0).
  if (out.at(-1)[0] < b - EPS) out.push([b, level(b)]);
  return out;
}

/** Clip `c`'s own volume along it (its keyframes eased; no fades or
    ducking), as points [seconds into it, volume] for the timeline's line. */
export function volPoints(c) {
  const keys = volKeys(c);
  if (!keys)
    return [
      [0, c.vol ?? 1],
      [c.dur, c.vol ?? 1],
    ];
  const ts = [0, c.dur];
  for (let i = 0; i < keys.length; i++) {
    const t0 = keys[i][0];
    ts.push(t0);
    const next = keys[i + 1];
    if (!next) continue;
    if (keys[i][2] === 'hold') ts.push(next[0] - 0.002);
    else if (keys[i][2] !== 'linear')
      for (let t = t0 + STEP; t < next[0] - EPS; t += STEP) ts.push(t);
  }
  const out = [];
  for (const t of ts
    .filter((t) => t >= 0 && t <= c.dur)
    .sort((a, b) => a - b)) {
    if (out.length && t - out.at(-1)[0] < 5e-4) continue;
    out.push([t, valueAt(c, 'vol', t)]);
  }
  return out;
}

/** Points `points` (gainPoints') on AudioParam `g`, `at(t)` turning
    timeline time into the clock's: from the first (everything scheduled
    on it before let go of) when `fresh`, else carrying on from the last
    point scheduled. */
export function putGain(g, points, at, fresh = true) {
  if (!points.length) return;
  let i = 0;
  if (fresh) {
    g.cancelScheduledValues(0);
    g.setValueAtTime(points[0][1], Math.max(0, at(points[0][0])));
    i = 1;
  }
  for (; i < points.length; i++)
    g.linearRampToValueAtTime(points[i][1], Math.max(0, at(points[i][0])));
}
