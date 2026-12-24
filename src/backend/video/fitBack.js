import { blurred, isScreen } from './screenFx.js';

/* What's behind a picture or a video shown whole in the frame (`back`, with
   `fit: 'contain'`), as a 4:3 scene is in a 16:9 edit: 'auto' carries its own
   edges on to the frame's, so a scene on a plain ground shows no seam at all,
   and as far as those edges are busy (a photo, a wall of tiles) it's a blurred
   copy of itself instead; 'blur' is always that copy; a colour is that colour.
   The clip's box is then the whole frame (frame.js boxOf, windowOf). Worked
   out from each frame as it's drawn, so the preview and the export agree,
   and eased from frame to frame (easeBusy), so the bars never flash. */

export const BACKS = [
  ['auto', 'Auto', 'Carries its edges on, or blurs itself where they’re busy'],
  ['blur', 'Blur', 'A blurred copy of itself'],
  ['color', 'Colour', 'One colour'],
];
const HEX = /^#[0-9a-f]{3,8}$/i;
/** Whether `v` is something a clip can have behind it. */
export const isBack = (v) =>
  v === 'auto' || v === 'blur' || (typeof v === 'string' && HEX.test(v));
/** Whether clip `c` shows whole on a background of its own. */
export const hasBack = (c) =>
  isBack(c.back) && c.fit === 'contain' && !c.mask && !c.cut && !isScreen(c);

// A picture's outer lines, as thick as this much of it, in so many steps.
const EDGE = 0.015,
  STEPS = 64;
// How far an edge's brightness strays (of 255) before it counts as busy at
// all, and by when it's wholly busy.
const FLAT = 5,
  BUSY = 20;
// Bars run this far under the picture: two soft edges side by side would
// leave a line.
const UNDER = 1;
// Seconds a clip's bars take to go from its edges carried on to wholly its
// blurred copy, and back. Tiles sliding past an edge make it busy on one
// frame and flat on the next; measured afresh each frame, the bars flashed.
const RISE = 0.6,
  FALL = 1.5;
// Further apart than this (a seek), a frame is measured afresh.
const STEP = 0.25;
const eased = new Map();
/** How busy clip `id`'s edges count as at `t` (seconds of its file), from
    `now`, what this frame's edges measure, eased from the frame drawn before
    it: a step of a frame or two moves it only a little. */
export function easeBusy(id, t, now) {
  const was = eased.get(id);
  let v = now;
  if (was && Number.isFinite(t)) {
    const dt = t - was.t;
    if (dt >= 0 && dt <= STEP)
      v =
        now > was.v
          ? Math.min(now, was.v + dt / RISE)
          : Math.max(now, was.v - dt / FALL);
  }
  if (eased.size > 64 && !was) eased.clear();
  eased.set(id, { t, v });
  return v;
}
let held = null;
function strip(w, h) {
  if (!held) {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : typeof document !== 'undefined'
          ? document.createElement('canvas')
          : null;
    const g = canvas?.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    held = { canvas, g };
  }
  if (held.canvas.width !== w) held.canvas.width = w;
  if (held.canvas.height !== h) held.canvas.height = h;
  return held;
}
/** How far lines of brightnesses `lines` stray from their own averages, the
    most of any: 0 for flat, 1 for busy. */
export function busyOf(lines) {
  let most = 0;
  for (const line of lines) {
    const mean = line.reduce((a, b) => a + b, 0) / line.length;
    most = Math.max(
      most,
      Math.sqrt(line.reduce((a, b) => a + (b - mean) ** 2, 0) / line.length),
    );
  }
  const p = Math.max(0, Math.min(1, (most - FLAT) / (BUSY - FLAT)));
  return p * p * (3 - 2 * p);
}
// The picture's two outer lines, soft, in a small canvas side by side
// (`across`: its left and right, else its top and bottom), and how busy they
// are; null where they can't be drawn or read.
function edgesOf([img, sx, sy, sw, sh], across) {
  const got = strip(across ? 2 : STEPS, across ? STEPS : 2);
  if (!got) return null;
  const { canvas, g } = got;
  const t = Math.max(1, (across ? sw : sh) * EDGE);
  try {
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (across) {
      g.drawImage(img, sx, sy, t, sh, 0, 0, 1, STEPS);
      g.drawImage(img, sx + sw - t, sy, t, sh, 1, 0, 1, STEPS);
    } else {
      g.drawImage(img, sx, sy, sw, t, 0, 0, STEPS, 1);
      g.drawImage(img, sx, sy + sh - t, sw, t, 0, 1, STEPS, 1);
    }
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
    const luma = (i) =>
      0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const lines = [[], []];
    for (let i = 0; i < STEPS; i++) {
      lines[0].push(luma((across ? i * 2 : i) * 4));
      lines[1].push(luma((across ? i * 2 + 1 : STEPS + i) * 4));
    }
    return { canvas, busy: busyOf(lines) };
  } catch {
    return null;
  }
}

/** Draws what's behind clip `c` on `ctx`, placed at its middle, only where its
    `bw` × `bh` picture leaves frame `F` bare. `seen`: what the picture draws,
    [image, x, y, w, h]; `t`: where in its file it is. */
export function drawBack(ctx, c, F, seen, bw, bh, t) {
  const across = bw < F.w - 0.5;
  if (!across && !(bh < F.h - 0.5)) return;
  const bar = (across ? (F.w - bw) / 2 : (F.h - bh) / 2) + UNDER;
  const L = -F.w / 2,
    T = -F.h / 2;
  ctx.save();
  ctx.beginPath();
  if (across) {
    ctx.rect(L, T, bar, F.h);
    ctx.rect(-L - bar, T, bar, F.h);
  } else {
    ctx.rect(L, T, F.w, bar);
    ctx.rect(L, -T - bar, F.w, bar);
  }
  ctx.clip();
  if (c.back === 'auto' || c.back === 'blur') {
    const got = c.back === 'auto' ? edgesOf(seen, across) : null;
    if (got) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (across) {
        ctx.drawImage(got.canvas, 0, 0, 1, STEPS, L, T, bar, F.h);
        ctx.drawImage(got.canvas, 1, 0, 1, STEPS, -L - bar, T, bar, F.h);
      } else {
        ctx.drawImage(got.canvas, 0, 0, STEPS, 1, L, T, F.w, bar);
        ctx.drawImage(got.canvas, 0, 1, STEPS, 1, L, -T - bar, F.w, bar);
      }
    }
    const busy = got ? easeBusy(c.id, t, got.busy) : 1;
    if (busy > 0.01) {
      const [img, sx, sy, sw, sh] = seen;
      const iw =
          img.videoWidth ||
          img.naturalWidth ||
          img.displayWidth ||
          img.width ||
          sw,
        ih =
          img.videoHeight ||
          img.naturalHeight ||
          img.displayHeight ||
          img.height ||
          sh;
      ctx.globalAlpha *= busy;
      ctx.translate(L, T);
      blurred(ctx, F.w, F.h, { img, w: iw, h: ih }, [
        sx / iw,
        sy / ih,
        (sx + sw) / iw,
        (sy + sh) / ih,
      ]);
    }
  } else {
    ctx.fillStyle = c.back;
    ctx.fillRect(L, T, F.w, F.h);
  }
  ctx.restore();
}
