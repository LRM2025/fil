/* A video edit (VideoEditor.jsx): a canvas's videos, pictures, sounds and
   words as clips on lanes of their kind, played as one video. Lanes run top
   to bottom as the timeline shows them (text, image, video, audio), and a
   lane higher up draws over the ones below it. Times are seconds on the
   edit's timeline: a clip starts `at`, lasts `dur`, and plays its file from
   `in` at `speed`. Kept on the edit's canvas node as `c.timeline`, packed
   small (packEdit): only what isn't the default, rounded. A long edit's
   clips don't fit on a node: they go in a file of their own (keptEdit),
   which the node names. An HTML scene (scene.js) is a video clip with
   `html`, its changes ({ t: words, v: colours }): it plays the scene drawn
   frame by frame (media.js), holding its last frame when the clip runs
   longer than the scene. */

import { SCENE_DUR, sceneHash } from './scene.js';
import { FONT_NAMES } from '../../data/fonts.js';
import { normEffects } from '../effects.js';
import { keptValue, keyableFor } from './keys.js';
import { normalEase } from './eases.js';
import { normAnims } from './anims.js';
import { bendOf } from './paths.js';
import {
  fileAt,
  fileEnd,
  fileSpan,
  rampKeys,
  ramped,
  soundAt,
  timeAt,
} from './speedMap.js';

export const RATIOS = [
  ['16:9', 'Landscape', 16, 9],
  ['9:16', 'Vertical', 9, 16],
  ['1:1', 'Square', 1, 1],
  ['4:5', 'Portrait', 4, 5],
  ['4:3', 'Classic', 4, 3],
  ['21:9', 'Cinema', 21, 9],
];
export const FPS_LIST = [24, 25, 30, 60];
// Shapes (boxes, arrows, blurs, drawings: frame.js drawShape) have lanes
// of their own at the top, over everything (a blur box hides words too),
// there only once one's added; groups' lanes over those (a group draws
// nothing of its own); an edit always has one lane of each of the others
// (BASE_LANES).
export const LANES = ['group', 'shape', 'text', 'image', 'video', 'audio'];
export const BASE_LANES = ['text', 'image', 'video', 'audio'];
export const LANE_LABEL = {
  group: 'Group',
  text: 'Text',
  shape: 'Shape',
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
};
// Kinds that are seen (drawn on the frame), and those that are heard.
export const SEEN = ['text', 'shape', 'image', 'video'];
export const HEARD = ['video', 'audio'];
// How long a picture, words or a shape stay when added, a clip at its
// shortest, and the longest an edit can run (an hour).
export const IMAGE_DUR = 3,
  TEXT_DUR = 3,
  SHAPE_DUR = 3,
  MIN_DUR = 0.1,
  MAX_LEN = 3600;
// An edit holds this many bytes of clips at most (a few thousand clips).
// Up to NODE_BYTES they're kept on its node (canvas items hold 16 KB, and
// the node's own fields need some); past that, in their own file.
export const MAX_BYTES = 1_000_000,
  NODE_BYTES = 8000;
// Times are kept to the millisecond.
const EPS = 1e-3;
/** The most points a pen stroke has (Stage.jsx draws, packClip keeps). */
export const PEN_PTS = 1500;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const r3 = (n) => Math.round(n * 1000) / 1000;
const r1 = (n) => Math.round(n * 10) / 10;
const even = (n) => Math.round(n / 2) * 2;

/** A short id for a clip or lane, not one of `taken`. */
export function shortId(taken = new Set(), size = 5) {
  for (;;) {
    let s = '';
    for (let i = 0; i < size; i++)
      s += 'abcdefghijkmnpqrstuvwxyz23456789'[
        Math.floor((idRun ? idRun() : Math.random()) * 32)
      ];
    if (!taken.has(s)) return s;
  }
}
// Ids from a run of numbers rather than by chance, while `withIds` runs.
let idRun = null;
/** `fn`'s result, every id it made from `seed`: so a lane made by a merge is
    named the same in every tab that makes the merge. */
export function withIds(seed, fn) {
  const was = idRun;
  let a =
    typeof seed === 'number'
      ? seed
      : [...String(seed)].reduce(
          (h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0,
          7,
        );
  idRun = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    idRun = was;
  }
}
const idsOf = (edit) =>
  new Set([...edit.tracks.map((t) => t.id), ...edit.clips.map((c) => c.id)]);

/** The frame an edit of `ratio` draws on: 1080 pixels on its short side. */
export function frameOf(ratio) {
  const r = RATIOS.find((x) => x[0] === ratio) || RATIOS[0];
  const [a, b] = [r[2], r[3]];
  return a >= b
    ? { w: even((1080 * a) / b), h: 1080 }
    : { w: 1080, h: even((1080 * b) / a) };
}
/** The video's size at a resolution (its short side: 720, 1080, 2160). */
export function sizeAt(ratio, short) {
  const f = frameOf(ratio);
  const s = short / 1080;
  return { w: even(f.w * s), h: even(f.h * s) };
}
/** The ratio closest to a `w` × `h` picture's. */
export function closestRatio(w, h) {
  if (!(w > 0 && h > 0)) return '16:9';
  const want = Math.log(w / h);
  let best = RATIOS[0];
  for (const r of RATIOS)
    if (
      Math.abs(Math.log(r[2] / r[3]) - want) <
      Math.abs(Math.log(best[2] / best[3]) - want)
    )
      best = r;
  return best[0];
}

/** A new, empty edit: one lane of each kind. */
export function newEdit({ ratio = '16:9', fps = 30 } = {}) {
  return {
    v: 1,
    ratio,
    fps,
    bg: '#000000',
    tracks: BASE_LANES.map((kind) => ({ id: kind[0] + '1', kind })),
    clips: [],
  };
}

export const endOf = (c) => c.at + c.dur;
/** How long the edit runs: to the end of its last clip. */
export const lengthOf = (edit) =>
  edit.clips.reduce((m, c) => Math.max(m, endOf(c)), 0);
/** Where the scenes (videos and pictures) end, and the sound. */
export const seenEnd = (edit) =>
  edit.clips.filter(isScene).reduce((m, c) => Math.max(m, endOf(c)), 0);
const endIn = (edit, kind) =>
  edit.clips
    .filter((c) => c.kind === kind)
    .reduce((m, c) => Math.max(m, endOf(c)), 0);

export const trackOf = (edit, id) => edit.tracks.find((t) => t.id === id);
export const clipOf = (edit, id) => edit.clips.find((c) => c.id === id);
/** The lanes of `edit` holding only what fills the frame over the story
    (B-roll, Fil's scenes), no graphic shown whole nor a recording (a
    camera has a lane of its own): a set of their ids. */
export function brollLanes(edit) {
  const only = new Map();
  for (const c of edit.clips) {
    if (!(c.kind === 'video' || c.kind === 'image')) continue;
    only.set(
      c.track,
      (only.get(c.track) ?? true) && !!c.ov && c.fit !== 'contain' && !c.rec,
    );
  }
  return new Set([...only].filter(([, ok]) => ok).map(([id]) => id));
}
/** A name given to a lane as it's kept: spaces tidied, up to 40
    characters; none when it's empty, so the lane goes back to its own
    (laneName). */
export const laneLabel = (name) =>
  String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || undefined;
/** A lane's name: its own (any lane renamed, laneLabel), else "Video", then
    "Video 2" for the next one up; a lane of B-roll (brollLanes) "B-roll",
    "B-roll 2". */
export function laneName(edit, track) {
  if (track.name) return track.name;
  const rec = recLaneName(edit, track);
  if (rec) return rec;
  const broll = brollLanes(edit);
  const b = broll.has(track.id);
  const same = edit.tracks.filter((t) =>
    b ? broll.has(t.id) : t.kind === track.kind && !broll.has(t.id),
  );
  const n = same.length - same.indexOf(track);
  return (b ? 'B-roll' : LANE_LABEL[track.kind]) + (n > 1 ? ' ' + n : '');
}
/** A clip's speed (its one speed: with speed keyframes, a ramp, speedMap.js
    has it as it plays), and the longest it can run from where it starts in
    its file (pictures and words: as long as wanted). */
export const speedOf = (c) => c.speed || 1;
/** Whether clip `c` is a freeze frame (freeze.js): one moment of its
    video's file (`freeze`, seconds into it) held still, silent. */
export const isFreeze = (c) => c?.kind === 'video' && Number.isFinite(c.freeze);
export function maxDurOf(c) {
  // A scene holds its last frame as long as wanted, and a freeze frame its
  // one frame.
  if (
    c.html ||
    isFreeze(c) ||
    !(c.kind === 'video' || c.kind === 'audio') ||
    !(c.len > 0)
  )
    return MAX_LEN;
  // (Ramped: as far as its speed takes it to its file's end.)
  if (ramped(c)) return Math.max(MIN_DUR, timeAt(c, c.len));
  return Math.max(MIN_DUR, (c.len - (c.in || 0)) / speedOf(c));
}
/** Where clip `c`'s sound starts in its file: as its picture does, or,
    with a sound offset (`sd`, seconds on the timeline: later, for a camera
    whose picture arrives late; earlier when less than 0), that much before
    (after). The preview (player.js) and the export (render.js) both play
    its sound from here. */
export const soundIn = (c) => soundAt(c, 0);
/** Where clip `c` is in its file at `t` on the timeline (a scene: at most
    its last frame; a freeze frame: its one moment, throughout), at its
    speed there (speedMap.js). */
export function sourceTime(c, t) {
  if (isFreeze(c)) return c.freeze;
  const s = fileAt(c, t - c.at);
  return c.html ? Math.max(0, Math.min(s, (c.len || SCENE_DUR) - 0.02)) : s;
}
/** The file clip `c` plays: its own, or a scene drawn with its changes
    (`scene:<file>#<changes>`, media.js). */
// How long an HTML scene goes in for until its page is read (scene.js).
export const SCENE_LEN = SCENE_DUR;
export const mediaOf = (c) =>
  c?.html && c.asset ? `scene:${c.asset}#${sceneHash(c.html)}` : c?.asset;
export const isSceneId = (id) =>
  typeof id === 'string' && id.startsWith('scene:');

/** Whether `[at, at + dur)` on lane `trackId` is free of clips (but those
    in `skip`). */
export function isFree(edit, trackId, at, dur, skip = new Set()) {
  return !edit.clips.some(
    (c) =>
      c.track === trackId &&
      !skip.has(c.id) &&
      c.at < at + dur - EPS &&
      endOf(c) > at + EPS,
  );
}

/** Edit `edit` with a new lane of `kind`, straight above the others of its
    kind (an overlay draws over them); the edit and the lane's id. */
export function withLane(edit, kind) {
  const id = kind[0] + shortId(idsOf(edit), 4);
  const first = edit.tracks.findIndex((t) => t.kind === kind);
  const i = first < 0 ? laneSlot(edit, kind) : first;
  const tracks = edit.tracks.slice();
  tracks.splice(i, 0, { id, kind });
  return [{ ...edit, tracks }, id];
}
// Where a first lane of `kind` goes, in the lanes' order.
function laneSlot(edit, kind) {
  const rank = LANES.indexOf(kind);
  const i = edit.tracks.findIndex((t) => LANES.indexOf(t.kind) > rank);
  return i < 0 ? edit.tracks.length : i;
}

/** A lane of `kind` for an overlay over `[at, at + dur)`: one free there
    above what it goes over (B-roll, `all` false: the scenes showing then;
    a graphic: every video and picture), so it's seen over them (the
    lowest such), else a new one straight above the highest of them. The
    edit and the lane's id. */
export function overLane(edit, kind, at, dur, all = false) {
  const ix = new Map(edit.tracks.map((t, i) => [t.id, i]));
  const shown = edit.clips.filter(
    (c) =>
      (all ? c.kind === 'video' || c.kind === 'image' : isScene(c)) &&
      c.at < at + dur - EPS &&
      endOf(c) > at + EPS,
  );
  const top = shown.length
    ? Math.min(...shown.map((c) => ix.get(c.track) ?? Infinity))
    : Infinity;
  const ok = edit.tracks.filter(
    (t, i) =>
      t.kind === kind && !t.lock && i < top && isFree(edit, t.id, at, dur),
  );
  if (ok.length) return [edit, ok.at(-1).id];
  if (top === Infinity) return withLane(edit, kind);
  const id = kind[0] + shortId(idsOf(edit), 4);
  const tracks = edit.tracks.slice();
  // Above the highest shown, and above every lane of its kind there.
  const first = tracks.findIndex((t) => t.kind === kind);
  tracks.splice(first >= 0 ? Math.min(top, first) : top, 0, { id, kind });
  return [{ ...edit, tracks }, id];
}

/* Recordings (record.js): a camera's clips go on a lane of their own, over
   every video and picture, named for them ("Camera", "Camera 2"). */
export const REC_LANE = { cam: 'Camera', screen: 'Screen' };
/** The lanes of `edit` holding only recordings of one kind: lane id → what
    they record ('cam'). */
export function recLanes(edit) {
  const only = new Map();
  for (const c of edit.clips) {
    if (c.kind !== 'video' && c.kind !== 'image') continue;
    const was = only.get(c.track);
    only.set(
      c.track,
      was === undefined
        ? REC_LANE[c.rec]
          ? c.rec
          : null
        : was === c.rec
          ? was
          : null,
    );
  }
  return new Map([...only].filter(([, r]) => r));
}
// A lane of recordings' name (recLanes): "Camera", "Camera 2" for the next
// one up; null for any other lane.
function recLaneName(edit, track) {
  const lanes = recLanes(edit);
  const rec = lanes.get(track.id);
  if (!rec) return null;
  const same = edit.tracks.filter((t) => lanes.get(t.id) === rec);
  const n = same.length - same.indexOf(track);
  return REC_LANE[rec] + (n > 1 ? ' ' + n : '');
}
/** A lane for a recording of `rec` over `[at, at + dur)`: one of its kind's
    lanes (recLanes) free there, else a new one above every video and
    picture lane, so it's seen over all of them (a screen's under the
    cameras', which show over it). The edit and the lane's id. */
export function recLane(edit, rec, at, dur) {
  const lanes = recLanes(edit);
  const ok = edit.tracks.filter(
    (t) => lanes.get(t.id) === rec && !t.lock && isFree(edit, t.id, at, dur),
  );
  if (ok.length) return [edit, ok.at(-1).id];
  const id = 'v' + shortId(idsOf(edit), 4);
  const tracks = edit.tracks.slice();
  const top = tracks.findIndex(
    (t) =>
      (t.kind === 'video' || t.kind === 'image') &&
      !(rec !== 'cam' && lanes.get(t.id) === 'cam'),
  );
  tracks.splice(top < 0 ? laneSlot(edit, 'video') : top, 0, {
    id,
    kind: 'video',
  });
  return [{ ...edit, tracks }, id];
}

/** A lane of `kind` with `[at, at + dur)` free: `prefer` if it is, else the
    lowest that is, else a new one. The edit (perhaps with that lane) and
    the lane's id. */
/** A lane of `kind` under everything seen (just above the sound lanes),
    free from `at` for `dur`: one there, else a new one (a glow behind a
    title, drawn before what's over it). */
export function backLane(edit, kind, at, dur) {
  const heard = edit.tracks.findIndex((t) => !SEEN.includes(t.kind));
  const bottom = heard < 0 ? edit.tracks.length : heard;
  const last = edit.tracks[bottom - 1];
  if (
    last &&
    last.kind === kind &&
    !last.lock &&
    isFree(edit, last.id, at, dur)
  )
    return [edit, last.id];
  const id = kind[0] + shortId(idsOf(edit), 4);
  const tracks = edit.tracks.slice();
  tracks.splice(bottom, 0, { id, kind });
  return [{ ...edit, tracks }, id];
}

export function laneFor(edit, kind, at, dur, prefer, skip) {
  const ok = (t) =>
    t && t.kind === kind && !t.lock && isFree(edit, t.id, at, dur, skip);
  const p = prefer && trackOf(edit, prefer);
  if (ok(p)) return [edit, p.id];
  const free = edit.tracks.filter(ok);
  if (free.length) return [edit, free.at(-1).id];
  return withLane(edit, kind);
}

/** A lane of `kind` over clip `c`'s, free from `at` for `dur` seconds:
    the nearest one above it, else a new one straight above it, so what's
    put there shows over the clip (a picture over a camera; the lowest lane
    of its kind can be under it). Sounds, and a clip on a sound lane, take
    laneFor's. */
