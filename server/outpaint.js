import sharp from 'sharp';
import { keptFrame } from './models.js';

/* What an outpaint gives back. GPT Image redraws the whole frame, its mask
   only a guide: on real runs the original came back up to 8% larger and 60 to
   90 px out of place, in greyer colours. So the original itself goes back in,
   each pixel as it was, and what the model made around it is moved to meet it:
   lined up on the model's own redraw of the original, stretched at most across
   the new space, its colours brought to the original's. */

// How far the model's redraw may be from where it was asked to be: its size,
// and its place as a share of the frame.
const MOST_SCALE = 0.12;
const MOST_MOVE = 0.15;
// How unlike the original its redraw may be to go by (the spread of their
// difference over the original's own), and how far new space may be stretched.
const MOST_APART = 0.5;
const MOST_STRETCH = 4;
// How far its colours are brought to the original's, in levels of 255.
const MOST_TONE = 32;

/** How far apart `a` (a `w` × `h` picture of grey) and picture `b` (`W` ×
    `H`) are when `a` is laid on `b` with its top left at (x0, y0), `k`
    pixels of `b` to one of `a`, about the middle of `b` shifted by (dx, dy):
    the spread of their difference, so that one being lighter costs nothing.
    Only where `seen` is set, when there's a `seen`. */
function apart(a, w, h, b, W, H, x0, y0, k, dx, dy, seen, step) {
  let n = 0,
    sum = 0,
    sq = 0;
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      if (seen && !seen[y * w + x]) continue;
      const X = (x + x0 - W / 2) * k + W / 2 + dx,
        Y = (y + y0 - H / 2) * k + H / 2 + dy;
      if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) continue;
      const xi = X | 0,
        yi = Y | 0,
        tx = X - xi,
        ty = Y - yi,
        i = yi * W + xi;
      const v =
        (b[i] * (1 - tx) + b[i + 1] * tx) * (1 - ty) +
        (b[i + W] * (1 - tx) + b[i + W + 1] * tx) * ty;
      const d = a[y * w + x] - v;
      sum += d;
      sq += d * d;
      n++;
    }
  // Too little of it on `b` to say.
  if (n * step * step < w * h * 0.6) return Infinity;
  return sq / n - (sum / n) ** 2;
}

/** Where a picture made of the frame put the original: { k, dx, dy }, a point
    of the frame being at (p − middle)·k + middle + d in it (in the frame's
    pixels). `original` and `made` are raw 4- and 3- or 4-channel pictures. As
    asked (1, 0, 0) unless a place is clearly nearer. */
