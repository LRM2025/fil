/* A GIF89a writer for frames drawn in the browser (the 3D editor's video
   renders, model3d/render.js): one palette for all frames, made from a
   sample of them (median cut over an 18-bit histogram), a light ordered
   dither that stays put from frame to frame, and each frame's pixels that
   didn't change left transparent over the one before, so a turntable on a
   still background stays small. A frame with see-through pixels (a
   background left out) is drawn whole instead, each over a cleared one.
   Pure: RGBA arrays in, bytes out. */

const TRANSPARENT = 255;
// Colours in 6 bits a channel: fine enough for a dark gradient not to band.
const BINS = 1 << 18;
const bin = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
const chan = (k, c) => (c === 0 ? k >> 12 : c === 1 ? (k >> 6) & 63 : k & 63);

/** A palette of up to `most` colours (255 by default, one index kept for
    see-through) from RGBA pixel arrays `samples`: a Uint8Array of RGB. */
export function paletteOf(samples, most = 255) {
  const count = new Float64Array(BINS),
    sr = new Float64Array(BINS),
    sg = new Float64Array(BINS),
    sb = new Float64Array(BINS);
  for (const px of samples) {
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      const k = bin(px[i], px[i + 1], px[i + 2]);
      count[k]++;
      sr[k] += px[i];
      sg[k] += px[i + 1];
      sb[k] += px[i + 2];
    }
  }
  let bins = [];
  for (let k = 0; k < BINS; k++) if (count[k]) bins.push(k);
  if (!bins.length) bins = [0];
  const boxOf = (list) => {
    const lo = [63, 63, 63],
      hi = [0, 0, 0];
    let n = 0;
    for (const k of list) {
      for (let c = 0; c < 3; c++) {
        const v = chan(k, c);
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
      n += count[k] || 1;
    }
    const span = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const c = span.indexOf(Math.max(...span));
    return { list, n, c, span: span[c] };
  };
  const boxes = [boxOf(bins)];
  while (boxes.length < most) {
    // The box to split: the most pixels over the widest spread.
    let best = -1,
      score = 0;
    boxes.forEach((b, i) => {
      const s = b.span * Math.sqrt(b.n);
      if (b.list.length > 1 && s > score) [best, score] = [i, s];
    });
    if (best < 0) break;
    const b = boxes[best];
    b.list.sort((x, y) => chan(x, b.c) - chan(y, b.c));
    let half = 0,
      at = 0;
    for (; at < b.list.length - 1; at++) {
      half += count[b.list[at]] || 1;
      if (half >= b.n / 2) break;
    }
    boxes.splice(
      best,
      1,
      boxOf(b.list.slice(0, at + 1)),
      boxOf(b.list.slice(at + 1)),
    );
  }
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((b, i) => {
    let n = 0,
      r = 0,
      g = 0,
      bl = 0;
    for (const k of b.list) {
      n += count[k];
      r += sr[k];
      g += sg[k];
      bl += sb[k];
    }
    if (!n)
      [n, r, g, bl] = [
        1,
        chan(b.list[0], 0) * 4 + 2,
        chan(b.list[0], 1) * 4 + 2,
        chan(b.list[0], 2) * 4 + 2,
      ];
    pal.set([Math.round(r / n), Math.round(g / n), Math.round(bl / n)], i * 3);
  });
  return { colors: pal, size: boxes.length };
}

// A 4 × 4 Bayer pattern, -0.5 to 0.5.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16 - 0.5,
);

/** Maps RGBA pixels to a palette's indices, with a light dither of
    `dither` levels (0 for none); see-through pixels to TRANSPARENT. */
export function mapper({ colors, size }, dither = 6) {
  const cache = new Int16Array(BINS).fill(-1);
  const nearest = (k) => {
    const r = chan(k, 0) * 4 + 2,
      g = chan(k, 1) * 4 + 2,
      b = chan(k, 2) * 4 + 2;
    let best = 0,
      most = Infinity;
    for (let i = 0; i < size; i++) {
      const dr = colors[i * 3] - r,
        dg = colors[i * 3 + 1] - g,
        db = colors[i * 3 + 2] - b;
      const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
      if (d < most) [best, most] = [i, d];
    }
    cache[k] = best;
    return best;
  };
  return (px, width, out) => {
    for (let i = 0, p = 0; p < px.length; i++, p += 4) {
      if (px[p + 3] < 128) {
        out[i] = TRANSPARENT;
        continue;
      }
      const d = dither
        ? BAYER[((i % width) & 3) + (((i / width) | 0) & 3) * 4] * dither
        : 0;
      const r = Math.min(255, Math.max(0, px[p] + d)),
        g = Math.min(255, Math.max(0, px[p + 1] + d)),
        b = Math.min(255, Math.max(0, px[p + 2] + d));
      const k = bin(r, g, b);
      const c = cache[k];
      out[i] = c >= 0 ? c : nearest(k);
    }
    return out;
  };
}

