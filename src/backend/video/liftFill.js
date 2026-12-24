import { FILL_POINTS, fxFill } from '../fxRender.js';

/* What's left of a recording's picture once a camera burned into it is lifted
   out (lift.js): its frame with the box filled from what's round it. frame.js
   draws every video clip through here, so the stage, an export, a saved frame
   and a GIF all show the same pixels, and everything else a clip can have (its
   crop, its effects, a screen look, a cutout) goes on over the filled frame.
   Nothing's written to its file: take `lift` off the clip and the camera's
   back. What fills it is a guess from the edge in: on a plain ground or a
   screen's flat panels it can't be seen; on a busy picture it shows as a soft
   patch (lift.js says so where it's picked). */

/** How far the fill fades into the picture past where it reaches, as a share
    of the picture's width. */
export const FEATHER = 0.0025;
/** How long the hole's patch is made, at most: what it's made of is soft. */
const PATCH = 512;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** The hole lift `lift` leaves in a picture `ar` wide over high, in shares of
    its width across and of its height down: `box`, `r` its corners (a circle's
    half its side), `grow` how far the fill reaches past it and `soft` how far
    it fades, shares of its width. */
export function holeOf(lift, ar = 16 / 9) {
  const box = lift.box;
  const w = box[2] - box[0],
    h = (box[3] - box[1]) / ar;
  const short = Math.min(w, h);
  const r =
    lift.shape === 'circle' ? short / 2 : clamp(lift.r ?? 0.1, 0, 0.5) * short;
  return { box, r, grow: Math.max(0, lift.grow ?? 0), soft: FEATHER, ar };
}

/** FILL_POINTS points evenly round hole `hole` (holeOf's) where the fill
    stops: in turn across and down, shares of the picture. */
export function ringOf(hole) {
  const { box, r, grow, soft, ar } = hole;
  const out = grow + soft;
  const cx = (box[0] + box[2]) / 2,
    cy = (box[1] + box[3]) / 2 / ar;
  const R = r + out;
  const hw = (box[2] - box[0]) / 2 + out - R,
    hh = (box[3] - box[1]) / 2 / ar + out - R;
  // Along its straight sides, then round each corner.
  const arc = (Math.PI / 2) * R;
  const whole = 4 * (hw + hh) + 4 * arc;
  const pts = new Float32Array(FILL_POINTS * 2);
  for (let i = 0; i < FILL_POINTS; i++) {
    let d = (i / FILL_POINTS) * whole;
    let x, y;
    const round = (qx, qy, from) => {
      const a = from + d / Math.max(R, 1e-6);
      x = qx + Math.cos(a) * R;
      y = qy + Math.sin(a) * R;
    };
    const side = (len, put) => {
      if (d < len) return (put(), true);
      d -= len;
      return false;
    };
    const corner = (qx, qy, from) => {
      if (d < arc) return (round(qx, qy, from), true);
      d -= arc;
      return false;
    };
    side(2 * hw, () => ((x = cx - hw + d), (y = cy - hh - R))) ||
      corner(cx + hw, cy - hh, -Math.PI / 2) ||
      side(2 * hh, () => ((x = cx + hw + R), (y = cy - hh + d))) ||
      corner(cx + hw, cy + hh, 0) ||
      side(2 * hw, () => ((x = cx + hw - d), (y = cy + hh + R))) ||
      corner(cx - hw, cy + hh, Math.PI / 2) ||
      side(2 * hh, () => ((x = cx - hw - R), (y = cy + hh - d))) ||
      round(cx - hw, cy - hh, Math.PI);
    pts[i * 2] = clamp(x, 0, 1);
    pts[i * 2 + 1] = clamp(y * ar, 0, 1);
  }
  return pts;
}

