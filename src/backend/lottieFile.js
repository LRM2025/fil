/* Lottie animations on the canvas. A Lottie JSON (Bodymovin's export,
   LottieFiles' "Lottie JSON") or a dotLottie (.lottie: a zip of one or more
   animations and their pictures) dropped, pasted, picked or linked comes in
   as a library file of kind 'file' told apart by its row's type, as a 3D
   scene's own sky is (server/models.js SKY_MIME), and plays on its node
   (LottieView.jsx). Its bytes are kept as they came, so it downloads as the
   same file.

   Played in the studio itself, a file is made safe first (safeLottie): the
   player used has no expressions (lottie-web's light build never runs a
   file's code), fonts never load from elsewhere (lottie-web would add a
   file's font links and @font-face rules to the page), and pictures come
   only from inside the file. Pure apart from DecompressionStream. */

// Lottie's own type (IANA, the Lottie Animation Community), and dotLottie's.
export const LOTTIE_MIME = 'video/lottie+json';
export const DOTLOTTIE_MIME = 'application/zip+dotlottie';
// The most read to tell whether a JSON file is a Lottie, and the most of a
// dotLottie's unzipped files (animations and pictures) read to play it.
export const LOTTIE_JSON_MAX = 30 * 1024 * 1024;
export const DOTLOTTIE_MAX = 60 * 1024 * 1024;
const ZIP_MAX_ENTRIES = 600;

/** Whether library file `a` is a Lottie animation. */
export const isLottieAsset = (a) =>
  a?.kind === 'file' &&
  (a.mime_type === LOTTIE_MIME || a.mime_type === DOTLOTTIE_MIME);

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** Whether parsed JSON `j` is a Lottie animation: its size, frame rate,
    frames and layers. */
export function isLottieJson(j) {
  return (
    !!j &&
    typeof j === 'object' &&
    !Array.isArray(j) &&
    Array.isArray(j.layers) &&
    num(j.w) &&
    num(j.h) &&
    j.w > 0 &&
    j.h > 0 &&
    num(j.fr) &&
    j.fr > 0 &&
    num(j.ip) &&
    num(j.op) &&
    j.op > j.ip
  );
}

// A cheap look before parsing: a Lottie names these at its top level.
const looksLottie = (t) =>
  /"layers"\s*:/.test(t) &&
  /"fr"\s*:/.test(t) &&
  /"op"\s*:/.test(t) &&
  /"w"\s*:/.test(t);

/** Text `t` as a Lottie animation (parsed), or null. */
export function lottieText(t) {
  const s = String(t || '').trim();
  if (s[0] !== '{' || s.length > LOTTIE_JSON_MAX || !looksLottie(s))
    return null;
  try {
    const j = JSON.parse(s);
    return isLottieJson(j) ? j : null;
  } catch {
    return null;
  }
}

/** A Lottie's facts: its size, frame rate, frames and length. */
export function lottieFacts(j) {
  const frames = Math.max(0, j.op - j.ip);
  return {
    w: j.w,
    h: j.h,
    fr: j.fr,
    ip: j.ip,
    op: j.op,
    frames,
    seconds: frames / j.fr,
    ratio: j.w / j.h,
    name: typeof j.nm === 'string' ? j.nm.trim() : '',
  };
}

/** A file name for an animation named `nm` (its own name, or a fallback),
    ending in `ext`. */
export function lottieName(nm, ext = '.json') {
  const base = String(nm || '')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return (base || 'Lottie animation') + ext;
}

/** Pasted text that's a Lottie animation, as its file (typed LOTTIE_MIME,
    named by the animation), or null. */
export function lottiePaste(text) {
  const j = lottieText(text);
  if (!j) return null;
  return {
    file: new File([String(text).trim()], lottieName(j.nm), {
      type: LOTTIE_MIME,
    }),
    parsed: { animations: [{ id: 'main', json: safeLottie(j) }] },
  };
}

const isZip = (b) =>
  b.length > 4 &&
  b[0] === 0x50 &&
  b[1] === 0x4b &&
  b[2] === 0x03 &&
  b[3] === 0x04;

