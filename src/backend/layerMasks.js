/* Layers' masks: a greyscale picture kept with a picture layer as `mask`
   ({ asset, local (its copy here, until it's uploaded), off }), stretched over
   the layer's frame, so it moves, sizes, flips and turns with it. White shows
   the layer and black hides it; so does see-through, as hidden, and that's how
   one painted here is kept: white, its alpha what shows. It cuts the layer
   after its pixel effects and before its own (a glow comes off what's left), as
   LayerEditor.jsx draws it on the stage and in the flattened picture, and
   server/composeImage.js on the server. */

/** The longest side a mask is painted at, in its own pixels. */
export const MASK_LONG = 2048;

/** What a mask pixel shows of its layer, 0–255: its lightness and alpha. */
export const maskValue = (r, g, b, a) =>
  Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) * a) / 255);

/** A new mask's size for a `w` × `h` frame. */
export function maskSize(w, h) {
  const k = MASK_LONG / Math.max(w, h, 1);
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Where to stamp a stroke from `a` to `b`, every `step`, `left` still to go
    before the first: { dabs, left }. */
export function dabsAlong(a, b, step, left = 0) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dabs = [];
  let at = left;
  for (; at <= len; at += step) {
    const t = len ? at / len : 0;
    dabs.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { dabs, left: at - len };
}

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** A mask that shows all of its layer, or none (`clear`). */
export function blankMask(w, h, clear = false) {
  const c = canvasOf(w, h);
  if (!clear) {
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  }
  return c;
}
/** A copy of canvas `c`. */
export function copyMask(c) {
  const out = canvasOf(c.width, c.height);
  out.getContext('2d').drawImage(c, 0, 0);
  return out;
}
/** Mask `c` the other way round. */
export function invertMask(c) {
  const out = blankMask(c.width, c.height);
  const g = out.getContext('2d');
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(c, 0, 0);
  return out;
}

/* Each mask read, by link: white, its alpha what shows, however it was made
   (a person's painted one, or an agent's black and white picture). */
const read = new Map();
const ready = new Map();
/** Mask `url`, if it's been read. */
export const cachedMask = (url) => ready.get(url) || null;
/** Keeps canvas `c` as mask `url`, painted here. */
export function putMask(url, c) {
  ready.set(url, c);
  read.set(url, Promise.resolve(c));
}
/** Mask `url` as a canvas. `load(url)` gives its image. */
export function readMask(url, load) {
  if (!read.has(url))
    read.set(
      url,
      load(url).then((img) => {
        const c = canvasOf(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
        );
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height);
        const p = d.data;
        for (let i = 0; i < p.length; i += 4) {
          p[i + 3] = maskValue(p[i], p[i + 1], p[i + 2], p[i + 3]);
          p[i] = p[i + 1] = p[i + 2] = 255;
        }
        g.putImageData(d, 0, 0);
        ready.set(url, c);
        return c;
      }),
    );
  read.get(url).catch(() => read.delete(url));
  return read.get(url);
}
/** What mask `c` shows at shares (u, v) of its frame, 0–255. */
export function maskAt(c, u, v) {
  const x = Math.min(c.width - 1, Math.max(0, Math.floor(u * c.width))),
    y = Math.min(c.height - 1, Math.max(0, Math.floor(v * c.height)));
  return c
    .getContext('2d', { willReadFrequently: true })
    .getImageData(x, y, 1, 1).data[3];
}

/** A round stamp of radius `r` on mask context `g`: hiding, or showing again.
    `soft` (0–100) is how much of it fades. */
function stamp(g, x, y, r, soft, hide) {
  g.globalCompositeOperation = hide ? 'destination-out' : 'source-over';
  if (soft <= 0) g.fillStyle = '#fff';
  else {
    const f = g.createRadialGradient(x, y, r * (1 - soft / 100), x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,1)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
  }
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'source-over';
}
/** A stroke from `a` to `b` (its pixels) on mask canvas `c`, `r` its radius;
    `left` carried from the stroke so far, as dabsAlong gives it back. */
export function paintMask(c, a, b, { r, soft = 0, hide = true, left = 0 }) {
  const g = c.getContext('2d');
  // Close enough that a hard brush's edge is smooth, and a soft one's fade
  // isn't built up to a hard one.
  const step = Math.max(1, r * (0.1 + (0.25 * soft) / 100));
  const out = dabsAlong(a, b, step, left);
  for (const [x, y] of out.dabs) stamp(g, x, y, r, soft, hide);
  return out.left;
}

/** Part (sx, sy, sw, sh) of picture `src` cut by mask `mask`, `w` × `h`, on a
    canvas. */
export function cutBy(src, sx, sy, sw, sh, mask, w, h) {
  const c = canvasOf(w, h);
  const g = c.getContext('2d');
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0, w, h);
  return c;
}
