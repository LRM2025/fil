/* A workspace's own fonts (server/workspaceFonts.js, src/backend/
   workspaceFonts.js): what may go up, where it's kept, how a font file is
   read, and the @font-face rules that load them.

   A font is one file, a face of its family (Regular, Bold Italic…, or a
   variable font's whole range of weights): TrueType or OpenType (.ttf,
   .otf), or WOFF or WOFF2 (.woff, .woff2). It's kept in the site-files bucket
   at <workspace>/<id>/<name>.<ext>, so pages and exports load it as any site
   file. */

export const FONT_MAX_BYTES = 10 * 1024 * 1024;
export const FONT_MAX_COUNT = 300;
export const FONT_EXTS = ['ttf', 'otf', 'woff', 'woff2'];
export const FONT_TYPE = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** <workspace>/<id>/<name>.<ext>: the font's place in site-files. */
export const FONT_PATH = new RegExp(
  `^(${UUID})/(${UUID})/([\\w-]{1,60})\\.(ttf|otf|woff2?)$`,
);
/** Where font `id` of workspace `w`, from file `name`, is kept. */
export const fontPath = (w, id, name) => {
  const m = /^(.*?)(?:\.(ttf|otf|woff2?))?$/i.exec(String(name || 'font'));
  const base =
    m[1]
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'font';
  return `${w}/${id}/${base}.${(m[2] || 'ttf').toLowerCase()}`;
};
/** Why file `file` ({ name, size }) can't be a workspace font, or null. */
export function fontFileProblem(file) {
  const ext = /\.([a-z0-9]+)$/i.exec(file?.name || '')?.[1]?.toLowerCase();
  if (ext === 'ttc' || ext === 'otc' || ext === 'dfont')
    return `${file.name} is a font collection, which browsers can’t load: add its .otf or .ttf files instead.`;
  if (!FONT_EXTS.includes(ext))
    return `${file?.name || 'That file'} isn’t a font Fil takes: add a .ttf, .otf, .woff or .woff2 file.`;
  if (!(file.size > 0)) return `${file.name} is empty.`;
  if (file.size > FONT_MAX_BYTES)
    return `${file.name} is over ${FONT_MAX_BYTES / 1024 / 1024} MB.`;
  return null;
}

/* ---------- reading a font file ---------- */

const fail = (message) =>
  Object.assign(new Error(message), { plain: true, status: 400 });
const tag = (b, at) =>
  String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u16 = (b, at) => (b[at] << 8) | b[at + 1];
const i16 = (b, at) => (u16(b, at) << 16) >> 16;
const u32 = (b, at) =>
  ((b[at] << 24) >>> 0) + ((b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]);
const fixed = (b, at) => i16(b, at) + u16(b, at + 2) / 65536;
// WOFF2's known tables, by their index in its table directory.
const WOFF2_TAGS =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
    .match(/.{4}\s?/g)
    .map((t) => t.slice(0, 4));

/** The tables of font file `b` (a Uint8Array) that say what it is, by tag
    (name, OS/2, fvar, head), and its format. `inflate` and `unbrotli`
    unpack a WOFF's and a WOFF2's (Node's zlib, or the browser's). */
export function fontTables(b, { inflate, unbrotli } = {}) {
  if (!b || b.length < 12) throw fail('That file is too small to be a font.');
  const sig = tag(b, 0);
  const want = new Set(['name', 'OS/2', 'fvar', 'head']);
  const out = {};
  if (
    sig === 'ttcf' ||
    (sig === 'wOF2' && b.length >= 8 && tag(b, 4) === 'ttcf')
  )
    throw fail(
      'That’s a font collection (.ttc), which browsers can’t load: add its .otf or .ttf files instead.',
    );
  if (sig === '\0\x01\0\0' || sig === 'OTTO' || sig === 'true') {
    const n = u16(b, 4);
    for (let i = 0; i < n; i++) {
      const at = 12 + i * 16;
      if (at + 16 > b.length) break;
      const t = tag(b, at);
      const off = u32(b, at + 8),
        len = u32(b, at + 12);
      if (want.has(t) && off + len <= b.length)
        out[t] = b.subarray(off, off + len);
    }
    return { format: sig === 'OTTO' ? 'otf' : 'ttf', tables: out };
  }
  if (sig === 'wOFF') {
    if (!inflate) throw fail('WOFF fonts can’t be read here.');
    const n = u16(b, 12);
    for (let i = 0; i < n; i++) {
      const at = 44 + i * 20;
      if (at + 20 > b.length) break;
      const t = tag(b, at);
      const off = u32(b, at + 4),
        comp = u32(b, at + 8),
        orig = u32(b, at + 12);
      if (!want.has(t) || off + comp > b.length) continue;
      const data = b.subarray(off, off + comp);
      out[t] = comp < orig ? new Uint8Array(inflate(data)) : data;
    }
    return { format: 'woff', tables: out };
  }
  if (sig === 'wOF2') {
    if (!unbrotli) throw fail('WOFF2 fonts can’t be read here.');
    const n = u16(b, 12);
    const packed = u32(b, 20);
    let at = 48;
    const base128 = () => {
      let v = 0;
      for (let i = 0; i < 5; i++) {
        const c = b[at++];
        v = v * 128 + (c & 0x7f);
        if (!(c & 0x80)) return v;
      }
      throw fail('That WOFF2 file is broken.');
    };
    const dir = [];
    for (let i = 0; i < n; i++) {
      const flags = b[at++];
      const t =
        (flags & 0x3f) === 63
          ? tag(b, (at += 4) - 4)
          : WOFF2_TAGS[flags & 0x3f];
      const version = flags >> 6;
      const orig = base128();
      // glyf and loca are transformed unless their version is 3; any other
      // table only when its version isn't 0.
      const transformed =
        t === 'glyf' || t === 'loca' ? version !== 3 : version !== 0;
      const len = transformed ? base128() : orig;
      dir.push({ t, len });
    }
    const data = new Uint8Array(unbrotli(b.subarray(at, at + packed)));
    let off = 0;
    for (const d of dir) {
      if (want.has(d.t)) out[d.t] = data.subarray(off, off + d.len);
      off += d.len;
    }
    return { format: 'woff2', tables: out };
  }
  throw fail('That file isn’t a font: add a .ttf, .otf, .woff or .woff2 file.');
}

