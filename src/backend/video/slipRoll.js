import * as E from './edit.js';
import { cutInto, cutsAround, splitOf } from './splits.js';
import * as S from './speedMap.js';

/* Slip and roll, the two trims that move nothing else (Premiere's Y and N,
   Final Cut's trim tool):

   - Slip: another part of a clip's file plays in it, the clip staying
     where it is, as long as it is. Its keyframes and fades stay where they
     are on the timeline; a screen recording's zooms and its words (the
     captions, kept by moments of the file: captions.js) go with what's
     said and shown.
   - Roll: the cut between two clips that touch moves, one getting longer
     as the other gets shorter, so nothing after them moves. The one after
     starts later or earlier in its file; its transition stays on the cut.

   Each goes only as far as the files have more to show (a picture, words,
   a freeze frame have no end), and a J or L cut at the clips' cuts
   (splits.js) keeps the sound it carries over. */

const EPS = 1e-3;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// A clip that plays its file (not a picture, words, a freeze frame).
const timed = (c) =>
  (c.kind === 'video' || c.kind === 'audio') && !!c.asset && !E.isFreeze(c);
/* Where a clip is in its file, what slip and roll measure against, at its
   speed as it goes (speedMap.js: a speed ramp's keyframes stay where they
   are on the clip, so a slip moves its whole file under the same curve):
   its first `dur` seconds on the timeline play fileSpan(c, dur) seconds of
   its file from `c.in`, and its file's first `secs` seconds from there
   last onTimeline(c, secs) on the timeline. */
export const fileSpan = (c, dur = c.dur) => S.fileAt(c, dur) - (c.in || 0);

/** Why clip `c` (in edit `edit`) can't slip, in a sentence, or '' when
    it can. */
export function whyNoSlip(edit, c) {
  if (!c) return 'There’s no clip there.';
  if (E.trackOf(edit, c.track)?.lock)
    return 'Its lane is locked: unlock it first.';
  if (E.isFreeze(c))
    return 'A freeze frame shows one frame: there’s nothing else to slip to.';
  if (!timed(c))
    return c.kind === 'video' && !c.asset
      ? 'It hasn’t been recorded yet.'
      : 'Only a video or a sound plays a part of its file to slip.';
  return '';
}

/** How far clip `c`'s file can slip under it (seconds the part shown
    starts later, negative earlier): [lo, hi], as far as its file goes
    either side (its length unknown, as far as wanted later), keeping the
    sound a J or L cut at its ends carries over. */
export function slipRoom(edit, c) {
  if (whyNoSlip(edit, c)) return [0, 0];
  const from = c.in || 0;
  const span = fileSpan(c);
  let lo = -from;
  let hi = c.len > 0 ? c.len - from - span : E.MAX_LEN;
  // (In file seconds, then kept: a J cut into it plays its sound from before
  // its first frame, an L cut out of it from past its last.)
  const [into, out] = isSceneCut(edit, c);
  const j = into ? splitOf(into) : 0,
    l = out ? splitOf(out) : 0;
  // (What a J cut plays in the `j` seconds before its picture, and an L cut
  // past its end: at the speed there, the curve's first or last held.)
  if (j > 0) lo = Math.max(lo, -S.fileAt(c, -j));
  if (l < 0 && c.len > 0)
    hi = Math.min(
      hi,
      c.len - from - span - (S.fileAt(c, c.dur - l) - S.fileEnd(c)),
    );
  return [r3(Math.min(0, lo)) || 0, r3(Math.max(0, hi))];
}
const isSceneCut = (edit, c) =>
  E.isScene(c) ? cutsAround(edit, c) : [null, null];

/** Edit `edit` with clip `id`'s file slipped `by` seconds (of its file:
    later, or earlier when less than 0), kept to its room (slipRoom). */
export function slipClip(edit, id, by) {
  const c = E.clipOf(edit, id);
  const [lo, hi] = slipRoom(edit, c);
  const d = r3(clamp(+by || 0, lo, hi));
  if (Math.abs(d) < EPS) return edit;
  const from = r3((c.in || 0) + d);
  return E.patchClip(edit, id, { in: from > 0 ? from : undefined });
}

/** Edit `edit` with clip `id` slipped `by` seconds, or to start `from`
    seconds into its file (the inspector's From): where that's past what its
    file has room to slip to, retimed from there instead (later into its
    file, shorter, the story closing up: edit.js retime), so a From typed
    always does something. */
