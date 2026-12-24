import sharp from 'sharp';

/* Pictures sharp's own build can't read, made into ones it can, for Claude
   to look at: HEIC, what an iPhone saves, whose codec
   sharp leaves out, and BMP, which it has no loader for. Done here and not
   in the browser because Chrome can't draw a HEIC either, and so pictures
   sent before this are read too. */

// The most pixels read of one picture: a phone's largest, 8160 × 6120. A
// 48 MP HEIC took 1.6 seconds and about 700 MB at its peak on two threads, as
// a function has, and a function has 1 GB. It also stops a small file that
// only says it's huge.
export const MOST_PIXELS = 50_000_000;

/** A HEIC's pixels, upright (libheif turns it as it says). heic-decode holds
    libheif as WebAssembly, 2 MB of it, so it's imported only when one comes:
    the functions' bundles keep packages beside them, not in them. */
async function heicPixels(buffer) {
  const { default: decode } = await import('heic-decode');
  const images = await decode.all({ buffer });
  try {
    const [first] = images;
    if (first.width * first.height > MOST_PIXELS)
      throw new Error('Too many pixels.');
    return await first.decode();
  } finally {
    images.dispose();
  }
}

// A channel of a packed pixel, from its mask: 0–255, `none` without one.
const channel = (mask, none = 0) => {
  if (!mask) return () => none;
  const shift = 31 - Math.clz32(mask & -mask);
  const most = mask >>> shift;
  return (pixel) => Math.round((((pixel & mask) >>> shift) * 255) / most);
};

/** A BMP's pixels: 1, 4 and 8 bits with a palette (RLE too), 16, 24 and 32
    bits, bottom-up or top-down, under any of its headers. Written here since
    bmp-js and bmp-ts each got some of what sips and ImageMagick write wrong
    (32-bit channels, palette colours). Throws when its pixels aren't all
    there. */