/** Name `id` from a font's name table: Windows' English one first, then
    any Windows one, then the Mac's. */
function nameOf(t, id) {
  if (!t || t.length < 6) return '';
  const count = u16(t, 2),
    strings = u16(t, 4);
  let best = null;
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    if (at + 12 > t.length) break;
    if (u16(t, at + 6) !== id) continue;
    const platform = u16(t, at),
      lang = u16(t, at + 4),
      len = u16(t, at + 8),
      off = strings + u16(t, at + 10);
    const rank =
      platform === 3
        ? lang === 0x409
          ? 3
          : 2
        : platform === 0
          ? 2
          : platform === 1 && lang === 0
            ? 1
            : 0;
    if (!rank || (best && best.rank >= rank) || off + len > t.length) continue;
    const s = t.subarray(off, off + len);
    let text = '';
    if (platform === 1) for (const c of s) text += String.fromCharCode(c);
    else
      for (let j = 0; j + 1 < s.length; j += 2)
        text += String.fromCharCode(u16(s, j));
    best = { rank, text };
  }
  return (best?.text || '').replace(/[\0-\x1f]/g, '').trim();
}

/** What font file `b` is: its family, style, weights (a variable font's
    range), italic, format, and whether its maker allows it on the web: not
    when its embedding is restricted, nor Apple's own fonts, which stay on
    Macs. Throws, in words, for a file that isn't a font Fil can use. */
export function readFontFile(b, opts) {
  const { format, tables } = fontTables(b, opts);
  if (!tables.name) throw fail('That font has no name in it.');
  const family = (nameOf(tables.name, 16) || nameOf(tables.name, 1)).slice(
    0,
    64,
  );
  const style = (
    nameOf(tables.name, 17) ||
    nameOf(tables.name, 2) ||
    'Regular'
  ).slice(0, 64);
  if (!family) throw fail('That font has no name in it.');
  const os2 = tables['OS/2'];
  let weight =
    os2 && os2.length >= 6 ? u16(os2, 4) : /bold/i.test(style) ? 700 : 400;
  if (!(weight >= 1 && weight <= 1000)) weight = 400;
  let italic =
    os2 && os2.length >= 64
      ? !!(u16(os2, 62) & 0x201)
      : /italic|oblique/i.test(style);
  let weights = [weight, weight];
  const fvar = tables.fvar;
  if (fvar && fvar.length >= 16) {
    const axesAt = u16(fvar, 4),
      count = u16(fvar, 8),
      size = u16(fvar, 10);
    for (let i = 0; i < count; i++) {
      const at = axesAt + i * size;
      if (at + 20 > fvar.length) break;
      const t = tag(fvar, at);
      if (t === 'wght')
        weights = [
          Math.max(1, Math.round(fixed(fvar, at + 4))),
          Math.min(1000, Math.round(fixed(fvar, at + 12))),
        ];
    }
  }
  if (weights[0] > weights[1]) weights = [weights[1], weights[0]];
  const fsType = os2 && os2.length >= 10 ? u16(os2, 8) : 0;
  const maker = [0, 7, 8, 9, 13].map((id) => nameOf(tables.name, id)).join(' ');
  const restricted = (fsType & 0x000f) === 0x0002;
  const apple = /\bApple\b/i.test(maker);
  return { family, style, weights, italic, format, restricted, apple };
}

/** Why font `info` (readFontFile's) can't be shared, in words, or null. */
export const shareProblem = (info) =>
  info.apple
    ? `${info.family} is one of Apple’s own fonts: its licence keeps it on Macs, so it can’t be added.`
    : info.restricted
      ? `${info.family}’s maker doesn’t allow it to be shared (its embedding is restricted), so it can’t be added.`
      : null;

/** @font-face rules for workspace fonts `rows` ({ family, weight_min,
    weight_max, italic, format, url }), each face its own. */
export function facesCss(rows) {
  return rows
    .map(
      (r) =>
        `@font-face{font-family:'${r.family}';src:url("${r.url}") format('${r.format === 'ttf' ? 'truetype' : r.format === 'otf' ? 'opentype' : r.format}');font-weight:${r.weight_min === r.weight_max ? r.weight_min : `${r.weight_min} ${r.weight_max}`};font-style:${r.italic ? 'italic' : 'normal'};font-display:swap}`,
    )
    .join('\n');
}
