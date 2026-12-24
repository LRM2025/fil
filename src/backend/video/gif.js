/* GIFs made in the browser (render.js, a video edit's Export as GIF): each
   frame's colours cut to 256 of its own (median cut over its pixels), with
   a light ordered dither so gradients don't band (the same pattern every
   frame, so still parts stay still), LZW-packed and written as a GIF89a
   that loops. Only the part of a frame that changed since the one before
   is written, and a frame the same as the one before only lengthens it.
   A see-through GIF keeps one colour for clear (pixels less than half
   opaque), each frame cleared before the next. */

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);
// 4 × 4 Bayer thresholds, -0.5 to 0.5.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16 - 0.5,
);

/** A palette of at most `max` colours for RGBA pixels `px` (`Uint8Array`
    or `Uint8ClampedArray`), by median cut over their colours (5 bits a
    channel), clear pixels (alpha under 128) left out when `clear`:
    `{ rgb: Uint8Array(n × 3), n }`. */
export function paletteOf(px, max = 256, { clear = false } = {}) {
  const hist = new Uint32Array(32768),
    sr = new Float64Array(32768),
    sg = new Float64Array(32768),
    sb = new Float64Array(32768);
  for (let i = 0; i < px.length; i += 4) {
    if (clear && px[i + 3] < 128) continue;
    const r = px[i],
      g = px[i + 1],
      b = px[i + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    hist[k]++;
    sr[k] += r;
    sg[k] += g;
    sb[k] += b;
  }
  const bins = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) bins.push(k);
  if (!bins.length) return { rgb: new Uint8Array(3), n: 1 };
  const ch = (k, c) => (c === 0 ? k >> 10 : c === 1 ? (k >> 5) & 31 : k & 31);
  // A box: its bins, how many pixels, and its widest side.
  const boxOf = (list) => {
    let n = 0;
    const lo = [31, 31, 31],
      hi = [0, 0, 0];
    for (const k of list) {
      n += hist[k];
      for (let c = 0; c < 3; c++) {
        const v = ch(k, c);
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    }
    const span = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const axis =
      span[1] >= span[0] && span[1] >= span[2] ? 1 : span[0] >= span[2] ? 0 : 2;
    return { list, n, axis, span: span[axis] };
  };
  const boxes = [boxOf(bins)];
  while (boxes.length < max) {
    // The box most worth splitting: wide and full.
    let best = -1,
      score = 0;
    boxes.forEach((b, i) => {
      const s = b.span * Math.sqrt(b.n);
      if (b.list.length > 1 && b.span > 0 && s > score)
        ((score = s), (best = i));
    });
    if (best < 0) break;
    const b = boxes[best];
    b.list.sort((x, y) => ch(x, b.axis) - ch(y, b.axis));
    // At its pixels' median along that side.
    let acc = 0,
      cut = 1;
    for (let i = 0; i < b.list.length - 1; i++) {
      acc += hist[b.list[i]];
      if (acc >= b.n / 2) {
        cut = i + 1;
        break;
      }
    }
    boxes.splice(
      best,
      1,
      boxOf(b.list.slice(0, cut)),
      boxOf(b.list.slice(cut)),
    );
  }
  const rgb = new Uint8Array(boxes.length * 3);
  boxes.forEach((b, i) => {
    let r = 0,
      g = 0,
      bl = 0;
    for (const k of b.list) {
      r += sr[k];
      g += sg[k];
      bl += sb[k];
    }
    rgb[i * 3] = Math.round(r / b.n);
    rgb[i * 3 + 1] = Math.round(g / b.n);
    rgb[i * 3 + 2] = Math.round(bl / b.n);
  });
  return { rgb, n: boxes.length };
}

/** Pixels `px` (`w` wide) as indices into palette `pal` (paletteOf's), each
    the nearest colour, dithered by `dither` (0–1); with `clear`, pixels
    less than half opaque are index `clear` (a colour past the palette's). */
export function indicesOf(px, w, pal, { dither = 0.6, clear = -1 } = {}) {
  const out = new Uint8Array(px.length / 4);
  const near = new Int16Array(32768).fill(-1);
  const { rgb, n } = pal;
  const amp = 10 * dither;
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    if (clear >= 0 && px[p + 3] < 128) {
      out[i] = clear;
      continue;
    }
    const d = amp ? BAYER[((((i / w) | 0) & 3) << 2) | ((i % w) & 3)] * amp : 0;
    const r = clamp(px[p] + d, 0, 255),
      g = clamp(px[p + 1] + d, 0, 255),
      b = clamp(px[p + 2] + d, 0, 255);
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = near[k];
    if (idx < 0) {
      // The nearest of the palette to this bin's middle.
      const R = ((k >> 10) << 3) | 4,
        G = (((k >> 5) & 31) << 3) | 4,
        B = ((k & 31) << 3) | 4;
      let bd = Infinity;
      for (let j = 0; j < n; j++) {
        const dr = rgb[j * 3] - R,
          dg = rgb[j * 3 + 1] - G,
          db = rgb[j * 3 + 2] - B;
        const dd = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dd < bd) ((bd = dd), (idx = j));
      }
      near[k] = idx;
    }
    out[i] = idx;
  }
  return out;
}

