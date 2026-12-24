import * as D from '../decks.js';
import { sceneFont } from '../../data/sceneFonts.js';

/* A deck as a PowerPoint file (Office Open XML, .pptx), which Keynote and
   Google Slides open too: a 16:9 slide each, its words as real text
   boxes in its fonts, its shapes as PowerPoint's own shapes, its tables
   as PowerPoint's own tables (cell by cell, to edit there), its charts
   and pictures as pictures, its ground (the theme's decoration, a picture) as the
   slide's background picture, its presenter notes, its transition (Magic
   Move as Morph, with a Fade for older PowerPoints) and its builds as
   entrance animations in their order. `media` gives the pictures:
   ground(slide), picture(src) and drawn(slide, el) for what PowerPoint
   has no shape for, each { bytes, ext } (drawn with its `box`). Plain
   functions, but for the pictures; zipped with CompressionStream. */

const EMU = 6350; // per stage pixel: 1920 px is 13.333 in
const SW = D.DECK_W * EMU,
  SH = D.DECK_H * EMU;
const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const esc = (s) =>
  String(s ?? '')
    // Characters XML 1.0 can't hold.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
const emu = (px) => Math.round(px * EMU);

/** A colour (a token, #hex or rgba()) as hex and alpha (0–1). */
export function rgbOf(c, p) {
  const v = D.colorOf(c, p);
  if (!v || v === 'transparent') return null;
  let m = /^#([0-9a-f]{3,8})$/i.exec(v.trim());
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const a = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
    return { hex: h.slice(0, 6).toUpperCase(), a };
  }
  m =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
      v.trim(),
    );
  if (m)
    return {
      hex: [m[1], m[2], m[3]]
        .map((x) => Math.round(+x).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase(),
      a: m[4] != null ? +m[4] : 1,
    };
  return null;
}
const clr = (c, alpha = 1) => {
  if (!c) return '';
  const a = Math.max(0, Math.min(1, c.a * alpha));
  return `<a:srgbClr val="${c.hex}">${a < 1 ? `<a:alpha val="${Math.round(a * 100000)}"/>` : ''}</a:srgbClr>`;
};
const fill = (c, alpha = 1) =>
  c ? `<a:solidFill>${clr(c, alpha)}</a:solidFill>` : '<a:noFill/>';
const xfrm = (x, y, w, h, rot = 0) =>
  `<a:xfrm${rot ? ` rot="${Math.round(((rot % 360) + 360) % 360) * 60000}"` : ''}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(Math.max(0, w))}" cy="${emu(Math.max(0, h))}"/></a:xfrm>`;
const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

/* ---------- text ---------- */

// A font's family, so an app without it stands in a font of its kind (a
// sans for Geist rather than Times).
const PITCH = { sans: 34, serif: 18, mono: 49 };
const typefaces = (font) => {
  const pf = PITCH[sceneFont(font)?.kind] || 34;
  const f = esc(font);
  return `<a:latin typeface="${f}" pitchFamily="${pf}" charset="0"/><a:ea typeface="${f}" pitchFamily="${pf}" charset="0"/><a:cs typeface="${f}" pitchFamily="${pf}" charset="0"/>`;
};

