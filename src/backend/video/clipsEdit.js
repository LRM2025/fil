import { newEdit, addItemAt, patchClip, frameOf } from './edit.js';
import {
  normTrack,
  keepTrack,
  wordCount,
  withPreset,
  withStyle,
  styleOf,
} from './captions.js';

/* A clip Clips found (src/backend/videoClips.js layoutOf) as a 9:16 video
   edit to keep working on, or a whole video Reframe laid out the same way
   (reframeOf) in 9:16, 4:5 or 1:1: its pieces of the source one after
   another, each a screen stacked over the speaker's camera window (in a
   square, the screen with the speaker in a round bubble), cropped
   on its one speaker (closer on a far one), or shown whole over a blurred
   copy of itself; its hook over the first seconds; and what's said as bold
   captions, kept by the source's file at their times in it (captions.js),
   so they follow any trim. */

// The hook's title shows this long, at most.
const HOOK_S = 3;
// The copy behind a piece shown whole: blurred this much (frame pixels),
// and dimmed, so what's over it reads.
const FILL_BLUR = 48;
export const FILL_OPACITY = 0.55;
const r3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// A stacked piece's screen, shown whole across the frame, stands this
// much of its height at least and most (closed in on to stand taller, or
// shown in part); the face fills the frame under it.
const STACK_LEAST = 0.33,
  STACK_MOST = 0.55;

/** How far (frame pixels) a `w` × `h` source covering a `ratio` frame
    (9:16 unless said) moves so that `x` (0–1 across it) is in the middle,
    held where it still covers the frame. */
export function cropX(x, w, h, ratio = '9:16') {
  const F = frameOf(ratio);
  const bw = w * Math.max(F.w / w, F.h / h);
  const most = Math.max(0, (bw - F.w) / 2);
  return Math.round(Math.max(-most, Math.min(most, (0.5 - x) * bw)) * 10) / 10;
}

// A face a crop shows smaller than FACE_FILL of the frame's height (a
// wide shot) is closed in on, as far as its picture stays sharp: at least
// SHARP of its rows across the frame's height, at most MOST times in. A
// zoom under LEAST isn't worth the softer picture. The face's middle sits
// DOWN of the way down what's shown.
const FACE_FILL = 0.22,
  SHARP = 560,
  MOST = 2,
  LEAST = 1.08,
  DOWN = 0.4;
// Looks agree on a face within AGREE_SIZE times its size, and its middle
// within AGREE_MOVE of its heights.
const AGREE_SIZE = 1.4,
  AGREE_MOVE = 1.5;
/** The face most of looks `looks` ([[t, cx, cy, h]]: its middle and
    height as shares of a picture `pa` wide for 1 high) agree on:
    { cx, cy, h, box } (box: the span its middle moved in), or null when
    fewer than two agree, or under half of them (a face turned away, or a
    shape the detector took for one). */
export function steadyFace(looks, pa = 16 / 9) {
  if (looks.length < 2) return null;
  const mid = (vals) =>
    vals.slice().sort((a, b) => a - b)[Math.floor(vals.length / 2)];
  const h = mid(looks.map((f) => f[3])),
    cx = mid(looks.map((f) => f[1])),
    cy = mid(looks.map((f) => f[2]));
  const near = looks.filter(
    (f) =>
      f[3] >= h / AGREE_SIZE &&
      f[3] <= h * AGREE_SIZE &&
      Math.hypot((f[1] - cx) * pa, f[2] - cy) <= h * AGREE_MOVE,
  );
  if (near.length < 2 || near.length * 2 < looks.length) return null;
  const xs = near.map((f) => f[1]),
    ys = near.map((f) => f[2]);
  return {
    cx: mid(xs),
    cy: mid(ys),
    h: mid(near.map((f) => f[3])),
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
  };
}
/** The part of a `w` × `h` picture a `ratio` crop (9:16 unless said)
    shows round face `face`
    ({ cx, cy, h, box }, steadyFace's: its middle and height as shares of
    the picture, and the span its middle moved in): as tall as
    the picture, or closer on a small face, with room for where it moved,
    the face across the middle. [x0, y0, x1, y1] shares of the picture. */
