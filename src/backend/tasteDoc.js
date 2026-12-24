import { fontNamed, fontsHref, fontStack } from '../data/fonts.js';
import { motionScript } from './motion.js';
import { artVars, optionOf } from './taste.js';

/* What the taste picker shows for each choice (TastePicker.jsx): a small
   page set in the person's own words with the picks so far, drawn live in
   a frame. Type and colour are only variables; a layout is a hero pattern
   restyled by them; a motion stance is Fil's motion attributes on that
   hero, played by the runtime a site plays it with (motion.js). The draft's art
   (taste.js cleanArt) fills the pictures in each palette's art colours. Each
   page tells the picker once its fonts are in ('taste-ready'). Pure: it returns
   HTML. */

// The frame each is drawn at, scaled to its card.
export const FRAME = { w: 1280, h: 800 };

// Before a palette is picked (or drafted): quiet ink on paper; the
// picker's cards and its drafting page wear it too.
export const NEUTRAL = {
  bg: '#fbfaf7',
  surface: '#ffffff',
  text: '#171615',
  heading: '#171615',
  muted: '#65625d',
  accent: '#171615',
  onAccent: '#fbfaf7',
  border: '#e6e3dd',
};
// Before type is picked: one neutral sans.
const PLAIN = {
  head: 'Geist',
  body: 'Geist',
  weight: 560,
  track: '-0.045em',
  lh: 1.0,
  upper: false,
  radius: 10,
};
// How much bigger or smaller a face is set than most at the same size
// (a condensed one bigger, a wide one smaller).
const SCALE = {
  Anton: 1.16,
  'Cormorant Garamond': 1.12,
  Unbounded: 0.8,
  'IBM Plex Mono': 0.84,
  Syne: 0.9,
  'Libre Baskerville': 0.9,
  'EB Garamond': 1.06,
  'Shantell Sans': 0.9,
};

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const stack = (name) => {
  const f = fontNamed(name);
  return f ? fontStack(f) : `'${name}', sans-serif`;
};