export function laneOver(edit, kind, c, at, dur) {
  const i = edit.tracks.findIndex((t) => t.id === c.track);
  if (i < 0 || !SEEN.includes(kind) || !SEEN.includes(edit.tracks[i].kind))
    return laneFor(edit, kind, at, dur);
  for (let k = i - 1; k >= 0; k--) {
    const t = edit.tracks[k];
    if (t.kind === kind && !t.lock && !t.hide && isFree(edit, t.id, at, dur))
      return [edit, t.id];
  }
  const lane = kind[0] + shortId(idsOf(edit), 4);
  const tracks = edit.tracks.slice();
  tracks.splice(i, 0, { id: lane, kind });
  return [{ ...edit, tracks }, lane];
}

/** What a canvas item becomes on the timeline: `{ kind: 'video' | 'image'
    | 'audio' | 'text' | 'shape', asset, node, name, len (seconds), w, h,
    text }`. An inserted one (inserts.js) also brings its fields (`set`),
    and `ov` when it plays over the story (B-roll, a graphic) instead of
    being a scene in it. */
function clipFrom(item, id, track, at, dur) {
  const c = { id, track, kind: item.kind, at: r3(at), dur: r3(dur) };
  if (item.name) c.name = String(item.name).slice(0, 60);
  if (item.node) c.node = item.node;
  if (item.kind === 'text') {
    c.text = String(item.text || 'Title').slice(0, 280);
    Object.assign(c, TEXT_STYLES.title.set);
    return c;
  }
  if (item.kind === 'shape') return Object.assign(c, SHAPE_BASE, item.set);
  c.asset = item.asset;
  // A recording's clean sound (recNode.js takeAsClip).
  if (item.clean) c.clean = item.clean;
  if (item.html) c.html = typeof item.html === 'object' ? item.html : {};
  if (item.len > 0) c.len = r3(item.len);
  if (item.w > 0 && item.h > 0) c.ar = r3(item.w / item.h);
  // Pictures come in slowly closing in, so a run of them isn't still (an
  // overlay brings its own).
  if (item.kind === 'image' && !item.ov) c.motion = 'in';
  if (item.ov) c.ov = true;
  // A recording (record.js), a placeholder until it's recorded.
  if (item.rec) c.rec = item.rec;
  // What it records again (rerecord.js).
  if (item.rr) c.rr = item.rr;
  if (item.set) Object.assign(c, item.set);
  return c;
}
/** A new shape's fields (frame.js drawShape): what it is, its size in frame
    pixels, its fill, its line and corners. */
export const SHAPE_BASE = { shape: 'rect', w: 640, h: 360 };

/** Edit `edit` with canvas items added, as a story: videos and pictures one
    after another as scenes (in the order given), from `at` or after the
    last scene, each on its own kind's lane; sounds from the start (or
    after the last sound), stopping with the scenes and fading out; words
    over the scenes added with them, one each, or one after another. The
    edit and the new clips' ids. */
export function addItems(edit, items, { at } = {}) {
  const ids = [];
  const take = (kind) => items.filter((it) => it.kind === kind);
  const scenes = items.filter(
    (it) => it.kind === 'video' || it.kind === 'image',
  );
  let e = edit;
  const placed = [];
  let t = at ?? seenEnd(edit);
  for (const it of scenes) {
    const dur =
      it.kind === 'video'
        ? Math.min(it.len > 0 ? it.len : 5, MAX_LEN)
        : IMAGE_DUR;
    let lane;
    [e, lane] = laneFor(e, it.kind, t, dur);
    const c = clipFrom(it, shortId(idsOf(e)), lane, t, dur);
    e = { ...e, clips: [...e.clips, c] };
    placed.push(c);
    ids.push(c.id);
    t += dur;
  }
  const end = seenEnd(e);
  let s = at ?? endIn(e, 'audio');
  for (const it of take('audio')) {
    let dur = Math.min(it.len > 0 ? it.len : 10, MAX_LEN);
    let fadeOut = 0;
    // Music longer than the scenes stops with them, fading out.
    if (end > 0 && s < end && s + dur > end + EPS && end - s >= 1) {
      dur = end - s;
      fadeOut = Math.min(1.5, dur / 4);
    }
    let lane;
    [e, lane] = laneFor(e, 'audio', s, dur);
    const c = clipFrom(it, shortId(idsOf(e)), lane, s, dur);
    if (fadeOut) c.fadeOut = r3(fadeOut);
    e = { ...e, clips: [...e.clips, c] };
    ids.push(c.id);
    s += dur;
  }
  let w = at ?? (placed.length ? placed[0].at : endIn(e, 'text'));
  take('text').forEach((it, i) => {
    const over = placed[i];
    const from = over ? over.at : w;
    const dur = over ? over.dur : TEXT_DUR;
    let lane;
    [e, lane] = laneFor(e, 'text', from, dur);
    const c = clipFrom(it, shortId(idsOf(e)), lane, from, dur);
    e = { ...e, clips: [...e.clips, c] };
    ids.push(c.id);
    w = from + dur;
  });
  return [e, ids];
}

/** Edit `edit` with one clip of `item` at `at` on lane `trackId` (or the
    first free lane of its kind): the edit and the clip's id. */
export function addItemAt(edit, item, at, trackId) {
  let dur =
    item.kind === 'video' || item.kind === 'audio'
      ? Math.min(item.len > 0 ? item.len : 5, MAX_LEN)
      : item.kind === 'image'
        ? IMAGE_DUR
        : item.kind === 'shape'
          ? SHAPE_DUR
          : TEXT_DUR;
  // An insert's own length (B-roll: a few seconds of its file).
  // (A placeholder to record into, as long as it says.)
  if (item.dur > 0)
    dur =
      (item.kind === 'video' || item.kind === 'audio') && !item.rec
        ? Math.min(dur, item.dur)
        : Math.min(item.dur, MAX_LEN);
  // On the millisecond at or before `at`, so one added at a frame (the
  // playhead's, 5.0667 s) is seen on it, not from a hair after (5.067).
  const start = Math.floor(Math.max(0, at) * 1000 + 1e-3) / 1000;
  // Music longer than the scenes stops with them, fading out (its end can
  // be pulled out again, as far as the file goes). A sound effect plays
  // whole.
  const end = seenEnd(edit);
  let fadeOut = 0;
  if (
    item.kind === 'audio' &&
    !item.sfx &&
    !item.rec &&
    end > 0 &&
    start < end &&
    start + dur > end + EPS &&
    end - start >= 1
  ) {
    dur = end - start;
    fadeOut = Math.min(1.5, dur / 4);
  }
  // B-roll over the scenes; a graphic (a picture shown whole) over it too.
  // A recording on a lane of its own (one of its kind when dropped there).
  let [e, lane] =
    item.rec &&
    item.kind !== 'audio' &&
    recLanes(edit).get(trackId) !== item.rec
      ? recLane(edit, item.rec, start, dur)
      : item.ov && !trackId
        ? overLane(edit, item.kind, start, dur, item.set?.fit === 'contain')
        : item.back && !trackId
          ? backLane(edit, item.kind, start, dur)
          : laneFor(edit, item.kind, start, dur, trackId);
  const c = clipFrom(item, shortId(idsOf(e)), lane, start, dur);
  if (fadeOut) c.fadeOut = r3(fadeOut);
  if (item.style) Object.assign(c, TEXT_STYLES[item.style]?.set);
  if (item.kind === 'text' && item.set) Object.assign(c, item.set);
  const next = { ...e, clips: [...e.clips, c] };
  // A screen with a camera (record.js): the camera over it, as long.
  if (item.cam) {
    const [withCam, camId] = addItemAt(next, item.cam, start, null);
    return [patchClip(withCam, camId, { dur: c.dur }), c.id];
  }
  return [next, c.id];
}

/** Edit `edit` with clip `id` changed by `patch`. */
export const patchClip = (edit, id, patch) => ({
  ...edit,
  clips: edit.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
});
/** Edit `edit` with lane `id` changed by `patch`. */
export const patchTrack = (edit, id, patch) => ({
  ...edit,
  tracks: edit.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});
/** Where lane `id` may be put, `[first, last]`, each a place between
    lanes (0 above the top one, as many as there are lanes under the
    bottom one): lanes that are seen stay above the sound lanes, and sound
    lanes below them (a group's lane goes among those seen: what's on the
    lane above a lane can be its clips' matte, trackMattes.js). */
export function laneRoom(edit, id) {
  const n = edit.tracks.length;
  const t = trackOf(edit, id);
  if (!t) return [0, n];
  const heard = (x) => x.kind === 'audio';
  if (heard(t)) return [edit.tracks.findLastIndex((x) => !heard(x)) + 1, n];
  const first = edit.tracks.findIndex(heard);
  return [0, first < 0 ? n : first];
}
/** Edit `edit` with lane `id` put at place `at` (between lanes, 0 the
    top; kept to laneRoom), so it draws over the lanes under it and under
    those above. */
export function moveLane(edit, id, at) {
  const from = edit.tracks.findIndex((t) => t.id === id);
  if (from < 0) return edit;
  const [lo, hi] = laneRoom(edit, id);
  const p = clamp(Math.round(at), lo, hi);
  const to = p > from ? p - 1 : p;
  if (to === from) return edit;
  const tracks = edit.tracks.slice();
  tracks.splice(to, 0, ...tracks.splice(from, 1));
  return { ...edit, tracks };
}

/** Edit `edit` with scene `id` (a video or a picture) showing `item`'s
    file instead (`{ kind, asset, node, name, len, w, h }`, as addItems
    takes): it keeps its place and length, where it sits on the frame, its
    size, crop, keyframes, motion, animations and transition, and plays
    the new file from its start (`keepIn`: from where it played the old
    one, when the new video is long enough for that). A video too short for
    it shortens it, the scenes after it moving up. A picture that becomes a
    video (or a video a picture) goes onto a lane of that kind at the same
    time (B-roll over the story still). An HTML scene (a picture turned
    into motion design) moves itself, so a picture's slow close-in doesn't
    go with it. */
export function replaceMedia(edit, id, item, { keepIn = false } = {}) {
  const c = clipOf(edit, id);
  // A scene, or a video or picture over the story (B-roll).
  const seen = (x) => x?.kind === 'video' || x?.kind === 'image';
  if (!seen(c) || !seen(item) || !item.asset) return edit;
  const x = { ...c, kind: item.kind, asset: item.asset };
  // (A freeze frame of another file plays it: its frame was the old file's.)
  for (const k of ['name', 'node', 'in', 'len', 'ar', 'html', 'freeze'])
    delete x[k];
  if (item.html) x.html = typeof item.html === 'object' ? item.html : {};
  if (item.name) x.name = String(item.name).slice(0, 60);
  if (item.node) x.node = item.node;
  // Studio Sound is its file's: another file doesn't play its clean sound.
  if (item.asset !== c.asset) delete x.clean;
  if (item.clean) x.clean = item.clean;
  if (item.kind === 'video' && item.len > 0) x.len = r3(item.len);
  if (
    keepIn &&
    c.kind === 'video' &&
    !c.html &&
    !item.html &&
    c.in > 0 &&
    x.len > 0 &&
    fileEnd(c) <= x.len + EPS
  )
    x.in = c.in;
  // A picture isn't heard, nor sped up.
  if (item.kind === 'image')
    for (const k of ['speed', 'vol', 'fadeIn', 'fadeOut', 'mute']) delete x[k];
  if (item.html) for (const k of ['motion', 'amount']) delete x[k];
  // Nor does a picture or an HTML scene ramp (keys.js keyableFor): its
  // speed keyframes go.
  if ((item.kind === 'image' || item.html) && x.keys?.speed) {
    const { speed, ...keys } = x.keys;
    x.keys = Object.keys(keys).length ? keys : undefined;
    if (!x.keys) delete x.keys;
  }
  if (item.w > 0 && item.h > 0) x.ar = r3(item.w / item.h);
  // A camera lifted out of a recording (lift.js), another file in its place:
  // a camera like any other now, as big as it was, showing that file's middle,
  // heard.
  if (c.lifted) {
    const crop = c.crop || c.lifted;
    const was =
      ((c.ar > 0 ? c.ar : 16 / 9) * (crop[2] - crop[0])) /
      Math.max(1e-3, crop[3] - crop[1]);
    const ar = item.w > 0 && item.h > 0 ? item.w / item.h : 0;
    for (const k of ['lifted', 'lf', 'mute', 'crop']) delete x[k];
    if (ar > 0 && Math.abs(ar / was - 1) >= 0.01)
      x.crop =
        ar > was
          ? [r3((1 - was / ar) / 2), 0, r3((1 + was / ar) / 2), 1]
          : [0, r3((1 - ar / was) / 2), 1, r3((1 + ar / was) / 2)];
  }
  // ...and a recording with a camera lifted out: the new file has none.
  if (c.lift) {
    if (c.lift.away && c.lift.was) x.crop = c.lift.was;
    else if (c.lift.away) delete x.crop;
    delete x.lift;
    delete x.lf;
  }
  let e = { ...edit, clips: edit.clips.filter((o) => o.id !== id) };
  if (x.kind !== c.kind && x.ov)
    [e, x.track] = overLane(e, x.kind, x.at, x.dur, x.fit === 'contain');
  else if (x.kind !== c.kind) {
    // A scene stays where it was among the lanes, under what played over
    // it (its B-roll, a graphic): a free lane of its new kind there or
    // below, else a new one just above its old one (one on top had hid
    // the B-roll).
    const at = e.tracks.findIndex((t) => t.id === c.track);
    const below = e.tracks
      .slice(Math.max(0, at))
      .find(
        (t) => t.kind === x.kind && !t.lock && isFree(e, t.id, x.at, x.dur),
      );
    if (below) x.track = below.id;
    else {
      const lane = x.kind[0] + shortId(idsOf(e), 4);
      const tracks = e.tracks.slice();
      tracks.splice(Math.max(0, at), 0, { id: lane, kind: x.kind });
      e = { ...e, tracks };
      x.track = lane;
    }
  }
  e = { ...e, clips: edit.clips.map((o) => (o.id === id ? x : o)) };
  const most = maxDurOf(x);
  return x.dur > most + EPS ? trimStory(e, id, 'end', x.at + most) : e;
}

/** The video and picture clips of `edit` showing file `asset`, but those
    on a locked lane. */
export const clipsShowing = (edit, asset) =>
  edit.clips.filter(
    (c) =>
      c.asset === asset &&
      (c.kind === 'video' || c.kind === 'image') &&
      !c.lifted &&
      !trackOf(edit, c.track)?.lock,
  );

/** Edit `edit` with every clip showing file `asset` (clipsShowing)
    showing `item`'s instead (replaceMedia): one recording cut into many
    clips, a new take of it dropped in. Each keeps its crop, size, timing
    and keyframes, and plays the new video from where it played the old
    one when it's long enough for that. */
export function replaceEverywhere(edit, asset, item) {
  let e = edit;
  for (const c of clipsShowing(edit, asset))
    e = replaceMedia(e, c.id, item, { keepIn: true });
  return e;
}

/** Edit `edit` with clips `ids` moved by `dt` seconds (none before 0), and
    each onto lane `to[id]` when given and of its kind. A clip that would
    cover another goes to a free lane of its kind (a new one if need be). */
export function moveClips(edit, ids, dt, to = {}) {
  const set = new Set(withMembers(edit, ids));
  const moving = edit.clips.filter((c) => set.has(c.id));
  if (!moving.length) return edit;
  const least = Math.min(...moving.map((c) => c.at));
  const d = Math.max(dt, -least);
  let e = { ...edit, clips: edit.clips.filter((c) => !set.has(c.id)) };
  for (const c of moving) {
    const at = r3(c.at + d);
    const want = trackOf(edit, to[c.id])?.kind === c.kind ? to[c.id] : c.track;
    let lane;
    [e, lane] = laneFor(e, c.kind, at, c.dur, want);
    e = { ...e, clips: [...e.clips, { ...c, at, track: lane }] };
  }
  return { ...e, clips: inOrder(edit, e.clips) };
}
// Clips in the order they were, new ones last.
function inOrder(edit, clips) {
  const rank = new Map(edit.clips.map((c, i) => [c.id, i]));
  return clips
    .slice()
    .sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
}

/** Clip `c`'s start or end (`side`: 'start' | 'end') moved to `t`: the
    other end stays, and a video or sound can't run past its file's ends.
    `room`: how far it may go without covering a neighbour on its lane. */
