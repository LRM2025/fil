import { FloatType, HalfFloatType, DataUtils, RGBAFormat } from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

/* A photographed sky of one's own (Scene › Lighting › Sky › Your own):
   an HDR (Radiance .hdr) or OpenEXR (.exr) panorama read here, in the
   browser, and kept as two Radiance files, 2048 and 1024 wide at most (a
   phone draws the smaller), so wherever the scene goes (its page, its
   code) one small reader (three's RGBELoader) draws it. */

// The widths a sky is kept at.
export const SKY_BIG = 2048;
export const SKY_SMALL = 1024;

/** Panorama `bytes` (an ArrayBuffer) read: { width, height, rgb } (a
    Float32Array of red, green, blue, its top row first); `exr` an EXR,
    else a Radiance HDR. Throws when it isn't one. */
export function readSky(bytes, exr = false) {
  const loader = exr ? new EXRLoader() : new RGBELoader();
  loader.setDataType(FloatType);
  let got;
  try {
    got = loader.parse(bytes);
  } catch {
    got = null;
  }
  if (!got?.data || !got.width || !got.height)
    throw new Error(
      `That isn’t an ${exr ? 'EXR' : 'HDR'} panorama Fil can read.`,
    );
  const { width: w, height: h, data } = got;
  const per =
    got.format === RGBAFormat || data.length >= w * h * 4
      ? 4
      : data.length >= w * h * 3
        ? 3
        : 1;
  const at =
    got.type === HalfFloatType
      ? (i) => DataUtils.fromHalfFloat(data[i])
      : (i) => data[i];
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    // An EXR is read bottom row first; a Radiance file top row first.
    const from = exr ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const i = (from * w + x) * per;
      const o = (y * w + x) * 3;
      const r = at(i);
      rgb[o] = r;
      rgb[o + 1] = per === 1 ? r : at(i + 1);
      rgb[o + 2] = per === 1 ? r : at(i + 2);
    }
  }
  return { width: w, height: h, rgb };
}

/** Sky `img` (readSky's) `width` wide at most, each pixel the mean of
    those it covers. */
export function shrinkSky(img, width) {
  if (img.width <= width) return img;
  const W = width;
  const H = Math.max(1, Math.round((img.height * W) / img.width));
  const out = new Float32Array(W * H * 3);
  const sx = img.width / W;
  const sy = img.height / H;
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor(Y * sy);
    const y1 = Math.max(y0 + 1, Math.floor((Y + 1) * sy));
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor(X * sx);
      const x1 = Math.max(x0 + 1, Math.floor((X + 1) * sx));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * img.width + x) * 3;
          r += img.rgb[i];
          g += img.rgb[i + 1];
          b += img.rgb[i + 2];
        }
      const n = (y1 - y0) * (x1 - x0);
      const o = (Y * W + X) * 3;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  return { width: W, height: H, rgb: out };
}

/** Sky `img` (readSky's) as a Radiance .hdr file's bytes: RGBE, each
    line run-length encoded. */
export function writeHdr(img) {
  const { width: w, height: h, rgb } = img;
  const head = new TextEncoder().encode(
    `#?RADIANCE\n# Made in Fil\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`,
  );
  // RGBE: a shared exponent, each colour a byte of what's left.
  const line = new Uint8Array(w * 4);
  const chunks = [head];
  const rle = w >= 8 && w < 32768;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const r = Math.max(0, rgb[i]);
      const g = Math.max(0, rgb[i + 1]);
      const b = Math.max(0, rgb[i + 2]);
      const v = Math.max(r, g, b);
      if (!(v >= 1e-32) || !Number.isFinite(v)) {
        line[x * 4] = line[x * 4 + 1] = line[x * 4 + 2] = line[x * 4 + 3] = 0;
        continue;
      }
      const e = Math.floor(Math.log2(v)) + 1;
      const k = 256 / 2 ** e;
      line[x * 4] = Math.min(255, Math.floor(r * k));
      line[x * 4 + 1] = Math.min(255, Math.floor(g * k));
      line[x * 4 + 2] = Math.min(255, Math.floor(b * k));
      line[x * 4 + 3] = Math.min(255, Math.max(0, e + 128));
    }
    chunks.push(rle ? encodeLine(line, w) : line.slice());
  }
  let n = 0;
  for (const c of chunks) n += c.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/* One line in Radiance's run-length encoding: its marker and width, then
   each channel apart, as runs (128 + count, the byte) of three or more of
   the same byte and plain stretches (count, the bytes) between them. */
function encodeLine(line, w) {
  const out = [2, 2, w >> 8, w & 255];
  const ch = new Uint8Array(w);
  for (let c = 0; c < 4; c++) {
    for (let x = 0; x < w; x++) ch[x] = line[x * 4 + c];
    let x = 0;
    while (x < w) {
      // A run here?
      let run = 1;
      while (x + run < w && run < 127 && ch[x + run] === ch[x]) run++;
      if (run >= 3) {
        out.push(128 + run, ch[x]);
        x += run;
        continue;
      }
      // Plain bytes until the next run of three, up to 128.
      const from = x;
      while (
        x < w &&
        x - from < 128 &&
        !(x + 2 < w && ch[x] === ch[x + 1] && ch[x] === ch[x + 2])
      )
        x++;
      out.push(x - from);
      for (let i = from; i < x; i++) out.push(ch[i]);
    }
  }
  return Uint8Array.from(out);
}

/** File `file` (.hdr or .exr) as the Radiance files a sky keeps: { big,
    small } (Uint8Arrays; small null when big is a phone's size already),
    and its size as read. Throws when it isn't a panorama twice as wide as
    tall (give or take). */
export async function skyFiles(file) {
  const exr = /\.exr$/i.test(file.name || '');
  const img = readSky(await file.arrayBuffer(), exr);
  const ratio = img.width / img.height;
  if (ratio < 1.8 || ratio > 2.2)
    throw new Error(
      `${file.name} is ${img.width} × ${img.height}: a sky is a panorama twice as wide as it’s tall (an equirectangular HDRI).`,
    );
  const big = shrinkSky(img, SKY_BIG);
  return {
    big: writeHdr(big),
    small: big.width > SKY_SMALL ? writeHdr(shrinkSky(big, SKY_SMALL)) : null,
    width: img.width,
    height: img.height,
  };
}