/** Text element `e`'s paragraphs, a line each. */
function paragraphs(e, deck, p) {
  const s = D.fittedTextStyle(e, deck);
  const font = D.fontName(s.font, deck);
  const pt = s.size / 2; // a stage pixel is half a point
  const sz = Math.round(pt * 100);
  const base = rgbOf(s.color, p);
  const accent = rgbOf('accent', p);
  const plate = s.plate ? rgbOf(s.plate, p) : null;
  const alpha = e.opacity ?? 1;
  const spc = s.ls ? ` spc="${Math.round(s.ls * pt * 100)}"` : '';
  const algn =
    { left: 'l', center: 'ctr', right: 'r', justify: 'just' }[s.align] || 'l';
  const lines = String(e.text ?? '').split('\n');
  const faces = typefaces(font);
  const rPr = (r = {}) =>
    `<a:rPr lang="en-US" sz="${sz}"${r.b || s.weight >= 600 ? ' b="1"' : ''}${r.i || s.italic ? ' i="1"' : ''}${s.upper ? ' cap="all"' : ''}${spc} dirty="0">${fill(r.a ? accent : base, alpha)}${plate ? `<a:highlight>${clr(plate)}</a:highlight>` : ''}${r.i && deck.theme === 'dusk' ? typefaces('Instrument Serif') : faces}</a:rPr>`;
  const indent = s.list ? Math.round(s.size * 1.15 * EMU) : 0;
  return lines
    .map((line, i) => {
      const runs = D.parseRuns(line);
      const bullet =
        !s.list || !line.trim()
          ? '<a:buNone/>'
          : `<a:buClr>${clr(accent)}</a:buClr><a:buFont typeface="Arial"/>${s.list === 'number' ? '<a:buAutoNum type="arabicPeriod"/>' : `<a:buChar char="${s.list === 'dash' ? '–' : '•'}"/>`}`;
      const pPr = `<a:pPr algn="${algn}"${indent ? ` marL="${indent}" indent="-${indent}"` : ''}><a:lnSpc><a:spcPts val="${Math.round(pt * s.lh * 100)}"/></a:lnSpc>${bullet}</a:pPr>`;
      const dot =
        i === 0 && s.dot
          ? `<a:r>${rPr().replace(fill(base, alpha), fill(rgbOf(s.dot, p), alpha))}<a:t>● </a:t></a:r>`
          : '';
      const body = runs
        .map((r) => `<a:r>${rPr(r)}<a:t>${esc(r.t)}</a:t></a:r>`)
        .join('');
      return `<a:p>${pPr}${dot}${body}<a:endParaRPr lang="en-US" sz="${sz}" dirty="0">${faces}</a:endParaRPr></a:p>`;
    })
    .join('');
}

/** Table `e` as PowerPoint's own table: its columns' widths, a row each
    of its rows' height, every cell's words in its style (cellStyle), the
    rules between rows as cell borders, its bands and the column it argues
    for as cell fills. */
export function tableXml(e, deck, p, id, name) {
  const g = D.tableGeom(e);
  const alpha = e.opacity ?? 1;
  const start = e.head !== false ? 1 : 0;
  const card = rgbOf('card', p);
  // A border: side `tag` (lnL, lnR, lnT, lnB) in colour `c`, or none.
  const side = (tag, c) =>
    c
      ? `<a:${tag} w="${emu(2)}">${fill(rgbOf(c, p), alpha)}</a:${tag}>`
      : `<a:${tag} w="0"><a:noFill/></a:${tag}>`;
  // The rule over row `r`: under the header in ink, between rows in the
  // table's colour.
  const above = (r) =>
    !e.lines || r <= 0 || r >= e.cells.length
      ? null
      : r === start
        ? 'ink'
        : r > start
          ? e.lines
          : null;
  const rows = e.cells
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          const cs = D.cellStyle(e, r, c);
          const pt = cs.size / 2;
          const font = typefaces(D.fontName(cs.font, deck));
          const color = rgbOf(cs.color, p);
          const algn =
            { left: 'l', center: 'ctr', right: 'r' }[cs.align] || 'l';
          const paras = String(v)
            .split('\n')
            .map((ln) => {
              const runs = D.parseRuns(ln)
                .map(
                  (x) =>
                    `<a:r><a:rPr lang="en-US" sz="${Math.round(pt * 100)}"${x.b || cs.weight >= 600 ? ' b="1"' : ''}${x.i ? ' i="1"' : ''} dirty="0">${fill(x.a ? rgbOf('accent', p) : color, alpha)}${font}</a:rPr><a:t>${esc(x.t)}</a:t></a:r>`,
                )
                .join('');
              return `<a:p><a:pPr algn="${algn}"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc></a:pPr>${runs}<a:endParaRPr lang="en-US" sz="${Math.round(pt * 100)}" dirty="0">${font}</a:endParaRPr></a:p>`;
            })
            .join('');
          const bg =
            c === e.mark
              ? card
              : e.stripe && r >= start && (r - start) % 2 === 1
                ? card
                : null;
          const pad = (x) => emu(x);
          const tcPr =
            `<a:tcPr marL="${pad(c === 0 && e.first !== false && !e.stripe ? 0 : 24)}" marR="${pad(24)}" marT="0" marB="0" anchor="ctr">` +
            side('lnL') +
            side('lnR') +
            side('lnT', above(r)) +
            side('lnB', above(r + 1)) +
            (bg ? fill(bg, alpha) : '<a:noFill/>') +
            '</a:tcPr>';
          return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody>${tcPr}</a:tc>`;
        })
        .join('');
      return `<a:tr h="${emu(g.hs[r])}">${cells}</a:tr>`;
    })
    .join('');
  const grid = g.ws.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('');
  return (
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${name}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `<p:xfrm><a:off x="${emu(e.x)}" y="${emu(e.y)}"/><a:ext cx="${emu(e.w)}" cy="${emu(e.h)}"/></p:xfrm>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${start ? ' firstRow="1"' : ''}${e.stripe ? ' bandRow="1"' : ''}/><a:tblGrid>${grid}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
  );
}