export function trimmed(c, side, t, room = [0, MAX_LEN]) {
  // (A placeholder still to be recorded has no file to run out of, nor a
  // freeze frame, one frame of its file for as long as it lasts.)
  const timed =
    (c.kind === 'video' && !!c.asset && !isFreeze(c)) || c.kind === 'audio';
  if (side === 'start') {
    const end = endOf(c);
    let at = clamp(t, room[0], end - MIN_DUR);
    // Not before the file's start.
    if (timed) at = Math.max(at, c.at + timeAt(c, 0));
    const into = fileAt(c, at - c.at);
    const out = { ...c, at: r3(at), dur: r3(end - at) };
    if (timed || (c.in && !isFreeze(c))) out.in = r3(Math.max(0, into));
    if (!out.in) delete out.in;
    return withinKeys(out, c.at - at);
  }
  const most = Math.min(c.at + maxDurOf(c), room[1]);
  const end = clamp(t, c.at + MIN_DUR, Math.max(c.at + MIN_DUR, most));
  return { ...c, dur: r3(end - c.at) };
}
// Keyframes (times from the clip's start) kept in place on the timeline
// when its start moves by `shift`.
function withinKeys(c, shift) {
  if (!c.keys || !shift) return c;
  const moved = Object.fromEntries(
    Object.entries(c.keys).map(([p, list]) => [
      p,
      list.map(([t, ...rest]) => [r3(t + shift), ...rest]),
    ]),
  );
  return cutKeys({ ...c, keys: moved }, 0, c.dur);
}
/** Clip `c`'s keyframes for a clip starting at `at` instead (a take placed
    again, or a piece of it `dur` long), each where it is on the timeline;
    undefined with none. */
export function keysInPlace(c, at, dur) {
  if (!c.keys) return undefined;
  const moved = Object.fromEntries(
    Object.entries(c.keys).map(([p, list]) => [
      p,
      list.map(([t, ...rest]) => [r3(t + c.at - at), ...rest]),
    ]),
  );
  return dur > 0 ? cutKeys({ keys: moved }, 0, dur).keys : moved;
}
/** How far clip `id` can stretch on its lane: from the end of the clip
    before it to the start of the one after. */
export function roomOf(edit, id) {
  const c = clipOf(edit, id);
  let lo = 0,
    hi = MAX_LEN;
  for (const o of edit.clips) {
    if (o.id === id || o.track !== c.track) continue;
    if (endOf(o) <= c.at + EPS) lo = Math.max(lo, endOf(o));
    else if (o.at >= endOf(c) - EPS) hi = Math.min(hi, o.at);
  }
  return [lo, hi];
}
/** Edit `edit` with clip `id`'s `side` trimmed to `t`. */
export function trimClip(edit, id, side, t) {
  const c = clipOf(edit, id);
  if (!c) return edit;
  const next = trimmed(c, side, t, roomOf(edit, id));
  return { ...edit, clips: edit.clips.map((o) => (o.id === id ? next : o)) };
}

/** Edit `edit` with clips `ids` (or every clip under `t`, but on locked
    lanes) cut in two at `t`; the edit and the right halves' ids. */
export function splitClips(edit, ids, t) {
  // A group's layers are split, the group spanning them still; a camera lifted
  // out of a recording and the recording together (lift.js).
  const pick = ids?.length
    ? new Set(withLifted(edit, withMembers(edit, ids)))
    : null;
  const taken = idsOf(edit);
  const made = [];
  const clips = [];
  for (const c of edit.clips) {
    const cut =
      c.kind !== 'group' &&
      (pick ? pick.has(c.id) : !trackOf(edit, c.track)?.lock) &&
      t > c.at + MIN_DUR - EPS &&
      t < endOf(c) - MIN_DUR + EPS;
    if (!cut) {
      clips.push(c);
      continue;
    }
    const left = { ...c, dur: r3(t - c.at) };
    const right = trimmed({ ...c, id: shortId(taken) }, 'start', t);
    taken.add(right.id);
    made.push(right.id);
    // The first half keeps how it comes in, the second how it goes out, and
    // each its own keyframes.
    delete left.anOut;
    delete left.fadeOut;
    delete right.anIn;
    delete right.fadeIn;
    delete right.trans;
    delete right.split;
    clips.push(cutKeys(left, 0, left.dur), right);
  }
  return [{ ...edit, clips }, made];
}
// Clip `c`'s keyframes from `from` to `to` (seconds into it), with the
// nearest one past each edge kept too, so it moves as it did up to them
// (else what comes after the last kept key jumps).
function cutKeys(c, from, to) {
  if (!c.keys) return c;
  const keys = {};
  for (const [p, list] of Object.entries(c.keys)) {
    const before = list.filter(([t]) => t < from - EPS).at(-1);
    const after = list.find(([t]) => t > to + EPS);
    const kept = [
      ...(before ? [before] : []),
      ...list.filter(([t]) => t >= from - EPS && t <= to + EPS),
      ...(after ? [after] : []),
    ];
    if (kept.length) keys[p] = kept;
  }
  return { ...c, keys: Object.keys(keys).length ? keys : undefined };
}

/** Edit `edit` without clips `ids`. `ripple`: true closes the gaps they
    leave on their lanes (what comes after on the lane moves back);
    'scenes' closes up the story where a scene was cut out of it (scenes
    meeting end to start, magnetic), and leaves other gaps. `attached`:
    when it closes up, a scene takes what plays during it with it
    (attachedTo), whose lanes close up by the scene's length. */
export function removeClips(edit, ids, { ripple, attached } = {}) {
  // (A locked lane's clips stay; a group's layers go with it.)
  ids = withMembers(edit, ids).filter(
    (id) => !trackOf(edit, clipOf(edit, id)?.track)?.lock,
  );
  const carried = attached && ripple ? carriedBy(edit, ids) : new Map();
  const set = new Set([...ids, ...carried.keys()]);
  const gone = edit.clips.filter((c) => set.has(c.id));
  let next = { ...edit, clips: edit.clips.filter((c) => !set.has(c.id)) };
  // Scenes cut out of the story: it closes up, every lane with it (words
  // and sound after them too, the music ending with them).
  const closed = new Set();
  for (const g of gone.filter(isScene).sort((a, b) => b.at - a.at))
    if (ripple && inStory(edit, g)) {
      next = rippleFrom(
        next,
        endOf(g),
        -g.dur,
        new Set(),
        seenEnd({ ...next, clips: [...next.clips, g] }),
      );
      closed.add(g.id);
    }
  if (ripple === 'scenes') return next;
  if (ripple) {
    // Then what's left: each lane once for each stretch taken out of it
    // (what a closed-up scene carried went with it).
    const holes = new Map();
    for (const g of gone) {
      if (
        closed.has(g.id) ||
        (carried.has(g.id) &&
          gone.some(
            (s) =>
              closed.has(s.id) &&
              s.at <= carried.get(g.id).at + EPS &&
              endOf(s) > carried.get(g.id).at,
          ))
      )
        continue;
      const { at, dur } = carried.get(g.id) || g;
      holes.set(`${g.track} ${at}`, { track: g.track, at, dur });
    }
    for (const h of [...holes.values()].sort((a, b) => b.at - a.at))
      next = {
        ...next,
        clips: next.clips.map((c) =>
          c.track === h.track && c.at >= h.at + h.dur - EPS
            ? { ...c, at: r3(Math.max(0, c.at - h.dur)) }
            : c,
        ),
      };
  }
  return next;
}

/* What plays during a scene goes with it when it's deleted or moved, as
   Final Cut's connected clips do: sound, words, B-roll, graphics and shapes
   more than half of which play during it (or during scenes deleted with
   it, end to start), starting and ending within ATTACH seconds of it. A
   voiceover goes with its scene; music and words running across other
   scenes stay, and so does a sound set on the cut; locked lanes too. */
export const ATTACH = 1;
// Clips (not `ids`) that scenes `ids` carry, each with the stretch of
// scenes it plays during ({ at, dur }).
function carriedBy(edit, ids) {
  const set = new Set(ids);
  const spans = [];
  for (const s of edit.clips
    .filter((c) => set.has(c.id) && isScene(c))
    .sort((a, b) => a.at - b.at)) {
    const last = spans.at(-1);
    if (last && s.at <= last.end + EPS) last.end = Math.max(last.end, endOf(s));
    else spans.push({ at: s.at, end: endOf(s) });
  }
  const out = new Map();
  if (!spans.length) return out;
  for (const c of edit.clips) {
    if (set.has(c.id) || isScene(c) || trackOf(edit, c.track)?.lock) continue;
    const s = spans.find(
      (x) =>
        c.at >= x.at - ATTACH - EPS &&
        endOf(c) <= x.end + ATTACH + EPS &&
        2 * (Math.min(endOf(c), x.end) - Math.max(c.at, x.at)) > c.dur + EPS,
    );
    if (s) out.set(c.id, { at: s.at, dur: r3(s.end - s.at) });
  }
  return out;
}
/** Clips (not `ids`) that play during scenes `ids`, deleted with them
    (removeClips' `attached`) and moved with them (insertScenes' `riders`). */
export const attachedTo = (edit, ids) => [...carriedBy(edit, ids).keys()];

/* The story: videos and pictures meeting end to start, on any lane, play
   as one run of scenes, and are magnetic. Trimming a scene's end moves
   the ones after it with it; trimming the start of one that follows
   another keeps it against that one; cutting one out closes up; and a
   scene dropped over another goes in at the nearest cut, the rest making
   room. Words and sound that start after the change move with it, and
   whatever ran to the end of the scenes (the music) still does. What
   started before it and now has what moved up running into it on its lane
   (a voiceover longer than its scene now is) goes to a lane of its own, so
   neither hides the other. */
export const isScene = (c) =>
  (c.kind === 'video' || c.kind === 'image') && !c.ov;
const scenesIn = (edit) => edit.clips.filter(isScene);
/** Whether a scene starts where clip `c` ends, or ends where it starts. */
export const gluedAfter = (edit, c) =>
  scenesIn(edit).some((o) => o.id !== c.id && Math.abs(o.at - endOf(c)) < EPS);
export const gluedBefore = (edit, c) =>
  scenesIn(edit).some((o) => o.id !== c.id && Math.abs(endOf(o) - c.at) < EPS);
/** Whether scene `c` is part of a run of scenes (or starts the video). */
export const inStory = (edit, c) =>
  isScene(c) && (c.at < EPS || gluedBefore(edit, c) || gluedAfter(edit, c));

/** Edit `edit` with everything that starts at `t` or later moved by
    `delta` seconds (but `skip`), and what ran to the scenes' end (`end`,
    the music, words over it all) ending with them still; not the last
    scene ending at `t`, which scenes go in after. Moved earlier, what
    they now run into on their lane goes to another (aside). */
export function rippleFrom(
  edit,
  t,
  delta,
  skip = new Set(),
  end = seenEnd(edit),
) {
  if (!delta) return edit;
  const moved = new Set();
  const next = {
    ...edit,
    clips: edit.clips.map((c) => {
      if (skip.has(c.id) || trackOf(edit, c.track)?.lock) return c;
      if (c.at >= t - EPS) {
        moved.add(c.id);
        return { ...c, at: r3(Math.max(0, c.at + delta)) };
      }
      if (
        end > 0 &&
        Math.abs(endOf(c) - end) < EPS &&
        endOf(c) >= t - EPS &&
        !(isScene(c) && endOf(c) < t + EPS)
      ) {
        const dur = r3(Math.max(MIN_DUR, Math.min(maxDurOf(c), c.dur + delta)));
        return { ...c, dur };
      }
      return c;
    }),
  };
  return delta < 0 ? aside(next, moved, skip) : next;
}
// Clips (but `moved` and `skip`) that clips `moved` now cover on their
// lane, each onto a free lane of its kind where it is: B-roll still over
// the story, and one on a hidden or muted lane onto one that's the same.
function aside(edit, moved, skip) {
  let e = edit;
  // The moved clips of each lane by start, with the latest end so far:
  // whether they cover a clip is a search, not a look at every clip for
  // each (dragging a scene on a long edit did that every move). They stay
  // where they are meanwhile; only what they cover moves.
  const lanes = new Map();
  for (const o of edit.clips)
    if (moved.has(o.id))
      (lanes.get(o.track) || lanes.set(o.track, []).get(o.track)).push(o);
  for (const list of lanes.values()) {
    list.sort((a, b) => a.at - b.at);
    let most = -Infinity;
    list.ends = list.map((o) => (most = Math.max(most, endOf(o))));
  }
  const hit = (c) => {
    const list = lanes.get(c.track);
    if (!list) return false;
    // Those starting before it ends: does any end after it starts?
    const end = endOf(c) - EPS;
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (list[m].at < end) lo = m + 1;
      else hi = m;
    }
    return lo > 0 && list.ends[lo - 1] > c.at + EPS;
  };
  const list = edit.clips
    .filter(
      (c) =>
        !moved.has(c.id) && !skip.has(c.id) && !trackOf(edit, c.track)?.lock,
    )
    .sort((a, b) => a.at - b.at);
  for (const c of list) {
    if (!hit(c)) continue;
    const was = trackOf(e, c.track) || {};
    const rest = { ...e, clips: e.clips.filter((o) => o.id !== c.id) };
    let lane;
    if (c.ov)
      [e, lane] = overLane(rest, c.kind, c.at, c.dur, c.fit === 'contain');
    else {
      const like = rest.tracks.filter(
        (x) =>
          x.kind === c.kind &&
          !x.lock &&
          !x.hide === !was.hide &&
          !x.mute === !was.mute &&
          isFree(rest, x.id, c.at, c.dur),
      );
      if (like.length) [e, lane] = [rest, like.at(-1).id];
      else {
        [e, lane] = withLane(rest, c.kind);
        if (was.hide || was.mute)
          e = patchTrack(e, lane, {
            hide: was.hide || undefined,
            mute: was.mute || undefined,
          });
      }
    }
    e = { ...e, clips: inOrder(edit, [...e.clips, { ...c, track: lane }]) };
  }
  return e;
}
/** Clips that `next` has on another lane than `prev` at the same time,
    with something now on their old lane there: what a ripple put aside
    (rippleFrom), and what's now on their old lane. */
export function putAside(prev, next) {
  const was = new Map(prev.clips.map((c) => [c.id, c]));
  const out = [];
  for (const c of next.clips) {
    const p = was.get(c.id);
    if (
      !p ||
      p.track === c.track ||
      Math.abs(p.at - c.at) > EPS ||
      Math.abs(p.dur - c.dur) > EPS
    )
      continue;
    const by = next.clips.find(
      (o) =>
        o.track === p.track && o.at < endOf(c) - EPS && endOf(o) > c.at + EPS,
    );
    if (by) out.push({ clip: c, by });
  }
  return out;
}

/** Edit `edit` with clip `id`'s `side` trimmed to `t`, the story kept
    together: a scene with another after it pushes or pulls the rest; one
    that follows another stays against it, its file starting later or
    earlier. Anything else trims as trimClip. */
export function trimStory(edit, id, side, t) {
  const c = clipOf(edit, id);
  if (!c) return edit;
  const end = seenEnd(edit);
  if (isScene(c) && side === 'end' && gluedAfter(edit, c)) {
    const dur = r3(clamp(t - c.at, MIN_DUR, maxDurOf(c)));
    const delta = dur - c.dur;
    const next = rippleFrom(edit, endOf(c), delta, new Set([id]), end);
    return {
      ...next,
      clips: next.clips.map((o) => (o.id === id ? { ...o, dur } : o)),
    };
  }
  // (The video's first scene too: trimmed, it stays at the start, rather
  // than leaving black before it.)
  if (isScene(c) && side === 'start' && (gluedBefore(edit, c) || c.at < EPS)) {
    const timed = c.kind === 'video' && !isFreeze(c);
    // Later into its file (or earlier, back to its start), where it is.
    let delta = clamp(
      t - c.at,
      timed ? timeAt(c, 0) : -MAX_LEN,
      c.dur - MIN_DUR,
    );
    if (!timed) delta = Math.min(delta, c.dur - MIN_DUR);
    const moved = withinKeys(
      {
        ...c,
        dur: r3(c.dur - delta),
        ...(timed
          ? { in: r3(Math.max(0, fileAt(c, delta))) || undefined }
          : {}),
      },
      -delta,
    );
    if (!moved.in) delete moved.in;
    const next = rippleFrom(edit, endOf(c), -delta, new Set([id]), end);
    return { ...next, clips: next.clips.map((o) => (o.id === id ? moved : o)) };
  }
  return trimClip(edit, id, side, t);
}