function bmpPixels(b) {
  const header = b.readUInt32LE(14);
  const core = header === 12; // OS/2's: 16-bit sizes, a 3-byte palette.
  const width = core ? b.readUInt16LE(18) : b.readInt32LE(18);
  const rows = core ? b.readUInt16LE(20) : b.readInt32LE(22);
  const height = Math.abs(rows);
  const depth = core ? b.readUInt16LE(24) : b.readUInt16LE(28);
  const packing = core ? 0 : b.readUInt32LE(30);
  const start = b.readUInt32LE(10);
  const rle = packing === 1 || packing === 2;
  if (!(width > 0 && height > 0) || width * height > MOST_PIXELS)
    throw new Error('Not a size to read.');
  if (
    ![1, 4, 8, 16, 24, 32].includes(depth) ||
    ![0, 1, 2, 3, 6].includes(packing)
  )
    throw new Error('Not a kind to read.');
  const stride = ((width * depth + 31) >>> 5) * 4;
  // The last row's padding may be left off.
  if (
    !rle &&
    start + stride * (height - 1) + Math.ceil((width * depth) / 8) > b.length
  )
    throw new Error('Cut short.');

  const palette = [];
  if (depth <= 8) {
    const size = core ? 3 : 4;
    const at = 14 + header;
    const count = (!core && b.readUInt32LE(46)) || 1 << depth;
    for (let i = 0; i < Math.min(count, 1 << depth); i++)
      palette.push([
        b[at + i * size + 2],
        b[at + i * size + 1],
        b[at + i * size],
        255,
      ]);
  }
  const data = new Uint8Array(width * height * 4);
  const rowAt = (row) => (rows > 0 ? height - 1 - row : row);
  const put = (x, row, color) => {
    if (color && x < width && row < height)
      data.set(color, (rowAt(row) * width + x) * 4);
  };

  if (rle) {
    // RLE leaves pixels it skips clear, as a browser draws them.
    const nibbles = packing === 2;
    const nibble = (byte, i) => (i & 1 ? byte & 15 : byte >> 4);
    let [x, row, p] = [0, 0, start];
    while (p + 1 < b.length) {
      const [n, code] = [b[p++], b[p++]];
      if (n) {
        for (let i = 0; i < n; i++)
          put(x++, row, palette[nibbles ? nibble(code, i) : code]);
      } else if (code === 0) {
        x = 0;
        row++;
      } else if (code === 1) break;
      else if (code === 2) {
        x += b[p++];
        row += b[p++];
      } else {
        for (let i = 0; i < code; i++)
          put(
            x++,
            row,
            palette[nibbles ? nibble(b[p + (i >> 1)], i) : b[p + i]],
          );
        const used = nibbles ? (code + 1) >> 1 : code;
        p += used + (used & 1);
      }
    }
    return { width, height, data };
  }

  // Where 16 and 32 bits keep each channel: after the header's first 40
  // bytes when they say so, else the usual places, a 32-bit's fourth byte
  // being unused.
  const fields = packing === 3 || packing === 6;
  const masks = fields
    ? [54, 58, 62].map((at) => b.readUInt32LE(at))
    : depth === 16
      ? [0x7c00, 0x3e0, 0x1f]
      : [0xff0000, 0xff00, 0xff];
  const alphaMask =
    fields && (header >= 56 || packing === 6) ? b.readUInt32LE(66) : 0;
  const [red, green, blue] = masks.map((m) => channel(m));
  const alpha = channel(alphaMask, 255);
  let shows = false;
  for (let row = 0; row < height; row++) {
    const from = start + row * stride;
    let o = rowAt(row) * width * 4;
    for (let x = 0; x < width; x++, o += 4) {
      if (depth <= 8) {
        const bit = x * depth;
        const color =
          palette[
            (b[from + (bit >> 3)] >> (8 - depth - (bit & 7))) &
              ((1 << depth) - 1)
          ];
        if (color) data.set(color, o);
      } else if (depth === 24) {
        const at = from + x * 3;
        data[o] = b[at + 2];
        data[o + 1] = b[at + 1];
        data[o + 2] = b[at];
        data[o + 3] = 255;
      } else {
        const pixel =
          depth === 16
            ? b.readUInt16LE(from + x * 2)
            : b.readUInt32LE(from + x * 4);
        data[o] = red(pixel);
        data[o + 1] = green(pixel);
        data[o + 2] = blue(pixel);
        data[o + 3] = alpha(pixel);
        shows ||= data[o + 3] > 0;
      }
    }
  }
  // Clear all over is an alpha nobody filled in, not an empty picture.
  if (depth >= 16 && !shows)
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

const opaque = (data) => {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  return true;
};

// One at a time, each one's pixels let go of as soon as they're read (a
// collection would come later): four can come with a message, and then cost
// about what one does.
let last = Promise.resolve();

// As many pixels as a photo drawn again in the browser keeps
// (src/backend/photoFile.js MOST_PIXELS): what a phone's canvas holds.
export const KEPT_PIXELS = 16_000_000;

// A picture's pixels as sharp reads it (a TIFF, an AVIF…), turned upright
// as its Exif says. Sharp's own build reads a HEIC's box but not its
// pictures, so this throws for one.
const sharpPixels = async (body) => {
  const { data, info } = await sharp(body, { limitInputPixels: MOST_PIXELS })
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
};

/** `body`, a picture a browser couldn't draw (a HEIC in Chrome, a TIFF
    with no picture inside it to show), as one the library keeps
    (server/photoKeep.js): upright, within KEPT_PIXELS in proportion, a
    JPEG, or a PNG when it's see-through anywhere. { body, type, width,
    height }. Throws for one that can't be read. */
export function keptPhoto(body) {
  const done = last.then(async () => {
    // A HEIC straight to libheif (sharp would read its box first, for
    // nothing); an AVIF, a HEIF's other kind, to sharp, which reads it.
    const heic =
      body.toString('latin1', 4, 8) === 'ftyp' &&
      !/^avi[fs]$/.test(body.toString('latin1', 8, 12));
    const bmp = body.toString('latin1', 0, 2) === 'BM';
    const { width, height, data } = await (heic
      ? heicPixels(body).catch(() => sharpPixels(body))
      : sharpPixels(body).catch((e) =>
          bmp ? bmpPixels(body) : Promise.reject(e),
        ));
    const k = Math.min(1, Math.sqrt(KEPT_PIXELS / (width * height)));
    const w = Math.max(1, Math.floor(width * k)),
      h = Math.max(1, Math.floor(height * k));
    const see = !opaque(data);
    let img = sharp(data, { raw: { width, height, channels: 4 } });
    if (w !== width || h !== height) img = img.resize(w, h, { fit: 'fill' });
    const out = await (
      see
        ? img.png({ compressionLevel: 6 })
        : img.removeAlpha().jpeg({ quality: 92 })
    ).toBuffer();
    return {
      body: out,
      type: see ? 'image/png' : 'image/jpeg',
      width: w,
      height: h,
    };
  });
  last = done.catch(() => {});
  return done;
}
