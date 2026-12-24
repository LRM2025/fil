/* A frame of a video kept as a picture: from the full view's player and the
   video editor's (the frame showing), and by time for an agent's save_frame.
   The server can't decode video, so an agent's frames are made in the
   studio wherever the canvas is open, as an export is (frameQueue.js). The
   ask is kept on the node as `render`, which never makes a new version of
   it: { frames: [seconds], asset (a file's id, none for a video edit's own
   frame), at, by, name }, then `claim` while a tab makes them, and `made`
   ([{ t, asset, node }]) or `error`. Nothing here needs a browser. */

/** The most frames one ask takes. */
export const FRAMES_MAX = 12;

/** Second `t` as a file's name says it: "12.4s", "1m12s". */
export function frameWord(t) {
  const s = Math.max(0, Number(t) || 0);
  if (s < 59.95) return `${Math.round(s * 10) / 10}s`;
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}s`;
}

/** Node content `c`'s export asked for (renderQueue.js), not frames. */
export const exportOf = (c) => (c?.render?.frames ? null : c?.render || null);

/** Times `list` as an ask keeps them: each a number of seconds in order,
    to the millisecond, none twice. */
export const framesOf = (list) =>
  [
    ...new Set(
      (Array.isArray(list) ? list : []).map(
        (t) => Math.round(Number(t) * 1000) / 1000,
      ),
    ),
  ]
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);

/** Whether ask `r` is for these frames of this file: asking again waits on
    it rather than making them twice. */
export const sameFrames = (r, times, asset) =>
  !!r?.frames &&
  !r.error &&
  (r.asset || null) === (asset || null) &&
  JSON.stringify(r.frames) === JSON.stringify(framesOf(times));

// A claim left behind by a tab that closed is taken over after this long.
const STALE = 5 * 60 * 1000;
/** Whether node content `c` asks for frames no one is making. */
export const wantsFrames = (c, now = Date.now()) => {
  const r = c?.render;
  return (
    !!r?.frames &&
    !r.made &&
    !r.error &&
    (!r.claim || now - Date.parse(r.claim.at) > STALE)
  );
};
