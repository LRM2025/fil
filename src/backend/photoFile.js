/* Photos the library can't keep as they come, made into ones it can before
   they upload. Storage keeps pictures as JPEG, PNG, WebP or GIF (the library
   bucket) and refuses the rest by their type: an iPhone's Apple ProRAW photo
   ("mime type image/x-adobe-dng is not supported"), and a HEIC that reaches the
   browser as it is (iOS turns most into JPEGs when a page asks for JPEGs, not
   all).

   Each is drawn again, upright and within what a phone's canvas holds: a
   camera's photo (HEIC, a RAW, JPEG XL) as a JPEG, anything that may be
   see-through (TIFF, BMP, AVIF, an icon) as a PNG. A RAW gives the largest
   JPEG it carries inside (a DNG is a TIFF, and keeps a preview of the photo
   beside its sensor data), or the browser's own drawing of it where that's
   larger: Safari draws a DNG, but may draw only its small thumbnail.
   What this browser can't draw at all (a HEIC in Chrome) is drawn on the
   server instead (photoOnServer, server/photoKeep.js). readTiff and jpegInfo
   are pure. */

// Kept as they are.
const KEPT = /^image\/(png|jpeg|webp|gif|svg\+xml)$/i;
// A JPEG by another name: kept, relabelled.
const JPEG_ALIAS = /^image\/(jpg|pjpeg)$/i;
// Pictures by their names, when the browser gives no type (Chrome gives a
// DNG none).
const BY_NAME =
  /\.(heic|heif|hif|dng|cr2|cr3|nef|nrw|arw|srf|sr2|pef|srw|orf|rw2|raf|tiff?|bmp|avif|jxl|ico)$/i;
const RAW_NAME = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|pef|srw|orf|rw2|raf)$/i;
const RAW_TYPE =
  /^image\/(x-adobe-dng|x-dcraw|x-canon-|x-nikon-|x-sony-|x-pentax-|x-samsung-|x-olympus-|x-panasonic-|x-fuji|x-raw)/i;
const HEIC = (f) =>
  /^image\/hei[cf]/i.test(f.type || '') ||
  /\.(heic|heif|hif)$/i.test(f.name || '');
// Drawn as a JPEG: a camera's photo, never see-through.
const PHOTO = (f) =>
  HEIC(f) ||
  isRaw(f) ||
  /^image\/jxl$/i.test(f.type || '') ||
  /\.jxl$/i.test(f.name || '');

// A phone's canvas holds 16,777,216 pixels at most (iOS Safari); a larger
// photo (a 48 MP ProRAW) is drawn within this many, in proportion.
export const MOST_PIXELS = 16_000_000;

/** Whether `f` ({ name, type }) is a RAW camera file. */
export const isRaw = (f) =>
  RAW_TYPE.test(f?.type || '') || RAW_NAME.test(f?.name || '');

/** Whether picture `f` ({ name, type }) has to be drawn again before it's
    kept. */
export function needsRedraw(f) {
  const type = String(f?.type || '');
  if (!type) return BY_NAME.test(f?.name || '');
  return /^image\//i.test(type) && !KEPT.test(type) && !JPEG_ALIAS.test(type);
}

/** `name` with extension `ext` in place of its own. */
export const renamed = (name, ext) =>
  `${String(name || 'Photo').replace(/\.[a-z0-9]{1,5}$/i, '') || 'Photo'}.${ext}`;

/** `w` by `h` within `most` pixels, in proportion, in whole pixels. */
export function fitPixels(w, h, most = MOST_PIXELS) {
  const k = Math.min(1, Math.sqrt(most / Math.max(1, w * h)));
  return {
    w: Math.max(1, Math.floor(w * k)),
    h: Math.max(1, Math.floor(h * k)),
  };
}

/* ---------- reading a TIFF (a DNG, most RAWs) ---------- */

const SIZES = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
  13: 4,
  16: 8,
};
// JPEG compression, old and new; JPEG XL's (DNG 1.7).
const JPEG_CODES = new Set([6, 7]);
const JXL_CODE = 52546;