export function faceCrop(face, w, h, ratio = '9:16') {
  const F = frameOf(ratio);
  const ar = F.w / F.h,
    pa = w / h;
  // As tall as the picture (as wide, when it's taller than the frame), in
  // picture heights.
  const tall = Math.min(1, pa / ar);
  let ch = tall;
  if (face?.h > 0) {
    const [x0, y0, x1, y1] = face.box || [face.cx, face.cy, face.cx, face.cy];
    const most = clamp((h * tall) / SHARP, 1, MOST);
    ch = Math.min(
      tall,
      Math.max(
        face.h / FACE_FILL,
        (y1 - y0 + face.h) / 0.8,
        ((x1 - x0) * pa + face.h * 0.8) / 0.8 / ar,
        tall / most,
      ),
    );
    if (ch * LEAST > tall) ch = tall;
  }
  const cw = (ch * ar) / pa;
  const x0 = clamp((face?.cx ?? 0.5) - cw / 2, 0, 1 - cw),
    y0 = clamp((face?.cy ?? DOWN) - ch * DOWN, 0, 1 - ch);
  return [x0, y0, x0 + cw, y0 + ch].map((n) => Math.round(n * 1e4) / 1e4);
}

// A face is framed afresh once FOLLOW_MISSES looks in a row agree it's
// left the framing it had (less than FOLLOW_SHOWN of it shown, across or
// down); each framing is held FOLLOW_HOLD seconds at least.
const FOLLOW_MISSES = 2,
  FOLLOW_SHOWN = 0.9,
  FOLLOW_HOLD = 5;
/** The framings looks `looks` ([[t, cx, cy, h]], in time order, through
    source seconds `s`–`e` of a `w` × `h` picture) call for in a `ratio`
    frame: [{ s, e, face }] (steadyFace's), one while the face stays where
    the framing shows it, another where it's moved out of it; [] where no
    face is steady. */
export function faceStretches(looks, w, h, { s, e, ratio = '9:16' } = {}) {
  const pa = w / h;
  const fits = (f, g) => {
    const face =
      steadyFace(g, pa) ||
      (g.length === 1
        ? {
            cx: g[0][1],
            cy: g[0][2],
            h: g[0][3],
            box: [g[0][1], g[0][2], g[0][1], g[0][2]],
          }
        : null);
    if (!face) return true;
    if (f[3] > face.h * AGREE_SIZE || f[3] < face.h / AGREE_SIZE) return false;
    const [x0, y0, x1, y1] = faceCrop(face, w, h, ratio);
    // How much of the face (its width a little under its height) shows.
    const shown = (mid, size, a, b) =>
      Math.max(0, Math.min(mid + size / 2, b) - Math.max(mid - size / 2, a)) /
      size;
    return (
      shown(f[1], (f[3] * 0.8) / pa, x0, x1) >= FOLLOW_SHOWN &&
      shown(f[2], f[3], y0, y1) >= FOLLOW_SHOWN
    );
  };
  let groups = [],
    cur = [],
    miss = [];
  for (const f of looks) {
    if (!cur.length || fits(f, cur)) {
      cur.push(f);
      miss = [];
      continue;
    }
    // Moved, once the last looks agree on where to (those on the way
    // there left out).
    miss.push(f);
    const last = miss.slice(-FOLLOW_MISSES);
    if (
      last.length === FOLLOW_MISSES &&
      last.slice(1).every((x) => fits(x, last.slice(0, 1)))
    ) {
      groups.push(cur);
      cur = last;
      miss = [];
    }
  }
  if (cur.length) groups.push(cur);
  const start = (k) =>
    k
      ? (groups[k - 1].at(-1)[0] + groups[k][0][0]) / 2
      : (s ?? looks[0]?.[0] ?? 0);
  const end = (k) =>
    k < groups.length - 1 ? start(k + 1) : (e ?? looks.at(-1)?.[0] ?? 0);
  // Too short to hold, or no face it can stand on: a lean, not a move, left
  // to the framings either side (the longest kept when all are).
  const held = groups.map(
    (g, k) => end(k) - start(k) >= FOLLOW_HOLD && !!steadyFace(g, pa),
  );
  if (held.some(Boolean)) groups = groups.filter((_, k) => held[k]);
  else if (groups.length)
    groups = [groups.reduce((a, b) => (b.length > a.length ? b : a))];
  // Next to one that shows it as well: one framing.
  for (let k = 1; k < groups.length; ) {
    const face = steadyFace(groups[k], pa);
    if (face && fits([0, face.cx, face.cy, face.h], groups[k - 1])) {
      groups[k - 1] = [...groups[k - 1], ...groups[k]];
      groups.splice(k, 1);
    } else k++;
  }
  const out = groups.map((g, k) => ({
    s: Math.round(start(k) * 1000) / 1000,
    e: Math.round(end(k) * 1000) / 1000,
    face: steadyFace(g, pa),
  }));
  return out.length === 1 && !out[0].face ? [] : out.filter((x) => x.face);
}

