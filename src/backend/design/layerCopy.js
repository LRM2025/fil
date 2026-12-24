/* A page's layers (pageLayers.js) on the clipboard, for Figma or Framer.

   For Figma, they go as they are, as JSON (figmaCopy), which Fil's plugin
   for Figma (plugins/figma) builds. For Framer, as Framer pastes them: the HTML Framer's
   own HTML to Framer extension puts on the clipboard, which Framer's
   canvas turns into frames, text and pictures. A wrapper names the page's
   size and address (data-framer-html-import-extension); inside it, each
   layer is an element whose style says where it is on the page (top,
   left, width and height in pixels) and how it's drawn, as the browser
   computed it. Text is a <p> (headings keep their tag) holding its words,
   placed by its content box; a picture an <img> with its address; a
   drawing its <svg>. Pure. */

const px = (n) => Math.ceil(n) + 'px';
const esc = (t) =>
  String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/'/g, '&#39;');
const SIDES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
// What Framer reads of a layer's style, as its extension sends it: the
// same few for every layer, then those of text or of a box.
const ALL = ['opacity', 'z-index', 'mix-blend-mode', 'filter'];
const TEXT = [
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'line-height',
  'text-align',
  'text-decoration-line',
  'text-transform',
  'background-color',
  'background-image',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'padding',
  'align-items',
];
const BOX = [
  'border-radius',
  'overflow',
  'background-color',
  'background-image',
  'box-shadow',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
];
const DULL = /^(none|normal|auto|rgba\(0, 0, 0, 0\))$/;

/** A layer's style `s` (longhands, as pageLayers reads them) with the
    shorthands Framer reads made from them: border-top…, border-radius,
    padding. */
function withShorthands(s = {}) {
  const out = { ...s };
  for (const d of SIDES) {
    const w = s[`border-${d}-width`],
      st = s[`border-${d}-style`],
      c = s[`border-${d}-color`];
    if (w && st && !/^(none|hidden)$/.test(st) && parseFloat(w) > 0)
      out[`border-${d}`] = `${w} ${st} ${c || 'currentcolor'}`;
  }
  const radii = CORNERS.map((c) => s[`border-${c}-radius`] || '0px');
  if (radii.some((r) => parseFloat(r) > 0))
    out['border-radius'] = radii.every((r) => r === radii[0])
      ? radii[0]
      : radii.join(' ');
  const pads = SIDES.map((d) => s[`padding-${d}`] || '0px');
  out.padding = pads.every((p) => p === pads[0]) ? pads[0] : pads.join(' ');
  return out;
}
const styleText = (o) =>
  Object.entries(o)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
const pick = (s, keys, all) => {
  const out = {};
  for (const k of keys) {
    const v = s[k];
    if (v != null && v !== '' && (all || !DULL.test(v))) out[k] = v;
  }
  return out;
};

function layer(n) {
  const s = withShorthands(n.s);
  if (n.k === 'text') {
    // Placed by its content box (its padding inside).
    const [pt, pr, pb, pl] = n.pad || [0, 0, 0, 0];
    const box = {
      top: px(n.y + pt),
      left: px(n.x + pl),
      width: n.auto ? 'auto' : px(n.w - pl - pr),
      height: px(n.h - pt - pb),
    };
    const css = { ...box, ...pick(s, ALL), ...pick(s, TEXT, true) };
    // Words drawn by a gradient fill (background-clip: text) keep their colour.
    if (s['-webkit-text-fill-color'] === 'rgba(0, 0, 0, 0)')
      delete css['background-image'];
    const tag = /^(p|h[1-6]|strong|b|i)$/.test(n.tag) ? n.tag : 'p';
    return `<${tag} style='${attr(styleText(css))}'>${esc(n.t).replace(/\n/g, '<br>')}</${tag}>`;
  }
  const box = { top: px(n.y), left: px(n.x), width: px(n.w), height: px(n.h) };
  const css = { ...box, ...pick(s, ALL), ...pick(s, BOX) };
  if (n.k === 'image') {
    css['object-fit'] = n.fit || 'fill';
    return `<img style='${attr(styleText(css))}' src='${attr(n.src)}' alt='${attr(n.alt || '')}'></img>`;
  }
  if (n.k === 'svg') {
    const a = {
      viewBox: n.viewBox || `0 0 ${n.w} ${n.h}`,
      height: String(n.h),
      width: String(n.w),
      xmlns: 'http://www.w3.org/2000/svg',
      fill: n.fill || '',
    };
    return `<svg style='${attr(styleText(css))}' ${Object.entries(a)
      .map(([k, v]) => `${k}='${attr(v)}'`)
      .join(' ')}>${n.inner || ''}</svg>`;
  }
  // A box with a picture behind it says where the picture is.
  const tag =
    /^[a-z][a-z0-9]*$/.test(n.tag) &&
    !/^(body|html|canvas|video|iframe)$/.test(n.tag)
      ? n.tag
      : 'div';
  const src = n.bg ? ` src='${attr(n.bg)}' alt=''` : '';
  return `<${tag} style='${attr(styleText(css))}'${src}>${(n.kids || []).map(layer).join('')}</${tag}>`;
}

/** The page's layers as Framer's clipboard HTML: one frame the page's size
    and colour, holding all of it. */
export function framerHTML(page) {
  const meta = JSON.stringify({
    width: page.width,
    height: page.height,
    url: page.url || '',
  });
  return `<div data-framer-html-import-extension='${attr(meta)}'>${layer({ ...page.root, tag: 'div' })}</div>`;
}

/** The page's layers as Fil's Figma plugin pastes them. */
export function figmaCopy(page) {
  return JSON.stringify({ fil: 'layers', ...page });
}

const URLS = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
/** Every picture the layers show: their pictures, and those behind boxes. */
export function layerPictures(page) {
  const out = new Set();
  const walk = (n) => {
    if (n.src) out.add(n.src);
    if (n.bg) out.add(n.bg);
    for (const m of String(n.s?.['background-image'] || '').matchAll(URLS))
      out.add(m[2]);
    (n.kids || []).forEach(walk);
  };
  walk(page.root);
  return [...out];
}
/** The layers with each picture's address as `swap` gives it. */
export function swapPictures(page, swap) {
  const walk = (n) => {
    const o = { ...n };
    if (o.src) o.src = swap(o.src);
    if (o.bg) o.bg = swap(o.bg);
    if (o.s?.['background-image'])
      o.s = {
        ...o.s,
        'background-image': o.s['background-image'].replace(
          URLS,
          (m, q, u) => `url("${swap(u)}")`,
        ),
      };
    if (o.kids) o.kids = o.kids.map(walk);
    return o;
  };
  return { ...page, root: walk(page.root) };
}