/** Edit `edit` with clips `ids` (the picked ones at `t`, else the scene
    showing there) trimmed to the playhead `t`: `side` 'start' cuts what
    comes before it, 'end' what comes after (Premiere's Q and W, Final
    Cut's ⌥[ and ⌥]). A scene in the story closes up, so what was at the
    playhead is at its start now; the edit and where the playhead goes
    (null: nothing to trim). */
export function trimAt(edit, ids, t, side) {
  const under = (c) =>
    c &&
    c.kind !== 'group' &&
    !trackOf(edit, c.track)?.lock &&
    t > c.at + MIN_DUR - EPS &&
    t < endOf(c) - MIN_DUR + EPS;
  let list = withMembers(edit, ids)
    .map((id) => clipOf(edit, id))
    .filter(under);
  if (!ids.length) {
    // The scene seen there: the one on the lane drawn on top.
    const lanes = edit.tracks.map((x) => x.id);
    const seen = scenesIn(edit).filter(
      (c) => under(c) && !trackOf(edit, c.track)?.hide,
    );
    seen.sort((a, b) => lanes.indexOf(a.track) - lanes.indexOf(b.track));
    list = seen.slice(0, 1);
  }
  if (!list.length) return [edit, null];
  let next = edit,
    to = t;
  // What doesn't move the story first, then its scenes (latest first).
  list.sort((a, b) => isScene(a) - isScene(b) || b.at - a.at);
  for (const c of list) {
    const was = clipOf(next, c.id);
    const story =
      isScene(was) &&
      side === 'start' &&
      (gluedBefore(next, was) || was.at < EPS);
    next = trimStory(next, c.id, side, t);
    if (story) to = Math.min(to, was.at);
  }
  return [next, r3(to)];
}

/** Edit `edit` with scene `id` slid `dt` seconds along the story (Final
    Cut's slide): the same part of its file a moment later or earlier,
    the scene before it longer or shorter by as much and the one after it
    starting later or earlier in its file, so nothing else moves. As far
    as their files and lengths allow; a scene with none before it stays. */
export function slideScene(edit, id, dt) {
  const c = clipOf(edit, id);
  if (!c || !isScene(c) || !dt) return edit;
  const scenes = scenesIn(edit);
  const prev = scenes.find(
    (o) => o.id !== id && Math.abs(endOf(o) - c.at) < EPS,
  );
  if (!prev) return edit;
  const next = scenes.find(
    (o) => o.id !== id && Math.abs(o.at - endOf(c)) < EPS,
  );
  let d = dt;
  // The scene before grows into its file (later) or gives up some of its
  // length (earlier); the one after starts later or earlier in its own.
  d =
    d > 0
      ? Math.min(d, trimmed(prev, 'end', endOf(prev) + d).dur - prev.dur)
      : Math.max(d, MIN_DUR - prev.dur);
  if (next)
    d =
      d > 0
        ? Math.min(d, next.dur - MIN_DUR)
        : Math.max(d, trimmed(next, 'start', next.at + d).at - next.at);
  d = r3(d);
  if (Math.abs(d) < EPS) return edit;
  const p = trimmed(prev, 'end', endOf(prev) + d);
  const n = next && trimmed(next, 'start', next.at + d);
  return {
    ...edit,
    clips: edit.clips.map((o) =>
      o.id === id
        ? { ...o, at: r3(o.at + d) }
        : o.id === prev.id
          ? p
          : next && o.id === next.id
            ? n
            : o,
    ),
  };
}

/** Where ↑ and ↓ go in edit `edit`: the start, the end, and where each
    picture starts or ends (scenes and B-roll, on lanes that show), or
    with `all` every clip (words, shapes, sounds too), in order. */
export function editPoints(edit, all = false) {
  const set = new Set([0, lengthOf(edit)]);
  for (const c of edit.clips) {
    if (c.kind === 'group') continue;
    if (
      !all &&
      (!(c.kind === 'video' || c.kind === 'image') ||
        trackOf(edit, c.track)?.hide)
    )
      continue;
    set.add(r3(c.at));
    set.add(r3(endOf(c)));
  }
  return [...set].sort((a, b) => a - b);
}

/** Edit `edit` with scenes `ids` taken out of the story (closing up; not
    when they're `fresh`, just added) and put back in at the cut nearest
    `t` (a scene's start or end, or the scenes' end), on lane `to[id]` or
    their own, everything after making room. `riders`: clips that play
    during them (attachedTo), which go along, where they were against them. */
export function insertScenes(
  edit,
  ids,
  t,
  to = {},
  { fresh, riders = [] } = {},
) {
  const set = new Set(ids);
  const moving = edit.clips
    .filter((c) => set.has(c.id))
    .sort((a, b) => a.at - b.at);
  if (!moving.length) return edit;
  const from = moving[0].at;
  // Scenes that weren't next to each other (A and C, B between them) go in
  // end to end, what plays during each going with it: the time between
  // them would have been black.
  const gaps = [];
  let end = from,
    shut = 0;
  for (const m of moving) {
    shut += Math.max(0, m.at - end);
    gaps.push([m.at, shut]);
    end = Math.max(end, endOf(m));
  }
  const closed = (x) => gaps.reduce((d, [a, g]) => (x >= a - EPS ? g : d), 0);
  const span = end - from - shut;
  const out = new Set([...ids, ...riders]);
  const along = edit.clips.filter((c) => out.has(c.id) && !set.has(c.id));
  let e = fresh
    ? { ...edit, clips: edit.clips.filter((c) => !out.has(c.id)) }
    : removeClips(edit, [...out], { ripple: 'scenes' });
  const cuts = [0, ...new Set(scenesIn(e).flatMap((c) => [c.at, endOf(c)]))];
  const at = r3(
    cuts.reduce(
      (best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best),
      cuts[0],
    ),
  );
  e = rippleFrom(e, at, span, new Set(), seenEnd(e));
  const placed = [...moving, ...along].map((c) => ({
    ...c,
    at: r3(Math.max(0, at + c.at - from - closed(c.at))),
    track: trackOf(edit, to[c.id])?.kind === c.kind ? to[c.id] : c.track,
  }));
  e = room(e, placed);
  return { ...e, clips: inOrder(edit, e.clips) };
}
// Edit `e` with clips `placed` in it, each on its lane, or where that's no
// longer free there the next free one of its kind (B-roll still over the
// story).
function room(e, placed) {
  e = { ...e, clips: [...e.clips, ...placed] };
  for (const c of placed)
    if (!isFree(e, c.track, c.at, c.dur, new Set([c.id]))) {
      let lane;
      const rest = { ...e, clips: e.clips.filter((o) => o.id !== c.id) };
      [e, lane] = c.ov
        ? overLane(rest, c.kind, c.at, c.dur, c.fit === 'contain')
        : laneFor(rest, c.kind, c.at, c.dur);
      e = {
        ...e,
        clips: [...e.clips.filter((o) => o.id !== c.id), { ...c, track: lane }],
      };
    }
  return e;
}
/** Edit `edit` with scenes `ids` playing in that order where the first of
    them (in time) was, in its run of scenes (end to end), the rest of the
    run after them: the run laid end to end again, as long as it was, each
    scene that moves taking `ridersOf(id)` along (clips that play during
    it, attachedTo). A scene from another run is brought into this one
    first, its own closing up. */
export function reorderScenes(edit, ids, ridersOf = () => []) {
  let list = [...new Set(ids)].map((id) => clipOf(edit, id)).filter(Boolean);
  if (!list.length) return edit;
  const first = list.reduce((a, b) => (b.at < a.at ? b : a));
  let e = edit;
  for (const c of list)
    if (!runOf(e, clipOf(e, first.id)).some((r) => r.id === c.id)) {
      const run = runOf(e, clipOf(e, first.id));
      e = insertScenes(
        e,
        [c.id],
        endOf(run.at(-1)),
        {},
        { riders: ridersOf(c.id) },
      );
    }
  list = list.map((c) => clipOf(e, c.id));
  const listed = new Set(list.map((c) => c.id));
  const run = runOf(e, clipOf(e, first.id));
  const order = run.filter((r) => !listed.has(r.id));
  order.splice(
    run.findIndex((r) => listed.has(r.id)),
    0,
    ...list,
  );
  const moved = new Map();
  let t = run[0].at;
  for (const c of order) {
    const d = r3(t - c.at);
    t += c.dur;
    if (!d) continue;
    moved.set(c.id, { ...c, at: r3(c.at + d) });
    for (const id of ridersOf(c.id)) {
      const r = clipOf(e, id);
      if (
        r &&
        !moved.has(id) &&
        !listed.has(id) &&
        !run.some((x) => x.id === id)
      )
        moved.set(id, { ...r, at: r3(Math.max(0, r.at + d)) });
    }
  }
  e = room({ ...e, clips: e.clips.filter((c) => !moved.has(c.id)) }, [
    ...moved.values(),
  ]);
  return { ...e, clips: inOrder(edit, e.clips) };
}
// The run of scenes end to end that scene `c` is in, in order.
function runOf(edit, c) {
  const scenes = scenesIn(edit);
  const out = [c];
  for (
    let cur = c, next;
    (next = scenes.find(
      (o) => !out.includes(o) && Math.abs(o.at - endOf(cur)) < EPS,
    ));
    cur = next
  )
    out.push(next);
  for (
    let cur = c, prev;
    (prev = scenes.find(
      (o) => !out.includes(o) && Math.abs(endOf(o) - cur.at) < EPS,
    ));
    cur = prev
  )
    out.unshift(prev);
  return out;
}
/** Edit `edit` with clip `id` at `speed` (1 normal), all of it (a ramp's
    speed keyframes give way): the same part of its file plays, its new
    length a trim of its end, so the story moves with it (no overlap, no
    gap). */
export function setSpeed(edit, id, speed) {
  const c = clipOf(edit, id);
  // (A freeze frame holds one frame: it has no speed.)
  if (!c || !(speed > 0) || isFreeze(c)) return edit;
  const part = fileSpan(c);
  const x = { ...c, speed: speed === 1 ? undefined : speed };
  if (x.speed === undefined) delete x.speed;
  // Its keyframes on the same moments of the file (a zoom over 8 s at 1×
  // over 4 s at 2×; it had stopped halfway).
  const k = speedOf(c) / speed;
  if (ramped(c)) {
    x.keys = { ...c.keys, speed: undefined };
    x.keys = keysOnFile(c, x);
  } else if (c.keys && k !== 1)
    x.keys = Object.fromEntries(
      Object.entries(c.keys).map(([p, list]) => [
        p,
        list.map(([t, ...rest]) => [r3(t * k), ...rest]),
      ]),
    );
  const next = { ...edit, clips: edit.clips.map((o) => (o.id === id ? x : o)) };
  return trimStory(next, id, 'end', x.at + Math.min(maxDurOf(x), part / speed));
}
/** Edit `edit` with clip `id` ramped in one go (speedMap.js RAMPS: up to
    twice its speed and back, up, or down; null: one speed again): as
    setSpeed does, the same part of its file plays and its length follows,
    the story moving with it. */
export function setRamp(edit, id, kind) {
  const c = clipOf(edit, id);
  if (!c) return edit;
  if (!kind) return ramped(c) ? setSpeed(edit, id, speedOf(c)) : edit;
  if (!keyableFor(c).includes('speed')) return edit;
  const r = rampKeys(kind, speedOf(c), 1);
  if (!r) return edit;
  const dur = r3(Math.max(MIN_DUR, fileSpan(c) / r.rate));
  const x = {
    ...c,
    dur,
    keys: { ...c.keys, speed: rampKeys(kind, speedOf(c), dur).keys },
  };
  x.keys = keysOnFile(c, x);
  const next = {
    ...edit,
    clips: edit.clips.map((o) => (o.id === id ? { ...x, dur: c.dur } : o)),
  };
  return trimStory(next, id, 'end', x.at + Math.min(maxDurOf(x), dur));
}
// Clip `c`'s keyframes (all but its speed's) for clip `x`, the same file
// from the same point at another speed: each on the same moment of the
// file. Its speed keyframes are `x`'s own.
function keysOnFile(c, x) {
  const out = {};
  for (const [p, list] of Object.entries(c.keys || {}))
    if (p !== 'speed' && list)
      out[p] = list.map(([t, ...rest]) => [
        r3(timeAt(x, fileAt(c, t))),
        ...rest,
      ]);
  if (x.keys?.speed?.length) out.speed = x.keys.speed;
  return Object.keys(out).length ? out : undefined;
}
/** Edit `edit` with clip `id`'s times typed in (the inspector's Timing):
    `speed` (the same part of its file, the story moving with its new
    length), `in` (later into its file, perhaps shorter, the story closing
    up), `dur` (as when its end is dragged) and `at` (a scene in the story,
    or put over one, goes in at the nearest cut with what plays during it,
    as when it's dragged there; anything else moves). */
export function retime(edit, id, { at, dur, in: from, speed } = {}) {
  let e = edit;
  if (speed != null) e = setSpeed(e, id, speed);
  let c = clipOf(e, id);
  if (!c) return edit;
  if (from != null) {
    const most = c.len ? Math.max(0, c.len - MIN_DUR) : from;
    const x = { ...c, in: Math.min(from, most) || undefined };
    if (!x.in) delete x.in;
    e = trimStory(
      { ...e, clips: e.clips.map((o) => (o.id === id ? x : o)) },
      id,
      'end',
      c.at + Math.min(c.dur, maxDurOf(x)),
    );
    c = clipOf(e, id);
  }
  if (dur != null) e = trimStory(e, id, 'end', c.at + dur);
  if (at != null) {
    c = clipOf(e, id);
    if (isScene(c) && (inStory(e, c) || landsOnScene(e, [id], at - c.at)))
      e = tidyLanes(
        insertScenes(
          e,
          [id],
          insertPoint(e, [id], at),
          {},
          { riders: attachedTo(e, [id]) },
        ),
      );
    else e = moveClips(e, [id], at - c.at);
  }
  return e;
}
/** The clips that can be picked: not on a locked lane. */
export const pickable = (edit) =>
  edit.clips.filter((c) => !trackOf(edit, c.track)?.lock).map((c) => c.id);
/** Where scenes `ids` would go in at `t` (the nearest cut), for the
    timeline's marker. */
export function insertPoint(edit, ids, t) {
  const e = removeClips(edit, ids, { ripple: 'scenes' });
  const cuts = [0, ...new Set(scenesIn(e).flatMap((c) => [c.at, endOf(c)]))];
  return cuts.reduce(
    (best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best),
    cuts[0],
  );
}

/** The scene showing at `t` on any lane (but `skip`), or null. */
export const sceneAt = (edit, t, skip = new Set()) =>
  scenesIn(edit).find(
    (c) => !skip.has(c.id) && t >= c.at - EPS && t < endOf(c) - EPS,
  ) || null;

/** Whether scenes `ids` placed `dt` later (on lane `to[id]` or their own)
    would land over another scene on that lane, so they go in at a cut
    instead of on top. */
export function landsOnScene(edit, ids, dt, to = {}) {
  const set = new Set(ids);
  const moving = edit.clips.filter((c) => set.has(c.id));
  if (!moving.length || !moving.every(isScene)) return false;
  return moving.some((m) => {
    const lane = to[m.id] || m.track;
    return scenesIn(edit).some(
      (o) =>
        !set.has(o.id) &&
        o.track === lane &&
        o.at < m.at + dt + m.dur - EPS &&
        endOf(o) > m.at + dt + EPS,
    );
  });
}

/** Edit `edit` with copies of clips `ids` straight after the last of them
    (each on its lane if there's room, else a new one); the edit and the
    the copies' ids. A group's layers go with it. */
export function duplicateClips(edit, ids) {
  const set = new Set(withMembers(edit, ids));
  const src = edit.clips.filter((c) => set.has(c.id));
  if (!src.length) return [edit, []];
  const from = Math.min(...src.map((c) => c.at));
  const shift = Math.max(...src.map(endOf)) - from;
  return pasteClips(edit, src, from + shift, from);
}
/** Copies `ids` of clips `src` (in order) each on its original's lane:
    scenes duplicated go into the story there, not on a lane of their own. */
export const homesOf = (ids, src) =>
  Object.fromEntries(ids.map((id, i) => [id, src[i]?.track]));
