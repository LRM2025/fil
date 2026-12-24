/* What agents ask of a picture beyond a model's words (mcpTools.js): the mask
   for the areas an edit_image is kept to, and a crop. The mask is the
   editor's (ImageEditor.jsx maskOf): clear where the picture changes and
   opaque where it stays, its edge fading outward so no line shows. */

import sharp from 'sharp';
import { edgePx, softEdge, softPx } from '../src/backend/imageTools.js';
import { lossless } from './outpaint.js';

// A mask this long a side is plenty: it's fitted to the picture at the end.
const MASK_SIDE = 2048;
// A box's straight edge shows wherever a change runs past it (a glow, on a real
// run, stopped in a line until about this share of the longer side), and a
// small box's fade stays within this share of its shorter side, since the
// model may change all of it.
const BOX_FADE = 0.025;
const BOX_SHARE = 0.25;
/** How far, in the pixels of a `w` × `h` mask, `areas` fade at the least. */
const boxFade = (areas, w, h) =>
  Math.min(
    BOX_FADE * Math.max(w, h),
    BOX_SHARE * Math.min(...areas.flatMap((a) => [a.width * w, a.height * h])),
  );

/** `areas` ({ x, y, width, height }, shares of a `nat` picture from its top
    left) as a mask PNG. `keep` (invert) keeps the areas and changes the rest;
    `soften` (0–100) fades the edge as Inpaint's Soften does, when that's further
    than a box fades anyway. `tight` keeps to Edit text's short fade, for a box
    round a line of words. */
export async function areasMask(
  areas,
  nat,
  { keep = false, soften = 0, tight = false } = {},
) {
  const k = Math.min(1, MASK_SIDE / Math.max(...nat));
  const w = Math.max(1, Math.round(nat[0] * k)),
    h = Math.max(1, Math.round(nat[1] * k));
  const px = new Uint8ClampedArray(w * h * 4);
  for (const a of areas) {
    const x0 = Math.round(a.x * w),
      y0 = Math.round(a.y * h),
      x1 = Math.min(w, Math.round((a.x + a.width) * w)),
      y1 = Math.min(h, Math.round((a.y + a.height) * h));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) px[(y * w + x) * 4 + 3] = 255;
  }
  softEdge(
    px,
    w,
    h,
    Math.max(
      softPx(soften, [w, h]),
      edgePx([w, h]),
      tight ? 0 : boxFade(areas, w, h),
    ),
  );
  const out = Buffer.alloc(w * h * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = keep ? px[i] : 255 - px[i];
  return sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toBuffer();
}

/** Where a crop falls on a `nat` picture, in its pixels: from shares (`x`, `y`,
    `width`, `height`), or the largest of `aspect_ratio` ("4:5") in its middle.
    Throws, in words for the agent, when there's nothing to crop to. */
export function cropRect({ x, y, width, height, aspect_ratio }, [W, H]) {
  if (aspect_ratio) {
    const [p, q] = String(aspect_ratio).split(':').map(Number);
    if (!(p > 0 && q > 0))
      throw new Error('aspect_ratio is two numbers, like 4:5.');
    const w = Math.min(W, Math.round((H * p) / q)),
      h = Math.min(H, Math.round((W * q) / p));
    return {
      left: Math.round((W - w) / 2),
      top: Math.round((H - h) / 2),
      width: w,
      height: h,
    };
  }
  if (![x, y, width, height].every((v) => typeof v === 'number'))
    throw new Error(
      'Give x, y, width and height (shares of the picture, from its top left), or an aspect_ratio.',
    );
  const left = Math.round(x * W),
    top = Math.round(y * H),
    right = Math.min(W, Math.round((x + width) * W)),
    bottom = Math.min(H, Math.round((y + height) * H));
  if (right - left < 1 || bottom - top < 1)
    throw new Error(
      'That crop has nothing in it: x + width and y + height must stay within 1.',
    );
  return { left, top, width: right - left, height: bottom - top };
}

/** The picture `body`, turned upright, cut to `rect`: { body, type, ext, width,
    height }, lossless, so a crop changes none of its pixels: a PNG if it's
    see-through or very large, else a WebP. */
export async function cropPicture(body, rect) {
  const { hasAlpha } = await sharp(body).metadata();
  // Turned first, so what's asked for is what's seen.
  const upright = await sharp(body)
    .rotate()
    .png({ compressionLevel: 1 })
    .toBuffer();
  const cut = sharp(upright).extract(rect);
  const { data, mime } = hasAlpha
    ? { data: await cut.png().toBuffer(), mime: 'image/png' }
    : await lossless(cut, rect.width * rect.height);
  return {
    body: data,
    type: mime,
    ext: mime === 'image/png' ? 'png' : 'webp',
    width: rect.width,
    height: rect.height,
  };
}
