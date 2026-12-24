import { cursorNow } from './cursorTrack.js';
import { cropOf } from './frame.js';
import { isScreen } from './screenFx.js';
import { isFreeze, trackOf } from './edit.js';
import { fileEnd, timeAt } from './speedMap.js';

/* Click sounds: a soft click wherever a screen take recorded in Fil was
   clicked (its cursor's clicks, cursorTrack.js), as Screen Studio has them.
   Turned on, and how loud, in the Cursor section (ScreenLook.jsx) or by an
   agent (ops.js click_sounds), as `cks` (0–1) on the clip; off without it,
   as every clip was before. Each click is a sound of its own over the clip,
   made for the player and the export alike (lostWords.js earsOf), never
   saved: the kit's click (CLICK) on the clip's lane, for each click inside what
   the clip shows of its take, each a touch louder or softer and higher or lower
   than the next, so a run of them doesn't sound like a machine. */

/** The click's file (public/video-kit/5/sfx/click.mp3) and its length. */
export const CLICK = 'kit:5/sfx/click.mp3';
export const CLICK_LEN = 0.09;
/** How loud it plays to start with, when turned on. */
export const CLICK_VOL = 0.5;

/** How loud clip `c`'s click sounds play (0–1), 0 when they're off. */
export const clickLevel = (c) =>
  c?.kind === 'video' && Number.isFinite(c.cks) && c.cks > 0
    ? Math.min(1, c.cks)
    : 0;

// A number 0–1 from `n`, the same every time.
const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 2 ** 32;
};
/** Click `i`'s own volume (0.86–1 of the clip's) and speed (0.96–1.04:
    faster is higher), by its place in the take: the same however the clip
    is trimmed. */
export const clickVariation = (i) => ({
  vol: 0.86 + 0.14 * hash(i * 2 + 1),
  speed: 0.96 + 0.08 * hash(i * 2 + 2),
});

/** Clip `c`'s clicks it shows and plays, from `data` (its take's cursor):
    [{ t (timeline seconds), i (its place among the take's clicks) }], each
    inside what it shows of the take (its crop) and between its in and out,
    at its speed as it goes (speedMap.js: a ramp too). */
export function clickTimes(c, data = c?.asset ? cursorNow(c.asset) : null) {
  if (!data?.clicks?.length) return [];
  const [x0, y0, x1, y1] = cropOf(c) || [0, 0, 1, 1];
  const from = c.in || 0,
    to = fileEnd(c);
  const out = [];
  data.clicks.forEach(([ms, x, y], i) => {
    const s = ms / 1000,
      px = x / 10000,
      py = y / 10000;
    if (s < from || s >= to || px < x0 || px > x1 || py < y0 || py > y1) return;
    out.push({ t: Math.round((c.at + timeAt(c, s)) * 1e4) / 1e4, i });
  });
  return out;
}

/** The click sounds edit `edit` plays: a sound clip for each click of each
    screen take with them on, on a lane that shows (`cursor(asset)`: a
    take's cursor, cursorNow's). Not saved: lostWords.js earsOf adds them to
    what's heard. */
export function clickClips(edit, cursor = cursorNow) {
  const out = [];
  for (const c of edit?.clips || []) {
    const level = clickLevel(c);
    // (A freeze frame of it holds a moment: nothing's clicked.)
    if (
      !level ||
      !c.asset ||
      !isScreen(c) ||
      isFreeze(c) ||
      trackOf(edit, c.track)?.hide
    )
      continue;
    for (const { t, i } of clickTimes(c, cursor(c.asset))) {
      const { vol, speed } = clickVariation(i);
      out.push({
        id: `${c.id}~click${i}`,
        kind: 'audio',
        track: c.track,
        asset: CLICK,
        at: t,
        dur: Math.round((CLICK_LEN / speed) * 1e4) / 1e4,
        len: CLICK_LEN,
        speed,
        vol: Math.round(level * vol * 1e4) / 1e4,
        role: 'effect',
        duck: false,
        clickOf: c.id,
      });
    }
  }
  return out;
}
/** Whether edit `edit` has a clip with its click sounds on. */
export const anyClicks = (edit) =>
  !!edit?.clips?.some((c) => clickLevel(c) > 0);
