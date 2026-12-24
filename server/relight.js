import sharp from 'sharp';
import { keptFrame } from './models.js';

/* Relight keeping every detail. A model redraws a picture when it relights
   it: on real runs an eye changed shape and skin lost its pores, and a large
   photo came back a third of its size. So only the light is taken from what
   it made, blurred, with the original's fine detail on top, at its own size.
   Each pixel is the light plus how far the original is from its own blur,
   made brighter or darker as the light is there: multiplying alone turned a
   dark blue wall green under a warm light. A larger blur halos round edges. */

const LIGHT_BLUR = 0.006;
// How far apart the two pictures' shapes may be, and how far the model may
// have moved what it drew, for the light to land where it should (a real relight
// moved things under 0.1%). Looked for on copies this long a side, as far as
// LOOK_FOR of it (a corner, CORNER_LOOK, as it barely fills its box further
// out), and it's moved only when that's a good match and clearly a better one.
const SAME_SHAPE = 0.02;
const MOST_MOVE = 0.01;
const FIND_SIDE = 240;
const LOOK_FOR = 0.08;
const CORNER_LOOK = 0.03;
const GOOD_MATCH = 0.3;
const CLEARLY = 0.1;
// Dark pixels' ratios run wild without this, in levels of 255.
const FLOOR = 6;
const MOST_GAIN = 4;
const LEAST_GAIN = 0.1;

/** A picture's fine detail, as a `w` × `h` list. */
async function detailOf(picture, w, h) {
  const grey = await picture
    .resize(w, h, { fit: 'fill' })
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer();
  const soft = await sharp(grey, { raw: { width: w, height: h, channels: 1 } })
    .blur(2)
    .raw()
    .toBuffer();
  return Float32Array.from(grey, (v, i) => v - soft[i]);
}
/** How alike `a` and `b` are in `box`, with `b` moved by (dx, dy). */
function alike(a, b, w, h, box, dx, dy) {
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let y = box.y; y < box.y + box.h; y += 2)
    for (let x = box.x; x < box.x + box.w; x += 2) {
      const X = x + dx,
        Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const p = a[y * w + x],
        q = b[Y * w + X];
      ab += p * q;
      aa += p * p;
      bb += q * q;
    }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}
/** Whether what's in `b` has moved from where it is in `a`: all of it, or at
    two corners or more, as when it's been made larger. One corner may just
    have changed the most under its new light. */
function moved(a, b, w, h) {
  const long = Math.max(w, h),
    most = MOST_MOVE * long;
  const bw = Math.round(w * 0.4),
    bh = Math.round(h * 0.4);
  const boxes = [
    { x: 0, y: 0, w, h },
    { x: 0, y: 0, w: bw, h: bh },
    { x: w - bw, y: 0, w: bw, h: bh },
    { x: 0, y: h - bh, w: bw, h: bh },
    { x: w - bw, y: h - bh, w: bw, h: bh },
  ];
  const went = boxes.map((box, i) => {
    const reach = Math.ceil((i ? CORNER_LOOK : LOOK_FOR) * long);
    const still = alike(a, b, w, h, box, 0, 0);
    let best = still,
      at = [0, 0];
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const c = alike(a, b, w, h, box, dx, dy);
        if (c > best) [best, at] = [c, [dx, dy]];
      }
    return (
      Math.hypot(...at) > most && best > GOOD_MATCH && best > still + CLEARLY
    );
  });
  return went[0] || went.slice(1).filter(Boolean).length > 1;
}

/** The picture `bytes` under the light of `result`, what a model made of it:
    { data, mime } as a WebP, at the picture's own size (keptFrame). `result`
    as it was, with `mime`, when they aren't the same shape, the model moved
    things, or either can't be read: it's been paid for. */
export async function keepDetail(result, bytes, mime = 'image/webp') {
  try {
    const m = await sharp(bytes).metadata();
    const [ow, oh] =
      m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height];
    const r = await sharp(result).metadata();
    if (Math.abs(r.width / r.height / (ow / oh) - 1) > SAME_SHAPE)
      return { data: result, mime };
    const upright = (b) => sharp(b).rotate();
    const k = Math.min(1, FIND_SIDE / Math.max(ow, oh));
    const sw = Math.max(8, Math.round(ow * k)),
      sh = Math.max(8, Math.round(oh * k));
    if (
      moved(
        await detailOf(upright(bytes), sw, sh),
        await detailOf(sharp(result), sw, sh),
        sw,
        sh,
      )
    )
      return { data: result, mime };
    const { w, h } = keptFrame(ow, oh, [0, 0, 0, 0]);
    const sigma = LIGHT_BLUR * Math.max(w, h);
    const flat = (b) =>
      (b === result ? sharp(b) : upright(b))
        .resize(w, h, { fit: 'fill' })
        .removeAlpha();
    const [own, light, was] = await Promise.all([
      flat(bytes).raw().toBuffer(),
      flat(result).blur(sigma).raw().toBuffer(),
      flat(bytes).blur(sigma).raw().toBuffer(),
    ]);
    const out = Buffer.alloc(own.length);
    for (let i = 0; i < out.length; i++) {
      const gain = Math.min(
        MOST_GAIN,
        Math.max(LEAST_GAIN, (light[i] + FLOOR) / (was[i] + FLOOR)),
      );
      const v = light[i] + (own[i] - was[i]) * gain + 0.5;
      out[i] = v > 255 ? 255 : v < 0 ? 0 : v;
    }
    let made = sharp(out, { raw: { width: w, height: h, channels: 3 } });
    // Its see-through pixels stay see-through.
    if (m.hasAlpha)
      made = made.joinChannel(
        await upright(bytes)
          .resize(w, h, { fit: 'fill' })
          .extractChannel('alpha')
          .raw()
          .toBuffer(),
        { raw: { width: w, height: h, channels: 1 } },
      );
    return {
      data: await made.webp({ quality: 92 }).toBuffer(),
      mime: 'image/webp',
    };
  } catch (e) {
    console.warn('Could not keep the picture’s detail', e.message);
    return { data: result, mime };
  }
}