export async function findOriginal(
  original,
  [ow, oh],
  made,
  [mw, mh],
  [left, top],
  [W, H],
) {
  const small = async (size) => {
    const K = size / Math.max(W, H);
    const pw = Math.max(8, Math.round(ow * K)),
      ph = Math.max(8, Math.round(oh * K)),
      fw = Math.max(8, Math.round(W * K)),
      fh = Math.max(8, Math.round(H * K));
    const a = await sharp(original, {
      raw: { width: ow, height: oh, channels: 4 },
    })
      .resize(pw, ph, { fit: 'fill' })
      .raw()
      .toBuffer();
    const A = new Float32Array(pw * ph);
    const seen = new Uint8Array(pw * ph);
    let some = false;
    for (let i = 0; i < A.length; i++) {
      A[i] = 0.2126 * a[i * 4] + 0.7152 * a[i * 4 + 1] + 0.0722 * a[i * 4 + 2];
      seen[i] = a[i * 4 + 3] > 200 ? 1 : 0;
      if (!seen[i]) some = true;
    }
    // How much the original's shades vary, to judge a match by.
    let sum = 0,
      sq = 0,
      n = 0;
    for (let i = 0; i < A.length; i++)
      if (seen[i]) {
        sum += A[i];
        sq += A[i] * A[i];
        n++;
      }
    const spread = n ? sq / n - (sum / n) ** 2 : 0;
    const B = await sharp(made.data, {
      raw: { width: mw, height: mh, channels: made.channels },
    })
      .removeAlpha()
      .resize(fw, fh, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer();
    return { K, A, pw, ph, B, fw, fh, spread, seen: some ? seen : null };
  };
  const cost = (s, k, dx, dy, step) =>
    apart(
      s.A,
      s.pw,
      s.ph,
      s.B,
      s.fw,
      s.fh,
      left * s.K,
      top * s.K,
      k,
      dx,
      dy,
      s.seen,
      step,
    );
  // Broadly on a small copy, every other pixel; then nearer; then finely on a
  // larger one.
  const c = await small(160);
  const reach = Math.ceil(Math.max(c.fw, c.fh) * MOST_MOVE);
  const asked = cost(c, 1, 0, 0, 2);
  let best = { k: 1, dx: 0, dy: 0, cost: asked };
  const look = (s, ks, xs, ys) => {
    for (const k of ks)
      for (const dx of xs)
        for (const dy of ys) {
          const v = cost(s, k, dx, dy, 2);
          if (v < best.cost) best = { k, dx, dy, cost: v };
        }
  };
  const steps = (from, to, by) =>
    Array.from(
      { length: Math.round((to - from) / by) + 1 },
      (_, i) => from + i * by,
    );
  look(
    c,
    steps(1 - MOST_SCALE, 1 + MOST_SCALE, 0.01),
    steps(-reach, reach, 2),
    steps(-reach, reach, 2),
  );
  if (!(best.cost < asked * 0.9)) return { k: 1, dx: 0, dy: 0 };
  look(
    c,
    steps(best.k - 0.01, best.k + 0.01, 0.005),
    steps(best.dx - 2, best.dx + 2, 1),
    steps(best.dy - 2, best.dy + 2, 1),
  );
  const f = await small(480);
  const r = f.K / c.K;
  const near = { k: best.k, dx: best.dx * r, dy: best.dy * r };
  best = { ...near, cost: cost(f, near.k, near.dx, near.dy, 2) };
  look(
    f,
    steps(near.k - 0.006, near.k + 0.006, 0.002),
    steps(near.dx - r, near.dx + r, 0.5),
    steps(near.dy - r, near.dy + r, 0.5),
  );
  // Not much like it (the model drew something else): as asked.
  if (best.cost > f.spread * MOST_APART) return { k: 1, dx: 0, dy: 0 };
  const place = { k: best.k, dx: best.dx / f.K, dy: best.dy / f.K };
  // Nor when the new space would be stretched past what it can take.
  const on = (at, size, d) => (at - size / 2) * place.k + size / 2 + d;
  const ax = on(left, W, place.dx),
    bx = on(left + ow, W, place.dx),
    ay = on(top, H, place.dy),
    by = on(top + oh, H, place.dy);
  const room = (from, to) => to >= from / MOST_STRETCH;
  if (
    !room(left, ax) ||
    !room(W - left - ow, W - bx) ||
    !room(top, ay) ||
    !room(H - top - oh, H - by)
  )
    return { k: 1, dx: 0, dy: 0 };
  return place;
}

/** Where each of `n` pixels along a side of the frame reads from in a picture
    `size` long: on from the original's start `a` to its end `b` as `place` has
    them, and across the new space to the picture's ends. */
function along(n, size, a, b, place) {
  const at = new Float32Array(n);
  const A = Math.max(0, Math.min(size - 1, place(a))),
    B = Math.max(A + 1, Math.min(size - 1, place(b)));
  for (let i = 0; i < n; i++) {
    let v;
    if (i < a) v = a > 0 ? (i / a) * A : A;
    else if (i < b) v = place(i);
    else v = n - 1 > b ? B + ((i - b) / (n - 1 - b)) * (size - 1 - B) : B;
    at[i] = Math.max(0, Math.min(size - 1.001, v));
  }
  return at;
}

/** `made` (the picture the model made, raw) drawn at the frame's size `W` × `H`,
    with the original's place (`left`, `top`, `ow` × `oh`) on the model's redraw
    of it, by `place` (findOriginal). RGB, in a Buffer. */
function linedUp(made, [mw, mh], W, H, [left, top], [ow, oh], { k, dx, dy }) {
  const n = made.channels;
  const xs = along(
    W,
    mw,
    left,
    left + ow,
    (x) => (((x - W / 2) * k + W / 2 + dx) * mw) / W,
  );
  const ys = along(
    H,
    mh,
    top,
    top + oh,
    (y) => (((y - H / 2) * k + H / 2 + dy) * mh) / H,
  );
  const out = Buffer.alloc(W * H * 3);
  const px = made.data;
  for (let y = 0, o = 0; y < H; y++) {
    const yi = ys[y] | 0,
      ty = ys[y] - yi;
    for (let x = 0; x < W; x++, o += 3) {
      const xi = xs[x] | 0,
        tx = xs[x] - xi,
        i = (yi * mw + xi) * n,
        j = i + n,
        m = i + mw * n,
        q = m + n;
      for (let c = 0; c < 3; c++)
        out[o + c] =
          (px[i + c] * (1 - tx) + px[j + c] * tx) * (1 - ty) +
          (px[m + c] * (1 - tx) + px[q + c] * tx) * ty +
          0.5;
    }
  }
  return out;
}

/** The colours of `fill` (RGB, `W` × `H`) brought to the original's: each
    channel by how the fill under the original's opaque pixels differs from
    them. */
function matchColours(fill, W, H, original, [ow, oh], [left, top]) {
  const a = [0, 0, 0],
    b = [0, 0, 0],
    aa = [0, 0, 0],
    bb = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < oh; y += 2)
    for (let x = 0; x < ow; x += 2) {
      const i = (y * ow + x) * 4;
      if (original[i + 3] < 200) continue;
      const j = ((y + top) * W + x + left) * 3;
      for (let c = 0; c < 3; c++) {
        a[c] += original[i + c];
        b[c] += fill[j + c];
        aa[c] += original[i + c] ** 2;
        bb[c] += fill[j + c] ** 2;
      }
      n++;
    }
  if (n < 16) return;
  const tables = [0, 1, 2].map((c) => {
    const ma = a[c] / n,
      mb = b[c] / n,
      sa = Math.sqrt(Math.max(aa[c] / n - ma * ma, 1)),
      sb = Math.sqrt(Math.max(bb[c] / n - mb * mb, 1));
    const g = Math.min(1.2, Math.max(0.85, sa / sb));
    // (Not all the way, when what it drew isn't much like the original.)
    const lift = Math.max(-MOST_TONE, Math.min(MOST_TONE, ma - mb));
    return Uint8ClampedArray.from(
      { length: 256 },
      (_, v) => mb + lift + (v - mb) * g,
    );
  });
  for (let i = 0; i < fill.length; i += 3) {
    fill[i] = tables[0][fill[i]];
    fill[i + 1] = tables[1][fill[i + 1]];
    fill[i + 2] = tables[2][fill[i + 2]];
  }
}