/** A JPEG's size and whether a browser draws it: { w, h, drawn,
    orientation } from its frame header (baseline or progressive is drawn;
    lossless, the kind a RAW's sensor data is kept in, isn't) and its own
    Exif, or null when `bytes` from `at` (to `end`) isn't a JPEG. */
export function jpegInfo(bytes, at = 0, end = bytes.length) {
  if (bytes[at] !== 0xff || bytes[at + 1] !== 0xd8) return null;
  let p = at + 2,
    orientation = 1;
  while (p + 4 <= end) {
    if (bytes[p] !== 0xff) return null;
    let m = bytes[p + 1];
    // Fill bytes before a marker.
    while (m === 0xff && p + 2 < end) m = bytes[++p + 1];
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) {
      p += 2;
      continue;
    }
    if (m === 0xd9 || m === 0xda) return null; // No frame header before its data.
    const len = (bytes[p + 2] << 8) | bytes[p + 3];
    if (len < 2 || p + 2 + len > end) return null;
    // Its own Exif's turn.
    if (
      m === 0xe1 &&
      String.fromCharCode(...bytes.subarray(p + 4, p + 8)) === 'Exif'
    ) {
      const exif = readTiff(bytes, p + 10, p + 2 + len);
      if (exif) orientation = exif.orientation;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (p + 9 > end) return null;
      const h = (bytes[p + 5] << 8) | bytes[p + 6],
        w = (bytes[p + 7] << 8) | bytes[p + 8];
      return { w, h, drawn: m <= 0xc2, orientation };
    }
    p += 2 + len;
  }
  return null;
}

/** A TIFF's turn (its first picture's Orientation, 1 to 8) and the
    pictures inside it a browser can draw: [{ at, length, w, h, type }],
    largest first, `at` counted from the start of `bytes`. A DNG's are its
    previews (JPEG, or JPEG XL in DNG 1.7); its sensor data is left out
    (tiled, or lossless JPEG). Null when it isn't a TIFF. The TIFF starts at
    `base` (an Exif block's inside a JPEG) and ends by `end`. */
export function readTiff(bytes, base = 0, end = bytes.length) {
  if (end - base < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = view.getUint16(base);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  const u16 = (p) => view.getUint16(p, le),
    u32 = (p) => view.getUint32(p, le);
  // 42, or Olympus's and Panasonic's own marks on the same layout.
  if (![42, 0x4f52, 0x5352, 0x55].includes(u16(base + 2))) return null;
  const inside = (p, n = 1) => p >= base && p + n <= end;
  // An entry's values, as numbers (SHORT, LONG, IFD; the first of each).
  const values = (entry) => {
    const type = u16(entry + 2),
      count = u32(entry + 4),
      size = SIZES[type] || 0;
    if (!size || !count || count > 1 << 16) return [];
    const at = size * count <= 4 ? entry + 8 : base + u32(entry + 8);
    if (!inside(at, size * count)) return [];
    const out = [];
    for (let i = 0; i < count; i++) {
      const p = at + i * size;
      out.push(
        size === 2 ? u16(p) : size === 4 ? u32(p) : size === 1 ? bytes[p] : 0,
      );
    }
    return out;
  };
  let orientation = 1;
  const found = [];
  const seen = new Set();
  const queue = [{ at: base + u32(base + 4), first: true }];
  while (queue.length && seen.size < 64) {
    const { at, first } = queue.shift();
    if (seen.has(at) || !inside(at, 2)) continue;
    seen.add(at);
    const n = u16(at);
    if (!inside(at + 2, n * 12 + 4)) continue;
    const tags = new Map();
    for (let i = 0; i < n; i++) {
      const entry = at + 2 + i * 12;
      tags.set(u16(entry), entry);
    }
    const tag = (t) => (tags.has(t) ? values(tags.get(t)) : []);
    if (first && tags.has(0x0112)) {
      const o = tag(0x0112)[0];
      if (o >= 1 && o <= 8) orientation = o;
    }
    const keep = (from, length, type, w, h) => {
      const start = base + from;
      if (!(length > 0) || !inside(start, length)) return;
      if (type === 'image/jpeg') {
        const info = jpegInfo(bytes, start, start + length);
        if (!info?.drawn) return;
        w = info.w;
        h = info.h;
      }
      if (w > 0 && h > 0) found.push({ at: start, length, w, h, type });
    };
    // A JPEG kept the old way (a RAW's preview, a TIFF's thumbnail).
    const [jif] = tag(0x0201),
      [jifLength] = tag(0x0202);
    if (jif && jifLength) keep(jif, jifLength, 'image/jpeg');
    // A picture in one strip, compressed as a JPEG or a JPEG XL. Tiles are
    // a RAW's sensor data.
    const [code] = tag(0x0103),
      strips = tag(0x0111),
      counts = tag(0x0117);
    if (!tags.has(0x0144) && strips.length === 1 && counts.length === 1) {
      if (JPEG_CODES.has(code)) keep(strips[0], counts[0], 'image/jpeg');
      else if (code === JXL_CODE)
        keep(strips[0], counts[0], 'image/jxl', tag(0x0100)[0], tag(0x0101)[0]);
    }
    for (const sub of tag(0x014a)) queue.push({ at: base + sub });
    const next = u32(at + 2 + n * 12);
    if (next) queue.push({ at: base + next, first: false });
  }
  found.sort((a, b) => b.w * b.h - a.w * a.h);
  return { orientation, pictures: found };
}

/* ---------- in the browser ---------- */

const drawable = (blob) =>
  new Promise((done, fail) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () =>
      img.naturalWidth > 0
        ? done({ img, url })
        : (URL.revokeObjectURL(url), fail(new Error('Empty')));
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fail(new Error('Not drawn'));
    };
    img.src = url;
  });