// One 2D canvas for each size, drawn on and used straight away.
const pads = new Map();
function pad(w, h) {
  const key = `${w}x${h}`;
  let p = pads.get(key);
  if (p) return p;
  if (pads.size > 3) pads.clear();
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), {
          width: w,
          height: h,
        });
  p = { canvas, g: canvas.getContext('2d', { alpha: false }) };
  pads.set(key, p);
  return p;
}
// Where there's no WebGL2 (the graphics card's canvas lost, say): the mean
// of what's either side of the box, stretched soft over it, kept to its
// outline, so a camera lifted out never comes back in what's made.
function softFill(g, img, iw, ih, w, h, hole) {
  const { box, r, grow, ar } = hole;
  const m = 0.02;
  const part = (x0, y0, x1, y1) => [
    clamp(x0, 0, 1) * iw,
    clamp(y0, 0, 1) * ih,
    Math.max(1, (clamp(x1, 0, 1) - clamp(x0, 0, 1)) * iw),
    Math.max(1, (clamp(y1, 0, 1) - clamp(y0, 0, 1)) * ih),
  ];
  const tiny = pad(3, 3);
  tiny.g.globalCompositeOperation = 'source-over';
  const cells = [
    [1, 0, part(box[0], box[1] - m, box[2], box[1])],
    [0, 1, part(box[0] - m, box[1], box[0], box[3])],
    [2, 1, part(box[2], box[1], box[2] + m, box[3])],
    [1, 2, part(box[0], box[3], box[2], box[3] + m)],
  ];
  for (const [cx, cy, s] of cells) tiny.g.drawImage(img, ...s, cx, cy, 1, 1);
  tiny.g.globalAlpha = 0.5;
  tiny.g.drawImage(img, ...cells[0][2], 1, 1, 1, 1);
  tiny.g.drawImage(img, ...cells[3][2], 1, 1, 1, 1);
  tiny.g.globalAlpha = 1;
  g.save();
  g.imageSmoothingEnabled = true;
  g.beginPath();
  g.roundRect(
    (box[0] - grow) * w,
    (box[1] - grow * ar) * h,
    (box[2] - box[0] + 2 * grow) * w,
    (box[3] - box[1] + 2 * grow * ar) * h,
    (r + grow) * w,
  );
  g.clip();
  const bw = (box[2] - box[0]) * w,
    bh = (box[3] - box[1]) * h;
  g.drawImage(
    tiny.canvas,
    1,
    1,
    1,
    1,
    box[0] * w - bw / 2,
    box[1] * h - bh / 2,
    bw * 2,
    bh * 2,
  );
  g.restore();
}

/** Picture `m` ({ img, w, h }, what frame.js draws) with camera `lift` gone
    from it, made `most` pixels across at most (no larger than the picture):
    the same with a canvas for `img`, good until the next call. On the
    editor's stage (`soon`) it never waits for the graphics card's fill to
    be made: till it is, the soft fill drawn by hand. */
export function liftedFrame(m, lift, most = Infinity, soon = false) {
  const img = m?.img;
  if (!img) return m;
  const iw =
      img.videoWidth ||
      img.naturalWidth ||
      img.displayWidth ||
      img.width ||
      m.w,
    ih =
      img.videoHeight ||
      img.naturalHeight ||
      img.displayHeight ||
      img.height ||
      m.h;
  if (!(iw > 0 && ih > 0)) return m;
  const w = Math.max(2, Math.min(iw, Math.ceil(most))),
    h = Math.max(2, Math.round((w * ih) / iw));
  const { canvas, g } = pad(w, h);
  g.globalCompositeOperation = 'copy';
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  const hole = holeOf(lift, iw / ih);
  const out = hole.grow + hole.soft + 2 / iw;
  const rect = [
    clamp(hole.box[0] - out, 0, 1),
    clamp(hole.box[1] - out * hole.ar, 0, 1),
    clamp(hole.box[2] + out, 0, 1),
    clamp(hole.box[3] + out * hole.ar, 0, 1),
  ];
  const got = fxFill(img, {
    pts: ringOf(hole),
    box: hole.box,
    r: hole.r,
    grow: hole.grow,
    soft: hole.soft,
    rect,
    lines: !!lift.lines,
    most: PATCH,
    soon,
  });
  if (got)
    g.drawImage(
      got.img,
      got.sx,
      got.sy,
      got.sw,
      got.sh,
      rect[0] * w,
      rect[1] * h,
      (rect[2] - rect[0]) * w,
      (rect[3] - rect[1]) * h,
    );
  else softFill(g, img, iw, ih, w, h, hole);
  return { ...m, img: canvas };
}