export function slipOrTrim(edit, id, { by, from } = {}) {
  const c = E.clipOf(edit, id);
  if (!c) return edit;
  if (from == null) return slipClip(edit, id, by);
  const d = from - (c.in || 0);
  const [lo, hi] = slipRoom(edit, c);
  return d >= lo - EPS && d <= hi + EPS
    ? slipClip(edit, id, d)
    : E.retime(edit, id, { in: Math.max(0, from) });
}

/** The cut where two clips touch on lane `lane` nearest `t`, within `tol`
    seconds: { a, b, at } (a ends where b starts), or null. Scenes meeting
    on other lanes count, as their cuts do (edit.js cutsOf). */
export function rollAt(edit, lane, t, tol) {
  let best = null;
  const fps = edit.fps || 30;
  const meet = 1.5 / fps;
  const take = (a, b) => {
    if (!a || !b || a.id === b.id || a.kind === 'group' || b.kind === 'group')
      return;
    const d = Math.abs(b.at - t);
    if (d <= tol && (!best || d < Math.abs(best.at - t)))
      best = { a, b, at: b.at };
  };
  const on = edit.clips.filter((c) => c.track === lane);
  for (const b of on) {
    if (Math.abs(b.at - t) > tol) continue;
    take(
      on.find(
        (a) =>
          a !== b && Math.abs(E.endOf(a) - b.at) < meet && a.at < b.at - EPS,
      ),
      b,
    );
  }
  for (const cut of E.cutsOf(edit))
    if (cut.clip.track === lane || cut.from.track === lane)
      take(cut.from, cut.clip);
  return best;
}

/** The clip that ends where clip `id` starts (on its lane, else the scene
    before its cut), or null. */
export function rollMate(edit, id) {
  const b = E.clipOf(edit, id);
  if (!b) return null;
  const meet = 1.5 / (edit.fps || 30);
  return (
    edit.clips.find(
      (a) =>
        a.track === b.track &&
        a.id !== b.id &&
        a.kind !== 'group' &&
        Math.abs(E.endOf(a) - b.at) < meet &&
        a.at < b.at - EPS,
    ) ||
    E.cutsOf(edit).find((x) => x.clip.id === id)?.from ||
    null
  );
}

/** How far the cut between `a` (ending) and `b` (starting) can roll
    (seconds, later; negative earlier): [lo, hi], each clip kept at least
    MIN_DUR long, within what its file has, a J or L cut there keeping the
    sound it carries over (splits.js splitRoom: its file, and the clip it
    crosses into at least that long and MIN_DUR more). */
export function rollRoom(edit, a, b) {
  if (
    !a ||
    !b ||
    E.trackOf(edit, a.track)?.lock ||
    E.trackOf(edit, b.track)?.lock
  )
    return [0, 0];
  let lo = E.MIN_DUR - a.dur,
    hi = b.dur - E.MIN_DUR;
  const cut = cutInto(edit, b.id);
  const s = cut && cut.from.id === a.id ? splitOf(cut) : 0;
  // (Each as far as its file goes, at its speed as it goes: speedMap.js.)
  if (timed(b)) lo = Math.max(lo, S.timeAt(b, 0) + Math.max(0, s));
  if (timed(a) && a.len > 0)
    hi = Math.min(hi, S.timeAt(a, a.len) - a.dur - Math.max(0, -s));
  // A J cut's sound plays under the end of `a`, an L cut's under the start of `b`.
  if (s > 0) lo = Math.max(lo, s + E.MIN_DUR - a.dur);
  if (s < 0) hi = Math.min(hi, b.dur - E.MIN_DUR + s);
  return [r3(Math.min(0, lo)) || 0, r3(Math.max(0, hi))];
}

/** Edit `edit` with the cut into clip `id` (from the clip ending there:
    rollMate) rolled `by` seconds later (earlier when less than 0), kept to
    its room (rollRoom). */
export function rollCut(edit, id, by) {
  const b = E.clipOf(edit, id);
  const a = rollMate(edit, id);
  const [lo, hi] = rollRoom(edit, a, b);
  const d = r3(clamp(+by || 0, lo, hi));
  if (Math.abs(d) < EPS) return edit;
  const to = r3(b.at + d);
  const na = { ...a, dur: r3(to - a.at) };
  const nb = E.trimmed(b, 'start', to);
  return {
    ...edit,
    clips: edit.clips.map((c) => (c.id === a.id ? na : c.id === b.id ? nb : c)),
  };
}