/** What's left of the step between the original and `fill` along one of its
    edges, softly: for each of `len` places, per channel. */
function stepAlong(len, sampleOriginal, sampleFill, soft, cap) {
  const raw = new Float32Array(len * 3);
  const seen = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const o = sampleOriginal(i),
      f = sampleFill(i);
    if (!o) continue;
    seen[i] = 1;
    for (let c = 0; c < 3; c++)
      raw[i * 3 + c] = Math.max(-cap, Math.min(cap, o[c] - f[c]));
  }
  // A running mean each way, three times over: about a Gaussian.
  const r = Math.max(1, Math.round(soft));
  const out = new Float32Array(len * 3);
  for (let c = 0; c < 3; c++) {
    let cur = new Float32Array(len),
      w = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      cur[i] = raw[i * 3 + c] * seen[i];
      w[i] = seen[i];
    }
    for (let pass = 0; pass < 3; pass++) {
      const nc = new Float32Array(len),
        nw = new Float32Array(len);
      let sc = 0,
        sw = 0;
      for (let i = -r; i < len; i++) {
        if (i + r < len) {
          sc += cur[i + r];
          sw += w[i + r];
        }
        if (i - r - 1 >= 0) {
          sc -= cur[i - r - 1];
          sw -= w[i - r - 1];
        }
        if (i >= 0) {
          nc[i] = sc;
          nw[i] = sw;
        }
      }
      cur = nc;
      w = nw;
    }
    for (let i = 0; i < len; i++)
      out[i * 3 + c] = w[i] > 1e-6 ? cur[i] / w[i] : 0;
  }
  return out;
}