// A picture's stand-in: light and shade in the palette, with grain.
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="160" height="160" filter="url(#n)" opacity=".55"/></svg>')}")`;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{background:var(--color-bg);color:var(--color-text);font-family:var(--font-body);font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;overflow:hidden;position:relative}
h1{word-spacing:.04em}
h1,h2,h3,.t-brand,.t-h{font-family:var(--font-heading);font-weight:var(--head-weight);letter-spacing:var(--head-track);line-height:var(--head-lh);color:var(--color-heading);text-transform:var(--head-case);text-wrap:balance}
h3{line-height:1.15}
p{text-wrap:pretty}
.t-nav{display:flex;align-items:center;gap:32px;height:88px;padding:0 60px;font-size:14.5px;position:relative;z-index:2}
.t-brand{font-size:22px;line-height:1;margin-right:auto;letter-spacing:calc(var(--head-track) * .5)}
.t-nav a{color:var(--color-muted);text-decoration:none}
.t-btn{display:inline-flex;align-items:center;justify-content:center;height:48px;padding:0 24px;border-radius:var(--r);background:var(--color-accent);color:var(--color-on-accent);font-weight:560;font-size:15.5px;white-space:nowrap}
.t-btn.sm{height:38px;padding:0 17px;font-size:14px}
.t-ghost{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 2px;color:var(--color-text);font-weight:500;font-size:15.5px}
.t-ghost::after{content:'';width:18px;height:1px;background:currentColor;opacity:.5}
.t-ctas{display:flex;align-items:center;gap:26px;margin-top:36px}
.t-sub{font-size:19.5px;line-height:1.55;color:var(--color-muted);max-width:29em}
.t-proof{display:flex;align-items:center;gap:14px;margin-top:40px;font-size:14.5px;line-height:1.45;color:var(--color-muted);max-width:30em}
.t-proof::before{content:'';flex:none;width:28px;height:1px;background:var(--color-accent)}
.t-meta{font-variant-numeric:tabular-nums;color:var(--color-accent);font-weight:560}
.t-pic,.t-art{position:relative;overflow:hidden;border-radius:var(--r-lg)}
.t-pic{background:var(--pic);--pic:
  radial-gradient(70% 55% at 72% 30%, color-mix(in oklab, var(--color-accent) 40%, #fff) 0%, transparent 70%),
  radial-gradient(90% 70% at 15% 95%, color-mix(in oklab, var(--color-accent) 45%, var(--color-text)) 0%, transparent 72%),
  linear-gradient(155deg, color-mix(in oklab, var(--color-surface) 62%, var(--color-accent)) 0%, color-mix(in oklab, var(--color-bg) 45%, var(--color-text)) 100%)}
.t-art{background:var(--art-bg)}
.t-photo{position:relative;overflow:hidden;border-radius:var(--r-lg);background:color-mix(in oklab, var(--color-text) 8%, var(--color-surface))}
.t-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.t-pic.t-wait{background:radial-gradient(75% 60% at 68% 32%, color-mix(in oklab, var(--color-accent) 12%, var(--color-surface)) 0%, transparent 72%),linear-gradient(165deg, var(--color-surface) 0%, color-mix(in oklab, var(--color-bg) 88%, var(--color-text)) 100%)}
.t-wait::before{content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(100deg, transparent 30%, rgba(255,255,255,.16) 50%, transparent 70%) 0 0 / 300% 100%;animation:t-shine 2.4s ease-in-out infinite}
@keyframes t-shine{from{background-position:100% 0}to{background-position:0 0}}
/* The list under the hero, set as its kind of site sets one: a menu with
   leaders, a programme by date, plans as tags, work by year. */
.k-restaurant :is(.S .list div, .offset li, .mast li){display:flex;align-items:baseline;gap:12px}
.k-restaurant :is(.S .list div, .offset li, .mast li) b{display:none}
.k-restaurant :is(.S .list div, .offset li, .mast li)::after{content:'';order:1;flex:1;border-bottom:2px dotted var(--color-border);transform:translateY(-5px)}
.k-restaurant :is(.S .list div, .offset li, .mast li) .t-meta{order:2}
.k-event :is(.S .list div, .offset li){grid-template-columns:110px 1fr}
.k-event :is(.S .list div, .offset li) b{display:none}
.k-event :is(.S .list div, .offset li) .t-meta{order:-1;font-family:var(--font-heading);font-weight:var(--head-weight);font-size:19px;letter-spacing:var(--head-track);color:var(--color-text)}
.k-saas :is(.S .list div, .offset li) .t-meta{padding:3px 11px;border-radius:999px;background:color-mix(in oklab, var(--color-accent) 14%, var(--color-surface));font-size:12.5px;justify-self:end}
.k-portfolio :is(.S .list div, .offset li) span:not(.t-meta),.k-agency :is(.S .list div, .offset li) span:not(.t-meta){font-family:var(--font-heading);font-weight:var(--head-weight);font-size:19px;letter-spacing:var(--head-track)}
.k-portfolio :is(.S .list div, .offset li) .t-meta,.k-agency :is(.S .list div, .offset li) .t-meta{color:var(--color-muted);font-weight:400}
.t-art svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.t-pic::after,.t-art::after{content:'';position:absolute;inset:0;background:${GRAIN};mix-blend-mode:overlay;opacity:.42;pointer-events:none}
.t-dot{position:absolute;width:54px;height:54px;border-radius:50%;background:var(--color-accent);z-index:3}
.t-band{position:absolute;left:0;right:0;bottom:0;height:64px;background:var(--color-accent);color:var(--color-on-accent);overflow:hidden;display:flex;align-items:center;z-index:4}
.t-band .t-tick{display:flex;gap:56px;white-space:nowrap;font-family:var(--font-heading);font-weight:var(--head-weight);text-transform:var(--head-case);font-size:26px;letter-spacing:var(--head-track);padding-left:56px}
.t-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--r-lg);padding:22px 24px 22px;display:grid;grid-template-columns:1fr auto;align-items:baseline;column-gap:16px;row-gap:6px}
.t-card .t-h{font-size:calc(22px * var(--hs));line-height:1.15}
.t-card p{grid-column:1 / -1;font-size:14.5px;line-height:1.5;color:var(--color-muted)}
.t-card .t-meta{font-size:15px}

/* The type and colour steps' page: a column of words (the navigation, the
   headline at display size, a hairline list) beside art running the full
   height to the frame's edge. */
