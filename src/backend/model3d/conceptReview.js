import {
  bakeModel,
  forwardOf,
  layoutViews,
  shapeSheetOf,
  sheetOf,
  SHEET,
  VIEWS,
} from './repaint.js';
import {
  alikeOf,
  backgroundOf,
  compareShapes,
  CONCEPT_MOST,
  figureMask,
  figuresOf,
  normalShape,
  viewLine,
  VIEW_LABELS,
  VIEW_ORDER,
  viewNames,
} from './concept.js';

/* The review of a model against its concept (concept.js), in the page: the
   concept read and its views found, the model drawn from the same sides
   at one scale (repaint.js's sheet: front, its right, back, its left), and
   one picture of both, the concept's views in a row over the model's, each
   pair the same height, with how alike each is. The agent sees it at every
   check (review.jpg); Part › Concept shows it to the person. */

const loadImage = (url) =>
  new Promise((ok, no) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = () =>
      no(new Error('The concept picture couldn’t be loaded.'));
    img.src = url;
  });

const pixelsOf = (source, w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0, w, h);
  return { canvas: c, px: g.getImageData(0, 0, w, h).data };
};

/** The concept at `url`: its pixels (at most CONCEPT_MOST on a side),
    whether its background is plain, and its views left to right, each
    { name, box }. With no plain background, the whole picture is one view,
    its front, with no outline to compare. */
export async function readConcept(url) {
  const img = await loadImage(url);
  const k = Math.min(
    1,
    CONCEPT_MOST / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const w = Math.max(1, Math.round(img.naturalWidth * k)),
    h = Math.max(1, Math.round(img.naturalHeight * k));
  const { canvas, px } = pixelsOf(img, w, h);
  const bg = backgroundOf(px, w, h);
  const mask = figureMask(px, w, h, bg);
  const figures = bg ? figuresOf(mask, w, h) : [];
  if (!figures.length)
    return {
      w,
      h,
      canvas,
      px,
      mask,
      plain: false,
      views: [{ name: 'front', box: { x0: 0, y0: 0, x1: w, y1: h } }],
    };
  const names = viewNames(figures.length);
  const views = figures
    .slice(0, names.length)
    .map((box, i) => ({ name: names[i], box }));
  return { w, h, canvas, px, mask, plain: true, views };
}

/** A figure cut out of `canvas` by `mask` (`w` wide) in `box`, on nothing: a canvas. */
function cutOut(canvas, mask, w, box) {
  const bw = box.x1 - box.x0,
    bh = box.y1 - box.y0;
  const c = document.createElement('canvas');
  c.width = bw;
  c.height = bh;
  const g = c.getContext('2d');
  g.drawImage(canvas, box.x0, box.y0, bw, bh, 0, 0, bw, bh);
  const d = g.getImageData(0, 0, bw, bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++)
      if (!mask[(box.y0 + y) * w + box.x0 + x])
        d.data[(y * bw + x) * 4 + 3] = 0;
  g.putImageData(d, 0, 0);
  return c;
}

/** The box of what's white in `px` (a white-on-black sheet) inside `rect`. */
function shapeBox(px, W, rect) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -1,
    y1 = -1;
  for (let y = rect.y; y < rect.y + rect.h; y++)
    for (let x = rect.x; x < rect.x + rect.w; x++)
      if (px[(y * W + x) * 4] > 127) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x >= x1) x1 = x + 1;
        if (y >= y1) y1 = y + 1;
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** The model as it stands now, drawn from its four sides (repaint.js):
    for each, { name, box, mask, colour } on the sheet's pixels. */
async function modelViews(root) {
  const baked = bakeModel(root);
  try {
    if (!baked.length) return null;
    const views = layoutViews(baked, forwardOf(root));
    const shape = await shapeSheetOf(baked, views);
    const colour = await sheetOf(baked, views);
    const W = SHEET.width,
      H = SHEET.height;
    const [s, c] = await Promise.all([
      createImageBitmap(shape),
      createImageBitmap(colour.blob),
    ]);
    const sp = pixelsOf(s, W, H).px;
    const cp = pixelsOf(c, W, H);
    const mask = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) mask[p] = sp[p * 4] > 127 ? 1 : 0;
    const out = {};
    views.forEach((v, i) => {
      if (!VIEWS[i]) return;
      const box = shapeBox(sp, W, v.rect);
      if (box) out[VIEWS[i]] = { box };
    });
    return { W, H, mask, canvas: cp.canvas, px: cp.px, views: out };
  } finally {
    for (const b of baked) b.geometry.dispose();
  }
}

/** The review of `root` against `concept` (readConcept's): `body` when
    it's a character. Each of the concept's views beside the model from the
    same side ({ name, alike, words }; a profile drawn facing the other way
    than a turnaround draws it is matched as it's drawn), the picture of
    them (a JPEG, `width` wide) and a line for each. */