/* ---------- transitions and builds ---------- */

const PPT_DIR = { left: 'l', right: 'r', up: 'u', down: 'd' };
/** Slide `s`'s transition, as PowerPoint writes it. */
export function transitionXml(t) {
  if (!t || !t.fx || t.fx === 'none') return '';
  const ms = Math.round((t.dur || 0.8) * 1000);
  const spd = ms < 650 ? 'fast' : ms < 1100 ? 'med' : 'slow';
  const d = PPT_DIR[t.dir] || 'l';
  const base = {
    dissolve: '<p:fade/>',
    blur: '<p:fade/>',
    black: '<p:fade thruBlk="1"/>',
    push: `<p:push dir="${d}"/>`,
    move: `<p:cover dir="${d}"/>`,
    reveal: `<p:pull dir="${d}"/>`,
    wipe: `<p:wipe dir="${d}"/>`,
    zoom: '<p:zoom/>',
    flip: `<p:push dir="${d}"/>`,
    cube: `<p:push dir="${d}"/>`,
    magic: '<p:fade/>',
  }[t.fx];
  if (!base) return '';
  // PowerPoint 2010 and later read the length in milliseconds, and 2016 and
  // later Morph (Magic Move); older ones the fallback.
  if (t.fx === 'magic')
    return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"><p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="slow" p14:dur="${ms}"><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}">${base}</p:transition></mc:Fallback></mc:AlternateContent>`;
  const own =
    t.fx === 'flip' ? `<p14:flip dir="${d === 'r' ? 'r' : 'l'}"/>` : base;
  return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="${spd}" p14:dur="${ms}">${own}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}">${base}</p:transition></mc:Fallback></mc:AlternateContent>`;
}