// The part of box `b` (shares of a `w` × `h` picture) shaped `ar` (width
// over height, in pixels), as large as it fits, with (x, y) as near its
// middle across and `down` of the way down as it allows.
function shaped(b, ar, w, h, x, y, down) {
  const bw = (b[2] - b[0]) * w,
    bh = (b[3] - b[1]) * h;
  const sx = Math.min(bw, bh * ar) / w,
    sy = Math.min(bh, bw / ar) / h;
  const x0 = clamp((x ?? (b[0] + b[2]) / 2) - sx / 2, b[0], b[2] - sx),
    y0 = clamp((y ?? (b[1] + b[3]) / 2) - sy * down, b[1], b[3] - sy);
  return [x0, y0, x0 + sx, y0 + sy].map((n) => Math.round(n * 1e4) / 1e4);
}
/** Stacked piece `p` (videoClips.js frameAt) of a `w` × `h` source in a
    `ratio` frame (9:16 unless said): the screen whole across the top
    (STACK_LEAST to STACK_MOST of the frame's height), and the face filling
    the frame under it, in
    its middle. `{ top, screen, face }`: the screen's height (frame pixels)
    and what each shows of the source ([x0, y0, x1, y1] shares, shaped as
    its part of the frame). */
export function stackIn(p, w, h, ratio = '9:16') {
  const F = frameOf(ratio);
  const [a0, b0, a1, b1] = p.screen;
  const ar = ((a1 - a0) * w) / Math.max(1e-6, (b1 - b0) * h);
  const top = Math.round(clamp(F.w / ar, F.h * STACK_LEAST, F.h * STACK_MOST));
  // A face shown in a wide strip (a square frame's) sits a little lower in
  // it, so the eyes and brow show rather than the chin.
  const wide = F.w / (F.h - top);
  return {
    top,
    screen: shaped(p.screen, F.w / top, w, h, null, null, 0.5),
    face: shaped(
      p.face,
      wide,
      w,
      h,
      p.x,
      p.y,
      clamp(0.5 + (wide - 1) * 0.06, 0.5, 0.6),
    ),
  };
}
// In a square a stack leaves the face a thin strip: there the screen shows
// whole across the bottom (at most SQUARE_SCREEN of the frame's height) over
// a blurred copy of it, and the speaker in a round bubble over its corner,
// BUBBLE_D of the frame across and BUBBLE_M in from its edges; the captions
// go in the room above.
const SQUARE_SCREEN = 0.74,
  BUBBLE_D = 0.34,
  BUBBLE_M = 0.035;
/** Whether a stacked piece in a `ratio` frame is a screen and a bubble
    (bubbleIn) rather than stacked (stackIn). */