/** File `f` (dropped, pasted, picked or linked) as a Lottie animation: its
    file typed as one ({ file, parsed }), null when it isn't one. A .lottie
    that can't be read throws, saying why. */
export async function lottieFileOf(f) {
  const name = f.name || '';
  const dot = /\.lottie$/i.test(name) || f.type === DOTLOTTIE_MIME;
  if (dot) {
    if (f.size > DOTLOTTIE_MAX)
      throw new Error(
        `${name} is too large to play: a dotLottie can be up to ${DOTLOTTIE_MAX / 1048576} MB.`,
      );
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!isZip(bytes)) throw new Error(`${name} isn’t a dotLottie file.`);
    const parsed = await readDotLottie(bytes);
    return { file: new File([bytes], name, { type: DOTLOTTIE_MIME }), parsed };
  }
  const json =
    /\.json$/i.test(name) || /^application\/json\b|\+json$/.test(f.type || '');
  if (!json || f.size > LOTTIE_JSON_MAX) return null;
  const text = await f.text();
  const j = lottieText(text);
  if (!j) return null;
  return {
    file: new File(
      [text],
      /\.json$/i.test(name) ? name : lottieName(j.nm || name),
      { type: LOTTIE_MIME },
    ),
    parsed: { animations: [{ id: 'main', json: safeLottie(j) }] },
  };
}

/** A Lottie file's bytes (`type`: LOTTIE_MIME or DOTLOTTIE_MIME) read to
    play: { animations: [{ id, json }], active }, each made safe. */
export async function readLottie(bytes, type) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (type === DOTLOTTIE_MIME || isZip(b)) return readDotLottie(b);
  const j = lottieText(new TextDecoder().decode(b));
  if (!j) throw new Error('That file isn’t a Lottie animation.');
  return { animations: [{ id: 'main', json: safeLottie(j) }], active: 'main' };
}

const PICTURE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};
// A picture a file names but doesn't hold: nothing, so it never loads one
// from elsewhere (or from this site).
export const NO_PICTURE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A dotLottie's bytes as its animations ({ animations: [{ id, json }],
    active }), their pictures inside them, each made safe. v1 keeps
    animations/ and images/, v2 a/ and i/. */