// What a turn (1 to 8, as Exif and TIFF number them) does to a picture
// `w` by `h` drawn at the origin.
const TURNS = {
  2: (w) => [-1, 0, 0, 1, w, 0],
  3: (w, h) => [-1, 0, 0, -1, w, h],
  4: (w, h) => [1, 0, 0, -1, 0, h],
  5: () => [0, 1, 1, 0, 0, 0],
  6: (w, h) => [0, 1, -1, 0, h, 0],
  7: (w, h) => [0, -1, -1, 0, h, w],
  8: (w) => [0, -1, 1, 0, 0, w],
};

/** The largest picture inside TIFF `file` the browser draws, and the turn
    it's shown with: { got: { img, url } | null, turn }. */
async function pictureInside(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const tiff = readTiff(bytes);
  for (const p of tiff?.pictures || []) {
    const got = await drawable(
      new Blob([bytes.subarray(p.at, p.at + p.length)], { type: p.type }),
    ).catch(() => null);
    if (!got) continue;
    // Turned as the RAW says, unless the preview's own Exif already turns it.
    const own =
      p.type === 'image/jpeg'
        ? jpegInfo(bytes, p.at, p.at + p.length)?.orientation || 1
        : 1;
    return { got, turn: own > 1 ? 1 : tiff.orientation };
  }
  return { got: null, turn: 1 };
}

// The most sent to be drawn on the server (server/photoKeep.js
// PHOTO_SOURCE_MAX).
export const SERVER_MOST = 64 * 1024 * 1024;

/** Picture `file` drawn again on the server, for one this browser can't
    draw (a HEIC in Chrome, a TIFF with nothing inside it to show): put in
    workspace `workspaceId`'s library as bytes, in a folder of its own, made
    a JPEG or PNG there (server/photoKeep.js), taken back and removed.
    `store`: the library bucket (db.storage.from('library')); `ask`: the
    studio's server actions (supabase.js api). Throws, saying why. */
