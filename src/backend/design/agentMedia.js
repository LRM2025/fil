import {
  creditsFor,
  MAX_MAKING,
  nearestRatio,
  settingsFor,
} from '../../../server/models.js';
import { dataOf, modulesOf } from '../reactApp.js';
import { drawsClear, regenModel } from './regen.js';
import { readLastModels, startModelFor } from '../lastModels.js';
import { tokensOf } from '../designSystem.js';

/* The pictures and videos an agent request makes (the Design tab's Agent):
   what the planner is told of the page's pictures (server/agentMedia.js),
   each one's price and settings, and what the code agent is told of them,
   so it marks where each goes (data-fil-make on a page, an address of its
   own in an app) and the studio puts each there once it's made
   (DesignEditor.jsx, ReactEditor.jsx). */

export const MAKE = 'data-fil-make';
/** In a React app, where the agent puts made item `mark` of a request
    (`key`): an address in place of a picture's, wherever the app writes
    it, which shows as an empty spot (facet:slot) until the studio swaps
    in the picture made for it. */
export const makeAddress = (key, mark) => `facet:slot#${key}${mark}`;
const SHAPES = ['21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'];
const ADDRESS = /^facet:asset\/[0-9a-f-]{36}$/;
const flat = (s, n) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** The page's look as the planner reads it, from its tokens: its colours
    by role and its fonts, so what it makes is in the page's palette. */