export async function readDotLottie(bytes) {
  const files = await unzipBytes(bytes, { maxBytes: DOTLOTTIE_MAX });
  const text = (p) => new TextDecoder().decode(files.get(p));
  let manifest = null;
  if (files.has('manifest.json'))
    try {
      manifest = JSON.parse(text('manifest.json'));
    } catch {
      manifest = null;
    }
  const found = [...files.keys()].filter((p) =>
    /^(animations|a)\/[^/]+\.json$/i.test(p),
  );
  const idOf = (p) =>
    p.replace(/^(animations|a)\//i, '').replace(/\.json$/i, '');
  // In the manifest's order, then any it doesn't list.
  const listed = Array.isArray(manifest?.animations)
    ? manifest.animations.map((a) => String(a?.id || ''))
    : [];
  found.sort((x, y) => {
    const i = listed.indexOf(idOf(x)),
      j = listed.indexOf(idOf(y));
    return (i < 0 ? 1e9 : i) - (j < 0 ? 1e9 : j) || x.localeCompare(y);
  });
  const pictures = new Map();
  for (const [p, data] of files) {
    const m = /^(images|i)\/(.+)$/i.exec(p);
    if (!m) continue;
    const ext = /\.([a-z0-9]+)$/i.exec(m[2])?.[1]?.toLowerCase();
    if (PICTURE_TYPES[ext])
      pictures.set(m[2], `data:${PICTURE_TYPES[ext]};base64,${base64(data)}`);
  }
  const animations = [];
  for (const p of found) {
    let j = null;
    try {
      j = JSON.parse(text(p));
    } catch {
      j = null;
    }
    if (!isLottieJson(j)) continue;
    for (const a of j.assets || []) {
      if (!a || typeof a.p !== 'string' || a.layers) continue;
      if (/^data:/i.test(a.p)) continue;
      const key = a.p.replace(/^.*\//, '');
      const got = pictures.get(a.p) || pictures.get(key);
      if (got) {
        a.u = '';
        a.p = got;
        a.e = 1;
      }
    }
    animations.push({ id: idOf(p), json: safeLottie(j) });
  }
  if (!animations.length)
    throw new Error('That dotLottie has no animation in it.');
  const first = String(manifest?.activeAnimationId || '');
  return {
    animations,
    active: animations.some((a) => a.id === first) ? first : animations[0].id,
  };
}

// Picture `a` as one held in the file, whatever it said: its own when it's
// one, else none. (The player puts `u` before `p` unless `e` is set, and
// makes text of whatever `p` is, a list too.)
function ownPicture(a) {
  if (
    typeof a.p !== 'string' ||
    !/^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml);/i.test(a.p)
  )
    a.p = NO_PICTURE;
  a.u = '';
  a.e = 1;
}

/** Lottie `j` made safe to play in the studio (in place, and returned):
    fonts only by name, never loaded from a link, and pictures only from
    inside the file: its assets, and its slots (a theme's values, which the
    player writes over the asset that asks for one). Data it would fetch for
    its expressions is left out: none are run. */
export function safeLottie(j) {
  for (const f of j.fonts?.list || []) {
    if (!f || typeof f !== 'object') continue;
    f.fPath = '';
    delete f.origin;
    delete f.fOrigin;
    if (typeof f.fFamily !== 'string') f.fFamily = 'sans-serif';
    // A name, only: never anything a style rule could be made of.
    f.fFamily = f.fFamily.replace(/[^\w \-]/g, '').slice(0, 80) || 'sans-serif';
  }
  const thing = (v) => !!v && typeof v === 'object';
  if (j.assets) j.assets = j.assets.filter((a) => !(thing(a) && a.t === 3));
  for (const a of j.assets || []) {
    if (!thing(a)) continue;
    // An animation inside this one has layers and no address; a layer can
    // still ask for it as a picture.
    if (a.layers) for (const k of ['p', 'u', 'e']) delete a[k];
    else ownPicture(a);
  }
  for (const s of Object.values(thing(j.slots) ? j.slots : {})) {
    const v = thing(s) && s.p;
    if (!thing(v)) continue;
    // (Written over an asset, this one would change what it inherits.)
    if (Object.hasOwn(v, '__proto__')) delete v['__proto__'];
    // A colour, a number or words have none of these; a gradient's `p` is
    // how many colours it has.
    if ('u' in v || 'e' in v || ('p' in v && !num(v.p))) ownPicture(v);
  }
  return j;
}

/* ---------- zip (stored and deflated entries, as bytes) ---------- */

async function inflate(raw, size) {
  const reader = new Blob([raw])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const out = new Uint8Array(size);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return n === size ? out : null;
    if (n + value.length > size) {
      reader.cancel().catch(() => {});
      return null;
    }
    out.set(value, n);
    n += value.length;
  }
}

/** A zip's files as bytes by path (folders and __MACOSX/ skipped), at most
    `maxBytes` unzipped in all. */
export async function unzipBytes(bytes, { maxBytes = DOTLOTTIE_MAX } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const broken = () => new Error('That dotLottie file is damaged.');
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw broken();
  const count = view.getUint16(end + 10, true);
  if (count > ZIP_MAX_ENTRIES)
    throw new Error('That dotLottie has too many files in it.');
  let at = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const files = new Map();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > b.length || view.getUint32(at, true) !== 0x02014b50)
      throw broken();
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const note = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = dec
      .decode(b.subarray(at + 46, at + 46 + nameLen))
      .replace(/^\.?\//, '');
    at += 46 + nameLen + extra + note;
    if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
    total += size;
    if (total > maxBytes)
      throw new Error(
        `That dotLottie is too large to play: ${maxBytes / 1048576} MB unzipped at most.`,
      );
    if (local + 30 > b.length) throw broken();
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    if (start + packed > b.length) throw broken();
    const raw = b.subarray(start, start + packed);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      if (typeof DecompressionStream === 'undefined')
        throw new Error('This browser can’t open dotLottie files.');
      data = await inflate(raw, size).catch(() => null);
    } else continue;
    if (!data || data.length !== size) throw broken();
    files.set(name, data);
  }
  return files;
}
