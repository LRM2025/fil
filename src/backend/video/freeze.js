import * as E from './edit.js';
import { valueAt } from './keys.js';
import { cameraOf } from './lift.js';

/* Freeze frames: a video stopped on one frame for a while, then carrying
   on, as Final Cut's Add Freeze Frame and Premiere's frame hold do. The
   held part is a clip of its own of the same file (`freeze`: the moment
   of the file it shows, in seconds), silent, with the clip's crop, look,
   effects and place on the frame as they were at that moment, so the
   preview (player.js), the export (render.js) and the timeline's
   filmstrip all show that one frame for as long as it lasts (edit.js
   sourceTime). It's trimmed, moved and deleted like any clip.

   Where it goes in: in the story (scenes meeting end to start, edit.js),
   the video stops there and everything after it moves later by its
   length, as when a scene's end is dragged longer; music running to the
   end runs on with it, and what was already playing across that moment
   (a voiceover) plays on over it. A video over the story (B-roll, a
   camera) leaves the story alone: only it gets longer, and a clip after
   it on its lane moves later if, and as far as, it now runs into it.

   A recording with its camera lifted out (lift.js) holds with its camera:
   both stop on the same frame, a pair still, and carry on together. At a
   clip's first frame the still takes the cut into it: its transition, and
   an L cut's sound carried over it (a J cut stays on the clip, its sound
   starting under the still). */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/** How long a freeze frame lasts when it's made, and at most. */
export const FREEZE_DUR = 2;
export const FREEZE_MAX = 600;

/** Why clip `c` can't have a freeze frame made of it, in a sentence, or ''
    when it can. */
export function whyNoFreeze(c) {
  if (!c) return 'There’s no clip there.';
  if (c.kind !== 'video') return 'Only a video can be frozen on a frame.';
  if (E.isFreeze(c))
    return 'It’s a freeze frame already: make it longer instead.';
  if (!c.asset) return 'It hasn’t been recorded yet.';
  if (c.html)
    return 'An HTML scene holds its last frame by itself: make it longer instead.';
  if (c.lifted)
    return 'It’s a camera lifted out of a recording: freeze the recording instead.';
  return '';
}

/** The moment of clip `c`'s file shown at `t` on the timeline, for a freeze
    frame: at its end, the last frame it shows (`fps` frames a second). */
export function frameOf(c, t, fps = 30) {
  const end = E.endOf(c);
  if (t >= end - EPS)
    return r3(Math.max(c.in || 0, E.sourceTime(c, end - 1 / fps)));
  return r3(E.sourceTime(c, Math.max(c.at, t)));
}

/** Edit `edit` with video clip `id` frozen at `t` on the timeline (kept to
    the clip: before its start, its first frame; at its end, its last) for
    `dur` seconds: { edit, id } with the freeze frame's id, or { edit, why }
    when it can't be (whyNoFreeze, a locked lane). */
