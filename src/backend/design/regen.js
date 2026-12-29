import {
  creditsFor,
  defaultModel,
  imageTool,
  nearestRatio,
  settingsFor,
  TRANSPARENT_IMAGE,
} from '../../../server/models.js';

/* A new picture for one of a page's images (the Design tab's Regenerate):
   one picture, in the image's shape, from what it should show and, when
   asked, the picture there now. The popover prices it and the canvas runs
   it from these, so the price shown is the one the server quotes. */

/** Whether `model` can start from a picture. */
export const takesPicture = (model) => (model?.images ?? 0) > 0;

/** Whether `model` can draw on a clear background (GPT Image). */
export const drawsClear = (model) => !!model?.transparent && !imageTool(model);

/** The model a transparent picture is made again with: GPT Image 2.6 Flare,
    as for any transparent PNG (server/models.js). */
export const CLEAR_MODEL = TRANSPARENT_IMAGE;

/** The model Regenerate starts on: the image model last used here
    (`last`), else the default image model (Nano Banana 3.0, which draws on
    transparency too); for a transparent picture, that one only when it
    draws transparency, else GPT Image 2.6 Flare; always one of `models`
    (those the server runs). */
export function regenModel(models, { last, clear } = {}) {
  const pick = (id) => models.find((m) => m.id === id);
  const usual = pick(last) || pick(defaultModel('image').id);
  if (clear && !drawsClear(usual))
    return pick(CLEAR_MODEL) || models.find(drawsClear) || usual || models[0];
  return usual || models[0];
}

/** The shape a picture has where it is, [w, h], from the frame's `computed`:
    an SVG image's box, a page's box, else the picture's own size. */
export function pictureShape(computed) {
  const fits = (b) => b?.[2] > 0 && b?.[3] > 0;
  if (fits(computed?.bbox)) return computed.bbox.slice(2);
  if (fits(computed?.rect)) return computed.rect.slice(2);
  return computed?.natural || [0, 0];
}

/** The run's settings: one picture (it takes one image's place), at the
    ratio nearest the image's `w` × `h`, on a clear background when it's
    a transparent one and the model can draw that, and at resolution `res`
    when given (an agent's picture for a small spot: the model's least). */
export const regenSettings = (model, w, h, clear = false, res = null) => ({
  ...settingsFor(model, {
    ...(model.ar?.length && w > 0 && h > 0
      ? { ar: nearestRatio(model.ar, w, h) }
      : {}),
    ...(res ? { res } : {}),
    n: 1,
  }),
  ...(clear && drawsClear(model) ? { background: 'transparent' } : {}),
});

/** The reference the run sends: the picture there now (`ref`, a library
    file's ID), when it starts from it and the model takes one. */
export const regenRefs = (model, ref, fromPicture) =>
  fromPicture && ref && takesPicture(model) ? [ref] : [];

/** What the model is asked. Starting from the picture there now, it's told
    to redraw it as described: given a description alone, models hand the
    same picture back. A transparent one is a subject with no backdrop. */
export const regenPrompt = (prompt, starts, clear = false) =>
  (starts
    ? `Redraw this picture as described below. Change everything the description changes; keep its style and framing where it doesn't say.\n\n${prompt}`
    : prompt) +
  (clear
    ? '\n\nThe subject alone on a transparent background, with no backdrop, floor or shadow.'
    : '');

/** The most it costs, in cents, as the server's quote works it out. */
export const regenCost = (
  model,
  { w, h, ref, fromPicture, prompt = '', clear = false, res = null },
) => {
  const refs = regenRefs(model, ref, fromPicture);
  const keep = clear && drawsClear(model);
  return creditsFor(model, {
    ...regenSettings(model, w, h, keep, res),
    refs: refs.length,
    chars: regenPrompt(prompt, refs.length > 0, keep).length,
  });
};

/** Whether the picture at `url` is a transparent PNG (a cutout): enough of
    it clear to matter. Null when it can't be read. */
export async function isClearPicture(url) {
  if (!url) return null;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const S = 64;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data;
    let clear = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 200) clear++;
    // A cutout leaves its edges and background clear; a photo with a few
    // soft pixels isn't one.
    return clear / (S * S) > 0.03;
  } catch {
    return null;
  }
}

const UNSAID = new Set(['script', 'style', 'noscript', 'template', 'svg']);
/** The words around picture `el` on its page, for Claude's ideas: the
    page's title and the text of the part it's in (its section, else the
    nearest box with something to say), at most `max` characters. */
export function wordsAround(el, max = 600) {
  const doc = el?.ownerDocument;
  if (!doc) return '';
  // Its text, a space between each element's (headings and paragraphs
  // written together don't run into each other).
  const words = (n) => {
    const out = [];
    const walk = (x) => {
      for (const c of x.childNodes) {
        if (c.nodeType === 3) out.push(c.nodeValue);
        else if (c.nodeType === 1 && !UNSAID.has(c.localName)) walk(c);
      }
    };
    walk(n);
    return out.join(' ').replace(/\s+/g, ' ').trim();
  };
  let box =
    el.closest('section, header, footer, article, aside') || el.parentElement;
  while (box?.parentElement && box !== doc.body && words(box).length < 40)
    box = box.parentElement;
  const title = (doc.title || doc.querySelector?.('h1')?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const near = box ? words(box) : '';
  return [title && `Page: ${title}`, near && `Near it: ${near}`]
    .filter(Boolean)
    .join('\n')
    .slice(0, max);
}

/** The alt a library picture `a` gets on a page: its name without the
    file's extension ({} when there's none, as for a pasted link). */
export const pictureAlt = (a) => {
  const alt = String(a?.name || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .trim()
    .slice(0, 120);
  return alt ? { alt } : {};
};