/** Indices `idx` LZW-packed as a GIF's image data, codes starting at
    `min` + 1 bits: the bytes, before they're cut into blocks. */
export function lzw(idx, min) {
  const out = [];
  let acc = 0,
    bits = 0;
  let size = min + 1;
  const clear = 1 << min,
    eoi = clear + 1;
  let next = eoi + 1;
  const put = (code) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(acc & 255);
      acc >>>= 8;
      bits -= 8;
    }
  };
  const dict = new Map();
  put(clear);
  if (!idx.length) {
    put(eoi);
    if (bits > 0) out.push(acc & 255);
    return Uint8Array.from(out);
  }
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i];
    const key = prefix * 256 + k;
    const got = dict.get(key);
    if (got !== undefined) {
      prefix = got;
      continue;
    }
    put(prefix);
    if (next === 4096) {
      put(clear);
      dict.clear();
      size = min + 1;
      next = eoi + 1;
    } else {
      // (As a decoder reading it widens its codes.)
      if (next >= 1 << size) size++;
      dict.set(key, next++);
    }
    prefix = k;
  }
  put(prefix);
  put(eoi);
  if (bits > 0) out.push(acc & 255);
  return Uint8Array.from(out);
}

/** A GIF being written, `w` × `h`, looping: `frame(px, ms)` adds RGBA
    pixels `px` shown `ms` milliseconds, `done()` gives the file (a Blob).
    `clear`: see-through. `dither`: 0–1. */
export function gifWriter(w, h, { clear = false, dither = 0.6 } = {}) {
  const parts = [];
  const u16 = (v) => [v & 255, (v >> 8) & 255];
  const head = [...'GIF89a'].map((c) => c.charCodeAt(0));
  // The screen: no colours of its own (each frame has its own).
  parts.push(Uint8Array.from([...head, ...u16(w), ...u16(h), 0x00, 0, 0]));
  // Loops for good.
  parts.push(
    Uint8Array.from([
      0x21,
      0xff,
      0x0b,
      ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)),
      0x03,
      0x01,
      0,
      0,
      0x00,
    ]),
  );
  let prev = null,
    pending = null; // the last frame, written once its length is known
  let shown = 0,
    written = 0; // milliseconds shown, and in centiseconds written
  const write = (f, ms) => {
    // Its length in hundredths, kept in step with the time (15 fps is
    // 7, 7, 6, …).
    shown += ms;
    const cs = Math.max(2, Math.round(shown / 10) - written);
    written += cs;
    const { x, y, fw, fh, px } = f;
    const pal = paletteOf(px, clear ? 255 : 256, { clear });
    const idx = indicesOf(px, fw, pal, { dither, clear: clear ? pal.n : -1 });
    const colours = clear ? pal.n + 1 : pal.n;
    let bitsN = 1;
    while (1 << bitsN < Math.max(2, colours)) bitsN++;
    const table = new Uint8Array(3 << bitsN);
    table.set(pal.rgb);
    // Cleared before the next (see-through), else kept under it.
    const gce = [
      0x21,
      0xf9,
      0x04,
      ((clear ? 2 : 1) << 2) | (clear ? 1 : 0),
      ...u16(cs),
      clear ? pal.n : 0,
      0x00,
    ];
    const desc = [
      0x2c,
      ...u16(x),
      ...u16(y),
      ...u16(fw),
      ...u16(fh),
      0x80 | (bitsN - 1),
    ];
    const min = Math.max(2, bitsN);
    const data = lzw(idx, min);
    const blocks = [];
    for (let i = 0; i < data.length; i += 255) {
      const n = Math.min(255, data.length - i);
      blocks.push(n, ...data.subarray(i, i + n));
    }
    parts.push(
      Uint8Array.from(gce),
      Uint8Array.from(desc),
      table,
      Uint8Array.from([min, ...blocks, 0]),
    );
  };
  return {
    frame(px, ms) {
      // The same as the one before: that one just shows longer.
      if (prev && same(prev, px)) {
        if (pending) pending.ms += ms;
        return;
      }
      // Only what changed (a GIF that's kept under the next one).
      const box =
        !clear && prev ? changed(prev, px, w, h) : { x: 0, y: 0, fw: w, fh: h };
      const f = {
        ...box,
        px: box.fw === w && box.fh === h ? px : crop(px, w, box),
      };
      if (pending) write(pending.f, pending.ms);
      pending = { f, ms };
      prev = Uint8Array.from(px);
    },
    done() {
      if (pending) write(pending.f, pending.ms);
      pending = null;
      parts.push(Uint8Array.from([0x3b]));
      return new Blob(parts, { type: 'image/gif' });
    },
  };
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
// The box round the pixels of `b` that differ from `a` (`w` × `h`).
function changed(a, b, w, h) {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (x1 < 0) return { x: 0, y: 0, fw: 1, fh: 1 };
  return { x: x0, y: y0, fw: x1 - x0 + 1, fh: y1 - y0 + 1 };
}
function crop(px, w, { x, y, fw, fh }) {
  const out = new Uint8ClampedArray(fw * fh * 4);
  for (let r = 0; r < fh; r++)
    out.set(
      px.subarray(((y + r) * w + x) * 4, ((y + r) * w + x + fw) * 4),
      r * fw * 4,
    );
  return out;
}