/** Edit `edit` with clips `list` (copied, perhaps from another edit) placed
    so the first starts at `at` (they keep their gaps); the edit and their
    new ids. `from`: where the first started. */
export function pasteClips(
  edit,
  list,
  at,
  from = Math.min(...list.map((c) => c.at)),
) {
  let e = edit;
  const ids = [];
  const groups = new Map(),
    copies = new Map();
  for (const c of list) {
    const start = r3(Math.max(0, at + c.at - from));
    let lane;
    [e, lane] = laneFor(e, c.kind, start, c.dur, c.track);
    const copy = { ...c, id: shortId(idsOf(e)), at: start, track: lane };
    if (c.kind === 'group') groups.set(c.id, copy.id);
    copies.set(c.id, copy.id);
    e = { ...e, clips: [...e.clips, copy] };
    ids.push(copy.id);
  }
  // A group copied with its layers: the copies are the copy's (a group in
  // it too); a layer copied on its own stays in its group (when it's in
  // this edit). A scene expanded into its layers (sceneFold.js) copied with
  // them is the copy's; copied without its scene, it's a group like any.
  const made = new Set(ids);
  if (list.some((c) => c.grp || c.of))
    e = {
      ...e,
      clips: e.clips.map((c) => {
        if (!made.has(c.id)) return c;
        let x = c;
        if (c.kind === 'group' && c.of) {
          if (copies.has(c.of)) x = { ...c, of: copies.get(c.of) };
          else {
            const { of: _o, sig: _s, was: _w, shut: _x, ...rest } = c;
            x = rest;
          }
        }
        if (!x.grp) return x;
        if (groups.has(x.grp)) return { ...x, grp: groups.get(x.grp) };
        if (edit.clips.some((g) => g.id === x.grp && g.kind === 'group'))
          return x;
        const { grp: _g, ...rest } = x;
        return rest;
      }),
    };
  return [e, ids];
}

/** Edit `edit` with the time from `t0` to `t1` taken out on every lane
    but locked ones, as when words are deleted from its captions: a video
    or sound playing then loses that part (in two pieces when it goes on
    after), a picture or words get shorter, and everything after moves up
    by as much, so what's said and what's shown stay together. */
export function cutSpan(edit, t0, t1) {
  const d = r3(t1 - t0);
  if (!(d > EPS)) return edit;
  const taken = idsOf(edit);
  const clips = [];
  for (const c of edit.clips) {
    const end = endOf(c);
    if (trackOf(edit, c.track)?.lock || end <= t0 + EPS) {
      clips.push(c);
      continue;
    }
    if (c.at >= t1 - EPS) {
      clips.push({ ...c, at: r3(c.at - d) });
      continue;
    }
    const before = Math.max(0, t0 - c.at),
      after = Math.max(0, end - t1);
    const keepBefore = before >= MIN_DUR - EPS,
      keepAfter = after >= MIN_DUR - EPS;
    if (!(c.kind === 'video' || c.kind === 'audio')) {
      // Shorter, where it was (or from the cut when it began inside it).
      const dur = r3(before + after);
      if (dur >= MIN_DUR - EPS)
        clips.push(cutKeys({ ...c, at: r3(Math.min(c.at, t0)), dur }, 0, dur));
      continue;
    }
    if (keepBefore) {
      const left = { ...c, dur: r3(before) };
      if (keepAfter) {
        delete left.anOut;
        delete left.fadeOut;
      }
      clips.push(cutKeys(left, 0, left.dur));
    }
    if (keepAfter) {
      // Into its file as far as the cut's end, from where the cut began.
      const skip = t1 - c.at;
      const id = keepBefore ? shortId(taken) : c.id;
      taken.add(id);
      // (A freeze frame holds the same frame on.)
      const right = withinKeys(
        {
          ...c,
          id,
          at: r3(t0),
          in: isFreeze(c) ? c.in : r3(fileAt(c, skip)),
          dur: r3(after),
        },
        -skip,
      );
      if (keepBefore) {
        delete right.anIn;
        delete right.fadeIn;
        delete right.trans;
        delete right.split;
      }
      clips.push(cutKeys(right, 0, right.dur));
    }
  }
  return { ...edit, clips };
}

/** Edit `edit` from `t0` to `t1` only (what's marked In to Out), to export
    that part: what plays then, from the start, every lane (a locked one
    too) cut to it. */
export function partOf(edit, t0, t1) {
  const open = {
    ...edit,
    tracks: edit.tracks.map((t) => (t.lock ? { ...t, lock: undefined } : t)),
  };
  const part = cutSpan(cutSpan(open, t1, MAX_LEN), 0, t0);
  return {
    ...part,
    tracks: edit.tracks,
    chapters: undefined,
    markers: undefined,
  };
}

/** Edit `edit` without empty lanes beyond one of each kind (and without
    empty shape lanes). */
export function tidyLanes(edit) {
  const used = new Set(edit.clips.map((c) => c.track));
  const seen = new Set();
  const keep = [];
  for (const t of edit.tracks.slice().reverse()) {
    if (used.has(t.id) || (!seen.has(t.kind) && BASE_LANES.includes(t.kind)))
      keep.unshift(t);
    seen.add(t.kind);
  }
  for (const kind of BASE_LANES)
    if (!keep.some((t) => t.kind === kind))
      keep.splice(laneSlotIn(keep, kind), 0, { id: kind[0] + '1', kind });
  return keep.length === edit.tracks.length ? edit : { ...edit, tracks: keep };
}
function laneSlotIn(tracks, kind) {
  const rank = LANES.indexOf(kind);
  const i = tracks.findIndex((t) => LANES.indexOf(t.kind) > rank);
  return i < 0 ? tracks.length : i;
}

/** Times a moving edge snaps to: the start, the playhead, every clip's
    ends but those of `skip`, and the markers (markers.js). */
export function snapTimes(edit, playhead, skip = new Set()) {
  const out = [0];
  if (playhead != null) out.push(playhead);
  for (const c of edit.clips) if (!skip.has(c.id)) out.push(c.at, endOf(c));
  for (const m of edit.markers || []) out.push(m.at);
  return out;
}
/** `t` snapped to the nearest of `times` within `tol` seconds: the time
    and what it snapped to (null when it didn't). */
export function snapTo(t, times, tol) {
  let best = null;
  for (const s of times)
    if (
      Math.abs(s - t) <= tol &&
      (best == null || Math.abs(s - t) < Math.abs(best - t))
    )
      best = s;
  return best == null ? [t, null] : [best, best];
}

/** The cuts between scenes: where a video or picture starts as another
    ends (on any lane, both shown). Each `{ at, clip, from }`: the clip
    coming in and the one going out. A transition belongs to the clip
    coming in (`clip.trans`). */