export function freezeAt(edit, id, t, dur = FREEZE_DUR) {
  const c = E.clipOf(edit, id);
  // Its lifted camera, held with it (on its own lane, which may be locked).
  const cam = c?.lift ? cameraOf(edit, c) : null;
  const pair = cam && cam.asset === c.asset ? cam : null;
  const why =
    whyNoFreeze(c) ||
    (E.trackOf(edit, c.track)?.lock
      ? 'Its lane is locked: unlock it first.'
      : '') ||
    (pair && E.trackOf(edit, pair.track)?.lock
      ? 'Its camera’s lane is locked: unlock it first.'
      : '');
  if (why) return { edit, why };
  const fps = edit.fps || 30;
  const len = r3(clamp(+dur || FREEZE_DUR, E.MIN_DUR, FREEZE_MAX));
  const end = E.endOf(c);
  const at = clamp(t, c.at, end);
  // Before its first frame, after its last, or in it (cut in two there).
  const head = at - c.at < E.MIN_DUR - EPS;
  const tail = !head && end - at < E.MIN_DUR - EPS;
  const place = r3(head ? c.at : tail ? end : at);
  const frame = head ? r3(c.in || 0) : frameOf(c, tail ? end : at, fps);
  let e = edit;
  // What carries on after the still: the clip itself (and its camera), or
  // what was cut off it there (both of a pair are: E.withLifted).
  let after = head ? [c.id, ...(pair ? [pair.id] : [])] : [];
  if (!head && !tail) [e, after] = E.splitClips(e, [c.id], place);
  const story = E.isScene(c) && E.inStory(edit, c);
  if (story) {
    // Everything from there on later by its length, the music with it.
    e = E.rippleFrom(e, place, len, new Set(), E.seenEnd(e));
  } else if (after.length) {
    // Only what follows of it, on its own lane; then room made after it.
    const moving = new Set(after);
    e = {
      ...e,
      clips: e.clips.map((x) =>
        moving.has(x.id) ? { ...x, at: r3(x.at + len) } : x,
      ),
    };
  }
  const taken = new Set(e.clips.map((x) => x.id));
  const fid = E.shortId(taken, 5);
  taken.add(fid);
  const still = frozen(c, fid, place, len, frame, at - c.at);
  const made = [still];
  if (pair) {
    // Its camera held on the same frame, the two a pair of their own.
    const lf = E.shortId(new Set(e.clips.map((x) => x.lf).filter(Boolean)));
    still.lf = lf;
    made.push({
      ...frozen(pair, E.shortId(taken, 5), place, len, frame, at - pair.at),
      lf,
    });
  }
  // Into the cut it starts at: its transition, and an L cut's sound carried
  // over the still; a J cut's sound still starts before the clip, under it.
  if (head && (c.trans || c.split < 0)) {
    if (c.trans) still.trans = c.trans;
    if (c.split < 0) still.split = c.split;
    e = E.patchClip(e, c.id, {
      trans: undefined,
      ...(c.split < 0 ? { split: undefined } : {}),
    });
  }
  e = { ...e, clips: [...e.clips, ...made] };
  if (!story) for (const x of made) e = roomAfter(e, x.track, place);
  return { edit: e, id: fid };
}

// Clip `c` as a freeze frame `fid` at `at` for `dur`, showing `frame` of its
// file: its look kept, posed as it was `lt` seconds into it, and silent.
function frozen(c, fid, at, dur, frame, lt) {
  const x = { ...c, id: fid, at, dur, freeze: frame, in: frame };
  // Played and heard: what a still has none of.
  for (const k of [
    'speed',
    'trans',
    'split',
    'sd',
    'lf',
    'rr',
    'clean',
    'vol',
    'role',
    'duck',
    'mute',
    'fadeIn',
    'fadeOut',
    'anIn',
    'anOut',
    'anInDur',
    'anOutDur',
    'orient',
    'cap',
  ])
    delete x[k];
  // Its loops go on; its in and out stay with the parts either side.
  const loops = (c.anims || []).filter((a) => a.k === 'loop');
  if (loops.length) x.anims = loops;
  else delete x.anims;
  // Posed as it was then: each keyed value held.
  if (c.keys) {
    const keys = {};
    // (Not its volume or its speed: a still has neither, speedMap.js.)
    for (const p of Object.keys(c.keys))
      if (p !== 'vol' && p !== 'speed' && c.keys[p]?.length)
        keys[p] = [[0, valueAt(c, p, clamp(lt, 0, c.dur))]];
    if (Object.keys(keys).length) x.keys = keys;
    else delete x.keys;
  }
  return x;
}

// Edit `e` with the clips on lane `lane` from `from` on each moved later as
// far as it now runs into the one before it, in turn.
function roomAfter(e, lane, from) {
  const list = e.clips
    .filter((x) => x.track === lane && E.endOf(x) > from + EPS)
    .sort((a, b) => a.at - b.at || a.dur - b.dur);
  const moved = new Map();
  let end = -Infinity;
  for (const x of list) {
    const at = x.at < end - EPS ? r3(end) : x.at;
    if (at !== x.at) moved.set(x.id, at);
    end = Math.max(end, at + x.dur);
  }
  return moved.size
    ? {
        ...e,
        clips: e.clips.map((x) =>
          moved.has(x.id) ? { ...x, at: moved.get(x.id) } : x,
        ),
      }
    : e;
}