export const bubbled = (ratio) => ratio === '1:1';
/** Stacked piece `p` of a `w` × `h` source in a square `ratio` frame, as a
    screen and a bubble: `{ top, screen, face, d, x, y }`: where the screen
    starts (frame pixels down), what the screen and the bubble show of the
    source ([x0, y0, x1, y1] shares; the face's a square), and the bubble's
    size and its middle's offset from the frame's. */
export function bubbleIn(p, w, h, ratio = '1:1') {
  const F = frameOf(ratio);
  const [a0, b0, a1, b1] = p.screen;
  const ar = ((a1 - a0) * w) / Math.max(1e-6, (b1 - b0) * h);
  const sh = Math.round(Math.min(F.w / ar, F.h * SQUARE_SCREEN));
  const d = Math.round(F.w * BUBBLE_D),
    m = Math.round(F.w * BUBBLE_M);
  return {
    top: F.h - sh,
    screen: shaped(p.screen, F.w / sh, w, h, null, null, 0.5),
    face: shaped(p.face, 1, w, h, p.x, p.y, 0.45),
    d,
    x: F.w / 2 - m - d / 2,
    y: F.h / 2 - m - d / 2,
  };
}
/** Where clip `clip`'s captions go (frame pixels down a `ratio` frame) when
    most of it is stacked: where its screen meets the face, as its longest
    stacked piece has it (in a square, the middle of the room over its
    screen); else null. */
export function seamOf(clip, w, h, ratio = '9:16') {
  const stacked = clip.pieces.filter((p) => p.fit === 'stack');
  const len = (p) => p.e - p.s;
  if (
    stacked.reduce((t, p) => t + len(p), 0) * 2 <
    clip.pieces.reduce((t, p) => t + len(p), 0)
  )
    return null;
  const p = stacked.reduce((a, b) => (len(b) > len(a) ? b : a));
  return bubbled(ratio)
    ? Math.round(bubbleIn(p, w, h, ratio).top / 2)
    : stackIn(p, w, h, ratio).top;
}

/** Clip `clip`'s words at their times in the source (each once: a hook
    plays some twice), as a caption track's list. */