export async function photoOnServer(file, { store, ask, workspaceId }) {
  if (file.size > SERVER_MOST)
    throw new Error(
      `${file.name} is too large to open here. Save it as a JPEG and add that.`,
    );
  const path = `${workspaceId}/${crypto.randomUUID()}/source`;
  const put = await store.upload(
    path,
    new Blob([file], { type: 'application/octet-stream' }),
    { contentType: 'application/octet-stream' },
  );
  // Refused as any upload is: storage full, or a canvas you can't add to.
  if (put.error)
    throw new Error(
      `${file.name} couldn’t be opened here. Free up some space or try again.`,
    );
  let made;
  try {
    made = await ask('photo', { path });
  } catch (e) {
    // The server takes its source away; this is for one it never saw.
    Promise.resolve(store.remove([path])).catch(() => {});
    throw new Error(`${file.name}: ${e.message || 'it couldn’t be opened.'}`);
  }
  try {
    const got = await store.download(made.path);
    if (got.error || !got.data)
      throw new Error(`${file.name} couldn’t be opened. Try again.`);
    const png = made.type === 'image/png';
    return new File([got.data], renamed(file.name, png ? 'png' : 'jpg'), {
      type: png ? 'image/png' : 'image/jpeg',
      lastModified: file.lastModified,
    });
  } finally {
    Promise.resolve(store.remove([made.path])).catch(() => {});
  }
}

/** File `file` as a picture storage keeps: itself when it already is one
    (or isn't a picture), else drawn again as a JPEG or a PNG with its name
    to match. One this browser can't draw (a HEIC in Chrome) is drawn on the
    server with `onServer(file)` (photoOnServer) when it's given; a RAW
    never is (the server reads none). Throws, saying why, when it can't be
    read. */
export async function keepablePhoto(file, { onServer } = {}) {
  if (!file || !needsRedraw(file)) {
    if (file && JPEG_ALIAS.test(file.type || ''))
      return new File([file], file.name, {
        type: 'image/jpeg',
        lastModified: file.lastModified,
      });
    return file;
  }
  // A RAW's own preview first: Safari draws a DNG, but may draw only the
  // small thumbnail it carries (256 px). The browser's drawing is the other
  // way, kept when it's larger than the preview, and the only way for a
  // picture that isn't a TIFF.
  const raw = isRaw(file);
  let got = null,
    turn = 1;
  if (raw) ({ got, turn } = await pictureInside(file));
  if (
    !raw ||
    !got ||
    got.img.naturalWidth * got.img.naturalHeight < MOST_PIXELS / 2
  ) {
    const drawn = await drawable(file).catch(() => null);
    const area = (g) => (g ? g.img.naturalWidth * g.img.naturalHeight : 0);
    if (area(drawn) > area(got)) {
      if (got) URL.revokeObjectURL(got.url);
      got = drawn;
      turn = 1;
    } else if (drawn) URL.revokeObjectURL(drawn.url);
  }
  // A TIFF the browser can't draw: the largest picture inside it.
  if (!got && !raw) ({ got, turn } = await pictureInside(file));
  if (!got && !raw && onServer) return onServer(file);
  if (!got)
    throw new Error(
      HEIC(file)
        ? `${file.name} is a HEIC photo, which this browser can’t open. Add it from Safari, or save it as a JPEG first.`
        : `${file.name} couldn’t be read as a picture here. Save it as a JPEG or PNG and add that.`,
    );
  const { img, url } = got;
  try {
    const { w, h } = fitPixels(img.naturalWidth, img.naturalHeight);
    const sideways = turn >= 5;
    const canvas = document.createElement('canvas');
    canvas.width = sideways ? h : w;
    canvas.height = sideways ? w : h;
    const ctx = canvas.getContext('2d');
    const jpeg = PHOTO(file);
    if (jpeg) {
      // A JPEG has no see-through: white where the picture has none.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (TURNS[turn]) ctx.transform(...TURNS[turn](w, h));
    ctx.drawImage(img, 0, 0, w, h);
    const type = jpeg ? 'image/jpeg' : 'image/png';
    const blob = await new Promise((done) => canvas.toBlob(done, type, 0.92));
    canvas.width = canvas.height = 0;
    if (!blob)
      throw new Error(
        `${file.name} is too large to draw here. Save it smaller, as a JPEG, and add that.`,
      );
    return new File([blob], renamed(file.name, jpeg ? 'jpg' : 'png'), {
      type,
      lastModified: file.lastModified,
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