export async function reviewOf(
  root,
  concept,
  { body = false, width = 1280 } = {},
) {
  const model = await modelViews(root);
  if (!model) return null;
  const shapeOf = (src, box) =>
    src === 'model'
      ? normalShape(model.mask, model.W, box, model.px)
      : normalShape(concept.mask, concept.w, box, concept.px);
  const pairs = [];
  const used = new Set();
  for (const v of concept.views) {
    let name = v.name;
    const cs = concept.plain ? shapeOf('concept', v.box) : null;
    // A side view is the side it matches, whichever way it was drawn.
    if (
      cs &&
      (name === 'right' || name === 'left') &&
      model.views.right &&
      model.views.left
    ) {
      const r = alikeOf(cs, shapeOf('model', model.views.right.box));
      const l = alikeOf(cs, shapeOf('model', model.views.left.box));
      name =
        l > r + 0.02 && !used.has('left')
          ? 'left'
          : r > l + 0.02 && !used.has('right')
            ? 'right'
            : name;
    }
    if (used.has(name) || !model.views[name]) continue;
    used.add(name);
    // (Kept on the concept: its corner in the view shows it as this side.)
    v.side = name;
    const ms = shapeOf('model', model.views[name].box);
    const cmp = cs
      ? compareShapes(cs, ms, { body })
      : { alike: null, words: [] };
    pairs.push({ name, box: v.box, model: model.views[name].box, ...cmp });
  }
  pairs.sort((a, b) => VIEW_ORDER.indexOf(a.name) - VIEW_ORDER.indexOf(b.name));
  if (!pairs.length) return null;

  // The picture: the concept's views over the model's, each pair the same height.
  const cols = pairs.length;
  const colW = Math.floor(width / cols);
  const label = 30,
    tall = Math.round(Math.min(420, colW * 1.6)),
    pad = 12;
  const height = 2 * (tall + label) + pad;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e8e6';
  g.fillRect(0, 0, width, height);
  g.font = '600 15px -apple-system, "SF Pro Text", system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const modelCut = (box) => cutOut(model.canvas, model.mask, model.W, box);
  pairs.forEach((p, i) => {
    const conceptImg = concept.plain
      ? cutOut(concept.canvas, concept.mask, concept.w, p.box)
      : (() => {
          const k = document.createElement('canvas');
          k.width = p.box.x1 - p.box.x0;
          k.height = p.box.y1 - p.box.y0;
          k.getContext('2d').drawImage(
            concept.canvas,
            p.box.x0,
            p.box.y0,
            k.width,
            k.height,
            0,
            0,
            k.width,
            k.height,
          );
          return k;
        })();
    const modelImg = modelCut(p.model);
    // One height for both, narrowed together when either is too wide.
    const room = colW - 2 * pad;
    const hmax = tall - 2 * pad;
    let kc = hmax / conceptImg.height,
      km = hmax / modelImg.height;
    const over = Math.max(
      (conceptImg.width * kc) / room,
      (modelImg.width * km) / room,
      1,
    );
    ((kc /= over), (km /= over));
    const x = i * colW;
    const put = (img, k, top) => {
      const w = img.width * k,
        h = img.height * k;
      g.drawImage(img, x + (colW - w) / 2, top + pad + (hmax - h), w, h);
    };
    put(conceptImg, kc, 0);
    put(modelImg, km, tall + label + pad);
    g.fillStyle = '#1d1d1f';
    g.fillText(
      `Concept · ${VIEW_LABELS[p.name]}`,
      x + colW / 2,
      tall + label / 2,
    );
    g.fillText(
      `Model · ${VIEW_LABELS[p.name]}${p.alike != null ? ` · ${Math.round(p.alike * 100)}% alike` : ''}`,
      x + colW / 2,
      2 * tall + label + pad + label / 2,
    );
    if (i) {
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(x, 0, 1, height);
    }
  });
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, tall + label + pad / 2, width, 1);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.84));
  const views = pairs.map(({ name, alike, words }) => ({ name, alike, words }));
  return {
    blob,
    views,
    lines: views.map((v) =>
      v.alike == null
        ? `${VIEW_LABELS[v.name]}: no plain background, so compare it by eye`
        : viewLine(v.name, v),
    ),
  };
}

/** Each of the concept's views cut out (for the view's corner), by name. */
export function conceptCuts(concept) {
  const out = {};
  for (const v of concept.views) {
    const name = v.side || v.name;
    if (!concept.plain) {
      out[name] = concept.canvas.toDataURL('image/jpeg', 0.85);
      continue;
    }
    out[name] = cutOut(
      concept.canvas,
      concept.mask,
      concept.w,
      v.box,
    ).toDataURL('image/png');
  }
  return out;
}