export function lookOf(text) {
  const tokens = tokensOf(text);
  const by = new Map(tokens.map((t) => [t.name, t.value]));
  const value = (v, depth = 0) => {
    const m = /^var\(\s*(--[\w-]+)\s*(?:,([^)]*))?\)$/.exec(String(v).trim());
    return m && depth < 6
      ? value(by.get(m[1]) ?? m[2] ?? '', depth + 1)
      : String(v).trim();
  };
  const colours = tokens
    .filter((t) => t.type === 'color' && /^--color-/.test(t.name))
    .slice(0, 10)
    .map((t) => `${t.name.slice(8)} ${value(t.value)}`)
    .filter((c) => !/var\(/.test(c));
  const family = (n) =>
    /^\s*["']?([^,"']+)/.exec(value(by.get(n) || ''))?.[1]?.trim();
  const fonts = [
    ...new Set(
      [family('--font-heading'), family('--font-body')].filter(Boolean),
    ),
  ];
  return flat(
    [
      colours.length ? `colours: ${colours.join(', ')}` : '',
      fonts.length
        ? `fonts: ${fonts.join(' (headings), ')}${fonts.length > 1 ? ' (body)' : ''}`
        : '',
    ]
      .filter(Boolean)
      .join('; '),
    400,
  );
}

/** The shape nearest `w` × `h`, or '' without one. */
export function shapeOf(w, h) {
  if (!(w > 0 && h > 0)) return '';
  const r = w / h;
  const ratio = (s) => {
    const [a, b] = s.split(':').map(Number);
    return a / b;
  };
  return SHAPES.reduce((a, b) =>
    Math.abs(Math.log(ratio(b) / r)) < Math.abs(Math.log(ratio(a) / r)) ? b : a,
  );
}
/** A shape as a size to make it at. */
export const sizeOf = (shape) => {
  const [a, b] = String(shape || '4:3')
    .split(':')
    .map(Number);
  return a > 0 && b > 0 ? [a * 100, b * 100] : [1600, 1200];
};

/** The page's pictures and videos, in order, as the planner reads them:
    each one's layer `id`, tag, what it shows now, its alt text and the
    heading above it, and its shape when it has one. `selected` is the
    selected layer's id; `box` its size on the page and `clear` whether its
    picture is transparent. */
export function pagePictures(
  doc,
  {
    selected = null,
    box = null,
    clear = false,
    idOf = (el) => el.getAttribute('data-fil-id'),
  } = {},
) {
  if (!doc?.querySelectorAll) return [];
  const heads = [...doc.querySelectorAll('h1, h2, h3, h4')];
  const out = [];
  for (const el of doc.querySelectorAll('img, video')) {
    if (out.length === 40) break;
    const id = idOf(el);
    const src = (
      el.getAttribute('src') ||
      el.querySelector?.('source')?.getAttribute('src') ||
      ''
    ).trim();
    const mine = id && id === selected;
    // The nearest heading before it.
    const head = heads.filter((h) => h.compareDocumentPosition(el) & 4).at(-1);
    const w = mine ? box?.[0] : +el.getAttribute('width');
    const h = mine ? box?.[1] : +el.getAttribute('height');
    out.push({
      id,
      tag: el.localName === 'video' ? 'video' : 'img',
      src,
      alt: flat(el.getAttribute('alt') || el.getAttribute('aria-label'), 300),
      kind:
        !src || /^facet:slot(#|$)/.test(src)
          ? 'empty'
          : ADDRESS.test(src)
            ? 'asset'
            : /^data:/i.test(src)
              ? 'data'
              : 'external',
      ...(shapeOf(w, h) ? { ar: shapeOf(w, h) } : {}),
      ...(mine ? { selected: true, ...(clear ? { clear: true } : {}) } : {}),
      heading: flat(head?.textContent, 160),
    });
  }
  return out;
}

const PICTURE =
  /^facet:(?:asset\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|slot(?:#[a-z0-9]+)?)$/;
const IN_CODE =
  /facet:(?:asset\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|slot(?:#[a-z0-9]+)?)/g;
const kindOfSrc = (src) =>
  /^facet:slot/.test(src)
    ? 'empty'
    : /^facet:asset\//.test(src)
      ? 'asset'
      : 'external';
/** A React app's pictures and videos (reactApp.js), in order, as the
    planner reads them, as pagePictures does a page's: each address its
    data or its code writes, with the alt text and the title beside it
    there, its `id` where it is (data:images.hero, src/App.jsx:2) and its
    `src` the address itself. */
export function appPictures(text) {
  const out = [];
  const add = (p) =>
    out.length < 40 &&
    out.push({
      ...p,
      alt: flat(p.alt, 300),
      heading: flat(p.heading, 160),
      kind: kindOfSrc(p.src),
    });
  // The first of `keys` `o` has words in.
  const said = (o, keys) =>
    (o && typeof o === 'object' && !Array.isArray(o)
      ? keys.find((k) => typeof o[k] === 'string' && !PICTURE.test(o[k]))
      : null) || null;
  const walk = (v, key, parent, path) => {
    if (typeof v === 'string') {
      if (PICTURE.test(v)) {
        // Its own alt text (where a new picture's goes), else what's said
        // of it, for the planner only: never a description to write over.
        const alt = said(parent, [`${key}Alt`, `${key}_alt`, 'alt']);
        const about = alt || said(parent, ['caption', 'description']);
        const head = said(parent, ['title', 'name', 'heading', 'label']);
        const at = path.split('.').slice(0, -1).join('.');
        add({
          id: 'data:' + path,
          tag: /video|clip|reel/i.test(String(key)) ? 'video' : 'img',
          src: v,
          alt: about ? parent[about] : '',
          heading: head ? parent[head] : '',
          ...(alt ? { altAt: at ? `${at}.${alt}` : alt } : {}),
        });
      }
    } else if (Array.isArray(v))
      v.forEach((x, i) =>
        walk(x, key, x && typeof x === 'object' ? x : parent, `${path}.${i}`),
      );
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v))
        walk(x, k, v, path ? `${path}.${k}` : k);
  };
  walk(dataOf(text), '', null, '');
  for (const m of modulesOf(text)) {
    if (m.style) continue;
    for (const hit of m.code.matchAll(IN_CODE)) {
      // The tag it's in, when it's written in one (<img src="…" alt="…">).
      const open = m.code.lastIndexOf('<', hit.index);
      const tag =
        open >= 0 && !m.code.slice(open, hit.index).includes('>')
          ? m.code.slice(open, m.code.indexOf('>', hit.index) + 1 || undefined)
          : '';
      add({
        id: `${m.path}:${m.code.slice(0, hit.index).split('\n').length}`,
        tag: /^<(video|source)\b/i.test(tag) ? 'video' : 'img',
        src: hit[0],
        alt: /\balt=["']([^"']*)["']/.exec(tag)?.[1] || '',
        heading: '',
      });
    }
  }
  return out;
}

/** An app's pictures (appPictures) as it shows them (`shown`, what its
    preview reports, reactFrame.js): in the order they're on the page, each
    with its alt, heading and shape there and `free` when it sits free over
    what's behind it; a picture the app shows with no src at all (its data
    doesn't have it) as an empty spot of its own (`at`, where it's
    written); and the app's pictures this page doesn't show after them,
    `hidden`. `addressOf(src)` is the address a shown src is, or ''. */
export function withShown(list, shown, addressOf) {
  if (!shown?.length) return list;
  const left = [...list];
  const out = [];
  for (const s of shown) {
    if (out.length === 40) break;
    const address = addressOf(s.src) || '';
    const i = address ? left.findIndex((p) => p.src === address) : -1;
    const ar = shapeOf(s.w, s.h);
    const seen = {
      ...(ar ? { ar } : {}),
      ...(s.free ? { free: true } : {}),
      ...(s.heading ? { heading: flat(s.heading, 160) } : {}),
      at: s.at,
      cls: s.cls,
    };
    if (i >= 0) {
      const [p] = left.splice(i, 1);
      out.push({ ...p, alt: flat(s.alt, 300) || p.alt, ...seen });
    } else {
      const link = /^https?:/i.test(s.src) ? s.src : '';
      out.push({
        id: 'shown:' + (s.at || out.length),
        tag: s.tag,
        src: address || link,
        alt: flat(s.alt, 300),
        kind:
          address || link
            ? kindOfSrc(address || link)
            : /^data:/i.test(s.src)
              ? 'data'
              : 'empty',
        ...seen,
      });
    }
  }
  return [
    ...out,
    ...left.slice(0, 40 - out.length).map((p) => ({ ...p, hidden: true })),
  ];
}

/** The plan's `media`, each on its model and priced, for the page's
    `pictures`: a picture on the image model used last (one that draws a
    clear background for a cutout), a video on the video model used last,
    each in the shape of the spot it fills (`box`: the selected picture's
    size on the page). `images`, `videos`: the studio's makers. */
export function pricedItems(
  media,
  pictures,
  { images, videos, box = null, last = readLastModels() },
) {
  const items = [];
  for (const x of markAll(media || [])) {
    const p = x.target != null ? pictures[x.target] : null;
    const [w, h] = p?.selected && box ? box : sizeOf(x.ar);
    const at = p?.id || null;
    // (An app's: where the picture's alt text is in its data.)
    if (p?.altAt) x.altAt = p.altAt;
    if (x.kind === 'video') {
      const model =
        videos &&
        startModelFor('video', {
          last: last.video,
          ready: (m) => videos.models.some((v) => v.id === m.id),
        });
      if (model)
        items.push({
          ...x,
          model,
          w,
          h,
          clear: false,
          at,
          src: p?.src || '',
          cost: videos.costOf(model, { w, h, prompt: x.prompt }),
        });
    } else if (images) {
      const model = regenModel(images.models, {
        last: last.image,
        clear: x.transparent,
      });
      const keep = x.transparent && drawsClear(model);
      // A picture shown small (an avatar, a thumbnail) at the model's least
      // resolution: it's saved at 512 px anyway (server/webSize.js).
      const res = x.size === 'small' && model.res?.length ? model.res[0] : null;
      items.push({
        ...x,
        model,
        w,
        h,
        clear: keep,
        res,
        at,
        src: p?.src || '',
        cost: images.costOf(model, {
          w,
          h,
          prompt: x.prompt,
          clear: keep,
          res,
        }),
      });
    }
  }
  return items;
}

/** What the planner is sent of `pictures` (no layer ids, addresses or
    places in the data). */
export const planPictures = (pictures) =>
  pictures.map(({ id, src, altAt, at, cls, ...p }) => p);

/** A video's settings for a spot `w` × `h`: the model's own, at the ratio
    nearest it. */
export const videoSettings = (model, w, h) =>
  settingsFor(
    model,
    model.ar?.length && w > 0 && h > 0
      ? { ar: nearestRatio(model.ar, w, h) }
      : {},
  );
/** The most it costs, in cents, as the server's quote works it out. */
export const videoCost = (model, { w, h, prompt = '' }) =>
  creditsFor(model, { ...videoSettings(model, w, h), chars: prompt.length });

/** Each planned item's mark: m1, m2… for pictures, v1, v2… for videos. */
export function markAll(media) {
  let m = 0,
    v = 0;
  return media.map((x) => ({
    ...x,
    mark: x.kind === 'video' ? `v${++v}` : `m${++m}`,
  }));
}

/** What the code agent is told of `media` (marked) on a page with
    `pictures`: what each is and where it goes, marked with data-fil-make.
    In a React app (`app`: the request's key), each goes where it's said
    as an address of its own (makeAddress). */
export function makingText(media, pictures, { app = null } = {}) {
  const tag = (p) =>
    `<${p.tag}${p.src ? ` src="${flat(p.src, 80)}"` : ''}${p.alt ? ` alt="${flat(p.alt, 80)}"` : ''}>`;
  const lines = media.map((x) => {
    const what = `${x.kind === 'video' ? 'a video' : 'a picture'} of ${flat(x.alt || String(x.name || '').toLowerCase(), 140)}${x.transparent ? ', a cutout on a transparent background (show it whole, uncropped, with no box or background behind it)' : ''}`;
    const p = x.target != null ? pictures[x.target] : null;
    if (app != null) {
      const to = makeAddress(app, x.mark);
      if (p && p.src && !/^facet:slot$/.test(p.src))
        return `- ${x.mark}: ${what}, in place of the ${p.tag === 'video' ? 'video' : 'picture'} at "${p.src}". Write "${to}" in place of that address wherever the app writes it (its data or its code), and keep the element showing it${x.kind === 'video' && p.tag !== 'video' ? ', made a <video autoPlay muted loop playsInline> sized and placed as the picture was' : ''}.`;
      if (p && !p.src)
        return `- ${x.mark}: ${what}, for the ${p.tag === 'video' ? 'video' : 'picture'} the app shows ${p.kind === 'empty' ? 'with no src now' : 'there'}${p.at ? ` (written in ${p.at.split(':')[0]}${p.cls ? `, class "${flat(p.cls, 60)}"` : ''}${p.alt ? `, alt "${flat(p.alt, 80)}"` : ''})` : ''}. Give it the src "${to}", written where its src comes from (the data, or the code), with alt text "${flat(x.alt, 120)}".`;
      if (p)
        return `- ${x.mark}: ${what}, in the empty spot "facet:slot"${p.alt ? ` for "${flat(p.alt, 80)}"` : ''}${p.id?.startsWith('data:') ? ` (the data's ${p.id.slice(5)})` : ''}. Write "${to}" there in its place.`;
      return x.kind === 'video'
        ? `- ${x.mark}: ${what} (${x.ar}), in a new spot. Where it goes, show a <video autoPlay muted loop playsInline> whose src is "${to}", written in the data, in the entry for what it shows.`
        : `- ${x.mark}: ${what} (${x.ar}${x.size ? `, shown ${x.size}` : ''}), in a new spot. Where it goes, show an <img> whose src is "${to}", written in the data, in the entry for what it shows, ${x.alt ? `with alt text "${flat(x.alt, 120)}"` : 'with alt="" (it only sets the scene)'}.`;
    }
    if (p && (x.kind === 'image' || p.tag === 'video'))
      return `- ${x.mark}: ${what}, in place of the ${p.tag === 'video' ? 'video' : 'picture'} ${tag(p)}. Keep that element where it is (or move or resize it if the request asks) and add ${MAKE}="${x.mark}" to it.`;
    if (p)
      return `- ${x.mark}: ${what}, in place of the picture ${tag(p)}. Replace it with <video ${MAKE}="${x.mark}" autoplay muted loop playsinline></video> (no src: the studio adds it), sized and placed as the picture was.`;
    return x.kind === 'video'
      ? `- ${x.mark}: ${what} (${x.ar}), in a new spot. Where it goes, write <video ${MAKE}="${x.mark}" autoplay muted loop playsinline></video> (no src: the studio adds it).`
      : `- ${x.mark}: ${what} (${x.ar}), in a new spot. Where it goes (each place, when it's one picture shown in more than one, as a logo is in the header and the footer), write <img src="facet:slot" ${MAKE}="${x.mark}" alt="${flat(x.alt, 120)}">.`;
  });
  let out = lines.join('\n');
  while (out.length > MAX_MAKING && lines.length > 1)
    out = (lines.pop(), lines.join('\n'));
  return out.slice(0, MAX_MAKING);
}
