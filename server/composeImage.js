import sharp from 'sharp';
import './fonts.js';
import {
  normEffects,
  pixelList,
  reachOf,
  rgbOf,
} from '../src/backend/effects.js';
import { maskValue } from '../src/backend/layerMasks.js';
import { FX_MAX_PIXELS, keptFile, rasterFx } from './imageEffects.js';

/* A composition flattened here, for agents (mcpTools.js compose_image), as
   Layers' Save image flattens it in the browser (LayerEditor.jsx drawItems):
   each layer, bottom to top, its pixel effects, its mask, then its own (blur,
   shadow, glow, outline), flipped, turned about its middle, faded and blended. A layer
   at its own size and at whole pixels isn't resampled, so its pixels stay as
   they were. Words are set in Inter, the one font the server has. */

/** The most pixels a composition is made with, as a whole picture's effects
    are. A larger one is made smaller, its shape kept. */
export const COMPOSE_MOST = FX_MAX_PIXELS;

const LINE = 1.15;
const raw = (w, h, channels = 4) => ({
  raw: { width: w, height: h, channels },
});
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** How wide `line` is at `size`, by drawing it. */
async function lineWidth(line, size, weight) {
  const w = Math.ceil(size * (String(line).length + 2) * 1.1) + 8,
    h = Math.ceil(size * 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/><text x="2" y="${size * 1.3}" font-family="Inter" font-size="${size}" font-weight="${weight}" fill="#fff">${esc(line)}</text></svg>`;
  const { info } = await sharp(Buffer.from(svg))
    .flatten({ background: '#000' })
    .trim({ threshold: 8 })
    .toBuffer({ resolveWithObject: true })
    .catch(() => ({ info: { width: 0 } }));
  return info.width || size * 0.6 * String(line).length;
}
/** A text layer's frame in the composition's pixels and its pixels at `s`
    canvas pixels to each: { frame, px, w, h }. */
async function textLayer(it, s) {
  const size = it.size * s,
    weight = it.weight || 700;
  const lines = String(it.text || ' ').split('\n');
  const widths = await Promise.all(
    lines.map((l) => lineWidth(l || ' ', size, weight)),
  );
  const w = Math.max(1, Math.ceil(Math.max(...widths))),
    h = Math.max(1, Math.ceil(lines.length * size * LINE));
  const anchor =
    it.align === 'center'
      ? ['middle', w / 2]
      : it.align === 'right'
        ? ['end', w]
        : ['start', 0];
  const texts = lines
    .map(
      (l, i) =>
        `<text x="${anchor[1]}" y="${(i + 0.5) * size * LINE + size * 0.35}" text-anchor="${anchor[0]}" font-family="Inter" font-size="${size}" font-weight="${weight}" fill="${esc(it.color || '#ffffff')}">${esc(l)}</text>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${texts}</svg>`;
  const px = await sharp(Buffer.from(svg))
    .ensureAlpha()
    .resize(w, h, { fit: 'fill' })
    .raw()
    .toBuffer();
  return { frame: { x: it.x, y: it.y, w: w / s, h: h / s }, px, w, h };
}
/** A picture layer's pixels at `s`, its pixel effects made at no more than its
    own size, as the editor makes them. */
async function pictureLayer(it, bytes, s) {
  const dw = Math.max(1, Math.round(it.w * s)),
    dh = Math.max(1, Math.round(it.h * s));
  const read = sharp(bytes, { limitInputPixels: false })
    .rotate()
    .toColourspace('srgb')
    .ensureAlpha();
  const fx = pixelList(it.fx);
  const m = await read.clone().metadata();
  const iw = m.orientation >= 5 ? m.height : m.width;
  if (!fx.length)
    return {
      frame: it,
      px: await read.resize(dw, dh, { fit: 'fill' }).raw().toBuffer(),
      w: dw,
      h: dh,
    };
  const w0 = Math.min(iw, dw),
    h0 = Math.max(1, Math.round((w0 * dh) / dw));
  const made = rasterFx(
    await read.resize(w0, h0, { fit: 'fill' }).raw().toBuffer(),
    w0,
    h0,
    4,
    fx,
    w0 / it.w,
  );
  const px =
    w0 === dw
      ? made
      : await sharp(made, raw(w0, h0))
          .resize(dw, dh, { fit: 'fill' })
          .raw()
          .toBuffer();
  return { frame: it, px, w: dw, h: dh };
}

/** Picture `px` (`w` × `h`) cut by mask file `bytes`, stretched over it: white
    shows it, black or see-through hides it (src/backend/layerMasks.js). */
async function cutByMask(px, w, h, bytes) {
  const m = await sharp(bytes, { limitInputPixels: false })
    .rotate()
    .toColourspace('srgb')
    .ensureAlpha()
    .resize(w, h, { fit: 'fill' })
    .raw()
    .toBuffer();
  for (let i = 0; i < px.length; i += 4)
    px[i + 3] =
      (px[i + 3] * maskValue(m[i], m[i + 1], m[i + 2], m[i + 3])) / 255 + 0.5;
}
/** A soft copy of `px`'s alpha, in a plane of one channel. */
async function softAlpha(px, w, h, sigma) {
  const plane = Buffer.alloc(w * h);
  for (let i = 0; i < plane.length; i++) plane[i] = px[i * 4 + 3];
  if (sigma < 0.3) return plane;
  // (A blurred single channel can come back as three.)
  const { data, info } = await sharp(plane, raw(w, h, 1))
    .blur(sigma)
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels === 1) return data;
  for (let i = 0; i < plane.length; i++) plane[i] = data[i * info.channels];
  return plane;
}
/** Colour `c`, as far as `plane` says, moved by (dx, dy) and laid under `px`. */
function under(px, w, h, plane, [r, g, b, a], dx = 0, dy = 0) {
  for (let y = 0; y < h; y++) {
    const sy = y - dy;
    if (sy < 0 || sy >= h) continue;
    for (let x = 0; x < w; x++) {
      const sx = x - dx;
      if (sx < 0 || sx >= w) continue;
      const shade = (plane[sy * w + sx] / 255) * a;
      if (!shade) continue;
      const i = (y * w + x) * 4,
        top = px[i + 3] / 255,
        out = top + shade * (1 - top);
      px[i] = (px[i] * top + r * shade * (1 - top)) / out + 0.5;
      px[i + 1] = (px[i + 1] * top + g * shade * (1 - top)) / out + 0.5;
      px[i + 2] = (px[i + 2] * top + b * shade * (1 - top)) / out + 0.5;
      px[i + 3] = out * 255 + 0.5;
    }
  }
}
/** Layer `l` with its own effects drawn, in order, in room for how far they
    reach; `k` its pixels to each of the layer's. */
async function ownEffects(l, list, k) {
  const shown = (list || []).filter(
    (e) => !e.off && ['blur', 'drop_shadow', 'glow', 'outline'].includes(e.t),
  );
  if (!shown.length) return { ...l, pad: 0 };
  const pad = Math.ceil(reachOf(shown) * k) + 2,
    w = l.w + pad * 2,
    h = l.h + pad * 2;
  let px = await sharp(l.px, raw(l.w, l.h))
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: clear })
    .raw()
    .toBuffer();
  for (const e of shown) {
    if (e.t === 'blur') {
      if (e.b * k >= 0.3)
        px = await sharp(px, raw(w, h))
          .blur(e.b * k)
          .raw()
          .toBuffer();
    } else if (e.t === 'outline') {
      const c = [...rgbOf(e.c).slice(0, 3), 1],
        d = Math.max(1, Math.round(e.s * k));
      for (const [a, b] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
      ])
        under(px, w, h, await softAlpha(px, w, h, 0), c, a, b);
    } else {
      const [r, g, b, a] = rgbOf(e.c);
      const c = [r, g, b, a * (e.o / 100)];
      const sigma = e.b * k;
      if (e.t === 'glow') under(px, w, h, await softAlpha(px, w, h, sigma), c);
      else
        under(
          px,
          w,
          h,
          await softAlpha(px, w, h, sigma),
          c,
          Math.round(e.x * k),
          Math.round(e.y * k),
        );
    }
  }
  return { ...l, px, w, h, pad };
}

/* The blends, as a canvas's are (Compositing and Blending 1), on 0–1. sharp's
   came out far darker on see-through pixels: a glow in Screen, 31 for a
   canvas's 87. */
const hardLight = (b, s) =>
  s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1);
const BLENDS = {
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => hardLight(s, b),
  darken: Math.min,
  lighten: Math.max,
  'color-dodge': (b, s) =>
    b === 0 ? 0 : s === 1 ? 1 : Math.min(1, b / (1 - s)),
  'color-burn': (b, s) =>
    b === 1 ? 1 : s === 0 ? 0 : 1 - Math.min(1, (1 - b) / s),
  'hard-light': hardLight,
  'soft-light': (b, s) =>
    s <= 0.5
      ? b - (1 - 2 * s) * b * (1 - b)
      : b +
        (2 * s - 1) *
          ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b),
  difference: (b, s) => Math.abs(b - s),
  exclusion: (b, s) => b + s - 2 * b * s,
};
/** Layer `px` (`w` × `h`, RGBA) laid on `base` at (left, top), in `blend`,
    what's past `base`'s edges left out. An opaque pixel in Normal is copied. */
function blendInto(base, W, H, px, w, h, left, top, blend) {
  const mix = BLENDS[blend] || null;
  const x0 = Math.max(0, left),
    x1 = Math.min(W, left + w),
    y1 = Math.min(H, top + h);
  for (let y = Math.max(0, top); y < y1; y++) {
    let i = ((y - top) * w + (x0 - left)) * 4,
      o = (y * W + x0) * 4;
    for (let x = x0; x < x1; x++, i += 4, o += 4) {
      const a = px[i + 3];
      if (!a) continue;
      if (a === 255 && !mix) {
        base[o] = px[i];
        base[o + 1] = px[i + 1];
        base[o + 2] = px[i + 2];
        base[o + 3] = 255;
        continue;
      }
      const as = a / 255,
        ab = base[o + 3] / 255,
        out = as + ab * (1 - as);
      for (let c = 0; c < 3; c++) {
        const s = px[i + c] / 255,
          b = base[o + c] / 255;
        const made = mix ? (1 - ab) * s + ab * mix(b, s) : s;
        base[o + c] = ((as * made + (1 - as) * ab * b) / out) * 255 + 0.5;
      }
      base[o + 3] = out * 255 + 0.5;
    }
  }
}

/** Composition `comp` ({ w, h, background?, items }, items bottom to top, as
    Layers keeps them) as one picture, made for no more than `most` pixels.
    `bytesOf(it)` gives a picture layer's file. Gives keptFile's answer, with
    `scaled` when it had to be made smaller. */
export async function composeImage(
  comp,
  bytesOf,
  { limit = Infinity, most = COMPOSE_MOST } = {},
) {
  const s = Math.min(1, Math.sqrt(most / (comp.w * comp.h)));
  const W = Math.max(1, Math.round(comp.w * s)),
    H = Math.max(1, Math.round(comp.h * s));
  const base = Buffer.alloc(W * H * 4);
  if (comp.background) {
    const [r, g, b, a] = rgbOf(comp.background);
    for (let i = 0; i < base.length; i += 4) {
      base[i] = r;
      base[i + 1] = g;
      base[i + 2] = b;
      base[i + 3] = Math.round(a * 255);
    }
  }
  for (const it of comp.items) {
    const fx = normEffects(it.fx);
    const item = { ...it, fx };
    const l =
      it.type === 'text'
        ? await textLayer(item, s)
        : await pictureLayer(item, await bytesOf(it), s);
    if (it.mask?.asset && !it.mask.off)
      await cutByMask(l.px, l.w, l.h, await bytesOf({ asset: it.mask.asset }));
    const f = await ownEffects(l, fx, s);
    let { px, w, h } = f;
    if (it.flipX || it.flipY) {
      let flip = sharp(px, raw(w, h));
      if (it.flipX) flip = flip.flop();
      if (it.flipY) flip = flip.flip();
      px = await flip.raw().toBuffer();
    }
    if (it.rot) {
      const turned = await sharp(px, raw(w, h))
        .rotate(it.rot, { background: clear })
        .raw()
        .toBuffer({ resolveWithObject: true });
      px = turned.data;
      w = turned.info.width;
      h = turned.info.height;
    }
    const opacity = it.opacity ?? 1;
    if (opacity < 1) {
      if (px === f.px || px === l.px) px = Buffer.from(px);
      for (let i = 3; i < px.length; i += 4) px[i] = px[i] * opacity + 0.5;
    }
    // Where its middle goes, and the part of it on the canvas.
    const left = Math.round((l.frame.x + l.frame.w / 2) * s - w / 2),
      top = Math.round((l.frame.y + l.frame.h / 2) * s - h / 2);
    if (opacity) blendInto(base, W, H, px, w, h, left, top, it.blend);
  }
  let see = false;
  for (let i = 3; i < base.length; i += 4)
    if (base[i] < 255) {
      see = true;
      break;
    }
  const made = sharp(base, raw(W, H));
  const file = await keptFile(
    see ? made : made.removeAlpha(),
    W,
    H,
    see,
    limit,
  );
  return { ...file, scaled: s < 1 || file.width < W };
}