/** `fill` (RGB, `W` × `H`) with the step at each edge of the original that meets
    new space faded out into the new space, so it meets the original's own
    colours there. */
function meetEdges(fill, W, H, original, [ow, oh], [left, top]) {
  const R = left + ow,
    B = top + oh;
  const short = Math.min(ow, oh);
  const soft = Math.max(4, short * 0.03);
  const cap = 48;
  // A band of a few pixels each side, so that one pixel's detail doesn't count.
  const across = Math.max(1, Math.round(short * 0.004));
  const ofOriginal = (x, y) => {
    let s = [0, 0, 0],
      n = 0;
    for (let d = 0; d < across; d++) {
      const X = Math.max(0, Math.min(ow - 1, x(d))),
        Y = Math.max(0, Math.min(oh - 1, y(d))),
        i = (Y * ow + X) * 4;
      if (original[i + 3] < 200) continue;
      s = [s[0] + original[i], s[1] + original[i + 1], s[2] + original[i + 2]];
      n++;
    }
    return n ? s.map((v) => v / n) : null;
  };
  const ofFill = (x, y) => {
    const s = [0, 0, 0];
    let n = 0;
    for (let d = 0; d < across; d++) {
      const X = x(d),
        Y = y(d);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = (Y * W + X) * 3;
      s[0] += fill[i];
      s[1] += fill[i + 1];
      s[2] += fill[i + 2];
      n++;
    }
    return n ? s.map((v) => v / n) : [0, 0, 0];
  };
  // Each edge's step, along it.
  const steps = {
    l:
      left > 0
        ? stepAlong(
            oh,
            (i) =>
              ofOriginal(
                (d) => d,
                () => i,
              ),
            (i) =>
              ofFill(
                (d) => left - 1 - d,
                () => top + i,
              ),
            soft,
            cap,
          )
        : null,
    r:
      R < W
        ? stepAlong(
            oh,
            (i) =>
              ofOriginal(
                (d) => ow - 1 - d,
                () => i,
              ),
            (i) =>
              ofFill(
                (d) => R + d,
                () => top + i,
              ),
            soft,
            cap,
          )
        : null,
    t:
      top > 0
        ? stepAlong(
            ow,
            (i) =>
              ofOriginal(
                () => i,
                (d) => d,
              ),
            (i) =>
              ofFill(
                () => left + i,
                (d) => top - 1 - d,
              ),
            soft,
            cap,
          )
        : null,
    b:
      B < H
        ? stepAlong(
            ow,
            (i) =>
              ofOriginal(
                () => i,
                (d) => oh - 1 - d,
              ),
            (i) =>
              ofFill(
                () => left + i,
                (d) => B + d,
              ),
            soft,
            cap,
          )
        : null,
  };
  // Each pixel outside takes the step at the nearest place on the edge,
  // fading away from it (a corner, those of both its edges).
  const fade = (d, room) => {
    const t = Math.min(1, d / Math.max(1, Math.min(room, short * 0.35)));
    return (1 - t) * (1 - t) * (1 + 2 * t);
  };
  for (let y = 0, o = 0; y < H; y++) {
    const iy = Math.max(0, Math.min(oh - 1, y - top));
    const up = y < top ? top - y : y >= B ? y - B + 1 : 0;
    const st = y < top ? steps.t : y >= B ? steps.b : null;
    const roomY = y < top ? top : H - B;
    for (let x = 0; x < W; x++, o += 3) {
      const ix = Math.max(0, Math.min(ow - 1, x - left));
      const side = x < left ? left - x : x >= R ? x - R + 1 : 0;
      if (!up && !side) continue;
      const sx = x < left ? steps.l : x >= R ? steps.r : null;
      const roomX = x < left ? left : W - R;
      const fy = st ? fade(up, roomY) : 0,
        fx = sx ? fade(side, roomX) : 0;
      // Past a corner, it goes over from the one edge's to the other's.
      const wy = up && side ? up / (up + side) : 1,
        wx = up && side ? side / (up + side) : 1;
      for (let c = 0; c < 3; c++) {
        const v =
          fill[o + c] +
          (st ? st[ix * 3 + c] * fy * wy : 0) +
          (sx ? sx[iy * 3 + c] * fx * wx : 0);
        fill[o + c] = v < 0 ? 0 : v > 255 ? 255 : v + 0.5;
      }
    }
  }
}

