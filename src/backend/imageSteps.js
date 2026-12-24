/* Which version of a picture a tile draws (media.jsx useSharp). Every image
   has a 640 px thumbnail; larger views are made as they're asked for: 1280 px,
   and 'full', up to 2500 px. */

export const STEPS = [
  [1280, 1280],
  ['full', 2500],
];
// A picture is drawn from a version with at least this many pixels for each
// one on screen, so the compressed thumbnail never stands in at its own size
// (a 2K picture's tile on a Retina screen at 100% shows the 1280 version).
export const HEADROOM = 1.25;

/** The version a picture drawn `drawn` CSS pixels wide needs, at canvas zoom
    `zoom` (null off the canvas) and device pixel ratio `dpr`, when the one it
    has (`have` pixels wide) is too small: { size, w }, or null. */
export function sharpStep(drawn, zoom, dpr, have = 640) {
  const need = drawn * (zoom || 1) * (dpr || 1) * HEADROOM;
  if (need <= have) return null;
  const [size, w] = STEPS.find(([, w]) => w >= need) || STEPS.at(-1);
  return w > have ? { size, w } : null;
}
