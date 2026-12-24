/* Finer edges for a person cut out of a video (cutout.js), made by VEED's
   video background removal (fast, its edges refined) on fal.ai: what the
   editor and the server (server/matte.js) share. The stretch of a file a
   clip plays is made into a video of its own in the editor (at most
   MATTE_FPS frames a second, MATTE_SIDE pixels on its long side, no
   sound), sent to VEED, and what comes back (a WebM whose see-through
   parts are the background) is the person's mask for every clip of that
   file within the stretch, in place of the segmenter's: the picture and
   sound stay the file's own. Priced by its frames, as VEED charges. */

import { isFreeze, speedOf } from './edit.js';
import { fileEnd, ramped } from './speedMap.js';

export const MATTE_MODEL = 'fal/veed-video-cutout';
// fal's endpoint, and what it's asked for: a WebM with its alpha, the
// edges refined, made for a person.
export const MATTE_ENDPOINT = 'veed/video-background-removal/fast';
// A stretch is made at most this many frames a second and this many
// pixels on its long side; a stretch this long at most.
export const MATTE_FPS = 30;
export const MATTE_SIDE = 1920;
export const MATTE_MAX_S = 5 * 60;
// What VEED charges for 30 frames, edges refined (a credit is a cent).
export const MATTE_USD_30 = 0.012;

/** What `frames` frames cost, in dollars. */
export const matteUsd = (frames) => (Math.max(0, frames) * MATTE_USD_30) / 30;
/** The frames a stretch `seconds` long is made with, at most. */
export const matteFrames = (seconds) =>
  Math.max(1, Math.ceil(Math.max(0, seconds) * MATTE_FPS - 1e-6));
/** What a stretch `seconds` long costs, in cents (at most: a file with fewer
    frames a second costs less, settled when it's made). */
export const matteCredits = (seconds) =>
  Math.max(1, Math.ceil(matteUsd(matteFrames(seconds)) * 100 - 1e-6));

const ms = (s) => Math.round(s * 1000) / 1000;
/** The stretch of its file clip `c` plays: [from, to] in seconds. */
export const matteRange = (c) => {
  const from = Math.max(0, c.in || 0);
  // (A freeze frame plays one frame of its file: freeze.js; ramped, as far
  // as its speed takes it, speedMap.js.)
  return [
    ms(from),
    ms(
      isFreeze(c)
        ? from + 1 / MATTE_FPS
        : ramped(c)
          ? Math.max(from, fileEnd(c))
          : from + Math.max(0, c.dur || 0) * speedOf(c),
    ),
  ];
};
// A stretch made covers what's played within a frame of its ends.
const NEAR = 1 / MATTE_FPS;
/** Whether matte `m` ({ asset, from, to }) covers clip `c`'s stretch. */
export const covers = (m, c) => {
  if (!m || m.asset !== c.asset) return false;
  const [from, to] = matteRange(c);
  return m.from <= from + NEAR && m.to >= to - NEAR;
};
/** Clip `c`'s finer mask, made and still its file's: { asset, from, to,
    file }, or null. */
export const matteOf = (c) =>
  c?.matte?.file && c.kind === 'video' && c.cut && covers(c.matte, c)
    ? c.matte
    : null;
/** The id the editor's files know matte `m` by (media.js). */
export const matteId = (m) => `matte:${m.asset}/${m.file}`;
export const isMatteId = (id) =>
  typeof id === 'string' && id.startsWith('matte:');
/** Clip `c`'s finer edges as a clip of their own: their mask's video,
    played as `c` is, its file starting where the stretch made does
    (player.js, render.js); or null. */
export function matteClip(c) {
  const m = matteOf(c);
  return m
    ? {
        id: `${c.id}~matte`,
        kind: 'video',
        asset: matteId(m),
        track: c.track,
        at: c.at,
        dur: c.dur,
        in: (c.in || 0) - m.from,
        speed: c.speed,
        ...(isFreeze(c) ? { freeze: c.freeze - m.from } : {}),
        ...(ramped(c) ? { keys: { speed: c.keys.speed } } : {}),
      }
    : null;
}
/** Where matte `file` of library video `asset` is kept, and the stretch
    sent to make it (`upload`, the editor's). */
export const mattePath = (ws, asset, file) =>
  `${ws}/mattes/${asset}/${file}.webm`;
export const matteSource = (ws, asset, upload) =>
  `${ws}/mattes/${asset}/${upload}.src.mp4`;