export function cutsOf(edit) {
  const shown = (c) => isScene(c) && !trackOf(edit, c.track)?.hide;
  const scenes = edit.clips.filter(shown);
  const tol = 1.5 / (edit.fps || 30);
  // By where they end: the scenes ending near a start are found by a
  // search, not a look at every scene for each (a long edit's thousands).
  const byEnd = scenes.slice().sort((a, b) => endOf(a) - endOf(b));
  const ends = byEnd.map(endOf);
  const firstEnd = (t) => {
    let lo = 0,
      hi = ends.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (ends[m] < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const out = [];
  for (const c of scenes) {
    let from = null;
    for (
      let i = firstEnd(c.at - tol);
      i < byEnd.length && ends[i] <= c.at + tol;
      i++
    ) {
      const o = byEnd[i];
      if (o.id === c.id || o.at >= c.at - EPS) continue;
      if (Math.abs(endOf(o) - c.at) > tol) continue;
      // The same lane first, else the one ending nearest.
      if (
        !from ||
        (o.track === c.track && from.track !== c.track) ||
        ((o.track === c.track) === (from.track === c.track) &&
          Math.abs(endOf(o) - c.at) < Math.abs(endOf(from) - c.at))
      )
        from = o;
    }
    if (from) out.push({ at: c.at, clip: c, from });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Each clip's file length, known once it's loaded (`lens`: asset → s):
    clips that ran past their file's end stop at it. */
export function withLengths(edit, lens) {
  let changed = false;
  const clips = edit.clips.map((c) => {
    const len = lens[c.asset];
    if (!(c.kind === 'video' || c.kind === 'audio') || !(len > 0)) return c;
    if (c.len && Math.abs(c.len - len) < 0.01) return c;
    changed = true;
    const next = { ...c, len: r3(len) };
    const most = maxDurOf(next);
    if (next.dur > most + EPS) next.dur = r3(most);
    return next;
  });
  return changed ? { ...edit, clips } : edit;
}

/* Words: a few looks to start from, each a set of a clip's fields. */
export const TEXT_STYLES = {
  title: {
    label: 'Title',
    sample: 'The Journey',
    set: {
      font: 'Inter Tight',
      size: 120,
      weight: 700,
      color: '#ffffff',
      anIn: 'rise',
      anOut: 'fade',
    },
  },
  subtitle: {
    label: 'Subtitle',
    sample: 'A line under the title',
    set: {
      font: 'Inter',
      size: 56,
      weight: 500,
      color: '#ffffff',
      y: 120,
      anIn: 'fade',
      anOut: 'fade',
    },
  },
  lower: {
    label: 'Lower third',
    sample: 'Name · Place',
    set: {
      font: 'Inter',
      size: 44,
      weight: 600,
      color: '#ffffff',
      bg: '#000000b3',
      align: 'left',
      pos: 'bl',
      anIn: 'left',
      anOut: 'fade',
    },
  },
  caption: {
    label: 'Caption',
    sample: 'What’s being said, word for word',
    set: {
      font: 'Inter',
      size: 48,
      weight: 600,
      color: '#ffffff',
      bg: '#00000099',
      pos: 'b',
      anIn: 'fade',
      anOut: 'fade',
    },
  },
  serif: {
    label: 'Editorial',
    sample: 'Chapter one',
    set: {
      font: 'Instrument Serif',
      size: 140,
      weight: 400,
      color: '#ffffff',
      anIn: 'blur',
      anOut: 'fade',
    },
  },
  display: {
    label: 'Display',
    sample: 'BIG NEWS',
    set: {
      font: 'Bricolage Grotesque',
      size: 180,
      weight: 800,
      color: '#ffffff',
      ls: -2,
      anIn: 'pop',
      anOut: 'fade',
    },
  },
  typed: {
    label: 'Typewriter',
    sample: 'Once upon a time…',
    set: {
      font: 'JetBrains Mono',
      size: 64,
      weight: 500,
      color: '#ffffff',
      anIn: 'type',
      anOut: 'fade',
    },
  },
  callout: {
    label: 'Callout',
    sample: 'Pro tip',
    set: {
      font: 'Inter',
      size: 64,
      weight: 800,
      color: '#111111',
      bg: '#ffd60a',
      anIn: 'pop',
      anOut: 'fade',
    },
  },
};
// Words' fonts: Fil's list (src/data/fonts.js), as every editor's.
export const FONTS = FONT_NAMES;
/** Edit `edit` with font `from` in `to` wherever it's set: its words', its
    captions' and its HTML scenes'. */
export function replaceFont(edit, from, to) {
  const clips = edit.clips.map((c) => {
    if (c.kind === 'text' && (c.font || 'Inter') === from)
      return { ...c, font: to };
    const f = c.html && typeof c.html === 'object' ? c.html.f : null;
    if (f && Object.values(f).includes(from))
      return {
        ...c,
        html: {
          ...c.html,
          f: Object.fromEntries(
            Object.entries(f).map(([k, v]) => [k, v === from ? to : v]),
          ),
        },
      };
    return c;
  });
  const cap =
    edit.cap?.style?.font === from
      ? { ...edit.cap, style: { ...edit.cap.style, font: to } }
      : edit.cap;
  return { ...edit, clips, ...(cap ? { cap } : {}) };
}

/* Kept on a node: every clip's fields that aren't the default, numbers
   rounded. */
const DEFAULTS = {
  in: 0,
  speed: 1,
  vol: 1,
  fadeIn: 0,
  fadeOut: 0,
  fit: 'cover',
  x: 0,
  y: 0,
  scale: 1,
  rot: 0,
  opacity: 1,
  amount: 0.1,
  anInDur: 0.5,
  anOutDur: 0.5,
  align: 'center',
  pos: 'center',
  weight: 400,
  ls: 0,
  lh: 1.15,
  mute: false,
};
const ROUND = {
  at: r3,
  dur: r3,
  in: r3,
  split: r3,
  freeze: r3,
  len: r3,
  fadeIn: r3,
  fadeOut: r3,
  anInDur: r3,
  anOutDur: r3,
  x: r1,
  y: r1,
  rot: r1,
  size: r1,
  ls: r1,
  speed: r3,
  vol: r3,
  scale: r3,
  opacity: r3,
  amount: r3,
  lh: r3,
  ar: r3,
  w: r1,
  h: r1,
  sw: r1,
  rad: r1,
  amt: r3,
  px: r1,
  py: r1,
};
export function packClip(c) {
  const out = {};
  for (const [k, v] of Object.entries(c)) {
    if (v == null || v === '' || DEFAULTS[k] === v) continue;
    if (k === 'keys') {
      const keys = {};
      for (const [p, list] of Object.entries(v)) {
        // Numbers or colours, each with how it eases to the next (a name,
        // a curve or a spring, eases.js).
        const kept = (list || [])
          .map((k) => {
            const [t, val, ease] = k;
            const x = keptValue(val);
            const e = ease && normalEase(ease);
            if (x == null) return null;
            // A position key's bends (paths.js), after its ease.
            const b = (p === 'x' || p === 'y') && bendOf(k);
            if (b)
              return [
                r3(t),
                x,
                e && e !== 'smooth' ? e : null,
                [r1(b[0]), r1(b[1])],
              ];
            return e && e !== 'smooth' ? [r3(t), x, e] : [r3(t), x];
          })
          .filter(Boolean);
        if (kept.length) keys[p] = kept;
      }
      if (Object.keys(keys).length) out.keys = keys;
      continue;
    }
    if (k === 'trans') {
      if (v.type)
        out.trans =
          v.dur != null ? { type: v.type, dur: r3(v.dur) } : { type: v.type };
      continue;
    }
    // Its stacked animations (anims.js).
    if (k === 'anims') {
      const list = normAnims(v);
      if (list.length) out.anims = list;
      continue;
    }
    // Its effects (effects.js), known ones in range.
    if (k === 'fx') {
      const fx = normEffects(v);
      if (fx) out.fx = fx;
      continue;
    }
    // A drawing's strokes: across and down its box, 0–1, in turn.
    if (k === 'pts') {
      const lists = (Array.isArray(v?.[0]) ? v : [v])
        .filter((p) => Array.isArray(p) && p.length >= 4)
        .slice(0, 60);
      // (As many points as the pen draws, PEN_PTS: 800 were kept of 1,500.)
      if (lists.length)
        out.pts = lists.map((p) =>
          p.slice(0, PEN_PTS * 2).map((n) => r3(+n || 0)),
        );
      continue;
    }
    out[k] = ROUND[k] && typeof v === 'number' ? ROUND[k](v) : v;
  }
  return out;
}
/* The form an edit is in: what a build of Fil must know to change it
   without losing some of it. A build that adds something an older build
   would drop or flatten when it changes an edit raises FORM, and formOf
   says when an edit uses it; a build that finds an edit in a form newer
   than its own (newerForm) opens it to look at, with Reload, and keeps
   nothing over it, rather than undo what the newer one made. Fil never
   reloads by itself, so a tab can stay on a build for days. 1: anything else.
   2: a group in a group. */
export const FORM = 2;
/** The form edit `edit` is in (a newer one it came in with is kept). */
export function formOf(edit) {
  const came = Number.isFinite(edit?.form) && edit.form > FORM ? edit.form : 1;
  return Math.max(
    came,
    edit?.clips?.some((c) => c?.kind === 'group' && c.grp) ? 2 : 1,
  );
}
/** Whether edit `edit` (or as its node keeps it) is in a form newer than
    this build knows. */
export const newerForm = (edit) =>
  Number.isFinite(edit?.form) && edit.form > FORM;
/** What's said of an edit in a newer form. */
export const NEWER_EDIT =
  'This video edit was changed in a newer version of Fil. Reload to change it.';
/** Edit `edit` as it's kept on its node. `one` packs a clip (one known as kept
    already needn't be packed again). */
export function packEdit(edit, one = null) {
  const used = new Set(edit.clips.map((c) => c.track));
  const form = formOf(edit);
  return {
    v: 1,
    ...(form > 1 ? { form } : {}),
    ratio: edit.ratio,
    fps: edit.fps,
    ...(edit.bg && edit.bg !== '#000000' ? { bg: edit.bg } : {}),
    tracks: edit.tracks
      .map((t) => {
        const o = { id: t.id, kind: t.kind };
        if (t.mute) o.mute = true;
        if (t.hide) o.hide = true;
        if (t.lock) o.lock = true;
        if (t.name) o.name = String(t.name).slice(0, 40);
        return o;
      })
      .filter(
        (t, i, all) =>
          used.has(t.id) ||
          all.findIndex((o) => o.kind === t.kind) === i ||
          t.mute ||
          t.hide ||
          t.lock ||
          t.name,
      ),
    clips: edit.clips.map((c) => (one ? one(c) : packClip(c))),
    // A new edit takes its shape from its first scene once it's read.
    ...(edit.auto ? { auto: true } : {}),
    // Its captions (captions.js): whether they show, their look, and the
    // name of the file their words are in.
    ...(edit.cap ? { cap: packCap(edit.cap) } : {}),
    // How loud its export is made (video/loudness.js), when not as Fil
    // makes it to start with.
    ...(edit.loud === 'off' || Number.isFinite(edit.loud)
      ? { loud: edit.loud }
      : {}),
    // Its chapters (chapterMarks.js): where each starts, and its name.
    ...(edit.chapters?.length
      ? {
          chapters: normChapters(edit.chapters).map(({ id, name, at }) =>
            name ? { id, name, at } : { id, at },
          ),
        }
      : {}),
    // Its markers (markers.js): where each is, its note and its colour.
    ...(edit.markers?.length ? { markers: normMarkers(edit.markers) } : {}),
    // Its last change of shape (reshape.js): what was done, and what to look at.
    ...(edit.reshaped?.from ? { reshaped: edit.reshaped } : {}),
  };
}
/* An edit's chapters (chapterMarks.js), as YouTube reads them from a
   description: [{ id, name, at }] by start, the first at 0:00. */
export const CHAPTERS_MAX = 100;
export const CHAPTER_NAME_MAX = 60;
// The closest two chapters start, in seconds.
export const CHAPTER_GAP = 0.5;
const CHAPTER_ID = /^[a-z0-9]{2,12}$/;
/** Chapters `list` as an edit keeps them: by start, their names one line,
    the first at 0:00, none starting within CHAPTER_GAP of the one before
    (the later goes), each with an id of its own. */
export function normChapters(list) {
  if (!Array.isArray(list)) return [];
  const taken = new Set();
  const out = [];
  const valid = list
    .filter(
      (c) => c && typeof c === 'object' && Number.isFinite(+c.at) && +c.at >= 0,
    )
    .map((c) => ({
      id: c.id,
      name: String(c.name ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CHAPTER_NAME_MAX),
      at: r3(+c.at),
    }))
    .sort((a, b) => a.at - b.at);
  for (const c of valid) {
    if (out.length >= CHAPTERS_MAX) break;
    if (out.length && c.at - out.at(-1).at < CHAPTER_GAP - EPS) continue;
    const id =
      typeof c.id === 'string' && CHAPTER_ID.test(c.id) && !taken.has(c.id)
        ? c.id
        : shortId(taken, 4);
    taken.add(id);
    out.push({ ...c, id });
  }
  if (out.length) out[0] = { ...out[0], at: 0 };
  return out;
}
/* An edit's markers (markers.js): notes on moments of it, for the person
   editing ([{ id, at, name?, color? }] by time), never in its video. They
   stay on the edit's node when its clips go in a file of their own, and a
   canvas item holds 16 KB: at most MARKERS_MAX, in MARKER_BYTES (with the
   chapters' most, the node's own fields still fit). */
export const MARKERS_MAX = 100;
export const MARKER_BYTES = 4000;
export const MARKER_NAME_MAX = 60;
/** The colours a marker can be, the first its own when it says none. */
export const MARKER_COLORS = ['yellow', 'red', 'green', 'blue', 'pink'];
const MARKER_ID = /^[a-z0-9]{2,12}$/;
/** Markers `list` as an edit keeps them: by time, their notes one line,
    their colours known ones, each with an id of its own. */
export function normMarkers(list) {
  if (!Array.isArray(list)) return [];
  const taken = new Set();
  const out = [];
  const valid = list
    .filter(
      (m) =>
        m &&
        typeof m === 'object' &&
        Number.isFinite(+m.at) &&
        +m.at >= 0 &&
        +m.at <= MAX_LEN,
    )
    .map((m) => ({
      id: m.id,
      at: r3(+m.at),
      name: String(m.name ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MARKER_NAME_MAX),
      color:
        MARKER_COLORS.includes(m.color) && m.color !== MARKER_COLORS[0]
          ? m.color
          : '',
    }))
    .sort((a, b) => a.at - b.at);
  let bytes = 2;
  for (const m of valid) {
    if (out.length >= MARKERS_MAX) break;
    const id =
      typeof m.id === 'string' && MARKER_ID.test(m.id) && !taken.has(m.id)
        ? m.id
        : shortId(taken, 4);
    const x = {
      id,
      at: m.at,
      ...(m.name ? { name: m.name } : {}),
      ...(m.color ? { color: m.color } : {}),
    };
    // (Past the room on the node, the rest aren't kept: adding and naming
    // markers stop before this, markers.js.)
    bytes += bytesOf(x) + 1;
    if (bytes > MARKER_BYTES) break;
    taken.add(id);
    out.push(x);
  }
  return out;
}
/** The bytes markers `list` take on an edit's node (their room: MARKER_BYTES). */
export const markerBytes = (list) => bytesOf(list || []);
const sortKeys = (v) =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sortKeys(v[k])]),
        )
      : v;
/** Packed edit `packed` as a string to tell kept edits apart by: the
    database hands back what was saved with its keys in another order
    (jsonb), so they're sorted. */
export const keptKey = (packed) =>
  packed === undefined ? '' : JSON.stringify(sortKeys(packed));
// Whether two parts of packed edits are the same: as written first, which is
// nearly always enough and much cheaper than sorting every key.
export const sameKept = (a, b) => {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return JSON.stringify(a) === JSON.stringify(b) || keptKey(a) === keptKey(b);
};
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Part `o` of an edit, with what changed in `t` since `b`: as the side that
    changed it has it, field by field inside it, ours where both changed the
    same field. `mine`: the same part in what this tab has on its way (what's in
    them isn't a change from elsewhere). `over`: theirs, not ours, where both
    changed the same field. `lost`: each such field, as { path, was, mine,
    theirs } (`path` names where it is, from the edit's top). */
function mergeKept(b, o, t, mine = [], over = null, lost = null, path = []) {
  if (sameKept(t, b) || sameKept(t, o) || mine.some((m) => sameKept(m, t)))
    return o;
  if (sameKept(o, b)) return t;
  if (!isPlain(b) || !isPlain(o) || !isPlain(t)) {
    lost?.push({ path, was: b, mine: o, theirs: t });
    return over ? t : o;
  }
  const out = { ...o };
  for (const k of new Set([
    ...Object.keys(b),
    ...Object.keys(o),
    ...Object.keys(t),
  ])) {
    const v = mergeKept(
      b[k],
      o[k],
      t[k],
      mine.map((m) => (isPlain(m) ? m[k] : undefined)),
      over,
      lost,
      lost ? [...path, k] : path,
    );
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out;
}
/** What's different between packed edits `was` and `now`: the ids of clips
    made or changed in `now`, and how many it no longer has. */
export function clipsChanged(was, now) {
  const before = new Map(was.clips.map((c) => [c.id, c]));
  const ids = now.clips
    .filter((c) => !sameKept(before.get(c.id), c))
    .map((c) => c.id);
  const here = new Set(now.clips.map((c) => c.id));
  return { ids, gone: was.clips.filter((c) => !here.has(c.id)).length };
}
/** Chapters `o` with what changed in `t` since `b`, each by its id (or
    markers, `key` 'markers'). */
function mergeChapters(
  b = [],
  o = [],
  t = [],
  over = null,
  lost = null,
  key = 'chapters',
) {
  const by = (list) => new Map(list.map((c) => [c.id, c]));
  const B = by(b),
    O = by(o),
    T = by(t);
  const out = [];
  for (const c of o) {
    const v = mergeKept(B.get(c.id), c, T.get(c.id), [], over, lost, [
      key,
      c.id,
    ]);
    if (v) out.push(v);
  }
  for (const c of t) if (!O.has(c.id) && !B.has(c.id)) out.push(c);
  const list = key === 'markers' ? normMarkers(out) : normChapters(out);
  return list.length ? list : undefined;
}
// A caption's words and what goes with them come from one side.
const CAP_WORDS = ['file', 'n', 'places', 'from'];
function keepWords(v, b, o, t, over) {
  const moved = (e) => !sameKept(e?.file, b?.file);
  const side = moved(t) && (over || !moved(o)) ? t : moved(o) ? o : null;
  if (!isPlain(v) || !isPlain(side)) return v;
  const out = { ...v };
  for (const k of CAP_WORDS) {
    if (side[k] === undefined) delete out[k];
    else out[k] = side[k];
  }
  return out;
}
/** The scenes among `clips` (a map by id) that meet, end to start, each as
    'first second'. */
export function sceneMeetings(clips) {
  const scenes = [...clips.values()].filter(isScene);
  const starting = new Map();
  for (const c of scenes)
    (starting.get(r3(c.at)) || starting.set(r3(c.at), []).get(r3(c.at))).push(
      c.id,
    );
  const out = new Set();
  for (const c of scenes)
    for (const id of starting.get(r3(endOf(c))) || [])
      if (id !== c.id) out.add(c.id + ' ' + id);
  return out;
}
// Whether two of `clips` overlap on a lane: a sort, for a long edit's merges.
function anyOverlap(clips) {
  const lanes = new Map();
  for (const c of clips)
    (lanes.get(c.track) || lanes.set(c.track, []).get(c.track)).push(c);
  for (const list of lanes.values()) {
    list.sort((a, b) => a.at - b.at);
    for (let i = 1; i < list.length; i++)
      if (list[i].at < endOf(list[i - 1]) - EPS) return true;
  }
  return false;
}
/* Scenes that meet on both sides of a merge still meet in what comes of it. A
   trim pulls up the story after it, and two of them, added up or only one
   counted, can leave a gap or an overlap neither person made. What's after the
   later scene on both sides goes with it, and whatever ran to the scenes' end on
   both sides still does. Scenes parted on either side stay parted. */
function keepMeeting(e, O, T, lost = null, meet = null) {
  // (Through a scene that's gone: what was on either side of it meets now.)
  const alive = new Set(e.clips.map((c) => c.id));
  const through = (pairs) => {
    const next = new Map();
    for (const k of pairs) {
      const [x, y] = k.split(' ');
      (next.get(x) || next.set(x, []).get(x)).push(y);
    }
    const out = new Set();
    for (const x of next.keys()) {
      if (!alive.has(x)) continue;
      const seen = new Set();
      const go = [...next.get(x)];
      while (go.length) {
        const y = go.pop();
        if (seen.has(y)) continue;
        seen.add(y);
        if (alive.has(y)) out.add(x + ' ' + y);
        else go.push(...(next.get(y) || []));
      }
    }
    return out;
  };
  const here = through(meet || sceneMeetings(O));
  const there = through(sceneMeetings(T));
  // On both sides, or a scene only one side knows against one it stands by.
  const both = [
    ...new Set(
      [...here]
        .filter((k) => there.has(k) || k.split(' ').some((id) => !T.has(id)))
        .concat(
          meet
            ? []
            : [...there].filter((k) => k.split(' ').some((id) => !O.has(id))),
        ),
    ),
  ].map((k) => k.split(' '));
  // (Where it starts follows from the scene before it: nobody's own change.)
  if (lost?.length) {
    const led = new Set(both.map(([, y]) => y));
    for (let i = lost.length - 1; i >= 0; i--)
      if (
        lost[i].path[0] === 'clips' &&
        lost[i].path[2] === 'at' &&
        lost[i].path.length === 3 &&
        led.has(lost[i].path[1])
      )
        lost.splice(i, 1);
  }
  let out = e;
  let at = new Map(out.clips.map((c) => [c.id, c]));
  const first = at;
  for (const [x, y] of both
    .filter(([x, y]) => at.has(x) && at.has(y))
    .sort(([a], [b]) => at.get(a).at - at.get(b).at)) {
    const gap = r3(endOf(at.get(x)) - at.get(y).at);
    if (Math.abs(gap) < EPS) continue;
    // What's ahead of it on either side stays, as far as that side knows it (when
    // our side is a change laid over theirs, theirs says where things are now).
    const fromO = !meet || !T.has(y);
    const stays = (c) => {
      const o = fromO && O.has(c.id) && O.has(y);
      const t = T.has(c.id) && T.has(y);
      if (!o && !t) return first.get(c.id).at < first.get(y).at - EPS;
      return (
        (o && O.get(c.id).at < O.get(y).at - EPS) ||
        (t && T.get(c.id).at < T.get(y).at - EPS)
      );
    };
    const moved = new Set();
    const skip = new Set();
    const next = {
      ...out,
      clips: out.clips.map((c) => {
        if (stays(c) || trackOf(out, c.track)?.lock) {
          skip.add(c.id);
          return c;
        }
        moved.add(c.id);
        return { ...c, at: r3(Math.max(0, c.at + gap)) };
      }),
    };
    out = gap < 0 ? aside(next, moved, skip) : next;
    at = new Map(out.clips.map((c) => [c.id, c]));
  }
  return out;
}
// What ran to the scenes' end, there and here: how long it is follows from them.
const ranToEnd = (c, S, end) =>
  !!c && !isScene(c) && Math.abs(endOf(c) - end) < EPS && S.has(c.id);
/** Packed edit `theirs`, changed elsewhere since `base` (what this tab last
    knew its node to hold), taken into `ours`, changed here since then: each
    clip, lane and setting as the side that changed it has it, field by
    field, ours where both changed the same field. `mine`: packed edits this tab
    has on their way (what's in them isn't a change from elsewhere). `shift`: a
    clip moved along by a cut or a take on one side (with others, or with a clip
    taken out) and moved on the other takes both moves; moved by hand on both,
    it's a clash like any other field. `over` ({ clash }): theirs, not ours,
    where both changed the same field, counted. `lost`: filled with what of
    theirs ours went over, as mergeKept says it, a clip taken out on one side
    and changed on the other by `path` ['clips', id]. `meet` and `ending`: which
    scenes meet and what runs to their end on our side, when `ours` is only the
    clips a change touched laid over `theirs`. */
export function mergeEdits(
  base,
  ours,
  theirs,
  mine = [],
  {
    shift = true,
    over = null,
    lost = null,
    meet = null,
    ending: ends = null,
  } = {},
) {
  // (Going over ours, they're listed too, to be counted.)
  const found = over ? [] : lost;
  const byId = (e) => new Map((e?.clips || []).map((c) => [c.id, c]));
  const B = byId(base),
    O = byId(ours),
    T = byId(theirs);
  const M = mine.map(byId);
  // How far clips moved on each side, and which were taken out.
  const moves = (S) => {
    const n = new Map();
    for (const [id, c] of S) {
      const was = B.get(id);
      if (was && c.at !== was.at)
        n.set(r3(c.at - was.at), (n.get(r3(c.at - was.at)) || 0) + 1);
    }
    return n;
  };
  const goneFrom = (S) => [...B.keys()].filter((id) => !S.has(id));
  const movedO = shift ? moves(O) : null,
    movedT = shift ? moves(T) : null;
  const goneO = goneFrom(O),
    goneT = goneFrom(T);
  const sameGone =
    goneO.length === goneT.length && goneO.every((id) => T.has(id) === false);
  const endO = seenEnd(ours),
    endT = seenEnd(theirs);
  const ending = new Set();
  const kept = new Map();
  for (const c of ours.clips) {
    const b = B.get(c.id),
      t = T.get(c.id);
    const held = M.map((m) => m.get(c.id));
    // Taken out there, and only moved along here: it's gone.
    if (b && !t && !held.some((m) => !m) && sameKept({ ...c, at: b.at }, b))
      continue;
    // Moved along by a cut or a take on one side and moved on the other:
    // both moves count. (To the same place, only if a different clip went on
    // each side; else they did the same thing.)
    const both =
      shift &&
      b &&
      t &&
      c.at !== b.at &&
      t.at !== b.at &&
      !held.some((m) => m?.at === t.at);
    const along =
      both &&
      (movedO.get(r3(c.at - b.at)) > 1 ||
        movedT.get(r3(t.at - b.at)) > 1 ||
        goneO.length > 0 ||
        goneT.length > 0);
    const add = along && (c.at !== t.at || !sameGone);
    // (As long as the scenes, on both sides: no one's own change to clash with.)
    const toEnd =
      b &&
      (ends ? ends.includes(c.id) : ranToEnd(c, O, endO)) &&
      ranToEnd(t, T, endT);
    const here =
      add || toEnd
        ? {
            ...c,
            ...(add ? { at: t.at } : {}),
            ...(toEnd ? { dur: t.dur } : {}),
          }
        : c;
    const v = mergeKept(b, here, t, held, over, found, ['clips', c.id]);
    if (v)
      kept.set(
        c.id,
        add ? { ...v, at: r3(Math.max(0, c.at + t.at - b.at)) } : v,
      );
    if (v && toEnd) ending.add(c.id);
  }
  // Taken out here, and changed (not only moved along) there.
  if (lost)
    for (const c of theirs.clips) {
      const b = B.get(c.id);
      if (
        b &&
        !O.has(c.id) &&
        !M.some((m) => sameKept(m.get(c.id), c)) &&
        !sameKept({ ...c, at: b.at }, b)
      )
        lost.push({
          path: ['clips', c.id],
          was: b,
          mine: undefined,
          theirs: c,
        });
    }
  // In their order, so both sides come to the one edit, with clips made
  // there (one made there and taken out here stays out), and clips only here
  // after what they follow here.
  const clips = [];
  for (const c of theirs.clips) {
    if (kept.has(c.id)) clips.push(kept.get(c.id));
    else if (!O.has(c.id) && !B.has(c.id)) clips.push(c);
  }
  ours.clips.forEach((c, i) => {
    if (T.has(c.id) || !kept.has(c.id)) return;
    const after = i
      ? clips.findIndex((x) => x.id === ours.clips[i - 1].id)
      : -1;
    clips.splice(after < 0 ? clips.length : after + 1, 0, kept.get(c.id));
  });
  const out = { ...ours, clips };
  for (const k of new Set([
    ...Object.keys(base || {}),
    ...Object.keys(ours),
    ...Object.keys(theirs),
  ])) {
    if (k === 'clips' || k === 'tracks') continue;
    const was = mine.map((m) => m[k]);
    // (Chapters and markers changed on both sides: each by its id.)
    const both =
      (k === 'chapters' || k === 'markers') &&
      !sameKept(theirs[k], base?.[k]) &&
      !sameKept(theirs[k], ours[k]) &&
      !sameKept(ours[k], base?.[k]) &&
      !was.some((m) => sameKept(m, theirs[k]));
    let v = both
      ? mergeChapters(base?.[k], ours[k], theirs[k], over, found, k)
      : mergeKept(base?.[k], ours[k], theirs[k], was, over, found, [k]);
    if (k === 'cap') v = keepWords(v, base?.[k], ours[k], theirs[k], over);
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  // The lanes: theirs when they're as they were here, else ours with what
  // changed there on each; with each lane made there after the one it
  // follows there (one left with nothing on it goes when the edit's read:
  // tidyLanes).
  const laneOf = (list, id) => (list || []).find((t) => t.id === id);
  const tracks = sameKept(ours.tracks, base?.tracks)
    ? theirs.tracks.slice()
    : ours.tracks.map((l) => {
        const b = laneOf(base?.tracks, l.id),
          t = laneOf(theirs.tracks, l.id);
        return b && t
          ? mergeKept(b, l, t, [], over, found, ['tracks', l.id])
          : l;
      });
  const was = new Set((base?.tracks || []).map((t) => t.id));
  theirs.tracks.forEach((t, i) => {
    if (was.has(t.id) || tracks.some((x) => x.id === t.id)) return;
    const after = i
      ? tracks.findIndex((x) => x.id === theirs.tracks[i - 1].id)
      : -1;
    tracks.splice(after + 1, 0, t);
  });
  out.tracks = tracks;
  let e = keepMeeting(out, O, T, found, meet);
  // (A lane each side made for it, a merge's own: nobody's choice, and nothing to say.)
  if (found?.length)
    for (let i = found.length - 1; i >= 0; i--) {
      const f = found[i];
      if (
        f.path[0] === 'clips' &&
        f.path[2] === 'track' &&
        f.path.length === 3 &&
        !was.has(f.mine) &&
        !was.has(f.theirs)
      )
        found.splice(i, 1);
    }
  if (over) over.clash = found.length;
  if (ending.size) {
    const end = seenEnd(e);
    e = {
      ...e,
      clips: e.clips.map((c) =>
        ending.has(c.id)
          ? {
              ...c,
              dur: r3(Math.max(MIN_DUR, Math.min(maxDurOf(c), end - c.at))),
            }
          : c,
      ),
    };
  }
  // Two clips a lane can't hold at once (a scene added there where one
  // moved up here, each fine on its own): the later one goes on the next
  // free lane of its kind, as anything placed does.
  if (!anyOverlap(e.clips)) return e;
  const on = new Map();
  const clash = [];
  for (const c of e.clips) {
    const lane = on.get(c.track) || [];
    if (
      lane.some((o) => o.at < c.at + c.dur - EPS && c.at < o.at + o.dur - EPS)
    )
      clash.push(c);
    else on.set(c.track, [...lane, c]);
  }
  if (!clash.length) return e;
  const moved = new Set(clash.map((c) => c.id));
  const placed = room(
    { ...e, clips: e.clips.filter((c) => !moved.has(c.id)) },
    clash,
  );
  return { ...placed, clips: inOrder(e, placed.clips) };
}
/** One step of undo or redo, made while other changes have come in: edit `cur`
    with what changed from `was` to `want` (that step, either way) and nothing
    else, so what they did stays. What they've changed since on the same field
    stays too, and is counted: { edit, kept }. */
export function stepOver(was, want, cur) {
  const over = { clash: 0 };
  const merged = mergeEdits(packEdit(was), packEdit(want), packEdit(cur), [], {
    over,
  });
  return { edit: unpackEdit(merged), kept: over.clash };
}
/** Edit `draft`, made from `base` (a drag's), on top of `cur`, the edit
    as it is now: what the draft changed with what changed in `cur` since
    (a reply, captions made meanwhile), the draft's where both changed the
    same thing: what's dragged goes where it's let go. */
export const rebase = (draft, base, cur) =>
  !base || cur === base
    ? draft
    : unpackEdit(
        mergeEdits(packEdit(base), packEdit(draft), packEdit(cur), [], {
          shift: false,
        }),
      );
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function packCap(cap) {
  const o = { on: !!cap.on };
  if (cap.file) o.file = cap.file;
  if (cap.preset && cap.preset !== 'clean') o.preset = cap.preset;
  if (cap.style && Object.keys(cap.style).length) o.style = cap.style;
  if (cap.n > 0) o.n = cap.n;
  const places = normPlaces(cap.places);
  if (places.length) o.places = places;
  // A copy's: the edits its file may still be with (canvasClipboard.js
  // copiedContent).
  const from = Array.isArray(cap.from)
    ? cap.from.filter((x) => typeof x === 'string' && UUID.test(x)).slice(0, 4)
    : [];
  if (from.length) o.from = from;
  return o;
}
/* Where captions sit for a stretch of time instead of where their look
   puts them (captions.js placeAt): [{ at, end, pos, y }] on the timeline,
   by start, none overlapping (an earlier one keeps its time). */
export const PLACES_MAX = 200;
export function normPlaces(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const ok = list
    .filter(
      (p) =>
        p &&
        Number.isFinite(p.at) &&
        Number.isFinite(p.end) &&
        ['t', 'c', 'b'].includes(p.pos),
    )
    .map((p) => ({
      at: r3(Math.max(0, p.at)),
      end: r3(p.end),
      pos: p.pos,
      y: Number.isFinite(p.y)
        ? Math.max(-1000, Math.min(1000, Math.round(p.y)))
        : 0,
    }))
    .sort((a, b) => a.at - b.at);
  for (const p of ok) {
    const at = Math.max(p.at, out.at(-1)?.end ?? 0);
    if (p.end - at >= 0.05 - EPS && out.length < PLACES_MAX)
      out.push({ ...p, at });
  }
  return out;
}
/* A long edit's clips, in a file of their own (`<workspace>/edits/<name>.json`,
   server/videoEdits.js), named by what's in them, as captions name their
   words: a change is a new file, so undo, a duplicate node or a copied
   canvas names one that's still there. The node keeps the rest of the
   edit, the file's name (`file`), how many clips (`n`) and how long it
   runs (`len`). */
export const CLIPS_FILE = /^e[a-z0-9]{8,16}$/;
/** The name of a file of clips `clips` (as packed), from what's in it (the
    same here and on the server). */
export function clipsName(clips) {
  const s = JSON.stringify(clips);
  // cyrb53, two halves.
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    'e' +
    (h2 >>> 0).toString(36).padStart(7, '0') +
    (h1 >>> 0).toString(36).padStart(7, '0')
  );
}
/** What a kept edit (node content `timeline`, as keptEdit leaves it) holds,
    in a few letters: the same however its keys come back (sorted, as
    keptKey's: a node's content is jsonb). An agent's undo names what its
    change left by it (server/mcpTools.js). */
export const editSig = (timeline) => clipsName([sortKeys(timeline ?? null)]);
/** The file a kept edit's clips are in, when they aren't on its node. */
export const clipsFileOf = (raw) =>
  raw &&
  typeof raw === 'object' &&
  !Array.isArray(raw.clips) &&
  CLIPS_FILE.test(raw.file || '')
    ? raw.file
    : null;
const bytesOf = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
/** Packed edit `packed` as its node keeps it (`timeline`): whole when it
    fits, else without its clips, which go in their own file (`file`,
    `clips`, to save before the node names it). */
export function keptEdit(packed) {
  if (bytesOf(packed) <= NODE_BYTES)
    return { timeline: packed, file: null, clips: null };
  const { clips, ...rest } = packed;
  const file = clipsName(clips);
  const len = clips.reduce(
    (m, c) => Math.max(m, (c.at || 0) + (c.dur || 0)),
    0,
  );
  return {
    timeline: { ...rest, file, n: clips.length, len: r3(len) },
    file,
    clips,
  };
}
/** A file of clips as it was read: its list, or null. */
export const normClips = (raw) =>
  Array.isArray(raw) && raw.length <= 20000
    ? raw.filter((c) => c && typeof c === 'object' && !Array.isArray(c))
    : null;

// Clip files this tab has read or saved, by name (a name is always the
// same clips): the studio's canvas, editor and export queue read them here.
// The server passes the clips it read instead.
const clipLists = new Map();
const CLIP_LISTS = 40;
export function putClips(file, clips) {
  if (!CLIPS_FILE.test(file || '') || !Array.isArray(clips)) return;
  clipLists.delete(file);
  clipLists.set(file, clips);
  while (clipLists.size > CLIP_LISTS)
    clipLists.delete(clipLists.keys().next().value);
}
export const getClips = (file) => (file ? clipLists.get(file) || null : null);
const reading = new Map();
/** The clips in file `file`, read once a tab with `read(file)` (resolving
    to the list), kept here. */
export function fetchClips(file, read) {
  const got = getClips(file);
  if (got) return Promise.resolve(got);
  let p = reading.get(file);
  if (!p) {
    p = Promise.resolve()
      .then(() => read(file))
      .then((raw) => {
        const list = normClips(raw);
        if (!list) throw new Error('This video edit’s clips couldn’t be read.');
        putClips(file, list);
        return list;
      })
      .finally(() => reading.delete(file));
    reading.set(file, p);
  }
  return p;
}
// How many failed reads of a clips file the canvas takes before saying so.
export const CLIP_TRIES = 4;
/** Whether the canvas reads a clips file again now, its reads having failed
    as `failed` (clipsMiss; none yet: yes). `shown`: the canvas is showing. */
export const clipsTryNow = (failed, shown, now = Date.now()) => {
  if (!failed) return true;
  if (failed.away) return shown;
  return failed.n < CLIP_TRIES && now - failed.at >= 3000 * failed.n;
};
/** How a clips file's reads have failed, after one more on top of `failed`.
    With another view showing (`shown` false) no one's waiting on it: it isn't
    counted, and it's read again once the canvas shows. */
export const clipsMiss = (failed, shown, now = Date.now()) => ({
  at: now,
  n: (failed?.n || 0) + (shown ? 1 : 0),
  ...(shown ? {} : { away: true }),
});
/** Whether kept edit `raw` can be read here: its clips are on it, or this
    tab has their file. */
export const clipsHere = (raw) => !clipsFileOf(raw) || !!getClips(raw.file);

/** An edit as it was kept (or null for nothing usable, or clips in a file
    not read yet), with what it may lack filled in. `clips`: its clips, when
    they're in a file and read by the caller. */
export function unpackEdit(raw, clips) {
  if (!raw || typeof raw !== 'object') return null;
  const file = clipsFileOf(raw);
  if (file) {
    const list = clips === undefined ? getClips(file) : normClips(clips);
    if (!list) return null;
    const { file: _f, n: _n, len: _l, ...rest } = raw;
    // Copies: a lane put right below stays out of the list kept here.
    raw = { ...rest, clips: list.map((c) => ({ ...c })) };
  }
  if (!Array.isArray(raw.clips)) return null;
  const e = {
    ...newEdit(),
    ...raw,
    ratio: RATIOS.some((r) => r[0] === raw.ratio) ? raw.ratio : '16:9',
    fps: FPS_LIST.includes(raw.fps) ? raw.fps : 30,
    tracks: (Array.isArray(raw.tracks) ? raw.tracks : []).filter(
      (t) => t && t.id && LANES.includes(t.kind),
    ),
  };
  if (!(raw.cap && typeof raw.cap === 'object' && !Array.isArray(raw.cap)))
    delete e.cap;
  else if (raw.cap.places !== undefined) {
    const places = normPlaces(raw.cap.places);
    e.cap = { ...raw.cap, places };
    if (!places.length) delete e.cap.places;
  }
  const chapters = normChapters(raw.chapters);
  if (chapters.length) e.chapters = chapters;
  else delete e.chapters;
  const markers = normMarkers(raw.markers);
  if (markers.length) e.markers = markers;
  else delete e.markers;
  const lanes = new Set(e.tracks.map((t) => t.id));
  e.clips = raw.clips.filter(
    (c) =>
      c && c.id && LANES.includes(c.kind) && Number.isFinite(c.at) && c.dur > 0,
  );
  // A clip whose lane is gone goes on the first of its kind.
  for (const c of e.clips)
    if (!lanes.has(c.track)) {
      let t = e.tracks.find((x) => x.kind === c.kind);
      if (!t) {
        [e.tracks] = [withLane(e, c.kind)[0].tracks];
        t = e.tracks.find((x) => x.kind === c.kind);
      }
      c.track = t.id;
      lanes.add(t.id);
    }
  return tidyLanes(e);
}
/** How many bytes edit `edit` takes as it's kept (on its node and in its
    clips' file). */
export const editBytes = (edit) => bytesOf(packEdit(edit));

/** The start of the frame (at `fps`) that time `t` is in: where what's
    added at the playhead goes, so it's seen there even when the playhead
    was paused between two frames. */
export const frameIn = (t, fps = 30) =>
  Math.floor(Math.max(0, t) * fps + 1e-3) / fps;

/** Seconds as a timecode: 0:04.12 (minutes, seconds and frames at `fps`),
    or 1:02:03.04 past an hour. */
export function timecode(s, fps = 30) {
  // On a frame, in hundredths of a second: "0:01.97" is 1.97 s (frames
  // after the point read as hundredths: "0:01.29" had been 1 s 29 frames).
  const cs = Math.round((Math.round(Math.max(0, s) * fps) / fps) * 100);
  const sec = Math.floor(cs / 100);
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    ss = sec % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  return (h ? `${h}:${p2(m)}` : `${m}`) + `:${p2(ss)}.${p2(cs % 100)}`;
}
/** A time typed to go to (the transport's time, TimeField.jsx), in
    seconds: "1:23", "83", "1:02:03.5" or "83s", or "+5" and "-2.5" on from
    `now`; null when it can't be read. */
export function parseTime(text, now = 0) {
  const s = String(text ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/s(ec)?$/i, '');
  const m = /^([+-])?((?:\d+:){0,2}\d*(?:[.,]\d*)?)$/.exec(s);
  if (!m || !/\d/.test(m[2])) return null;
  const parts = m[2].replace(',', '.').split(':');
  // Minutes and seconds under an hour or a minute, but the first: "1:75"
  // is a typo, not 2:15.
  if (parts.slice(1).some((p) => !(Number(p || 0) < 60))) return null;
  const secs = parts.reduce((sum, p) => sum * 60 + Number(p || 0), 0);
  if (!Number.isFinite(secs)) return null;
  return m[1] === '+' ? now + secs : m[1] === '-' ? now - secs : secs;
}
/** Seconds as a length: "5 s", "1:05". */
export function lengthLabel(s) {
  if (s < 60) return `${Math.round(s * 10) / 10} s`;
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
}
/** `t` on the frame grid of `fps`. */
export const onFrame = (t, fps = 30) => Math.round(t * fps) / fps;
/** What's marked In to Out (`io`: [in, out], either null for the start or
    the end) as a part of a video `len` long, [from, to], or null. */
export const ioPart = (io, len) => {
  if (!io) return null;
  const a = Math.max(0, io[0] ?? 0),
    b = Math.min(len, io[1] ?? len);
  return b - a > 0.01 ? [a, b] : null;
};

/* Groups (as Figma's): layers moved, sized, turned, faded and animated as
   one. A group is a clip of its own (kind 'group', on a group lane at the
   top) that draws nothing, spanning its layers (each has `grp`, the
   group's id); its place, size, turn, opacity, blur, keyframes, path and
   animations are drawn onto every layer about its middle (`px`, `py`:
   frame pixels from the frame's), and by layer, its animations play on
   each in turn (frame.js). A group can be a layer of another (its own
   `grp`): the outer one's place, size and turn are put on the inner one's,
   and so on in, its bar on a lane over theirs. It follows its layers:
   moved or trimmed, it spans them again (fitGroups); moved, copied or
   deleted, they go with it. */
export const isGroup = (c) => c?.kind === 'group';
/** Clip `c`'s group (the one it's a layer of), or null. */
export const groupOf = (edit, c) =>
  c?.grp
    ? edit.clips.find((g) => g.id === c.grp && g.kind === 'group') || null
    : null;
/** The groups clip `c` is in: its own first, then the one that's in, out
    to the outermost. */
export function groupsOf(edit, c) {
  const out = [];
  const seen = new Set([c?.id]);
  for (let g = groupOf(edit, c); g && !seen.has(g.id); g = groupOf(edit, g)) {
    out.push(g);
    seen.add(g.id);
  }
  return out;
}
/** Group `id`'s layers (the groups in it among them). */
export const membersOf = (edit, id) =>
  edit.clips.filter((c) => c.grp === id && c.id !== id);
/** What group `id` draws: its layers and those of the groups in it, but
    not those groups. */
export const layersOf = (edit, id) =>
  withMembers(edit, [id])
    .map((x) => (x === id ? null : clipOf(edit, x)))
    .filter((c) => c && c.kind !== 'group');
/** Clips `ids` with every group's layers among them, and the layers of
    the groups in those, all the way in. */
export function withMembers(edit, ids) {
  if (!ids.some((id) => clipOf(edit, id)?.kind === 'group')) return ids;
  const kids = new Map();
  for (const c of edit.clips)
    if (c.grp && c.grp !== c.id)
      kids.get(c.grp)?.push(c.id) ?? kids.set(c.grp, [c.id]);
  const set = new Set(ids);
  const walk = [...ids];
  while (walk.length)
    for (const id of kids.get(walk.pop()) || [])
      if (!set.has(id)) {
        set.add(id);
        walk.push(id);
      }
  return [...set];
}
/** Clips `ids` with the other of each lifted pair among them (lift.js): a
    recording and the camera lifted out of it, still showing its file. */
export function withLifted(edit, ids) {
  const set = new Set(ids);
  for (const id of ids) {
    const c = clipOf(edit, id);
    if (c?.lf)
      for (const o of edit.clips)
        if (o.lf === c.lf && o.asset === c.asset && (o.lift || o.lifted))
          set.add(o.id);
  }
  return [...set];
}
/** What grouping clips `ids` takes in: those that can be grouped (seen,
    not on a locked lane; one picked with a group it's in goes as that
    group does), the groups each is in (groupsOf's), and the group the new
    one goes in (`home`: the innermost they're all in, else null). */
export function groupable(edit, ids) {
  const picked = new Set(ids);
  const list = [...picked]
    .map((id) => clipOf(edit, id))
    .filter((c) => c && c.kind !== 'audio' && !trackOf(edit, c.track)?.lock)
    .filter((c) => !groupsOf(edit, c).some((g) => picked.has(g.id)));
  const chains = list.map((c) => groupsOf(edit, c));
  const home = list.length
    ? chains[0].find((g) =>
        chains.every((ch) => ch.some((x) => x.id === g.id)),
      ) || null
    : null;
  return { list, chains, home };
}
/** Edit `edit` with clips `ids` (pictures, videos, words, shapes and
    groups) in a new group about `mid` ([x, y], frame pixels from the
    middle of the frame it's drawn in: the whole frame's, or in a group,
    that group's own); the edit and the group's id (null when there's
    nothing to group). It goes in the group they're all in (groupable's
    `home`); one taken out of a group on the way there is kept where it
    was drawn, as ungrouping keeps it (`spot` as ungroupClips'). */
export function groupClips(edit, ids, mid = [0, 0], spot) {
  const { list, chains, home } = groupable(edit, ids);
  if (!list.length) return [edit, null];
  const F = frameOf(edit.ratio);
  const out = new Map();
  list.forEach((c, i) => {
    let x = c;
    for (const g of chains[i]) {
      if (g.id === home?.id) break;
      x = baked(dropGrp(x), g, F, spot);
    }
    out.set(c.id, x);
  });
  const at = Math.min(...list.map((c) => c.at)),
    end = Math.max(...list.map(endOf));
  let e = edit,
    lane;
  [e, lane] = groupLane(e, at, end - at, home, list.filter(isGroup));
  const id = shortId(idsOf(e));
  const n = e.clips.filter(isGroup).length + 1;
  const g = {
    id,
    kind: 'group',
    track: lane,
    at: r3(at),
    dur: r3(end - at),
    name: `Group ${n}`,
  };
  if (home) g.grp = home.id;
  if (mid[0]) g.px = r1(mid[0]);
  if (mid[1]) g.py = r1(mid[1]);
  e = {
    ...e,
    clips: [
      ...e.clips.map((c) =>
        out.has(c.id) ? { ...out.get(c.id), grp: id } : c,
      ),
      g,
    ],
  };
  return [tidyLanes(fitGroups(e)), id];
}
// A group lane for a group from `at` for `dur` (`skip`: clips not in its
// way): under the lane of the group it's in (`home`) and over the lanes of
// the groups in it (`kids`), so an outer group's bar is over its inner
// ones'. One free there, else a new one between.
function groupLane(edit, at, dur, home, kids = [], skip) {
  if (!home && !kids.length) return laneFor(edit, 'group', at, dur, null, skip);
  const ix = (id) => edit.tracks.findIndex((t) => t.id === id);
  const lo = home ? ix(home.track) : -1;
  const hi = kids.length
    ? Math.min(...kids.map((k) => ix(k.track)))
    : edit.tracks.length;
  const ok = edit.tracks.filter(
    (t, i) =>
      i > lo &&
      i < hi &&
      t.kind === 'group' &&
      !t.lock &&
      isFree(edit, t.id, at, dur, skip),
  );
  if (ok.length) return [edit, (kids.length ? ok.at(-1) : ok[0]).id];
  const id = 'g' + shortId(idsOf(edit), 4);
  const tracks = edit.tracks.slice();
  tracks.splice(kids.length ? Math.max(0, hi) : lo + 1, 0, {
    id,
    kind: 'group',
  });
  return [{ ...edit, tracks }, id];
}
const dropGrp = (c) => {
  const { grp: _g, ...rest } = c;
  return rest;
};
/** Edit `edit` without groups `ids`, a level each: their layers (a group
    among them too) back in the group it was in, or on their own, each kept
    where it was drawn: a group's place, size, turn and opacity (as they
    are at its start; its animations go) put on its layers. `spot(c)`:
    where a layer's middle rests on the frame before its own offset ([x, y]
    frame pixels; the frame's middle unless said; a group's own middle). */
export function ungroupClips(edit, ids, spot) {
  const gone = new Set(ids.filter((id) => clipOf(edit, id)?.kind === 'group'));
  if (!gone.size) return edit;
  const F = frameOf(edit.ratio);
  const clips = [];
  for (const c of edit.clips) {
    if (gone.has(c.id)) continue;
    // (Out of each group going, inner first, as each drew it.)
    let x = c;
    for (let n = 0; x.grp && gone.has(x.grp) && n < 64; n++) {
      const g = clipOf(edit, x.grp);
      x = baked(g.grp ? { ...x, grp: g.grp } : dropGrp(x), g, F, spot);
    }
    clips.push(x);
  }
  return tidyLanes({ ...edit, clips });
}
// Layer `c` (a group too) with group `g`'s pose (at its start) put on it.
function baked(c, g, F, spot) {
  const v = (p, d) => {
    const list = g.keys?.[p];
    return list?.length ? list[0][1] : (g[p] ?? d);
  };
  const gx = v('x', 0),
    gy = v('y', 0),
    gs = v('scale', 1),
    gr = v('rot', 0),
    go = v('opacity', 1);
  if (!gx && !gy && gs === 1 && !gr && go === 1) return c;
  // (A group's middle rests at its own point.)
  const [sx, sy] =
    c.kind === 'group'
      ? [F.w / 2 + (c.px || 0), F.h / 2 + (c.py || 0)]
      : spot?.(c) || [F.w / 2, F.h / 2];
  const cx = F.w / 2 + (g.px || 0),
    cy = F.h / 2 + (g.py || 0);
  const a = (gr * Math.PI) / 180;
  // Its middle at offset (x, y), where the group puts it.
  const place = (x, y) => {
    const dx = (sx + x - cx) * gs,
      dy = (sy + y - cy) * gs;
    return [
      cx + gx + dx * Math.cos(a) - dy * Math.sin(a) - sx,
      cy + gy + dx * Math.sin(a) + dy * Math.cos(a) - sy,
    ];
  };
  const turn = ([dx, dy]) => [
    (dx * Math.cos(a) - dy * Math.sin(a)) * gs,
    (dx * Math.sin(a) + dy * Math.cos(a)) * gs,
  ];
  const out = { ...c };
  const [x, y] = place(c.x || 0, c.y || 0);
  out.x = r1(x);
  out.y = r1(y);
  if (gs !== 1) out.scale = r3((c.scale ?? 1) * gs);
  if (gr) out.rot = r1((c.rot || 0) + gr);
  if (go !== 1) out.opacity = r3((c.opacity ?? 1) * go);
  if (c.keys) {
    const keys = { ...c.keys };
    const xs = keys.x || [],
      ys = keys.y || [];
    if (xs.length || ys.length) {
      // Each position keyframe where the group put it (both axes at once
      // where they're at one time; else each as far as the middle moved).
      const near = (list, t) => list.find((k) => Math.abs(k[0] - t) <= 1 / 60);
      keys.x = xs.map((k) => {
        const o = near(ys, k[0]);
        const [nx] = place(k[1], o ? o[1] : c.y || 0);
        const b = bendOf(k);
        const ob = o && bendOf(o);
        return b || ob
          ? [
              k[0],
              r1(nx),
              k[2] ?? null,
              [
                r1(turn([b?.[0] || 0, ob?.[0] || 0])[0]),
                r1(turn([b?.[1] || 0, ob?.[1] || 0])[0]),
              ],
            ]
          : [k[0], r1(nx), ...k.slice(2)];
      });
      keys.y = ys.map((k) => {
        const o = near(xs, k[0]);
        const [, ny] = place(o ? o[1] : c.x || 0, k[1]);
        const b = bendOf(k);
        const ob = o && bendOf(o);
        return b || ob
          ? [
              k[0],
              r1(ny),
              k[2] ?? null,
              [
                r1(turn([ob?.[0] || 0, b?.[0] || 0])[1]),
                r1(turn([ob?.[1] || 0, b?.[1] || 0])[1]),
              ],
            ]
          : [k[0], r1(ny), ...k.slice(2)];
      });
      if (!keys.x.length) delete keys.x;
      if (!keys.y.length) delete keys.y;
    }
    if (keys.scale && gs !== 1)
      keys.scale = keys.scale.map(([t, n, ...r]) => [t, r3(n * gs), ...r]);
    if (keys.rot && gr)
      keys.rot = keys.rot.map(([t, n, ...r]) => [t, r1(n + gr), ...r]);
    if (keys.opacity && go !== 1)
      keys.opacity = keys.opacity.map(([t, n, ...r]) => [t, r3(n * go), ...r]);
    out.keys = keys;
  }
  return out;
}
/** Edit `edit` with each group spanning its layers again (its keyframes
    kept where they were on the timeline), on a lane of its own where it
    would cover another; a group with no layers gone, and layers of a
    group that's gone on their own (and a group that would be in itself,
    by a ring of groups, on its own). A group in a group spans what the
    groups in it span. */
export function fitGroups(edit) {
  if (!edit?.clips?.some((c) => c.kind === 'group' || c.grp)) return edit;
  const byId = new Map(edit.clips.map((c) => [c.id, c]));
  const up = (c) =>
    c?.grp && c.grp !== c.id && byId.get(c.grp)?.kind === 'group'
      ? c.grp
      : null;
  // (In a ring: let out.)
  const ring = new Set();
  for (const c of edit.clips) {
    if (c.kind !== 'group' || !c.grp) continue;
    const seen = new Set();
    for (let p = up(c); p && !seen.has(p); p = up(byId.get(p))) {
      if (p === c.id) ring.add(c.id);
      seen.add(p);
    }
  }
  const parent = (c) => (ring.has(c.id) ? null : up(c));
  // What each group spans: every layer in it, all the way in.
  const span = new Map();
  for (const c of edit.clips) {
    if (c.kind === 'group') continue;
    const seen = new Set();
    for (let p = parent(c); p && !seen.has(p); p = parent(byId.get(p))) {
      seen.add(p);
      const s = span.get(p);
      if (s) {
        s.at = Math.min(s.at, c.at);
        s.end = Math.max(s.end, endOf(c));
      } else span.set(p, { at: c.at, end: endOf(c) });
    }
  }
  let changed = false,
    went = false;
  const moved = [];
  const clips = [];
  for (let c of edit.clips) {
    if (c.grp && !parent(c)) {
      if (c.kind !== 'group') {
        clips.push(dropGrp(c));
        changed = true;
        continue;
      }
      c = dropGrp(c);
      changed = true;
    }
    if (c.kind !== 'group') {
      clips.push(c);
      continue;
    }
    const s = span.get(c.id);
    if (!s) {
      changed = went = true;
      continue;
    }
    const at = r3(s.at),
      dur = r3(s.end - s.at);
    if (Math.abs(at - c.at) < EPS && Math.abs(dur - c.dur) < EPS) {
      clips.push(c);
      continue;
    }
    changed = true;
    const shift = c.at - at;
    const g = { ...c, at, dur };
    if (c.keys && Math.abs(shift) >= EPS)
      g.keys = Object.fromEntries(
        Object.entries(c.keys).map(([p, list]) => [
          p,
          list.map(([t, ...rest]) => [r3(t + shift), ...rest]),
        ]),
      );
    clips.push(g);
    moved.push(g.id);
  }
  if (!changed) return edit;
  let e = { ...edit, clips };
  // One now over another on its lane: onto a free one (under the group
  // it's in, over those in it).
  for (const id of moved) {
    const g = clipOf(e, id);
    if (isFree(e, g.track, g.at, g.dur, new Set([id]))) continue;
    let lane;
    const rest = { ...e, clips: e.clips.filter((c) => c.id !== id) };
    [e, lane] = groupLane(
      rest,
      g.at,
      g.dur,
      groupOf(rest, g),
      rest.clips.filter((c) => c.kind === 'group' && c.grp === id),
    );
    e = { ...e, clips: inOrder(edit, [...e.clips, { ...g, track: lane }]) };
  }
  return went || moved.length ? tidyLanes(e) : e;
}