export function sourceWords(clip) {
  const seen = new Set(),
    out = [];
  for (const [text, t0, t1] of clip.words || []) {
    const p = clip.pieces.find(
      (x) => t0 >= x.at - 1e-3 && t0 < x.at + (x.e - x.s) - 1e-3,
    );
    if (!p) continue;
    const s = r3(p.s + (t0 - p.at)),
      e = r3(p.s + (t1 - p.at));
    if (seen.has(s)) continue;
    seen.add(s);
    out.push([text, s, Math.max(s, e)]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** Clip `clip` of source file `asset` (`len` seconds, `w` × `h`) as an
    edit shaped `ratio` (9:16 unless said; a reframed video's 4:5 or 1:1),
    and its captions' track (to save as the new node's), the captions in
    look `look` (captions.js CAP_PRESETS; Bold social unless said), shown
    unless `captions` is false. */
export function clipEdit(
  clip,
  {
    asset,
    len,
    w = 1920,
    h = 1080,
    name,
    ratio = '9:16',
    captions = true,
    look = 'bold',
  },
) {
  let e = newEdit({ ratio, fps: 30 });
  const src = { kind: 'video', asset, len, w, h, ...(name ? { name } : {}) };
  let id;
  const F = frameOf(ratio);
  for (const p of clip.pieces) {
    const dur = r3(p.e - p.s);
    if (p.fit === 'stack' && bubbled(ratio)) {
      // A blurred copy of the screen behind, quiet; the screen whole over it,
      // heard; the speaker in a bubble over its corner, quiet.
      const k = bubbleIn(p, w, h, ratio);
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          set: {
            in: p.s,
            crop: k.screen,
            blur: FILL_BLUR,
            scale: 1.12,
            opacity: FILL_OPACITY,
            mute: true,
          },
        },
        p.at,
        'v1',
      );
      e = patchClip(e, id, { dur });
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          ov: true,
          set: { in: p.s, crop: k.screen, fit: 'contain', y: k.top / 2 },
        },
        p.at,
      );
      e = patchClip(e, id, { dur });
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          ov: true,
          set: {
            in: p.s,
            crop: k.face,
            fit: 'contain',
            mask: 'circle',
            scale: r3(k.d / F.w),
            x: k.x,
            y: k.y,
            mute: true,
          },
        },
        p.at,
      );
      e = patchClip(e, id, { dur });
    } else if (p.fit === 'stack') {
      // The face filling the frame under the screen, heard; the screen over
      // it, quiet.
      const k = stackIn(p, w, h, ratio);
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          set: { in: p.s, crop: k.face, fit: 'contain', y: k.top / 2 },
        },
        p.at,
        'v1',
      );
      e = patchClip(e, id, { dur });
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          ov: true,
          set: {
            in: p.s,
            crop: k.screen,
            fit: 'contain',
            y: k.top / 2 - F.h / 2,
            mute: true,
          },
        },
        p.at,
      );
      e = patchClip(e, id, { dur });
    } else if (p.fit === 'crop' && p.boxes?.length > 1) {
      // Framed afresh where the face moved (faceStretches): a clip each.
      for (const b of p.boxes) {
        const d = r3(b.e - b.s);
        [e, id] = addItemAt(
          e,
          { ...src, dur: d, set: { in: b.s, crop: b.box } },
          r3(p.at + b.s - p.s),
          'v1',
        );
        e = patchClip(e, id, { dur: d });
      }
    } else if (p.fit === 'crop') {
      // Round the face found in its frames (faceCrop), else on the
      // reading's.
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          set: {
            in: p.s,
            ...(p.box ? { crop: p.box } : { x: cropX(p.x, w, h, ratio) }),
          },
        },
        p.at,
        'v1',
      );
      e = patchClip(e, id, { dur });
    } else {
      // The copy behind, blurred and quiet; the piece whole over it.
      [e, id] = addItemAt(
        e,
        {
          ...src,
          dur,
          set: {
            in: p.s,
            blur: FILL_BLUR,
            scale: 1.12,
            opacity: FILL_OPACITY,
            mute: true,
          },
        },
        p.at,
        'v1',
      );
      e = patchClip(e, id, { dur });
      [e, id] = addItemAt(
        e,
        { ...src, dur, ov: true, set: { in: p.s, fit: 'contain' } },
        p.at,
      );
      e = patchClip(e, id, { dur });
    }
  }
  const hook = String(clip.hookText || '').trim();
  if (hook) {
    [e, id] = addItemAt(
      e,
      {
        kind: 'text',
        text: hook,
        set: {
          font: 'Inter Tight',
          size: 76,
          weight: 800,
          color: '#111111',
          bg: '#ffffff',
          pos: 't',
          y: 210,
          anIn: 'pop',
          anOut: 'fade',
        },
      },
      0,
    );
    e = patchClip(e, id, { dur: Math.min(HOOK_S, clip.secs || HOOK_S) });
  }
  const track = normTrack({
    v: 1,
    words: { [asset]: sourceWords(clip) },
    src: { [asset]: 'stt' },
  });
  // Over where the screen meets the face, when it's stacked (a look that
  // sits low in the frame, as a film's, stays there).
  const seam = seamOf(clip, w, h, ratio);
  if (track && wordCount(track)) {
    const cap = withPreset({ on: true }, look);
    const mid = styleOf(cap).pos === 'c';
    e = {
      ...e,
      cap: {
        ...(seam != null && mid
          ? withStyle(cap, { y: Math.round(seam - F.h / 2) })
          : cap),
        on: captions,
        file: keepTrack(track),
        n: wordCount(track),
      },
    };
  }
  return { edit: e, track };
}