// Past this many pixels a lossless WebP takes too much memory to make
// (750 MB at 19 MP), so it's a PNG (200 MB, a larger file).
const WEBP_MOST = 8e6;

/** The sharp picture `out`, of `pixels` pixels, as a file that changes none of
    them: { data, mime }. */
export async function lossless(out, pixels) {
  const png = pixels > WEBP_MOST;
  return {
    data: await (
      png ? out.png() : out.webp({ lossless: true, effort: 3 })
    ).toBuffer(),
    mime: png ? 'image/png' : 'image/webp',
  };
}

/** The file for an outpaint: the picture `bytes`, each of its pixels as it was
    and exactly where `pad` puts it, its own size in the frame (keptFrame), and
    around it what the model drew in `result`. Lossless, since anything else
    would change them; its see-through pixels show what's behind. Gives { data,
    mime, width, height, place, found }, or `result` with its `mime` when either
    can't be read: it's been paid for. */
export async function keepOriginal(result, bytes, pad, mime = 'image/webp') {
  try {
    const read = sharp(bytes, { limitInputPixels: false })
      .rotate()
      .toColourspace('srgb');
    const m = await read.clone().metadata();
    const f = keptFrame(
      ...(m.orientation >= 5 ? [m.height, m.width] : [m.width, m.height]),
      pad,
    );
    const original = await read
      .clone()
      .resize(f.w, f.h, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const made = await sharp(result)
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    const picture = { data: made.data, channels: made.info.channels };
    const size = [made.info.width, made.info.height],
      own = [f.w, f.h],
      place = [f.left, f.top];
    const found = await findOriginal(original, own, picture, size, place, [
      f.W,
      f.H,
    ]);
    const fill = linedUp(picture, size, f.W, f.H, place, own, found);
    matchColours(fill, f.W, f.H, original, own, place);
    meetEdges(fill, f.W, f.H, original, own, place);
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const i = (y * f.w + x) * 4,
          j = ((y + f.top) * f.W + x + f.left) * 3,
          a = original[i + 3];
        for (let c = 0; c < 3 && a; c++)
          fill[j + c] =
            a === 255
              ? original[i + c]
              : (original[i + c] * a + fill[j + c] * (255 - a)) / 255 + 0.5;
      }
    const out = sharp(fill, { raw: { width: f.W, height: f.H, channels: 3 } });
    return {
      ...(await lossless(out, f.W * f.H)),
      width: f.W,
      height: f.H,
      place,
      found,
    };
  } catch (e) {
    console.warn('Could not keep what an outpaint keeps', e.message);
    return { data: result, mime };
  }
}