.S{position:absolute;inset:0;display:grid;grid-template-columns:minmax(0,1fr) 43%}
.S .col{display:grid;grid-template-rows:auto 1fr auto;min-width:0;padding:0 56px 40px 0}
.S .col .t-nav{padding-right:0}
.S .hero{align-self:center;padding-left:60px}
.S h1{font-size:calc(98px * var(--hs) * var(--hl));margin-bottom:24px}
.S .list{margin-left:60px;border-top:1px solid var(--color-border)}
.S .list div{display:grid;grid-template-columns:34px 1fr auto;align-items:baseline;gap:12px;padding:11px 0;border-bottom:1px solid var(--color-border);font-size:15.5px}
.S .list b{font-weight:500;color:var(--color-muted);font-size:13px;font-variant-numeric:tabular-nums}
.S .side-w{display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0}
.S .side{border-radius:0;height:100%}
/* Under the picture, the accent as a field: what someone said, or the
   first thing on the list, in the colour on the accent. */
.S .aside{display:grid;gap:12px;padding:30px 44px 34px;background:var(--color-accent);color:var(--color-on-accent)}
.S .aside blockquote,.S .aside b{display:-webkit-box;overflow:hidden;-webkit-line-clamp:3;-webkit-box-orient:vertical;font-family:var(--font-heading);font-weight:min(var(--head-weight), 540);letter-spacing:calc(var(--head-track) * .35);font-size:calc(22px * var(--hs));line-height:1.3;text-wrap:pretty}
.S .aside :is(figcaption, span){font-size:13.5px;line-height:1.4;opacity:.8}
/* Layouts. */
.L{position:relative;height:calc(100% - 88px)}
.centred{display:flex;flex-direction:column;align-items:center;text-align:center;padding:34px 60px 0}
.centred h1{font-size:calc(88px * var(--hs) * var(--hl));max-width:1040px;margin-bottom:22px}
.centred .t-sub{max-width:36em}
.centred .t-ctas{justify-content:center}
.centred{padding-bottom:44px}
.centred .row{display:grid;grid-template-columns:1fr;width:100%;margin-top:auto;height:236px}
.centred .row > *{height:100%}
.mast{padding:4px 60px 50px;display:flex;flex-direction:column}
.mast h1{font-size:calc(150px * var(--hs) * var(--hl));line-height:calc(var(--head-lh) * .94);margin-bottom:26px}
.mast hr{border:0;border-top:1px solid var(--color-text);margin-bottom:26px}
.mast .cols{display:grid;grid-template-columns:1.05fr 1.25fr 1fr;gap:40px;flex:1;min-height:0}
.mast .cols > .t-art,.mast .cols > .t-pic,.mast .cols > .t-photo{height:100%}
.mast ol{list-style:none;display:grid;align-content:start}
.mast ol li{display:grid;grid-template-columns:30px 1fr auto;gap:12px;padding:13px 0;border-bottom:1px solid var(--color-border);font-size:15px}
.mast ol b{font-weight:500;color:var(--color-muted);font-variant-numeric:tabular-nums}
.bento{display:grid;grid-template-columns:.92fr 1.38fr;gap:44px;padding:14px 60px 54px}
.bento .tx{display:flex;flex-direction:column;justify-content:center}
.bento h1{font-size:calc(66px * var(--hs) * var(--hl));margin-bottom:20px}
.bento .grid{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:14px}
.bento .tile{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--r-lg);padding:22px;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;overflow:hidden}
.bento .tile .t-h{font-size:calc(21px * var(--hs));line-height:1.15}
.bento .tile p{font-size:14px;color:var(--color-muted);line-height:1.45}
.bento .big{grid-row:span 2;padding:0;border:0}
.bento .on{background:var(--color-accent);border-color:transparent;justify-content:space-between}
.bento .on p{color:var(--color-on-accent);font-size:16.5px;line-height:1.4}
.bento .on .t-h{color:var(--color-on-accent)}
.bento .n{font-family:var(--font-heading);font-weight:var(--head-weight);font-size:52px;letter-spacing:var(--head-track);line-height:1;color:var(--color-heading)}
.bleed{position:absolute;inset:0}
.bleed > .t-art,.bleed > .t-pic,.bleed > .t-photo{position:absolute;inset:0;border-radius:0}
.bleed .shade{position:absolute;inset:0;background:linear-gradient(to top, rgba(8,8,8,.86) 0%, rgba(8,8,8,.42) 52%, rgba(8,8,8,.12) 100%),linear-gradient(to right, rgba(8,8,8,.62) 0%, rgba(8,8,8,0) 66%)}
.bleed .tx{position:absolute;left:60px;right:60px;bottom:62px;max-width:940px}
.bleed h1{font-size:calc(106px * var(--hs) * var(--hl));color:#fbfaf7;margin-bottom:20px}
.bleed .t-sub{color:rgba(251,250,247,.84)}
.bleed .t-ghost{color:#fbfaf7}
.bleed .q{position:absolute;right:60px;bottom:70px;max-width:280px;font-size:14px;line-height:1.5;color:rgba(251,250,247,.8)}
.on-pic .t-nav a,.on-pic .t-brand{color:#fbfaf7}
.index{padding:24px 60px 44px;display:flex;flex-direction:column}
.index .top{display:grid;grid-template-columns:1.3fr 1fr;gap:56px;align-items:end;margin-bottom:42px}
.index h1{font-size:calc(78px * var(--hs) * var(--hl))}
.index ol{list-style:none;border-top:1px solid var(--color-text)}
.index li{display:grid;grid-template-columns:70px 1.35fr 1fr 110px;align-items:baseline;gap:24px;padding:21px 0;border-bottom:1px solid var(--color-border)}
.index li{align-items:center}
.index li .n{font-family:var(--font-heading);font-weight:var(--head-weight);font-size:calc(46px * var(--hs));line-height:1;letter-spacing:var(--head-track);color:var(--color-accent);font-variant-numeric:tabular-nums}
.index li .t-meta{text-align:right}
.index li b{font-family:var(--font-heading);font-weight:var(--head-weight);font-size:calc(30px * var(--hs));letter-spacing:var(--head-track);text-transform:var(--head-case);line-height:1.1}
.index li span{color:var(--color-muted);font-size:15.5px}
.poster{padding:0 60px;display:flex;flex-direction:column;justify-content:center}
.poster h1{font-size:calc(188px * var(--hs) * var(--hl));line-height:calc(var(--head-lh) * .96);margin-top:-34px}
.poster .facts{position:absolute;left:60px;right:60px;bottom:44px;display:flex;align-items:center;gap:36px;padding-top:22px;border-top:2px solid var(--color-text);font-size:16.5px}
.poster .facts b{font-weight:600}
.poster .facts .t-btn{margin-left:auto}
.poster .fig{position:absolute;right:60px;top:26px;font-family:var(--font-heading);font-weight:var(--head-weight);font-size:calc(64px * var(--hs));letter-spacing:var(--head-track);line-height:1;color:var(--color-accent);text-align:right}
.poster .fig small{display:block;margin-top:8px;font-family:var(--font-body);font-size:14px;font-weight:500;letter-spacing:0;color:var(--color-muted)}
/* Offset: a card of its first item, stepping over the picture's edge. */
.offset .pw{position:relative;min-height:0}
.offset .pw > .t-art,.offset .pw > .t-pic,.offset .pw > .t-photo{position:absolute;inset:0}
.offset .float{position:absolute;right:18px;bottom:18px;z-index:2;display:grid;gap:4px;min-width:220px;padding:16px 20px;border-radius:var(--r-lg);background:var(--color-surface);box-shadow:0 18px 40px -18px rgba(0,0,0,.35),0 0 0 1px var(--color-border)}
.offset .float b{font-weight:560;font-size:15.5px}
.offset .float span{font-size:13.5px;color:var(--color-muted)}
.offset{display:grid;grid-template-columns:38% 1fr;gap:72px;padding:0 60px 44px}
.offset .pw{height:100%}
.offset .tx{display:flex;flex-direction:column;justify-content:center;min-width:0}
.offset h1{font-size:calc(92px * var(--hs) * var(--hl));margin-bottom:24px}
.offset ol{list-style:none;margin-top:40px;border-top:1px solid var(--color-border)}
.offset li{display:grid;grid-template-columns:34px 1fr auto;align-items:baseline;gap:12px;padding:11px 0;border-bottom:1px solid var(--color-border);font-size:15.5px}
.offset li b{font-weight:500;color:var(--color-muted);font-size:13px;font-variant-numeric:tabular-nums}
`;

/** How much to shrink a headline of `text` so it sits in its layout. */
const fitOf = (text) => {
  const n = String(text || '').length;
  return n <= 14 ? 1.08 : n <= 22 ? 1 : n <= 32 ? 0.84 : n <= 44 ? 0.72 : 0.6;
};

const nav = (w, a, cls = '') =>
  `<nav class="t-nav${cls}"${a.nav ? ' ' + a.nav : ''}><span class="t-brand">${esc(w.brand || 'Your site')}</span>${w.nav.map((x) => `<a>${esc(x)}</a>`).join('')}</nav>`;
const ctas = (w, a, ghostOnly = false) =>
  `<div class="t-ctas"${a.cta ? ' ' + a.cta : ''}>${ghostOnly ? '' : `<span class="t-btn">${esc(w.cta)}</span>`}<span class="t-ghost">${esc(w.cta2)}</span></div>`;
const at = (a, k) => (a[k] ? ' ' + a[k] : '');
const sub = (w, a) =>
  w.paragraph ? `<p class="t-sub"${at(a, 'sub')}>${esc(w.paragraph)}</p>` : '';
const proof = (w) => (w.proof ? `<p class="t-proof">${esc(w.proof)}</p>` : '');
const row = (w, i) => w.rows[i] || [w.items[i] || '', '', ''];
/** The hero's picture: the draft's art (cropped at `pos` of it) or a
    stand-in in the palette, with a caption (`cap`: a row) when asked. */
// (The drawn art's crop as a photograph's place: xMidYMin is its top.)
const PLACE = {
  xMidYMin: '50% 0%',
  xMidYMid: '50% 50%',
  xMidYMax: '50% 100%',
  xMaxYMax: '100% 100%',
};
const pic = (w, a, cls = '', pos = 'xMidYMid', key = 'pic') => {
  // (While it's made: the palette's light and shade, with grain, not a
  // blank panel.)
  if (w.picture?.pending)
    return `<div class="t-pic t-wait ${cls}"${at(a, key)}></div>`;
  if (w.picture?.url)
    return `<div class="t-photo ${cls}"${at(a, key)}><img src="${esc(w.picture.url)}" alt="${esc(w.picture.alt || '')}" style="object-position:${PLACE[pos] || '50% 50%'}"></div>`;
  const art = w.art && w.art.replace('xMidYMid slice', `${pos} slice`);
  return w.art
    ? `<div class="t-art ${cls}"${at(a, key)}>${art}</div>`
    : `<div class="t-pic ${cls}"${at(a, key)}></div>`;
};
/** The accent's field under the specimen's picture: the proof as a quote
    (its last short part, after the words, as who said it), else the list's
    fourth thing (the column shows three), else none. */
const aside = (w) => {
  const said = String(w.proof || '').trim();
  if (!said) {
    const [title, line, meta] = w.rows?.[3] || [];
    return title
      ? `<div class="aside"><b>${esc(title)}</b><span>${esc([line, meta].filter(Boolean).join(' · '))}</span></div>`
      : '';
  }
  const m = /^(.*?[.!?…]["”']?)\s+[—–-]?\s*([^.!?"“”]{2,40})$/.exec(said);
  const words = (m ? m[1] : said).replace(/^["“'‘]+|["”'’]+$/g, '');
  return `<figure class="aside"><blockquote>${m ? `“${esc(words)}”` : esc(words)}</blockquote>${m ? `<figcaption>${esc(m[2].trim())}</figcaption>` : ''}</figure>`;
};
/** Bento's tiles: list item `i` as a title and its line, and the first
    figure the list has (a price, a count), set large, else the next item. */
const tile = (w, i) =>
  row(w, i)[0]
    ? `<div class="tile"><span class="t-h">${esc(row(w, i)[0])}</span><p>${esc(row(w, i)[1])}</p></div>`
    : '';
const stat = (w) => {
  const i = [2, 1, 0].find((k) => /\d/.test(row(w, k)[2] || ''));
  return i == null
    ? tile(w, 2)
    : `<div class="tile"><span class="n">${esc(row(w, i)[2])}</span><p>${esc(row(w, i)[0])}</p></div>`;
};

/* Each layout's hero, given the words `w` and the motion attributes `a`
   ({ head, sub, cta, pic, items, accent, band }). */
const LAYOUT_HTML = {
  specimen: (w, a) =>
    `<main class="S"><div class="col">${nav(w, a)}<div class="hero"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}${ctas(w, a)}</div><div class="list"${at(a, 'items')}>${[
      0, 1, 2,
    ]
      .map((i) => row(w, i))
      .map(
        (r, i) =>
          `<div><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(r[0])}</span><span class="t-meta">${esc(r[2])}</span></div>`,
      )
      .join(
        '',
      )}</div></div><div class="side-w">${pic(w, a, 'side', 'xMidYMid')}${aside(w)}</div></main>`,
  split: (w, a) => LAYOUT_HTML.specimen(w, a),
  centred: (w, a) =>
    `${nav(w, a)}<main class="L centred"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}${ctas(w, a)}<div class="row"${at(a, 'items')}>${pic(w, {}, 'wide')}</div></main>`,
  masthead: (w, a) =>
    `${nav(w, a)}<main class="L mast"><h1${at(a, 'head')}>${esc(w.headline)}</h1><hr><div class="cols"><div>${sub(w, a)}${ctas(w, a)}${proof(w)}</div>${pic(w, a)}<ol${at(a, 'items')}>${[
      0, 1, 2, 3,
    ]
      .map((i) => row(w, i))
      .map(
        (r, i) =>
          `<li><b>${String(i + 1).padStart(2, '0')}</b>${esc(r[0])}<span class="t-meta">${esc(r[2])}</span></li>`,
      )
      .join('')}</ol></div></main>`,
  bento: (w, a) =>
    `${nav(w, a)}<main class="L bento"><div class="tx"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}${ctas(w, a)}</div><div class="grid"${at(a, 'items')}>${pic(w, a, 'tile big', 'xMidYMid')}<div class="tile"><span class="t-h">${esc(row(w, 1)[0])}</span><p>${esc(row(w, 1)[1])}</p></div><div class="tile on">${w.proof ? `<p>${esc(w.proof)}</p>` : `<span class="t-h">${esc(row(w, 2)[0])}</span>`}</div>${stat(w)}${tile(w, 3) || tile(w, 0)}</div></main>`,
  'full-bleed': (w, a) =>
    `<div class="bleed on-pic">${pic(w, a)}<div class="shade"></div>${nav(w, a)}<div class="tx"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}${ctas(w, a)}</div></div>`,
  index: (w, a) =>
    `${nav(w, a)}<main class="L index"><div class="top"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}</div><ol${at(a, 'items')}>${[
      0, 1, 2, 3,
    ]
      .map((i) => row(w, i))
      .map(
        (r, i) =>
          `<li><span class="n">${String(i + 1).padStart(2, '0')}</span><b>${esc(r[0])}</b><span>${esc(r[1])}</span><span class="t-meta">${esc(r[2])}</span></li>`,
      )
      .join('')}</ol></main>`,
  poster: (w, a) =>
    `${nav(w, a)}<main class="L poster">${row(w, 0)[2] ? `<div class="fig">${esc(row(w, 0)[2])}<small>${esc(row(w, 0)[0])}</small></div>` : ''}<h1${at(a, 'head')}>${esc(w.headline)}</h1><div class="facts"${at(a, 'items')}>${[
      0, 1,
    ]
      .map((i) => row(w, i))
      .map((r) => `<span><b>${esc(r[0])}</b> ${esc(r[2])}</span>`)
      .join('')}<span class="t-btn">${esc(w.cta)}</span></div></main>`,
  offset: (w, a) =>
    `${nav(w, a)}<main class="L offset"><div class="pw">${pic(w, a, '', 'xMidYMid')}${row(w, 0)[0] ? `<div class="float"><b>${esc(row(w, 0)[0])}</b><span>${esc([row(w, 0)[1], row(w, 0)[2]].filter(Boolean).join(' · '))}</span></div>` : ''}</div><div class="tx"><h1${at(a, 'head')}>${esc(w.headline)}</h1>${sub(w, a)}${ctas(w, a)}<ol${at(a, 'items')}>${[
      0, 1, 2,
    ]
      .map((i) => row(w, i))
      .map(
        (r, i) =>
          `<li><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(r[0])}</span><span class="t-meta">${esc(r[2] || '')}</span></li>`,
      )
      .join('')}</ol></div></main>`,
};

/** A motion's attributes as they play in a preview: as the page opens
    (rather than as each part comes into view, which in a frame is the
    same moment), so a replay plays them again. */
const playNow = (attrs = {}) =>
  Object.fromEntries(
    Object.entries(attrs)
      .filter(([, v]) => v)
      .map(([k, v]) => [
        k,
        /^data-fil-(appear|words)=/.test(v)
          ? v.replace(/"$/, '; trigger: load"')
          : v,
      ]),
  );

/** The page for a choice: words `w` (draftWords: the brief's, or Sonnet's
    draft, with its drawn art in `w.art`) set in picks `picks` ({ type,
    colour, layout, motion }: ids, or options), with option `o` of step
    `step` in its place. A step with no pick draws as the steps before it
    left it: neutral type and colours, the specimen, still. */
export function tasteDoc(w, picks = {}, step = null, o = null) {
  const p = { ...picks, ...(step && o ? { [step]: o } : {}) };
  const take = (s) =>
    p[s] && typeof p[s] === 'object' ? p[s] : optionOf(s, p[s]);
  const ty = take('type') || PLAIN;
  // Before a palette is picked, the draft's first (`w.palette`), else ink
  // on paper.
  const pa = take('colour')?.colours || w.palette || NEUTRAL;
  const lay = take('layout');
  const layoutId =
    step === 'type' || step === 'colour'
      ? 'specimen'
      : lay?.id || (p.motion || step === 'motion' ? 'split' : 'specimen');
  const mo = (step === 'motion' || step === 'done' || !step) && take('motion');
  const a = mo ? playNow(mo.attrs) : {};
  const fonts = [...new Set([ty.head, ty.body])].map(fontNamed).filter(Boolean);
  const r = ty.radius >= 999 ? 999 : ty.radius;
  const hl =
    fitOf(w.headline) *
    (layoutId === 'poster' && w.headline.length > 14 ? 0.82 : 1);
  const vars = `:root{--color-bg:${pa.bg};--color-surface:${pa.surface};--color-text:${pa.text};--color-heading:${pa.heading || pa.text};--color-muted:${pa.muted};--color-accent:${pa.accent};--color-on-accent:${pa.onAccent};--color-border:${pa.border};--font-heading:${stack(ty.head)};--font-body:${stack(ty.body)};--head-weight:${ty.weight};--head-track:${ty.track};--head-lh:${ty.lh};--head-case:${ty.upper ? 'uppercase' : 'none'};--hs:${SCALE[ty.head] || 1};--hl:${hl};--r:${r === 999 ? '999px' : r + 'px'};--r-lg:${r === 999 ? '22px' : Math.min(28, r * 2) + 'px'};${Object.entries(
    artVars(pa),
  )
    .map(([k, v]) => `${k}:${v}`)
    .join(';')}}`;
  const body = (LAYOUT_HTML[layoutId] || LAYOUT_HTML.specimen)(w, a);
  const [r0, g0, b0] = [1, 3, 5].map(
    (i) => parseInt(pa.bg.slice(i, i + 2), 16) / 255,
  );
  const dim =
    0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0 < 0.35
      ? '.t-photo img{filter:brightness(.8) saturate(.9) contrast(1.05)}'
      : '';
  const extra =
    (a.accent
      ? `<i class="t-dot" ${a.accent} style="right:${layoutId === 'split' ? '46%' : '9%'};top:${layoutId === 'poster' ? '24%' : '30%'}"></i>`
      : '') +
    (a.band
      ? `<div class="t-band"><div class="t-tick" ${a.band}>${[w.cta, ...w.items.slice(0, 4), w.headline].map((x) => `<span>${esc(x)}</span>`).join('')}</div></div>`
      : '');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${FRAME.w}">${fonts.length ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${esc(fontsHref(fonts))}">` : ''}<style>${vars}${CSS}${dim}</style>${mo && Object.keys(a).length ? motionScript() : ''}</head><body class="k-${esc(w.kind || 'site')}">${body}${extra}<script>Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => requestAnimationFrame(() => parent.postMessage('taste-ready', '*')));</script></body></html>`;
}