/** Bytes appended as they come, in a buffer that grows. */
class Bytes {
  constructor(n = 1 << 16) {
    this.buf = new Uint8Array(n);
    this.n = 0;
  }
  room(k) {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.n));
    this.buf = next;
  }
  byte(b) {
    this.room(1);
    this.buf[this.n++] = b;
  }
  bytes(list) {
    this.room(list.length);
    this.buf.set(list, this.n);
    this.n += list.length;
  }
  u16(v) {
    this.byte(v & 255);
    this.byte((v >> 8) & 255);
  }
  ascii(s) {
    for (const c of s) this.byte(c.charCodeAt(0));
  }
  take() {
    return this.buf.slice(0, this.n);
  }
}

// The LZW table: a code for each (prefix, next index), stamped with the
// table's generation so a clear costs nothing.
const codes = new Int16Array(4096 * 256);
const gens = new Int32Array(4096 * 256);
let gen = 1;

/** Indices `ix` (each under 256) as GIF's LZW, minimum code size 8, in
    sub-blocks of up to 255 bytes: into `out`. */
export function lzw(ix, out) {
  const MIN = 8;
  const clear = 1 << MIN,
    end = clear + 1;
  out.byte(MIN);
  let size = MIN + 1,
    next = end + 1;
  let acc = 0,
    bits = 0;
  const block = new Uint8Array(255);
  let bn = 0;
  const flush = () => {
    if (!bn) return;
    out.byte(bn);
    out.bytes(block.subarray(0, bn));
    bn = 0;
  };
  const emit = (code) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      block[bn++] = acc & 255;
      if (bn === 255) flush();
      acc >>>= 8;
      bits -= 8;
    }
  };
  gen++;
  emit(clear);
  if (!ix.length) {
    emit(end);
    if (bits) block[bn++] = acc & 255;
    flush();
    out.byte(0);
    return;
  }
  let prefix = ix[0];
  for (let i = 1; i < ix.length; i++) {
    const k = ix[i];
    const key = prefix * 256 + k;
    if (gens[key] === gen) {
      prefix = codes[key];
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      codes[key] = next;
      gens[key] = gen;
      // The code size grows once the next code no longer fits.
      if (next++ === 1 << size && size < 12) size++;
    } else {
      emit(clear);
      gen++;
      size = MIN + 1;
      next = end + 1;
    }
    prefix = k;
  }
  emit(prefix);
  // As compress does: the end code goes at the size the next code would.
  if (next === 1 << size && size < 12) size++;
  emit(end);
  if (bits) block[bn++] = acc & 255;
  flush();
  out.byte(0);
}

/** A GIF of `width` × `height` with palette `pal` ({ colors, size }):
    add(indices, delayCs) a frame at a time, then bytes(). `clean`: each
    frame cleared before the next (frames with see-through pixels); else
    a frame's TRANSPARENT pixels show the one before. */
export function gifWriter({ width, height, pal, loop = 0, clean = false }) {
  const out = new Bytes();
  out.ascii('GIF89a');
  out.u16(width);
  out.u16(height);
  out.byte(0xf7);
  out.byte(0);
  out.byte(0);
  out.bytes(pal.colors);
  // Loops forever (0) or that many times.
  out.bytes([0x21, 0xff, 0x0b]);
  out.ascii('NETSCAPE2.0');
  out.bytes([3, 1]);
  out.u16(loop);
  out.byte(0);
  return {
    add(indices, delay) {
      out.bytes([0x21, 0xf9, 4, ((clean ? 2 : 1) << 2) | 1]);
      out.u16(Math.max(2, Math.round(delay)));
      out.bytes([TRANSPARENT, 0]);
      out.byte(0x2c);
      out.u16(0);
      out.u16(0);
      out.u16(width);
      out.u16(height);
      out.byte(0);
      lzw(indices, out);
    },
    bytes() {
      out.byte(0x3b);
      return out.take();
    },
  };
}

/** Each frame's pixels that are as they were in the frame before, made
    TRANSPARENT (so the one before shows through); `prev` keeps this
    frame's. */
export function onlyChanged(ix, prev) {
  const out = new Uint8Array(ix.length);
  for (let i = 0; i < ix.length; i++)
    out[i] = ix[i] === prev[i] ? TRANSPARENT : ix[i];
  prev.set(ix);
  return out;
}