/** The entrance behaviours of build `fx` on target `tgt`, ids from `next`. */
function behaviours(fx, tgt, ms, next) {
  const set = `<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl>${tgt}</p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
  const fade = `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${next()}" dur="${ms}"/><p:tgtEl>${tgt}</p:tgtEl></p:cBhvr></p:animEffect>`;
  const anim = (attr, from, to) =>
    `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${next()}" dur="${ms}" fill="hold"/><p:tgtEl>${tgt}</p:tgtEl><p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
  switch (fx) {
    case 'appear':
      return { id: 1, sub: 0, body: set };
    case 'rise':
      return {
        id: 42,
        sub: 0,
        body: set + fade + anim('ppt_y', '#ppt_y+0.05', '#ppt_y'),
      };
    case 'drop':
      return {
        id: 42,
        sub: 0,
        body: set + fade + anim('ppt_y', '#ppt_y-0.06', '#ppt_y'),
      };
    case 'mask':
      return {
        id: 22,
        sub: 4,
        body:
          set +
          `<p:animEffect transition="in" filter="wipe(up)"><p:cBhvr><p:cTn id="${next()}" dur="${ms}"/><p:tgtEl>${tgt}</p:tgtEl></p:cBhvr></p:animEffect>`,
      };
    case 'wipe':
      return {
        id: 22,
        sub: 8,
        body:
          set +
          `<p:animEffect transition="in" filter="wipe(left)"><p:cBhvr><p:cTn id="${next()}" dur="${ms}"/><p:tgtEl>${tgt}</p:tgtEl></p:cBhvr></p:animEffect>`,
      };
    case 'pop':
      return {
        id: 53,
        sub: 16,
        body:
          set +
          anim('ppt_w', '0', '#ppt_w') +
          anim('ppt_h', '0', '#ppt_h') +
          fade,
      };
    case 'scale':
      return {
        id: 53,
        sub: 16,
        body:
          set +
          anim('ppt_w', '#ppt_w*1.3', '#ppt_w') +
          anim('ppt_h', '#ppt_h*1.3', '#ppt_h') +
          fade,
      };
    default:
      return { id: 10, sub: 0, body: set + fade };
  }
}

/** Slide `s`'s builds as PowerPoint's animation timeline, its elements'
    shape ids in `spid`; '' when nothing builds. */
export function timingXml(s, spid) {
  // A video's own click (its start) has nothing to show: it's a picture here.
  const groups = D.buildSteps(s)
    .map((g) => ({ ...g, items: g.items.filter((it) => it.kind !== 'play') }))
    .filter((g) => g.items.length);
  if (!groups.length) return '';
  let id = 2;
  const next = () => ++id;
  const bld = [];
  const outer = groups
    .map((g, gi) => {
      const auto = gi === 0 && !g.click;
      // Items starting at the same moment share a parallel.
      const at = [
        ...new Set(g.items.map((it) => Math.round(it.at * 1000))),
      ].sort((a, b) => a - b);
      const cTn = next();
      const inner = at
        .map((ms, ai) => {
          const items = g.items.filter((it) => Math.round(it.at * 1000) === ms);
          const ptn = next();
          const effects = items
            .flatMap((it, ii) => {
              const e = s.els.find((x) => x.id === it.el);
              const sp = spid.get(it.el);
              if (!e || !sp) return [];
              const b = e.build;
              const ms2 = Math.round(b.dur * 1000);
              const kind =
                ai === 0 && ii === 0
                  ? auto
                    ? 'afterEffect'
                    : 'clickEffect'
                  : ai === 0
                    ? 'withEffect'
                    : 'afterEffect';
              const byLine = e.type === 'text' && b.by && b.by !== 'all';
              const lines = byLine
                ? String(e.text || '').split('\n').length
                : 1;
              bld.push(
                `<p:bldP spid="${sp}" grpId="0"${e.type === 'text' ? (byLine ? ' build="p"' : ' animBg="1"') : ''}/>`,
              );
              return Array.from({ length: lines }, (_, li) => {
                const tgt = `<p:spTgt spid="${sp}">${byLine ? `<p:txEl><p:pRg st="${li}" end="${li}"/></p:txEl>` : ''}</p:spTgt>`;
                const delay = byLine ? Math.round(li * D.stagger(b) * 1000) : 0;
                const fx = behaviours(b.fx, tgt, ms2, next);
                return `<p:par><p:cTn id="${next()}" presetID="${fx.id}" presetClass="entr" presetSubtype="${fx.sub}" fill="hold" grpId="0" nodeType="${li ? 'withEffect' : kind}"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>${fx.body}</p:childTnLst></p:cTn></p:par>`;
              });
            })
            .join('');
          return effects
            ? `<p:par><p:cTn id="${ptn}" fill="hold"><p:stCondLst><p:cond delay="${ms}"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par>`
            : '';
        })
        .join('');
      if (!inner) return '';
      const start = auto
        ? '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>'
        : '<p:cond delay="indefinite"/>';
      return `<p:par><p:cTn id="${cTn}" fill="hold"><p:stCondLst>${start}</p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
    })
    .join('');
  if (!outer) return '';
  const once = [...new Set(bld)];
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${outer}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${once.length ? `<p:bldLst>${once.join('')}</p:bldLst>` : ''}</p:timing>`;
}

/* ---------- the package ---------- */

const NATIVE = {
  rect: 'rect',
  ellipse: 'ellipse',
  triangle: 'triangle',
  line: 'line',
  arrow: 'line',
  half: 'chord',
};

/** The deck's .pptx file's bytes. */
export async function pptxOf(deck, media) {
  const p = D.paletteOf(deck);
  const files = {};
  const types = new Set();
  const mediaFiles = new Map(); // key → path
  let mediaN = 0;
  const addMedia = (key, m) => {
    if (key && mediaFiles.has(key)) return mediaFiles.get(key);
    const path = `ppt/media/image${++mediaN}.${m.ext}`;
    files[path] = m.bytes;
    types.add(m.ext);
    if (key) mediaFiles.set(key, path);
    return path;
  };
  // Ids on more than one slide, named for Morph to match.
  const seen = new Map();
  for (const s of deck.slides)
    for (const e of s.els) seen.set(e.id, (seen.get(e.id) || 0) + 1);

  const slides = deck.slides;
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const n = i + 1;
    const rels = [
      `<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
      `<Relationship Id="rId2" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`,
    ];
    const rel = (target, type = 'image') => {
      const rid = `rId${rels.length + 1}`;
      rels.push(
        `<Relationship Id="${rid}" Type="${REL}/${type}" Target="${target}"${type === 'hyperlink' ? ' TargetMode="External"' : ''}/>`,
      );
      return rid;
    };
    // A thing's link (a browser's, its site): clicked in the show,
    // PowerPoint opens it.
    const linked = (e, xml) => {
      const url = D.elLink(e);
      return url
        ? xml.replace(
            /<p:cNvPr ([^>]*?)\/>/,
            (_, at) =>
              `<p:cNvPr ${at}><a:hlinkClick r:id="${rel(esc(url), 'hyperlink')}"/></p:cNvPr>`,
          )
        : xml;
    };
    // The ground.
    let bg = '';
    const g = await media.ground(s);
    if (g)
      bg = `<p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${rel(
        '../media/' +
          addMedia('ground:' + g.key, g)
            .split('/')
            .pop(),
      )}"/><a:srcRect/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>`;
    else
      bg = `<p:bg><p:bgPr>${fill(rgbOf(s.bg?.color || 'bg', p) || rgbOf('bg', p))}<a:effectLst/></p:bgPr></p:bg>`;
    const spid = new Map();
    let sid = 1;
    const shapes = [];
    for (const e of s.els) {
      const id = ++sid;
      spid.set(e.id, id);
      const name = esc(
        (seen.get(e.id) > 1 ? '!!' : '') +
          (e.name ||
            (e.role
              ? `${e.role[0].toUpperCase()}${e.role.slice(1)}`
              : {
                  image: 'Picture',
                  text: 'Text',
                  table: 'Table',
                  chart: 'Chart',
                  video: 'Video',
                  page: 'Page',
                  model: '3D model',
                  browser: 'Browser',
                }[e.type] || 'Shape') +
              (seen.get(e.id) > 1 ? ` ${e.id}` : ` ${id}`)),
      );
      const alpha = e.opacity ?? 1;
      if (e.type === 'text') {
        const s2 = D.textStyle(e.style);
        const anchor =
          { top: 't', middle: 'ctr', bottom: 'b' }[s2.valign] || 't';
        shapes.push(
          linked(
            e,
            `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(e.x, e.y, e.w, e.h, e.rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs(e, deck, p)}</p:txBody></p:sp>`,
          ),
        );
      } else if (e.type === 'table') {
        shapes.push(linked(e, tableXml(e, deck, p, id, name)));
      } else if (e.type === 'chart' || e.type === 'browser') {
        // Drawn, sharp at twice the slide's size: a browser in its frame,
        // the picture of its page in it, with room for its shadow.
        const d = await media.drawn(
          s,
          e,
          2,
          e.type === 'browser' && e.shadow !== false ? 110 : 8,
        );
        const rid = rel('../media/' + addMedia(null, d).split('/').pop());
        shapes.push(
          linked(
            e,
            `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}" descr="${esc(e.type === 'browser' ? e.alt || (/^https?:/.test(e.url) ? e.url : 'A web page') : D.elWords(e))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${alpha < 1 ? `<a:alphaModFix amt="${Math.round(alpha * 100000)}"/>` : ''}</a:blip><a:srcRect/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(d.box.x, d.box.y, d.box.w, d.box.h, e.type === 'browser' ? e.rot : 0)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
          ),
        );
      } else if (
        e.type === 'image' ||
        e.type === 'video' ||
        e.type === 'page' ||
        e.type === 'model'
      ) {
        // A video, page or 3D model as its saved picture.
        const f = e.src
          ? await media.picture(e.src, e.type === 'image' ? undefined : 'thumb')
          : null;
        if (!f) {
          // No picture to show: the spot it holds, in the card colour.
          shapes.push(
            linked(
              e,
              `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(e.x, e.y, e.w, e.h, e.rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill(rgbOf('card', p), alpha)}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`,
            ),
          );
          continue;
        }
        const rid = rel(
          '../media/' +
            addMedia('pic:' + e.src + (e.type === 'image' ? '' : ':thumb'), f)
              .split('/')
              .pop(),
        );
        let { x, y, w, h } = e;
        let crop = '<a:srcRect/>';
        const [iw, ih] = f.size;
        if (iw && ih) {
          const r = iw / ih,
            br = w / h;
          if ((e.fit || 'cover') === 'cover') {
            // The middle of the picture, cut to the box's shape.
            if (r > br) {
              const cut = ((1 - br / r) / 2) * 100000;
              crop = `<a:srcRect l="${Math.round(cut)}" r="${Math.round(cut)}"/>`;
            } else if (r < br) {
              const cut = ((1 - r / br) / 2) * 100000;
              crop = `<a:srcRect t="${Math.round(cut)}" b="${Math.round(cut)}"/>`;
            }
          } else if (r > br) {
            const nh = w / r;
            y += (h - nh) / 2;
            h = nh;
          } else {
            const nw = h * r;
            x += (w - nw) / 2;
            w = nw;
          }
        }
        const geom = e.radius
          ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.min(50000, Math.round((e.radius / Math.min(w, h)) * 100000))}"/></a:avLst></a:prstGeom>`
          : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
        shapes.push(
          linked(
            e,
            `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}" descr="${esc(e.alt || '')}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${alpha < 1 ? `<a:alphaModFix amt="${Math.round(alpha * 100000)}"/>` : ''}${e.grayscale ? '<a:grayscl/>' : ''}</a:blip>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(x, y, w, h, e.rot)}${geom}</p:spPr></p:pic>`,
          ),
        );
      } else {
        const prst = NATIVE[e.shape];
        if (!prst || (e.shape === 'half' && e.rot)) {
          // Drawn: dots, ruled lines.
          const d = await media.drawn(s, e);
          const rid = rel('../media/' + addMedia(null, d).split('/').pop());
          shapes.push(
            linked(
              e,
              `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${alpha < 1 ? `<a:alphaModFix amt="${Math.round(alpha * 100000)}"/>` : ''}</a:blip><a:srcRect/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(d.box.x, d.box.y, d.box.w, d.box.h, e.rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
            ),
          );
          continue;
        }
        const line = e.shape === 'line' || e.shape === 'arrow';
        const stroke = rgbOf(e.stroke || (line ? e.fill || 'ink' : null), p);
        const sw = emu(e.sw || (line ? 3 : 0));
        let box = xfrm(e.x, e.y, e.w, e.h, e.rot);
        let av = '<a:avLst/>';
        if (line) box = xfrm(e.x, e.y + e.h / 2, e.w, 0, e.rot);
        if (e.shape === 'half') {
          box = xfrm(e.x, e.y, e.w, e.h * 2, e.rot);
          av =
            '<a:avLst><a:gd name="adj1" fmla="val 10800000"/><a:gd name="adj2" fmla="val 0"/></a:avLst>';
        }
        let geom = prst;
        if (e.shape === 'rect' && e.radius) {
          geom = 'roundRect';
          av = `<a:avLst><a:gd name="adj" fmla="val ${Math.min(50000, Math.round((e.radius / Math.min(e.w, e.h)) * 100000))}"/></a:avLst>`;
        }
        const ln =
          stroke && sw
            ? `<a:ln w="${sw}"${line ? ' cap="rnd"' : ''}>${fill(stroke, alpha)}${e.shape === 'arrow' ? '<a:tailEnd type="triangle" w="med" len="med"/>' : ''}</a:ln>`
            : '<a:ln><a:noFill/></a:ln>';
        shapes.push(
          linked(
            e,
            `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${box}<a:prstGeom prst="${geom}">${av}</a:prstGeom>${line ? '<a:noFill/>' : fill(rgbOf(e.fill, p), alpha)}${ln}</p:spPr></p:sp>`,
          ),
        );
      }
    }
    files[`ppt/slides/slide${n}.xml`] =
      HEAD +
      `<p:sld ${NS}${s.skip ? ' show="0"' : ''}><p:cSld>${bg}<p:spTree>${GROUP}${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(s.transition)}${timingXml(s, spid)}</p:sld>`;
    files[`ppt/slides/_rels/slide${n}.xml.rels`] =
      HEAD +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
    // Its notes.
    const notes = String(s.notes || '')
      .split('\n')
      .map(
        (l) =>
          `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(l)}</a:t></a:r></a:p>`,
      )
      .join('');
    files[`ppt/notesSlides/notesSlide${n}.xml`] =
      HEAD +
      `<p:notes ${NS}><p:cSld><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${notes || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
    files[`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`] =
      HEAD +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="${REL}/slide" Target="../slides/slide${n}.xml"/></Relationships>`;
  }

  const N = slides.length;
  const presRels = [
    `<Relationship Id="rId1" Type="${REL}/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
  ];
  for (let i = 1; i <= N; i++)
    presRels.push(
      `<Relationship Id="rId${i + 1}" Type="${REL}/slide" Target="slides/slide${i}.xml"/>`,
    );
  const k = N + 2;
  presRels.push(
    `<Relationship Id="rId${k}" Type="${REL}/notesMaster" Target="notesMasters/notesMaster1.xml"/>`,
    `<Relationship Id="rId${k + 1}" Type="${REL}/presProps" Target="presProps.xml"/>`,
    `<Relationship Id="rId${k + 2}" Type="${REL}/viewProps" Target="viewProps.xml"/>`,
    `<Relationship Id="rId${k + 3}" Type="${REL}/theme" Target="theme/theme1.xml"/>`,
    `<Relationship Id="rId${k + 4}" Type="${REL}/tableStyles" Target="tableStyles.xml"/>`,
  );
  files['ppt/presentation.xml'] =
    HEAD +
    `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId${k}"/></p:notesMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  files['ppt/_rels/presentation.xml.rels'] =
    HEAD +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`;
  files['ppt/presProps.xml'] = HEAD + `<p:presentationPr ${NS}/>`;
  files['ppt/viewProps.xml'] =
    HEAD +
    `<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`;
  files['ppt/tableStyles.xml'] =
    HEAD +
    `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`;
  const clrMap =
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  files['ppt/slideMasters/slideMaster1.xml'] =
    HEAD +
    `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}</p:spTree></p:cSld>${clrMap}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] =
    HEAD +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="../theme/theme1.xml"/></Relationships>`;
  files['ppt/slideLayouts/slideLayout1.xml'] =
    HEAD +
    `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] =
    HEAD +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  files['ppt/notesMasters/notesMaster1.xml'] =
    HEAD +
    `<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld>${clrMap}<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
  files['ppt/notesMasters/_rels/notesMaster1.xml.rels'] =
    HEAD +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/theme" Target="../theme/theme2.xml"/></Relationships>`;
  files['ppt/theme/theme1.xml'] = themeXml(deck, p);
  files['ppt/theme/theme2.xml'] = themeXml(deck, p, 'Notes');
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  files['docProps/core.xml'] =
    HEAD +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title)}</dc:title><dc:creator>Fil</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  files['docProps/app.xml'] =
    HEAD +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Fil</Application><Slides>${N}</Slides><Notes>${N}</Notes></Properties>`;
  files['_rels/.rels'] =
    HEAD +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const CT = 'application/vnd.openxmlformats-officedocument.presentationml';
  const over = [
    ['/ppt/presentation.xml', `${CT}.presentation.main+xml`],
    ['/ppt/slideMasters/slideMaster1.xml', `${CT}.slideMaster+xml`],
    ['/ppt/slideLayouts/slideLayout1.xml', `${CT}.slideLayout+xml`],
    ['/ppt/notesMasters/notesMaster1.xml', `${CT}.notesMaster+xml`],
    [
      '/ppt/theme/theme1.xml',
      'application/vnd.openxmlformats-officedocument.theme+xml',
    ],
    [
      '/ppt/theme/theme2.xml',
      'application/vnd.openxmlformats-officedocument.theme+xml',
    ],
    ['/ppt/presProps.xml', `${CT}.presProps+xml`],
    ['/ppt/viewProps.xml', `${CT}.viewProps+xml`],
    ['/ppt/tableStyles.xml', `${CT}.tableStyles+xml`],
    [
      '/docProps/core.xml',
      'application/vnd.openxmlformats-package.core-properties+xml',
    ],
    [
      '/docProps/app.xml',
      'application/vnd.openxmlformats-officedocument.extended-properties+xml',
    ],
    ...slides.flatMap((_, i) => [
      [`/ppt/slides/slide${i + 1}.xml`, `${CT}.slide+xml`],
      [`/ppt/notesSlides/notesSlide${i + 1}.xml`, `${CT}.notesSlide+xml`],
    ]),
  ];
  const ct =
    HEAD +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${over.map(([n, t]) => `<Override PartName="${n}" ContentType="${t}"/>`).join('')}</Types>`;
  return zip({ '[Content_Types].xml': ct, ...files });
}

function themeXml(deck, p, name = 'Fil') {
  const c = (k) => (rgbOf(k, p) || { hex: '000000' }).hex;
  const light = deck.mode === 'light';
  const font = (f) =>
    `<a:latin typeface="${esc(f)}" pitchFamily="${PITCH[sceneFont(f)?.kind] || 34}" charset="0"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return (
    HEAD +
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc(name)}"><a:themeElements><a:clrScheme name="${esc(D.themeOf(deck).name)}"><a:dk1><a:srgbClr val="${light ? c('ink') : c('bg')}"/></a:dk1><a:lt1><a:srgbClr val="${light ? c('bg') : c('ink')}"/></a:lt1><a:dk2><a:srgbClr val="${c('muted')}"/></a:dk2><a:lt2><a:srgbClr val="${c('card')}"/></a:lt2><a:accent1><a:srgbClr val="${c('accent')}"/></a:accent1><a:accent2><a:srgbClr val="${c('c1')}"/></a:accent2><a:accent3><a:srgbClr val="${c('c2')}"/></a:accent3><a:accent4><a:srgbClr val="${c('c3')}"/></a:accent4><a:accent5><a:srgbClr val="${c('line')}"/></a:accent5><a:accent6><a:srgbClr val="${c('muted')}"/></a:accent6><a:hlink><a:srgbClr val="${c('accent')}"/></a:hlink><a:folHlink><a:srgbClr val="${c('muted')}"/></a:folHlink></a:clrScheme><a:fontScheme name="${esc(name)}"><a:majorFont>${font(deck.fonts.display)}</a:majorFont><a:minorFont>${font(deck.fonts.text)}</a:minorFont></a:fontScheme><a:fmtScheme name="${esc(name)}"><a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst><a:lnStyleLst><a:ln w="6350">${solid}</a:ln><a:ln w="12700">${solid}</a:ln><a:ln w="19050">${solid}</a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  );
}

/* ---------- zip ---------- */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const s = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** A zip of `files` ({ path: text or bytes }), in their order, deflated
    where that makes them smaller. */
export async function zip(files) {
  const enc = new TextEncoder();
  const parts = [],
    central = [];
  let offset = 0;
  const now = new Date();
  const time =
    (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date =
    ((now.getFullYear() - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  for (const [path, body] of Object.entries(files)) {
    const name = enc.encode(path);
    const data = typeof body === 'string' ? enc.encode(body) : body;
    const crc = crc32(data);
    // Pictures are packed already.
    const packed = /\.(png|jpe?g)$/.test(path) ? null : await deflate(data);
    const use = packed && packed.length < data.length ? packed : data;
    const method = use === data ? 0 : 8;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, use.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, use);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, method, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, use.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + use.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  const count = Object.keys(files).length;
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of all) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}
