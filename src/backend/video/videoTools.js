/* A video's tools in its full view's Edit (ImageEditor.jsx FullView), down
   the same rail as a picture's (ImageTools.jsx ToolRail): Trim, Crop and
   Effects (its look, VideoLook.jsx) make the video again in this browser,
   free, as a new video beside it (lookRender.js lookVideo); Clips, Reframe
   and the video editor act on its canvas node (`setup.video`). The sums behind
   them live here, apart from the screens, so they can be tested. Times are
   seconds of the video, places its own pixels. */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = (n) => Math.round(n * 1000) / 1000;

/** The tools in a video's rail, in order: id, rail label, menu label, icon
    and what each does. */
export const VIDEO_TOOLS = [
  ['trim', 'Trim', 'Trim', 'scissors', 'Keep a part of it · free'],
  ['crop', 'Crop', 'Crop', 'crop', 'Crop it to a shape · free'],
  [
    'look',
    'Effects',
    'Effects',
    'sliders',
    'Light, colour, grain, blur and more · free',
  ],
  [
    'clips',
    'Clips',
    'Find clips',
    'smartphone',
    'Its best moments as 9:16 shorts',
  ],
  [
    'reframe',
    'Reframe',
    'Reframe',
    'frame',
    'All of it in 9:16, 4:5 or 1:1 · free',
  ],
  [
    'editor',
    'Video editor',
    'Open in the video editor',
    'film',
    'Captions, tighten, clean sound and more',
  ],
];
/** Those that act on the video's canvas node rather than open beside it. */
export const VIDEO_ACTIONS = ['clips', 'reframe', 'editor'];

/** The tools video `a` gets where its Edit is set up as `edit` (editSetup):
    the ones made in the browser where new files can be kept beside it,
    and Clips, Reframe and the video editor where its node offers them. */
export function videoTools(edit, a) {
  if (!edit?.onFiles || a?.kind !== 'video' || !a.url) return [];
  return VIDEO_TOOLS.filter(
    ([id]) =>
      !VIDEO_ACTIONS.includes(id) || typeof edit.video?.[id] === 'function',
  );
}
/** The tool a video's Edit opens on: `want` when it's one that opens, else
    Trim. */
export const firstVideoTool = (want) =>
  VIDEO_TOOLS.some(([id]) => id === want) && !VIDEO_ACTIONS.includes(want)
    ? want
    : 'trim';

/* ---------- trim ---------- */

// The shortest part Trim keeps, in seconds.
export const MIN_TRIM = 0.5;

/** The part from `a` to `b` of a `len`-second video: inside it, in order,
    and at least MIN_TRIM long (the end moves first, then the start). */
export function trimOf(len, a, b) {
  const L = Math.max(0, Number(len) || 0);
  let s = clamp(Number(a) || 0, 0, L),
    e = clamp(b == null ? L : Number(b) || 0, 0, L);
  if (e < s) [s, e] = [e, s];
  if (e - s < MIN_TRIM) {
    e = Math.min(L, s + MIN_TRIM);
    s = Math.max(0, e - MIN_TRIM);
  }
  return [r3(s), r3(e)];
}
/** Whether part `[s, e]` leaves any of a `len`-second video out. */
export const trimmed = (len, [s, e]) => len > 0 && (s > 0.01 || e < len - 0.01);

/** Time `t` as m:ss.t (h:mm:ss.t past an hour), for Trim's ends. */
export function trimClock(t) {
  const tenths = Math.max(0, Math.round((Number(t) || 0) * 10));
  const s = Math.floor(tenths / 10),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  const ss = `${String(s % 60).padStart(2, '0')}.${tenths % 10}`;
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/* ---------- crop ---------- */

/** Crop's box `box` ({ x, y, w, h } in a `nat` frame's pixels) as the
    rectangle a video is cut to: whole pixels inside the frame, an even
    width and height (as encoders need), at least 2 × 2. */
export function cropRect(box, [W, H]) {
  const left = clamp(Math.round(box.x), 0, Math.max(0, W - 2)),
    top = clamp(Math.round(box.y), 0, Math.max(0, H - 2));
  const even = (n) => Math.max(2, Math.floor(n / 2) * 2);
  return {
    left,
    top,
    width: even(Math.min(Math.round(box.w), W - left)),
    height: even(Math.min(Math.round(box.h), H - top)),
  };
}
/** Whether rectangle `r` cuts anything off a `nat` frame (a frame an odd
    pixel wide or high loses that pixel either way). */
export function cropped(r, nat) {
  const all = cropRect({ x: 0, y: 0, w: nat[0], h: nat[1] }, nat);
  return (
    r.left > 0 || r.top > 0 || r.width < all.width || r.height < all.height
  );
}
