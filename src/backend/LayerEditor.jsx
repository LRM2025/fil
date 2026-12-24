import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { settingsFor } from './media.jsx';
import {
  LAYERS_MODEL,
  LAYERS_PROMPT,
  MAX_LAYERS,
  TRANSPARENT_IMAGE,
  nearestRatio,
} from '../../server/models.js';
import * as T from './imageTools.js';
import * as M from './layerMotion.js';
import { renderVideo, videoSize, videoFit } from './layerVideo.js';
import LayerTimeline from './LayerTimeline.jsx';
import {
  ToolFrame,
  useFit,
  loadImage,
  fileOf,
  RunChips,
  GoButton,
  useModel,
} from './ImageTools.jsx';
import {
  Section,
  Field,
  IconBtn,
  Seg,
  Select,
  ColorRow,
  TextField,
} from './design/designFields.jsx';
import { FontField, MissingFonts } from './design/FontPicker.jsx';
import { useMissingFonts } from './localFonts.js';
import { fontsReady, useFonts } from './fontLoader.js';
import EffectsSection from './EffectsSection.jsx';
import { cssOf, effectsOf, hasPixels, pixelList } from './effects.js';
import {
  CANVAS_FILTER,
  drawFiltered,
  filterSteps,
  layerCanvas,
} from './canvasFilter.js';
import { canPixels, fxCopy, fxPixels } from './fxRender.js';
import {
  blankMask,
  cachedMask,
  copyMask,
  cutBy,
  invertMask,
  maskAt,
  maskSize,
  paintMask,
  putMask,
  readMask,
} from './layerMasks.js';

/* The image editor's Layers: the picture as layers to move and change, as
   in an image editor, laid out as the Design tab is: the layers on the
   left, the picture in the middle, the selected layer's inspector on the
   right. Split it into its layers (Seedream 5.0 Pro finds each element and
   lifts it onto its own layer, the scene behind them kept as a
   background), then move, resize and turn them (snapping to the picture
   and to each other, with guides), flip, align, arrange, hide, lock,
   rename, duplicate and delete them; pick several (⇧) and group them
   (⌘G), as in Figma; blend them, give them effects (light, colour,
   blur, grain, shadows: EffectsSection.jsx); add text, pictures, brush strokes and new
   elements made on transparency; erase from them; change a layer by
   describing it; and finally make a new picture of the whole composition,
   keep it as it is, or download it. Under the picture, a timeline makes it
   a video, each layer going from where it started to where it was put
   (LayerTimeline.jsx), exported as an MP4. The composition is kept on the
   image's node (`setup.layers`, WorkspaceCanvas layerHost), so it opens
   again as it was left (the node's picture shows a Layers badge), and a
   picture made of it joins the image's grid. */

const uid = () => crypto.randomUUID().slice(0, 8);
const TOOLS = [
  ['move', 'Move', 'V', 'pointer'],
  ['hand', 'Hand', 'H', 'hand'],
  ['text', 'Text', 'T', 'type'],
  ['brush', 'Brush', 'B', 'brush'],
  ['eraser', 'Eraser', 'E', 'eraser'],
  ['mask', 'Mask', 'M', 'layer-mask'],
];
const PAINT = new Set(['brush', 'eraser', 'mask']);
const CORNERS = ['nw', 'ne', 'se', 'sw'],
  EDGES = ['n', 'e', 's', 'w'];
const SWATCHES = [
  '#ffffff',
  '#111111',
  '#f5c542',
  '#ff6b4a',
  '#e8453c',
  '#5b8cff',
  '#2ec27e',
  '#b36bff',
];
const RUN_LABEL = {
  split: 'Splitting into layers…',
  element: 'Making',
  change: 'Changing',
  compose: 'Making the composition…',
};
const RUN_WHAT = {
  split: 'This split',
  element: 'The new layer',
  change: 'The change',
  compose: 'The picture',
};
// How a run that won't land ends.
const ENDED = ['failed', 'nsfw', 'canceled', 'cancelled', 'unknown'];
/* While a split runs (about a minute), the picture comes apart into a
   stack of sheets, one more every few seconds, and says what it's at. */
const SPLIT_STEPS = [
  [0, 'Looking at the picture'],
  [6, 'Finding each element'],
  [16, 'Lifting them onto their own layers'],
  [32, 'Filling in what’s behind them'],
  [50, 'Almost there'],
  [150, 'Still working: a big picture can take a few minutes'],
];
const MAX_SHEETS = 5,
  SHEET_EVERY = 6;
const clock = (sec) =>
  `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
// Most text a layer holds, and most steps undo keeps.
const MAX_TEXT = 2000,
  MAX_UNDO = 60;
// How near a moved layer's edge comes to a line before it snaps, in
// screen pixels; how much of the stage the picture fills when fitted; and
// the closest and furthest zoom, in screen pixels to each of its own.
const SNAP = 6,
  FIT = 0.92,
  ZOOM_MIN = 0.05,
  ZOOM_MAX = 32;
const WEIGHTS = [
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Extra bold'],
  [900, 'Black'],
];
const ALIGNS = [
  ['left', 'al-l', 'Align left'],
  ['center', 'al-c', 'Align centre'],
  ['right', 'al-r', 'Align right'],
  ['top', 'al-t', 'Align top'],
  ['middle', 'al-m', 'Align middle'],
  ['bottom', 'al-b', 'Align bottom'],
];
const ARRANGE = [
  ['front', 'front', 'Bring to front', '⇧⌘]'],
  ['forward', 'arrow-u', 'Bring forward', '⌘]'],
  ['backward', 'arrow-d', 'Send backward', '⌘['],
  ['back', 'back', 'Send to back', '⇧⌘['],
];
const KEYS = [
  ['V', 'Move'],
  ['H or Space', 'Pan'],
  ['T', 'Text'],
  ['B / E', 'Brush, eraser'],
  ['M', 'Paint a mask'],
  ['⇧ click', 'Pick more'],
  ['⌘G / ⇧⌘G', 'Group, ungroup'],
  ['⌥ drag', 'Copy as you move'],
  ['⇧ drag', 'Straight, or any shape'],
  ['⌘ drag', 'Without snapping'],
  ['⌘J', 'Duplicate'],
  ['⌘ scroll', 'Zoom'],
];
const num = (v, d = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : d;
};
const fmt = (n) => String(Math.round(n * 10) / 10);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/* Where each picture's pixels show (imageTools alphaBox) and its
   see-through mask, by link: read once, from a small copy. */
const lookCache = new Map();
const NO_LOOK = { box: [0, 0, 1, 1], mask: null };
function useLooks(urls) {
  const [, bump] = useState(0);
  useEffect(() => {
    let on = true;
    for (const url of urls) {
      if (!url || lookCache.has(url)) continue;
      lookCache.set(url, null);
      loadImage(url)
        .then((img) => {
          const k = Math.min(
            1,
            256 / Math.max(img.naturalWidth, img.naturalHeight),
          );
          const w = Math.max(1, Math.round(img.naturalWidth * k)),
            h = Math.max(1, Math.round(img.naturalHeight * k));
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const px = ctx.getImageData(0, 0, w, h).data;
          const a = new Uint8Array(w * h);
          for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
          lookCache.set(url, { box: T.alphaBox(px, w, h), mask: { w, h, a } });
        })
        .catch(() => lookCache.set(url, NO_LOOK))
        .finally(() => on && bump((n) => n + 1));
    }
    return () => {
      on = false;
    };
  }, [urls.join('|')]);
  return (url) => lookCache.get(url) || NO_LOOK;
}

/* A text layer's size in the composition's pixels, measured as it's drawn
   when the composition is flattened. */
const measurer =
  typeof document !== 'undefined'
    ? document.createElement('canvas').getContext('2d')
    : null;
const LINE = 1.15;
const fontCss = (it) => `${it.weight || 700} ${it.size}px ${T.fontOf(it.font)}`;
/** The fonts composition `comp`'s text layers are set in. */
const textFonts = (comp) => [
  ...new Set(
    (comp?.items || [])
      .filter((it) => it.type === 'text')
      .map((it) => T.fontName(it.font)),
  ),
];
/** Those fonts ready to draw with, at each weight its layers use. */
const textFontsReady = (comp) => {
  const texts = (comp?.items || []).filter((it) => it.type === 'text');
  return fontsReady(textFonts(comp), {
    weights: [...new Set(texts.map((it) => it.weight || 700))],
  });
};
function textBox(it) {
  const lines = String(it.text || ' ').split('\n');
  let w = 0;
  if (measurer) {
    measurer.font = fontCss(it);
    for (const l of lines)
      w = Math.max(w, measurer.measureText(l || ' ').width);
  } else w = it.size * 0.6 * Math.max(...lines.map((l) => l.length));
  return {
    x: it.x,
    y: it.y,
    w: Math.max(it.size * 0.4, w),
    h: lines.length * it.size * LINE,
  };
}
// The frame a layer turns about: a picture's own, text's words.
const frameOf = (it) => (it.type === 'text' ? textBox(it) : it);

/** A brush stroke `st` drawn on `ctx`, each of its points through `map`,
    its width `k` times its own. */
function paint(ctx, st, map = (p) => p, k = 1) {
  ctx.save();
  ctx.globalAlpha = st.opacity ?? 1;
  ctx.strokeStyle = ctx.fillStyle = st.color;
  ctx.lineWidth = st.size * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  const pts = st.pts.map(map);
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(...pts[0]);
    for (const p of pts.slice(1)) ctx.lineTo(...p);
    ctx.stroke();
  }
  ctx.restore();
}

/** Layers `items` of composition `comp` drawn on `ctx` (in the
    composition's pixels, `s` canvas pixels to each): each shown, bottom to
    top, turned, flipped, blended and with its effects as the stage shows
    it. `imgOf` gives a picture layer's loaded image. */
function drawItems(ctx, comp, items, imgOf, s) {
  for (const it of items) {
    if (T.isHidden(comp, it)) continue;
    const img = it.type === 'image' ? imgOf(it) : null;
    if (it.type === 'image' && !img) continue;
    const mask = img && it.mask && !it.mask.off ? imgOf(it, true) : null;
    const f = frameOf(it);
    ctx.save();
    ctx.globalAlpha = it.opacity ?? 1;
    ctx.globalCompositeOperation =
      it.blend && it.blend !== 'normal' ? it.blend : 'source-over';
    // Flipped, or (in the video) on the way over.
    const sx = it.sx ?? (it.flipX ? -1 : 1),
      sy = it.sy ?? (it.flipY ? -1 : 1);
    // Its effects: a picture's pixels made as large as they're drawn, then
    // the layer's own as a filter (in the canvas's own pixels, so its
    // shadows are turned and flipped with it, as the stage's CSS does).
    const fx = effectsOf(it);
    const pix = img && hasPixels(fx) ? pictureFx(img, fx, f.w, f.w * s) : null;
    const css = cssOf(fx, {
      k: s,
      rot: it.rot || 0,
      flipX: sx < 0,
      flipY: sy < 0,
      pixels: !!pix || (it.type === 'image' && canPixels()),
    });
    if (css && CANVAS_FILTER) ctx.filter = css;
    // A canvas with no filter (Safari's): the layer by itself on one of its
    // own, so its effects can be made by hand. Words get room for their marks
    // past their box.
    const steps = css && !CANVAS_FILTER ? filterSteps(css) : null;
    const alone =
      steps &&
      layerCanvas(
        ctx,
        T.turnedBox(f, f, it.rot || 0),
        it.type === 'text' ? it.size : 1,
        steps,
      );
    if (steps && !alone) {
      ctx.restore();
      continue;
    }
    const g = alone ? alone.ctx : ctx;
    g.translate(f.x + f.w / 2, f.y + f.h / 2);
    if (it.rot) g.rotate((it.rot * Math.PI) / 180);
    if (sx !== 1 || sy !== 1)
      g.scale(
        Math.sign(sx || 1) * Math.max(1e-3, Math.abs(sx)),
        Math.sign(sy || 1) * Math.max(1e-3, Math.abs(sy)),
      );
    if (mask) {
      // Cut by its mask, at the size it's drawn, before its own effects.
      const iw = img.naturalWidth || img.width,
        ih = img.naturalHeight || img.height;
      const w = Math.max(1, Math.round(Math.min(iw, f.w * s))),
        h = Math.max(1, Math.round((w * f.h) / f.w));
      const from = pix
        ? [pix.img, pix.sx, pix.sy, pix.sw, pix.sh]
        : [img, 0, 0, iw, ih];
      g.drawImage(cutBy(...from, mask, w, h), -f.w / 2, -f.h / 2, f.w, f.h);
    } else if (pix)
      g.drawImage(
        pix.img,
        pix.sx,
        pix.sy,
        pix.sw,
        pix.sh,
        -f.w / 2,
        -f.h / 2,
        f.w,
        f.h,
      );
    else if (img) g.drawImage(img, -f.w / 2, -f.h / 2, f.w, f.h);
    else {
      g.font = fontCss(it);
      g.fillStyle = it.color || '#fff';
      g.textBaseline = 'top';
      g.textAlign = it.align || 'left';
      const x =
        it.align === 'center' ? 0 : it.align === 'right' ? f.w / 2 : -f.w / 2;
      String(it.text || '')
        .split('\n')
        .forEach((l, i) =>
          g.fillText(
            l,
            x,
            -f.h / 2 + i * it.size * LINE + it.size * (LINE - 1) * 0.5,
          ),
        );
    }
    if (alone) drawFiltered(ctx, alone, steps);
    ctx.restore();
  }
}
/** Picture `img`'s pixel effects `fx` (fxRender.js) for a layer `fw` of
    the composition's pixels wide, drawn `dw` pixels wide (no larger than
    the picture), or null. */
function pictureFx(img, fx, fw, dw) {
  const iw = img.naturalWidth || img.width,
    ih = img.naturalHeight || img.height;
  const w = Math.max(1, Math.round(Math.min(iw, dw)));
  return fxPixels(img, fx, {
    w,
    h: Math.max(1, Math.round((w * ih) / iw)),
    k: w / Math.max(1, fw),
  });
}
/** Each shown picture layer's image, loaded (id → image), and its mask's
    (`mask:` id → canvas). `maskOf` gives a mask's link. */
async function imagesOf(comp, urlOf, maskOf) {
  const list = comp.items.filter(
    (it) => it.type === 'image' && !T.isHidden(comp, it) && urlOf(it),
  );
  const cut = list.filter((it) => it.mask && !it.mask.off && maskOf(it));
  const [imgs, masks] = await Promise.all([
    Promise.all(list.map((it) => loadImage(urlOf(it)))),
    Promise.all(cut.map((it) => readMask(maskOf(it), loadImage))),
  ]);
  return new Map([
    ...list.map((it, i) => [it.id, imgs[i]]),
    ...cut.map((it, i) => ['mask:' + it.id, masks[i]]),
  ]);
}
/** The composition drawn at its own size (up to `max` pixels a side), as a
    canvas. `urlOf` gives a picture layer's link, `maskOf` its mask's. */
async function flatten(comp, urlOf, maskOf, max = 4096) {
  const s = Math.min(1, max / Math.max(comp.w, comp.h));
  const c = document.createElement('canvas');
  c.width = Math.round(comp.w * s);
  c.height = Math.round(comp.h * s);
  const ctx = c.getContext('2d');
  ctx.scale(s, s);
  const [imgs] = await Promise.all([
    imagesOf(comp, urlOf, maskOf),
    textFontsReady(comp),
  ]);
  drawItems(
    ctx,
    comp,
    comp.items,
    (it, mask) => imgs.get(mask ? 'mask:' + it.id : it.id),
    s,
  );
  return c;
}

/** A layer as it's saved: no local link, sizes rounded (a node holds a
    few kilobytes). */
const r2 = (n) => Math.round(n * 100) / 100;
function compact(it) {
  const { local, ...out } = it;
  for (const k of ['x', 'y', 'w', 'h', 'size'])
    if (typeof out[k] === 'number') out[k] = r2(out[k]);
  // A mask with no file of its own yet waits, as a layer does.
  if (out.mask) {
    const { local: _, ...mask } = out.mask;
    if (mask.asset) out.mask = mask;
    else delete out.mask;
  }
  return out;
}
function savedOf(c) {
  const { motion, ...out } = T.tidyGroups({
    ...c,
    // Only layers with a file of their own (one still uploading waits).
    items: c.items.filter((it) => it.type !== 'image' || it.asset).map(compact),
  });
  // Its video: starts and bars of the layers kept, settings not default.
  const m = M.savedMotion(motion, out.items);
  return m ? { ...out, motion: m } : out;
}

// How many pictures Add's menu shows before searching the library.
const RECENT_PICTURES = 6;

export default function LayerEditor({
  asset: opened,
  setup,
  active,
  rail,
  tabs,
  onClose,
  onShow,
}) {
  const host = setup.layers;
  // Opened on one of a composition's files (a split's layer), it's that
  // composition, of the picture it was made of.
  const [asset] = useState(() => {
    const kept = host.comp(opened);
    return (kept && kept.of !== opened.id && host.asset(kept.of)) || opened;
  });
  const { openMenu, toast } = useUI();
  const stage = useRef(),
    view = useRef(),
    frame = useRef(),
    drag = useRef(null),
    drawRef = useRef(null),
    fileInput = useRef(null),
    addInput = useRef(null),
    swapping = useRef(null),
    saveTimer = useRef(null),
    mounted = useRef(true);
  const [nat, setNat] = useState(null);
  const [comp, setComp] = useState(null);
  // The composition now, ahead of the next render.
  const compRef = useRef(null);
  const hist = useRef({ past: [], future: [], merge: null, at: 0 });
  const [, setTick] = useState(0);
  // What's picked: a layer, a group's layers, or any few (⇧).
  const [picks, setPicks] = useState([]);
  const sel = picks.length === 1 ? picks[0] : null;
  const setSel = (id) => setPicks(id ? [id] : []);
  // The group a double-click went into: its layers are picked one by one.
  const [inside, setInside] = useState(null);
  // The row a ⇧-click in the list picks from; the turn of several as
  // they're turned.
  const anchor = useRef(null);
  const [manyTurn, setManyTurn] = useState(null);
  const [tool, setTool] = useState('move');
  const [editing, setEditing] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState('');
  const [what, setWhat] = useState('');
  const [ask, setAsk] = useState('');
  const [splitWhat, setSplitWhat] = useState('');
  // The library's picker, open under the button it came from.
  const [picking, setPicking] = useState(null);
  const [finish, setFinish] = useState('');
  const [brush, setBrush] = useState({ color: '#ffffff', size: 0, opacity: 1 });
  const [eraserSize, setEraserSize] = useState(0);
  const [strokes, setStrokes] = useState([]);
  const [ready, setReady] = useState(null);
  const [dropAt, setDropAt] = useState(null);
  const [zoom, setZoom] = useState({ z: 1, x: 0, y: 0 });
  const [guides, setGuides] = useState([]);
  const [hud, setHud] = useState(null);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [cursor, setCursor] = useState(null);
  const [ratioLock, setRatioLock] = useState(true);
  const [downloading, setDownloading] = useState(false);
  // The timeline: open or folded; its playhead (seconds into the video,
  // while a frame of it shows; null shows the layers as they are), playing
  // or not; and an MP4 being made.
  const [tlOpen, setTlOpen] = useState(false);
  const [tm, setTm] = useState(null);
  const tmRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(null);
  const stopExport = useRef(false),
    alive = useRef(false);
  // Whether the editor is still here (set again when StrictMode mounts it
  // again).
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Erasing: each layer's newest pixels, until they're uploaded.
  const erased = useRef(new Map()),
    eraseQueue = useRef(Promise.resolve()),
    eraseTimer = useRef(null);
  // Painting a mask: how, the canvas being painted ({ id, url, canvas,
  // painting }) and each layer's newest, until they're uploaded.
  const [maskBrush, setMaskBrush] = useState({ hide: true, size: 0, soft: 50 });
  const [maskTick, setMaskTick] = useState(0);
  const maskWork = useRef(null),
    maskKept = useRef(new Map()),
    maskTimer = useRef(null);

  const put = (next) => {
    compRef.current = next;
    setComp(next);
  };
  // The picture's size, then the composition: as it was left, or new.
  useEffect(() => {
    let on = true;
    loadImage(asset.url)
      .then((img) => on && setNat([img.naturalWidth, img.naturalHeight]))
      .catch(() => on && setNat([1024, 1024]));
    return () => {
      on = false;
    };
  }, [asset.url]);
  useEffect(() => {
    if (!nat || comp) return;
    const kept = host.comp(asset);
    put(
      kept?.items?.length
        ? T.tidyGroups({ runs: [], ...kept })
        : T.newComp(asset, nat),
    );
  }, [nat]);
  const box = comp ? [comp.w, comp.h] : nat;
  // (Fitted to the stage above the timeline.)
  const fitted = useFit(view, box);
  // A file uploaded here shows from its local copy until the editor closes.
  const urlOf = (it) =>
    it.local || (it.asset === asset.id ? asset.url : host.url(it.asset));
  const maskOf = (it) =>
    it.mask?.local || (it.mask?.asset ? host.url(it.mask.asset) : null);
  // A running split's layers that have arrived so far.
  const splitRun = comp?.runs?.find((r) => r.kind === 'split');
  const splitJob = splitRun ? host.job(splitRun.job) : null;
  const got = splitJob?.files || [];
  const looks = useLooks(
    comp
      ? [
          ...comp.items.filter((it) => it.type === 'image').map(urlOf),
          ...got.map((a) => a.url),
        ]
      : [],
  );
  const boxOf = (url) => looks(url).box;
  // Text layers' fonts loaded, their boxes measured again once they are.
  useFonts(textFonts(comp), { weights: [400, 500, 600, 700, 800, 900] });
  // Its text's fonts that this computer doesn't have.
  const missingFonts = useMissingFonts(textFonts(comp));
  // Where a layer's pixels show in its upright frame, and around it as
  // it's turned.
  const seen = (it) =>
    it.type === 'text'
      ? textBox(it)
      : T.seenBox(it, T.flipBox(boxOf(urlOf(it)), it));
  const outer = (it) => T.turnedBox(seen(it), frameOf(it), it.rot || 0);

  /* ---------- changes, undo and saving ---------- */
  const save = (next) => host.save(asset, savedOf(next));
  const keep = (next) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      save(next);
    }, 400);
  };
  // What undo keeps of the composition: its layers, their groups and its
  // video.
  const snap = (c) => ({ items: c.items, groups: c.groups, motion: c.motion });
  /* A change to the composition: one step to undo, unless `record` is
     false or it's more of the same change (`merge`, a field scrubbed). */
  const change = (fn, { record = true, merge } = {}) => {
    const cur = compRef.current;
    if (!cur) return;
    const next = typeof fn === 'function' ? fn(cur) : fn;
    if (!next || next === cur) return;
    const h = hist.current,
      now = Date.now();
    const again = merge && h.merge === merge && now - h.at < 1500;
    if (record && !again) {
      h.past = [...h.past.slice(-MAX_UNDO), snap(cur)];
      h.future = [];
    }
    h.merge = merge || null;
    h.at = now;
    put(next);
    keep(next);
  };
  const setItems = (fn, opts) =>
    change((c) => ({ ...c, items: fn(c.items) }), opts);
  const patch = (id, p, { replace, ...opts } = {}) =>
    setItems(
      (items) =>
        items.map((it) =>
          it.id === id ? (replace ? p : { ...it, ...p }) : it,
        ),
      opts,
    );
  // A drag's changes, made as it moved: one step to undo, and saved.
  const record = (before) => {
    const h = hist.current;
    h.past = [...h.past.slice(-MAX_UNDO), before];
    h.future = [];
    h.merge = null;
    setTick((n) => n + 1);
    keep(compRef.current);
  };
  const step = (from, to) => {
    const cur = compRef.current;
    if (!cur || !from.length) return;
    to.push(snap(cur));
    const was = from.pop();
    const next = {
      ...cur,
      items: was.items,
      groups: was.groups,
      motion: was.motion,
    };
    hist.current.merge = null;
    put(next);
    keep(next);
  };
  const undo = () => step(hist.current.past, hist.current.future);
  const redo = () => step(hist.current.future, hist.current.past);
  // Saved as it's left: a change still waiting is saved now.
  useEffect(
    () => () => {
      mounted.current = false;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        if (compRef.current) save(compRef.current);
      }
    },
    [],
  );

  /* ---------- runs landing ---------- */
  useEffect(() => {
    if (!comp?.runs?.length) return;
    for (const run of comp.runs) {
      const j = host.job(run.job);
      // (Held back by the model's safety check, stopped, or never
      // confirmed: each is the end of the run.)
      if (ENDED.includes(j.status)) {
        toast(
          j.status === 'nsfw'
            ? `${RUN_WHAT[run.kind] || 'This'} was held back by the model’s safety check.`
            : j.error || 'That run didn’t finish.',
          { bad: true },
        );
        change(
          (c) => ({ ...c, runs: c.runs.filter((r) => r.job !== run.job) }),
          { record: false },
        );
      } else if (
        j.status === 'completed' &&
        j.files.length >= (j.expect || 1)
      ) {
        if (run.kind === 'compose') {
          setReady(j.files[0]);
          change(
            (c) => ({ ...c, runs: c.runs.filter((r) => r.job !== run.job) }),
            { record: false },
          );
        } else
          change((c) => {
            const next = T.landRun(c, run, j.files, uid);
            // The layers as split are where the video starts.
            return run.kind === 'split' ? M.withStart(next) : next;
          });
      }
    }
  });

  async function start(run, body) {
    setBusy(run.kind);
    try {
      const job = await host.start(asset, body);
      if (job)
        change(
          (c) => ({ ...c, runs: [...c.runs, { ...run, job, at: Date.now() }] }),
          { record: false },
        );
      return !!job;
    } finally {
      setBusy('');
    }
  }

  /* ---------- models and prices ---------- */
  const layersModel = setup.models.find((m) => m.layers) || LAYERS_MODEL;
  const splitCost = setup.costOf(layersModel, {});
  const flare = setup.models.find((m) => m.id === TRANSPARENT_IMAGE);
  const near = (m) =>
    comp && m?.ar ? nearestRatio(m.ar, comp.w, comp.h) || undefined : undefined;
  const flareSettings = flare
    ? settingsFor(flare, { n: 1, ar: near(flare), quality: 'medium' })
    : null;
  const flareCost = flare ? setup.costOf(flare, flareSettings) : null;
  const [model, setModel] = useModel(setup.models, setup.initialModel);
  const [picked, setPicked] = useState({});
  const composeSettings = settingsFor(model, {
    ...picked,
    n: 1,
    ar: near(model),
  });
  const composeCost = setup.costOf(model, composeSettings);
  const whyCompose = setup.whyNot(model, composeCost);
  const splitting = busy === 'split' || !!splitRun;
  // The split's time so far, ticking while it runs.
  const [now, setNow] = useState(() => Date.now());
  const [splitFrom] = useState(() => Date.now());
  useEffect(() => {
    if (!splitting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [splitting]);
  const splitSec = splitting
    ? Math.max(0, Math.round((now - (splitRun?.at || splitFrom)) / 1000))
    : 0;
  // The split's layers so far: Seedream answers with them all at once, then
  // each is placed and saved, and shows here as it arrives.
  const total = splitJob?.total || null;
  const sheets = Math.min(
    MAX_LAYERS + 1,
    Math.max(
      got.length,
      total || 0,
      Math.min(MAX_SHEETS, 1 + Math.floor(splitSec / SHEET_EVERY)),
    ),
  );
  const stepText = got.length
    ? `Layer ${got.length} of ${total || got.length}: ${got.at(-1).name || 'Layer'}`
    : total
      ? `Found ${total - 1} ${total === 2 ? 'layer' : 'layers'} and the background; placing them`
      : SPLIT_STEPS.filter(([t]) => splitSec >= t).at(-1)[1];
  // Layers that just arrived (a split's, an element, anything added) come
  // in one after another; they're new for a moment.
  const seenIds = useRef(null),
    freshTimer = useRef(null);
  const [fresh, setFresh] = useState(() => new Map());
  useEffect(() => {
    if (!comp) return;
    const ids = comp.items.map((it) => it.id);
    if (seenIds.current) {
      const added = ids.filter((id) => !seenIds.current.has(id));
      if (added.length) {
        setFresh(new Map(added.map((id, n) => [id, n])));
        clearTimeout(freshTimer.current);
        freshTimer.current = setTimeout(
          () => setFresh(new Map()),
          1600 + added.length * 90,
        );
      }
    }
    seenIds.current = new Set(ids);
  }, [comp?.items]);
  useEffect(() => () => clearTimeout(freshTimer.current), []);

  async function split() {
    if (!comp || splitting) return;
    const why = setup.whyNot(layersModel, splitCost);
    if (why) return toast(why, { bad: true });
    setZoom({ z: 1, x: 0, y: 0 });
    await start(
      { kind: 'split' },
      {
        model: layersModel,
        prompt: T.splitPrompt(splitWhat) || LAYERS_PROMPT,
        settings: {},
        refs: [asset.id],
        maxCents: splitCost,
      },
    );
  }
  async function element() {
    const text = what.replace(/\s+/g, ' ').trim();
    if (!text || !flare) return;
    const why = setup.whyNot(flare, flareCost);
    if (why) return toast(why, { bad: true });
    if (
      await start(
        { kind: 'element', name: text.slice(0, 40) },
        {
          model: flare,
          prompt: T.elementPrompt(text),
          settings: flareSettings,
          refs: [asset.id],
          fit: true,
          maxCents: flareCost,
        },
      )
    )
      setWhat('');
  }
  async function changeLayer(it) {
    const text = ask.replace(/\s+/g, ' ').trim();
    if (!text || !flare || !it.asset) return;
    const why = setup.whyNot(flare, flareCost);
    if (why) return toast(why, { bad: true });
    if (
      await start(
        { kind: 'change', target: it.id, name: it.name },
        {
          model: flare,
          prompt: T.changePrompt(text),
          settings: flareSettings,
          refs: [it.asset],
          fit: true,
          maxCents: flareCost,
        },
      )
    )
      setAsk('');
  }
  async function compose() {
    if (!comp || busy || whyCompose) return;
    setBusy('compose');
    try {
      const flat = await flatten(compRef.current, urlOf, maskOf);
      const file = await fileOf(flat, asset, 'composition', setup.fileMax);
      const up = await host.upload(file);
      if (!up) return;
      const job = await host.start(asset, {
        model,
        prompt: T.composePrompt(finish),
        settings: composeSettings,
        refs: [up.id],
        fit: model.provider === 'openai' ? true : undefined,
        maxCents: composeCost,
        grid: true,
      });
      if (job)
        change((c) => ({ ...c, runs: [...c.runs, { kind: 'compose', job }] }), {
          record: false,
        });
    } catch (e) {
      toast(e?.message || 'The composition couldn’t be made.', { bad: true });
    } finally {
      setBusy('');
    }
  }
  async function saveFlat() {
    if (!comp || busy) return;
    setBusy('save');
    try {
      const flat = await flatten(compRef.current, urlOf, maskOf);
      // The editor stays open, to go on from it.
      if (
        await host.keep(
          await fileOf(flat, asset, 'layers', setup.fileMax),
          asset,
        )
      )
        toast('Saved as a new picture beside this one.', { quiet: true });
    } catch (e) {
      toast(e?.message || 'The picture couldn’t be saved.', { bad: true });
    } finally {
      setBusy('');
    }
  }
  async function download() {
    if (!comp || downloading) return;
    setDownloading(true);
    try {
      const flat = await flatten(compRef.current, urlOf, maskOf);
      const blob = await new Promise((done) => flat.toBlob(done, 'image/png'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = T.madeName(asset, 'layers', 'png');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      toast(e?.message || 'The picture couldn’t be made.', { bad: true });
    } finally {
      setDownloading(false);
    }
  }

  /* ---------- the video ---------- */
  const starts = comp ? M.startsOf(comp) : new Map();
  const tracks = comp ? M.tracksOf(comp, starts) : [];
  const vlen = M.lengthOf(tracks);
  // A frame of the video shows (not while splitting, or with nothing to
  // move).
  const preview = tm != null && !!tracks.length && !splitting;
  // The middle of a layer's pixels, as shares of its unflipped frame: what
  // it turns about on its way.
  const pivot = (it) => {
    if (it.type === 'text') return [0.5, 0.5];
    const [x0, y0, x1, y1] = boxOf(urlOf(it));
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  };
  const motionOpts = { frame: frameOf, pivot };
  const seek = (t) => {
    setPlaying(false);
    tmRef.current = t;
    setTm(t);
  };
  function play() {
    if (playing) return setPlaying(false);
    if (!tracks.length) return;
    const from = tm == null || tm >= vlen - 0.01 ? 0 : tm;
    tmRef.current = from;
    setTm(from);
    setPlaying(true);
  }
  // Playing: the playhead goes on with the clock, and at the end the layers
  // show as they are.
  useEffect(() => {
    if (!playing) return;
    let raf,
      last = performance.now();
    const tick = (now) => {
      const t = (tmRef.current ?? 0) + (now - last) / 1000;
      last = now;
      if (t >= vlen) {
        tmRef.current = null;
        setTm(null);
        setPlaying(false);
        return;
      }
      tmRef.current = t;
      setTm(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, vlen]);
  // A new way for the layers to go (a sequence or a timing) plays, to be
  // seen; a duration or delay as it's typed doesn't.
  function preset(patch) {
    change((c) => ({ ...c, motion: M.withPreset(c.motion, patch) }), {
      merge:
        'dur' in patch
          ? 'motion-dur'
          : 'gap' in patch
            ? 'motion-gap'
            : undefined,
    });
    if (patch.seq || patch.ease) {
      tmRef.current = 0;
      setTm(0);
      setPlaying(true);
    }
  }
  const retime = (id, start, dur, d) =>
    change((c) => ({ ...c, motion: M.withTrack(c.motion, id, start, dur) }), {
      merge: d,
    });
  function startHere() {
    change((c) => M.withStart(c));
    seek(null);
    toast(
      'The layers as they are now are the start: move them to animate from here.',
    );
  }
  function pickLayer(id) {
    const x = find(id);
    if (!x) return;
    seek(null);
    setPicks([id]);
    setInside(x.g || null);
  }
  const mb = (n) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
  async function exportVideo(how) {
    const c = compRef.current;
    if (!c || exporting) return;
    const st = M.startsOf(c),
      tr = M.tracksOf(c, st),
      len = M.lengthOf(tr);
    if (!tr.length) return;
    seek(null);
    stopExport.current = false;
    setExporting({ pct: 0 });
    try {
      const [imgs] = await Promise.all([
        imagesOf(c, urlOf, maskOf),
        textFontsReady(c),
      ]);
      const make = (fit) =>
        renderVideo({
          w: c.w,
          h: c.h,
          length: len,
          fps: M.FPS,
          ...fit,
          draw: (ctx, t, s) =>
            drawItems(
              ctx,
              c,
              M.frameAt(c, tr, st, t, motionOpts),
              (it, mask) => imgs.get(mask ? 'mask:' + it.id : it.id),
              s,
            ),
          onProgress: (pct) => alive.current && setExporting({ pct }),
          stopped: () => stopExport.current || !alive.current,
        });
      // Kept on the canvas: made to fit the largest file kept (once more,
      // smaller, if the encoder went over).
      const limit =
        how === 'canvas' && Number.isFinite(setup.fileMax)
          ? setup.fileMax
          : null;
      const fit = limit ? videoFit(c.w, c.h, len, M.FPS, limit) : {};
      let blob = await make(fit);
      if (limit && blob.size > limit)
        blob = await make({
          max: Math.round(fit.max * 0.75),
          bitrate: Math.round((fit.bitrate * 0.6 * limit) / blob.size),
        });
      const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm';
      const file = new File([blob], T.madeName(asset, 'motion', ext), {
        type: blob.type,
      });
      if (how === 'canvas') {
        if (limit && file.size > limit)
          return toast(
            `This video is ${mb(file.size)}, more than Fil keeps in one file (${mb(limit)}). Download it instead.`,
            { bad: true },
          );
        await host.keep(file, asset);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      if (ext !== 'mp4')
        toast(
          'This browser could only make a WebM video. Chrome and Safari make MP4s.',
        );
    } catch (e) {
      if (e?.name !== 'AbortError')
        toast(e?.message || 'The video couldn’t be made.', { bad: true });
    } finally {
      if (alive.current) setExporting(null);
    }
  }

  /* ---------- adding layers ---------- */
  async function addPicture(src, name, assetId, local) {
    const c = compRef.current;
    let size = [c.w / 2, c.h / 2];
    try {
      const img = await loadImage(src);
      const s = Math.min(
        (c.w * 0.5) / img.naturalWidth,
        (c.h * 0.5) / img.naturalHeight,
        1,
      );
      size = [img.naturalWidth * s, img.naturalHeight * s];
    } catch {
      /* placed at half size */
    }
    const id = uid();
    setItems((items) => [
      ...items,
      {
        id,
        type: 'image',
        asset: assetId || null,
        local,
        name: name.slice(0, 60),
        x: (c.w - size[0]) / 2,
        y: (c.h - size[1]) / 2,
        w: size[0],
        h: size[1],
      },
    ]);
    setSel(id);
    pickTool('move');
    return id;
  }
  async function upload(file, name) {
    const local = URL.createObjectURL(file);
    const id = await addPicture(
      local,
      name || file.name.replace(/\.[a-z0-9]+$/i, ''),
      null,
      local,
    );
    const up = await host.upload(file);
    if (up) patch(id, { asset: up.id }, { record: false });
    else
      setItems((items) => items.filter((it) => it.id !== id), {
        record: false,
      });
  }
  /* A picture layer showing another picture, from the library or an upload,
     all else about it as it was: its place, turn, blend, effects and mask. */
  async function swapPicture(id, src, name, assetId, local) {
    const it = find(id);
    if (!it) return;
    let size = null;
    try {
      const img = await loadImage(src);
      size = [img.naturalWidth, img.naturalHeight];
    } catch {
      return toast('That picture couldn’t be read.', { bad: true });
    }
    // Named after what it shows, unless it was given a name of its own.
    const was = it.asset && host.asset(it.asset);
    const named =
      !it.name || (was && (was.name || '').slice(0, 60) === it.name);
    const { local: _, ...rest } = it;
    patch(
      id,
      {
        ...rest,
        ...T.swapFrame(it, seen(it), size[0], size[1]),
        ...(assetId ? { asset: assetId } : {}),
        ...(local ? { local } : {}),
        ...(named ? { name: name.slice(0, 60) } : {}),
      },
      { replace: true },
    );
  }
  async function swapUpload(id, file) {
    const it = find(id);
    if (!it) return;
    const local = URL.createObjectURL(file);
    await swapPicture(
      id,
      local,
      file.name.replace(/\.[a-z0-9]+$/i, ''),
      null,
      local,
    );
    const up = await host.upload(file);
    if (up) patch(id, { asset: up.id }, { record: false });
    else
      setItems((items) => items.map((x) => (x.id === id ? it : x)), {
        record: false,
      });
  }
  function addText(x, y) {
    const c = compRef.current;
    const id = uid();
    const size = Math.round(c.h * 0.07);
    setItems((items) => [
      ...items,
      {
        id,
        type: 'text',
        text: 'Text',
        x: x ?? c.w * 0.1,
        y: y ?? c.h * 0.1,
        size,
        color: '#ffffff',
        font: 'Inter',
        weight: 800,
      },
    ]);
    pickTool('move');
    setSel(id);
    setEditing(id);
  }
  // Brush strokes become a picture layer of their own when the brush is put
  // down.
  async function endDrawing() {
    const c = compRef.current;
    const mine = strokes.filter((st) => !st.erase);
    if (!c || !mine.length) return;
    setStrokes((s) => s.filter((st) => st.erase));
    const s = Math.min(1, 2048 / Math.max(c.w, c.h));
    const cv = document.createElement('canvas');
    cv.width = Math.round(c.w * s);
    cv.height = Math.round(c.h * s);
    const ctx = cv.getContext('2d');
    ctx.scale(s, s);
    for (const st of mine) paint(ctx, st);
    const blob = await new Promise((done) => cv.toBlob(done, 'image/png'));
    const n = c.items.filter((it) => /^Drawing/.test(it.name || '')).length + 1;
    const local = URL.createObjectURL(blob);
    const id = uid();
    setItems((items) => [
      ...items,
      {
        id,
        type: 'image',
        asset: null,
        local,
        name: `Drawing ${n}`,
        x: 0,
        y: 0,
        w: c.w,
        h: c.h,
      },
    ]);
    setSel(id);
    try {
      // Kept within the largest file kept.
      const up = await host.upload(
        await fileOf(cv, asset, `drawing ${n}`, setup.fileMax, true),
      );
      if (up) patch(id, { asset: up.id }, { record: false });
    } catch (e) {
      toast(e?.message || 'The drawing couldn’t be kept.', { bad: true });
    }
  }
  /* Erasing from a picture layer: each stroke is taken out of its pixels
     at once (one after another), and its new file is uploaded when the
     eraser is put down or after a pause. */
  async function eraseStroke(id, st) {
    const it = compRef.current?.items.find((x) => x.id === id);
    if (!it || it.type !== 'image') return;
    try {
      const img = await loadImage(urlOf(it));
      const W = img.naturalWidth,
        H = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      // From the composition to the layer's own pixels: turned back,
      // unflipped and scaled.
      const map = (p) => {
        const [x, y] = T.unturn(p, it, it.rot || 0);
        let u = (x - it.x) / it.w,
          v = (y - it.y) / it.h;
        if (it.flipX) u = 1 - u;
        if (it.flipY) v = 1 - v;
        return [u * W, v * H];
      };
      paint(
        ctx,
        { ...st, color: '#000', opacity: 1 },
        map,
        (W / it.w + H / it.h) / 2,
      );
      const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
      const local = URL.createObjectURL(blob);
      patch(id, { local });
      erased.current.set(id, { canvas: c, local });
      clearTimeout(eraseTimer.current);
      eraseTimer.current = setTimeout(flushErase, 5000);
    } catch {
      toast('That layer couldn’t be erased.', { bad: true });
    }
  }
  async function flushErase() {
    clearTimeout(eraseTimer.current);
    await eraseQueue.current;
    const list = [...erased.current];
    erased.current.clear();
    for (const [id, { canvas, local }] of list) {
      const it = compRef.current?.items.find((x) => x.id === id);
      // Undone since: nothing to keep.
      if (!it || it.local !== local) continue;
      let up = null;
      try {
        up = await host.upload(
          await fileOf(
            canvas,
            asset,
            `${(it.name || 'layer').toLowerCase()} erased`,
            setup.fileMax,
            true,
          ),
        );
      } catch (e) {
        toast(e?.message || 'The erased layer couldn’t be kept.', {
          bad: true,
        });
      }
      if (!up) continue;
      if (mounted.current) patch(id, { asset: up.id }, { record: false });
      else {
        const c = compRef.current;
        save({
          ...c,
          items: c.items.map((x) => (x.id === id ? { ...x, asset: up.id } : x)),
        });
      }
    }
  }
  /* Masks (layerMasks.js). Painted on a canvas of their own, the stage following
     as it's painted; each stroke is a step to undo, and the newest is uploaded
     when the tool's put down or after a pause. */
  // What's being painted on layer `it`: its mask so far, or a new one showing
  // all of it. Null while its mask is still being read.
  function maskFor(it) {
    const url = maskOf(it);
    const w = maskWork.current;
    if (w && w.id === it.id && w.url === url) return w;
    let canvas;
    if (url) {
      const c = cachedMask(url);
      if (!c) {
        readMask(url, loadImage).catch(() => {});
        return null;
      }
      canvas = copyMask(c);
    } else canvas = blankMask(...maskSize(it.w, it.h));
    return (maskWork.current = { id: it.id, url, canvas, painting: false });
  }
  // The stroke made on `w`, kept: a copy for undo, its own step, and on its way
  // to being uploaded.
  async function keepMask(w) {
    const id = w.id;
    const copy = copyMask(w.canvas);
    const blob = await new Promise((done) => copy.toBlob(done, 'image/png'));
    const local = URL.createObjectURL(blob);
    putMask(local, copy);
    const it = find(id);
    if (!it) return;
    w.url = local;
    const { off: _, ...was } = it.mask || {};
    patch(id, { mask: { ...was, local } });
    w.painting = false;
    maskKept.current.set(id, { canvas: copy, local });
    clearTimeout(maskTimer.current);
    maskTimer.current = setTimeout(flushMasks, 5000);
  }
  async function flushMasks() {
    clearTimeout(maskTimer.current);
    await eraseQueue.current;
    const list = [...maskKept.current];
    maskKept.current.clear();
    for (const [id, { canvas, local }] of list) {
      const it = compRef.current?.items.find((x) => x.id === id);
      // Undone since: nothing to keep.
      if (it?.mask?.local !== local) continue;
      let up = null;
      try {
        up = await host.upload(
          await fileOf(
            canvas,
            { name: it.name || asset.name },
            'mask',
            setup.fileMax,
            true,
          ),
          { quiet: true },
        );
      } catch (e) {
        toast(e?.message || 'The mask couldn’t be kept.', { bad: true });
      }
      if (!up) continue;
      const now = compRef.current?.items.find((x) => x.id === id);
      if (now?.mask?.local !== local) continue;
      if (alive.current)
        patch(id, { mask: { ...now.mask, asset: up.id } }, { record: false });
      else {
        const c = compRef.current;
        save({
          ...c,
          items: c.items.map((x) =>
            x.id === id ? { ...x, mask: { ...x.mask, asset: up.id } } : x,
          ),
        });
      }
    }
  }
  // Mask `it`'s the other way round (with none yet, all hidden, to paint back).
  function invertLayerMask(it) {
    const w = maskFor(it);
    if (!w) return;
    w.canvas = invertMask(w.canvas);
    w.painting = true;
    setMaskTick((n) => n + 1);
    eraseQueue.current = eraseQueue.current.then(() => keepMask(w));
  }
  function removeMask(id) {
    maskWork.current = null;
    maskKept.current.delete(id);
    patch(id, { mask: undefined });
    if (tool === 'mask') pickTool('move');
  }
  // A composition's point in mask canvas `c` of layer `it`.
  const inMask = (p, it, c) => {
    const [x, y] = T.unturn(p, it, it.rot || 0);
    let u = (x - it.x) / it.w,
      v = (y - it.y) / it.h;
    if (it.flipX) u = 1 - u;
    if (it.flipY) v = 1 - v;
    return [u * c.width, v * c.height];
  };
  function pickTool(t) {
    if (t === 'mask' && !(selected?.type === 'image'))
      return toast('Pick a picture layer to mask.');
    seek(null);
    if (tool === 'brush' && t !== 'brush') endDrawing();
    if (tool === 'eraser' && t !== 'eraser') flushErase();
    if (tool === 'mask' && t !== 'mask') flushMasks();
    setTool(t);
    setEditing(null);
  }
  // Put away as it's left.
  useEffect(() => {
    if (active) return;
    endDrawing();
    flushErase();
    flushMasks();
    setSpace(false);
    setPlaying(false);
  }, [active]);
  const close = () => {
    endDrawing();
    flushErase();
    flushMasks();
    onClose();
  };

  /* ---------- acting on a layer ---------- */
  const selected = comp?.items.find((it) => it.id === sel) || null;
  const find = (id) => compRef.current?.items.find((it) => it.id === id);
  // Several picked: a group's layers, or any few.
  const chosen = comp ? comp.items.filter((x) => picks.includes(x.id)) : [];
  const many = chosen.length > 1;
  // The group whose layers are exactly `ids`, or null.
  const groupIn = (c, ids) =>
    (ids.length > 1 &&
      c?.groups?.find((g) => {
        const m = T.membersOf(c, g.id);
        return m.length === ids.length && m.every((x) => ids.includes(x.id));
      })) ||
    null;
  const pickedGroup = many ? groupIn(comp, picks) : null;
  const manyBox = many
    ? T.unionBox(chosen.filter((x) => !T.isHidden(comp, x)).map(outer))
    : null;
  // What a click on a layer picks: its group, unless it's been gone into.
  const unitOf = (x) =>
    x.g && x.g !== inside
      ? T.membersOf(compRef.current, x.g).map((m) => m.id)
      : [x.id];
  const hiddenOf = (x) => T.isHidden(comp, x),
    lockedOf = (x) => T.isLocked(comp, x);
  function remove(ids) {
    const out = new Set([].concat(ids));
    change((c) =>
      T.tidyGroups({ ...c, items: c.items.filter((x) => !out.has(x.id)) }),
    );
    setPicks((p) => p.filter((id) => !out.has(id)));
  }
  /* Copies of layers `ids` above the top of them, `by` down and right: a
     whole group's as a new group, a layer of a group in it. */
  function copiesOf(c, ids, by) {
    const pick = new Set(ids);
    const mine = c.items.filter((x) => pick.has(x.id));
    const whole = new Map();
    for (const g of c.groups || []) {
      const m = T.membersOf(c, g.id);
      if (m.every((x) => pick.has(x.id))) whole.set(g.id, uid());
    }
    const copies = mine.map((x) => {
      const copy = T.copyOf(x, uid, by);
      return whole.has(x.g)
        ? { ...copy, name: x.name, g: whole.get(x.g) }
        : copy;
    });
    const top = c.items.map((x) => pick.has(x.id)).lastIndexOf(true);
    const groups = [
      ...(c.groups || []),
      ...[...whole].map(([old, id]) => ({
        id,
        name: `${c.groups.find((g) => g.id === old).name} copy`,
      })),
    ];
    return {
      comp: T.tidyGroups({
        ...c,
        items: [
          ...c.items.slice(0, top + 1),
          ...copies,
          ...c.items.slice(top + 1),
        ],
        groups,
      }),
      ids: copies.map((x) => x.id),
    };
  }
  function duplicate(ids) {
    const c = compRef.current;
    if (!c || !ids.length) return;
    const out = copiesOf(c, ids, Math.round(Math.max(c.w, c.h) * 0.02));
    change(() => out.comp);
    setPicks(out.ids);
  }
  const arrangeOf = (ids, how) =>
    change((c) =>
      T.tidyGroups({
        ...c,
        items: T.arrangeLayers(c.items, [].concat(ids), how),
      }),
    );
  /* ---------- groups ---------- */
  function group(ids = picks) {
    const out = T.groupLayers(compRef.current, ids, uid);
    if (!out) return toast('Pick two or more layers to group: ⇧-click them.');
    change(() => out.comp);
    setPicks(T.membersOf(out.comp, out.id).map((x) => x.id));
    setInside(null);
  }
  function ungroup(ids = picks) {
    const c = compRef.current;
    const gids = [
      ...new Set(
        c.items.filter((x) => ids.includes(x.id) && x.g).map((x) => x.g),
      ),
    ];
    if (!gids.length) return;
    change(() => T.ungroupLayers(c, gids));
    setInside(null);
  }
  const patchGroup = (gid, p, opts) =>
    change(
      (c) => ({
        ...c,
        groups: (c.groups || []).map((g) =>
          g.id === gid ? { ...g, ...p } : g,
        ),
      }),
      opts,
    );
  // Hidden or locked: a group as one; else each of them, all one way.
  const toggleMany = (key, ids = picks) => {
    const c = compRef.current,
      grp = groupIn(c, ids);
    if (grp) return patchGroup(grp.id, { [key]: !grp[key] || undefined });
    const on = !c.items.filter((x) => ids.includes(x.id)).every((x) => x[key]);
    setItems((items) =>
      items.map((x) =>
        ids.includes(x.id) ? { ...x, [key]: on || undefined } : x,
      ),
    );
  };
  const moveMany = (dx, dy, opts) =>
    setItems(
      (items) =>
        items.map((x) =>
          picks.includes(x.id) && !T.isLocked(comp, x)
            ? T.moveItem(x, dx, dy)
            : x,
        ),
      opts,
    );
  // A group lines up with the picture; any few, with each other.
  const alignMany = (how) => {
    if (!manyBox) return;
    if (pickedGroup) {
      const [dx, dy] = T.alignBy(manyBox, comp, how);
      if (dx || dy) moveMany(dx, dy);
      return;
    }
    const to = { w: manyBox.w, h: manyBox.h };
    setItems((items) =>
      items.map((x) => {
        if (!picks.includes(x.id) || T.isLocked(comp, x)) return x;
        const b = outer(x);
        const [dx, dy] = T.alignBy(
          { ...b, x: b.x - manyBox.x, y: b.y - manyBox.y },
          to,
          how,
        );
        return dx || dy ? T.moveItem(x, dx, dy) : x;
      }),
    );
  };
  // Scaled as one, about the top left of the box around them.
  const scaleMany = (k, opts) =>
    setItems(
      (items) =>
        items.map((x) =>
          picks.includes(x.id) && !T.isLocked(comp, x)
            ? T.scaleItem(x, k, manyBox.x, manyBox.y)
            : x,
        ),
      opts,
    );
  // Flipped in place, as an image editor flips a layer: where its pixels
  // show stays put (a split's layer is the whole picture's size).
  const flip = (id, key) => {
    const it = find(id);
    if (!it) return;
    const next = { ...it, [key]: !it[key] || undefined };
    const f = frameOf(it);
    const mid = (b) =>
      T.turnAbout([b.x + b.w / 2, b.y + b.h / 2], f, it.rot || 0);
    const [a, b] = [mid(seen(it)), mid(seen(next))];
    patch(id, T.moveItem(next, a[0] - b[0], a[1] - b[1]));
  };
  const alignTo = (id, how) => {
    const it = find(id);
    if (!it) return;
    const [dx, dy] = T.alignBy(outer(it), comp, how);
    if (dx || dy) patch(id, T.moveItem(it, dx, dy));
  };
  const toggle = (id, key) => {
    const it = find(id);
    if (it) patch(id, { [key]: !it[key] || undefined });
  };
  function act(v, id) {
    if (v === 'dup') duplicate([id]);
    else if (v === 'rename') setRenaming(id);
    else if (v === 'del') remove(id);
    else if (v === 'flipX' || v === 'flipY') flip(id, v);
    else if (v === 'hide') toggle(id, 'hidden');
    else if (v === 'lock') toggle(id, 'locked');
    else if (ARRANGE.some((a) => a[0] === v)) arrangeOf(id, v);
  }
  // Several layers (`ids`), or a group.
  const manyMenu = (anchor2, ids = picks) => {
    const c = compRef.current,
      grp = groupIn(c, ids),
      list = c.items.filter((x) => ids.includes(x.id));
    const off = grp ? grp.hidden : list.every((x) => x.hidden),
      shut = grp ? grp.locked : list.every((x) => x.locked);
    openMenu(
      anchor2,
      [
        grp
          ? { v: 'ungroup', label: 'Ungroup', icon: 'group', kbd: '⇧⌘G' }
          : { v: 'group', label: 'Group', icon: 'group', kbd: '⌘G' },
        ...(!grp && list.some((x) => x.g)
          ? [{ v: 'ungroup', label: 'Ungroup', icon: 'group', kbd: '⇧⌘G' }]
          : []),
        ...(grp ? [{ v: 'rename', label: 'Rename', icon: 'type' }] : []),
        { v: 'dup', label: 'Duplicate', icon: 'dup', kbd: '⌘J' },
        { sep: true },
        ...ARRANGE.map(([v, icon, label, kbd]) => ({ v, label, icon, kbd })),
        { sep: true },
        {
          v: 'hide',
          label: off ? 'Show' : 'Hide',
          icon: off ? 'eye' : 'eye-off',
          kbd: '⇧⌘H',
        },
        {
          v: 'lock',
          label: shut ? 'Unlock' : 'Lock',
          icon: shut ? 'unlock' : 'lock',
          kbd: '⇧⌘L',
        },
        { sep: true },
        { v: 'del', label: 'Delete', icon: 'trash', kbd: '⌫' },
      ],
      (v) => {
        if (v === 'group') group(ids);
        else if (v === 'ungroup') ungroup(ids);
        else if (v === 'rename') setRenaming('g:' + grp.id);
        else if (v === 'dup') duplicate(ids);
        else if (v === 'hide') toggleMany('hidden', ids);
        else if (v === 'lock') toggleMany('locked', ids);
        else if (v === 'del') remove(ids);
        else if (ARRANGE.some((a) => a[0] === v)) arrangeOf(ids, v);
      },
    );
  };
  const layerMenu = (anchor, it) =>
    openMenu(
      anchor,
      [
        { v: 'dup', label: 'Duplicate', icon: 'dup', kbd: '⌘J' },
        { v: 'rename', label: 'Rename', icon: 'type' },
        ...(it.type === 'image'
          ? [{ v: 'swap', label: 'Swap picture…', icon: 'image' }]
          : []),
        { sep: true },
        ...ARRANGE.map(([v, icon, label, kbd]) => ({ v, label, icon, kbd })),
        { sep: true },
        { v: 'flipX', label: 'Flip horizontal', icon: 'flip-h', kbd: '⇧H' },
        { v: 'flipY', label: 'Flip vertical', icon: 'flip-v', kbd: '⇧V' },
        { sep: true },
        {
          v: 'hide',
          label: it.hidden ? 'Show' : 'Hide',
          icon: it.hidden ? 'eye' : 'eye-off',
          kbd: '⇧⌘H',
        },
        {
          v: 'lock',
          label: it.locked ? 'Unlock' : 'Lock',
          icon: it.locked ? 'unlock' : 'lock',
          kbd: '⇧⌘L',
        },
        { sep: true },
        { v: 'del', label: 'Delete', icon: 'trash', kbd: '⌫' },
      ],
      (v) => (v === 'swap' ? swapMenu(anchor, it) : act(v, it.id)),
    );

  /* ---------- zoom and pan ---------- */
  const base = fitted && comp ? (fitted[0] / comp.w) * FIT : 1;
  const shown = splitting ? { z: 1, x: 0, y: 0 } : zoom;
  const k = base * shown.z;
  // Kept where some of the picture shows.
  const keepIn = (v) => {
    const r = view.current?.getBoundingClientRect();
    const c = compRef.current;
    if (!r || !c) return v;
    const kk = base * v.z;
    const lx = Math.max(0, (c.w * kk + r.width) / 2 - 48),
      ly = Math.max(0, (c.h * kk + r.height) / 2 - 48);
    return { ...v, x: clamp(v.x, -lx, lx), y: clamp(v.y, -ly, ly) };
  };
  // Zoomed by `by` about a point on screen (the stage's middle unless
  // said), which stays where it is.
  const zoomBy = (by, cx, cy) =>
    setZoom((v) => {
      const r = view.current?.getBoundingClientRect();
      if (!r) return v;
      const z = clamp(v.z * by, ZOOM_MIN / base, ZOOM_MAX / base);
      const qx = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2),
        qy = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
      const f = z / v.z;
      return keepIn({ z, x: qx - (qx - v.x) * f, y: qy - (qy - v.y) * f });
    });
  const fit = () => setZoom({ z: 1, x: 0, y: 0 });
  const actual = () => zoomBy(1 / base / zoom.z);
  const wheel = useRef();
  wheel.current = (e) => {
    if (!active || !comp || splitting) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey)
      zoomBy(Math.exp(-clamp(e.deltaY, -50, 50) * 0.01), e.clientX, e.clientY);
    else setZoom((v) => keepIn({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
  };
  useEffect(() => {
    const el = view.current;
    const on = (e) => wheel.current(e);
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);
  const zoomMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { v: 'in', label: 'Zoom in', icon: 'plus', kbd: '⌘+' },
        { v: 'out', label: 'Zoom out', icon: 'minus', kbd: '⌘−' },
        { sep: true },
        { v: 'fit', label: 'Fit', icon: 'fit', kbd: '⌘0' },
        { v: '1', label: '100%', kbd: '⌘1' },
        { v: '2', label: '200%' },
      ],
      (v) =>
        v === 'in'
          ? zoomBy(1.25)
          : v === 'out'
            ? zoomBy(0.8)
            : v === 'fit'
              ? fit()
              : zoomBy(+v / base / zoom.z),
    );

  /* ---------- the stage ---------- */
  const at = (e) => {
    const r = frame.current.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * comp.w,
      ((e.clientY - r.top) / r.height) * comp.h,
    ];
  };
  // Whether point `p` is inside where layer `it` shows; `pixels` asks for
  // a pixel of its own there, not a see-through one.
  function over(it, p, pixels) {
    const [x, y] = T.unturn(p, frameOf(it), it.rot || 0);
    const b = seen(it);
    if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) return false;
    if (!pixels || it.type === 'text') return true;
    const m = looks(urlOf(it)).mask;
    if (!m) return true;
    let u = (x - it.x) / it.w,
      v = (y - it.y) / it.h;
    if (it.flipX) u = 1 - u;
    if (it.flipY) v = 1 - v;
    // What its mask hides isn't there to pick.
    const cut = it.mask && !it.mask.off ? cachedMask(maskOf(it)) : null;
    if (cut && maskAt(cut, u, v) <= 24) return false;
    return T.alphaAt(m, u, v, 2) > 24;
  }
  // The top layer with a pixel at `p`, as an image editor picks.
  const hit = (p) =>
    comp.items
      .slice()
      .reverse()
      .find((it) => !hiddenOf(it) && !lockedOf(it) && over(it, p, true));
  const eraseTarget =
    selected?.type === 'image' && !hiddenOf(selected) && !lockedOf(selected)
      ? selected
      : null;
  const brushSize =
    brush.size ||
    Math.max(2, Math.round(Math.max(comp?.w || 0, comp?.h || 0) / 120));
  const eraserPx =
    eraserSize ||
    Math.max(4, Math.round(Math.max(comp?.w || 0, comp?.h || 0) / 40));
  const maskPx =
    maskBrush.size ||
    Math.max(4, Math.round(Math.max(comp?.w || 0, comp?.h || 0) / 20));
  const ringPx =
    tool === 'brush' ? brushSize : tool === 'mask' ? maskPx : eraserPx;
  const sizeMax = Math.max(
    50,
    Math.round(Math.max(comp?.w || 0, comp?.h || 0) / 4),
  );

  function down(e) {
    if (!comp || !fitted || splitting) return;
    if (e.target.closest('.lv-lx-status')) return;
    // The middle button, Space or the hand: the view moves.
    if (e.button === 1 || (e.button === 0 && (tool === 'hand' || space))) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { kind: 'pan', from: [e.clientX, e.clientY], v0: zoom };
      setPanning(true);
      return;
    }
    // A frame of the video showing: a click goes back to the layers.
    if (preview) {
      if (e.button === 0) seek(null);
      return;
    }
    if (e.button !== 0 || editing) return;
    const p = at(e);
    if (tool === 'mask') {
      if (!eraseTarget) return toast('Pick a picture layer to mask.');
      const w = maskFor(eraseTarget);
      if (!w) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      w.painting = true;
      const a = inMask(p, eraseTarget, w.canvas);
      const r = (maskPx / 2) * (w.canvas.width / eraseTarget.w);
      const stroke = {
        kind: 'mask',
        work: w,
        it: eraseTarget,
        last: a,
        r,
        left: 0,
      };
      stroke.left = paintMask(w.canvas, a, a, {
        r,
        soft: maskBrush.soft,
        hide: maskBrush.hide,
        left: 0,
      });
      drag.current = stroke;
      setMaskTick((n) => n + 1);
      return;
    }
    if (PAINT.has(tool)) {
      if (tool === 'eraser' && !eraseTarget)
        return toast('Pick a picture layer to erase from.');
      e.currentTarget.setPointerCapture(e.pointerId);
      const erase = tool === 'eraser';
      const stroke = erase
        ? {
            erase,
            color: 'rgba(255, 79, 139, 0.5)',
            size: eraserPx,
            opacity: 1,
            pts: [p],
          }
        : {
            color: brush.color,
            size: brushSize,
            opacity: brush.opacity,
            pts: [p],
          };
      drag.current = {
        kind: 'draw',
        stroke,
        target: erase ? eraseTarget.id : null,
      };
      setStrokes((s) => [...s, stroke]);
      return;
    }
    // A click places a text layer, or edits one; kept from moving the
    // focus off it.
    if (tool === 'text') {
      e.preventDefault();
      const t = hit(p);
      if (t?.type === 'text') {
        setSel(t.id);
        return setEditing(t.id);
      }
      return addText(p[0], p[1]);
    }
    const h = e.target.closest('[data-h]')?.dataset.h;
    const before = snap(comp);
    // ⇧-click: a layer (or its group) added to what's picked, or taken out.
    if (e.shiftKey && !h) {
      const t = hit(p);
      if (!t) return;
      const unit = unitOf(t);
      setPicks((cur) =>
        unit.every((id) => cur.includes(id))
          ? cur.filter((id) => !unit.includes(id))
          : [...cur, ...unit.filter((id) => !cur.includes(id))],
      );
      return;
    }
    // Several picked: within the box around them they move together, by
    // a corner they scale, and above one they turn.
    if (many && manyBox) {
      const inBox =
        p[0] >= manyBox.x &&
        p[0] <= manyBox.x + manyBox.w &&
        p[1] >= manyBox.y &&
        p[1] <= manyBox.y + manyBox.h;
      if (h || inBox) {
        e.currentTarget.setPointerCapture(e.pointerId);
        return startMany(h, p, before, h ? null : hit(p), e.altKey, picks);
      }
    }
    const cur = selected && !hiddenOf(selected) ? selected : null;
    // Within the selected layer's box it moves, as in any editor; else the
    // layer with a pixel there is picked.
    let it = h ? cur : cur && !lockedOf(cur) && over(cur, p) ? cur : hit(p);
    if (!it) {
      setInside(null);
      return setSel(null);
    }
    // A layer of a group picks the whole group, and moves it.
    if (!h && it !== cur && it.g && it.g !== inside) {
      const unit = unitOf(it);
      setPicks(unit);
      e.currentTarget.setPointerCapture(e.pointerId);
      return startMany(null, p, before, null, e.altKey, unit);
    }
    if (it.g !== inside) setInside(null);
    setSel(it.id);
    if (lockedOf(it)) return;
    let added = false;
    // ⌥-drag: a copy is moved, the layer left where it was.
    if (e.altKey && !h) {
      const copy = T.copyOf(it, uid, 0);
      const items = comp.items.slice();
      items.splice(items.findIndex((x) => x.id === it.id) + 1, 0, copy);
      put({ ...comp, items });
      setSel(copy.id);
      it = copy;
      added = true;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const targets = T.snapTargets(
      comp,
      comp.items.filter((x) => x.id !== it.id && !hiddenOf(x)).map(outer),
    );
    const f0 = frameOf(it),
      rot = it.rot || 0;
    if (h === 'rot') {
      // About the middle of where its pixels show, not its frame's (a
      // split's layer is the whole picture's size).
      const s0 = seen(it);
      const mid = [s0.x + s0.w / 2, s0.y + s0.h / 2];
      const at = T.turnAbout(mid, f0, rot);
      drag.current = {
        kind: 'rot',
        id: it.id,
        item: it,
        f0,
        mid,
        c: at,
        a0: Math.atan2(p[1] - at[1], p[0] - at[0]),
        rot0: rot,
        before,
      };
      return;
    }
    if (h) {
      const s0 = seen(it);
      const hx = h.includes('w') ? 0 : h.includes('e') ? 1 : 0.5,
        hy = h.includes('n') ? 0 : h.includes('s') ? 1 : 0.5;
      drag.current = {
        kind: 'scale',
        h,
        id: it.id,
        item: it,
        s0,
        f0,
        rot,
        targets,
        before,
        c0: { x: s0.x + s0.w * hx, y: s0.y + s0.h * hy },
        o: { x: s0.x + s0.w * (1 - hx), y: s0.y + s0.h * (1 - hy) },
      };
      return;
    }
    drag.current = {
      kind: 'move',
      id: it.id,
      item: it,
      from: p,
      b0: outer(it),
      targets,
      before,
      added,
    };
  }
  /* Several layers held at once (`ids`): moved, scaled by a corner of the
     box around them (`h`) or turned about its middle; ⌥ moves copies. A
     click that doesn't move picks what's there (`click`). */
  function startMany(h, p, before, click, alt, ids) {
    let c = compRef.current,
      added = false;
    if (alt && !h) {
      const out = copiesOf(c, ids, 0);
      put(out.comp);
      c = out.comp;
      ids = out.ids;
      setPicks(ids);
      added = true;
    }
    const list = c.items.filter((x) => ids.includes(x.id) && !T.isLocked(c, x));
    if (!list.length) return;
    const b0 = T.unionBox(list.map(outer));
    const base = {
      kind: 'many',
      items: new Map(list.map((x) => [x.id, x])),
      b0,
      targets: T.snapTargets(
        c,
        c.items
          .filter((x) => !ids.includes(x.id) && !T.isHidden(c, x))
          .map(outer),
      ),
      before,
      click,
      added,
    };
    if (h === 'rot') {
      const mid = [b0.x + b0.w / 2, b0.y + b0.h / 2];
      drag.current = {
        ...base,
        how: 'rot',
        mid,
        a0: Math.atan2(p[1] - mid[1], p[0] - mid[0]),
      };
    } else if (h) {
      const hx = h.includes('w') ? 0 : 1,
        hy = h.includes('n') ? 0 : 1;
      drag.current = {
        ...base,
        how: 'scale',
        c0: { x: b0.x + b0.w * hx, y: b0.y + b0.h * hy },
        o: { x: b0.x + b0.w * (1 - hx), y: b0.y + b0.h * (1 - hy) },
      };
    } else drag.current = { ...base, how: 'move', from: p };
  }
  // Each of several layers turned `a` degrees about `mid`: each about its
  // own middle, and moved round with it.
  function turnWith(x, a, mid) {
    const f = frameOf(x),
      s0 = seen(x);
    const m = [s0.x + s0.w / 2, s0.y + s0.h / 2];
    const at0 = T.turnAbout(m, f, x.rot || 0);
    const r = (a * Math.PI) / 180;
    const dx = at0[0] - mid[0],
      dy = at0[1] - mid[1];
    const at1 = [
      mid[0] + dx * Math.cos(r) - dy * Math.sin(r),
      mid[1] + dx * Math.sin(r) + dy * Math.cos(r),
    ];
    return T.moveItem(
      T.spinAbout(x, f, m, Math.round(((x.rot || 0) + a) * 10) / 10),
      at1[0] - at0[0],
      at1[1] - at0[1],
    );
  }
  function move(e) {
    const d = drag.current;
    if (!d) {
      if (PAINT.has(tool) && comp && frame.current) setCursor(at(e));
      return;
    }
    if (d.kind === 'pan') {
      setZoom(
        keepIn({
          ...d.v0,
          x: d.v0.x + e.clientX - d.from[0],
          y: d.v0.y + e.clientY - d.from[1],
        }),
      );
      return;
    }
    const p = at(e);
    if (d.kind === 'mask') {
      const b = inMask(p, d.it, d.work.canvas);
      d.left = paintMask(d.work.canvas, d.last, b, {
        r: d.r,
        soft: maskBrush.soft,
        hide: maskBrush.hide,
        left: d.left,
      });
      d.last = b;
      setCursor(p);
      setMaskTick((n) => n + 1);
      return;
    }
    if (d.kind === 'draw') {
      d.stroke.pts.push(p);
      setCursor(p);
      setStrokes((s) => [...s]);
      return;
    }
    const tol = SNAP / k;
    const snapOn = !(e.metaKey || e.ctrlKey);
    let next,
      lines = [],
      label = null;
    if (d.kind === 'many') {
      let fn;
      if (d.how === 'move') {
        let dx = p[0] - d.from[0],
          dy = p[1] - d.from[1];
        const lock = e.shiftKey
          ? Math.abs(dx) > Math.abs(dy)
            ? 'y'
            : 'x'
          : null;
        if (lock === 'y') dy = 0;
        if (lock === 'x') dx = 0;
        if (snapOn) {
          const s2 = T.snapMove(
            { ...d.b0, x: d.b0.x + dx, y: d.b0.y + dy },
            d.targets,
            tol,
          );
          if (lock !== 'x') dx += s2.dx;
          if (lock !== 'y') dy += s2.dy;
          lines = s2.guides.filter((g) => g.axis !== lock);
        }
        fn = (x) => T.moveItem(x, dx, dy);
      } else if (d.how === 'scale') {
        const vx = d.c0.x - d.o.x,
          vy = d.c0.y - d.o.y;
        let kk = Math.max(
          0.02,
          ((p[0] - d.o.x) * vx + (p[1] - d.o.y) * vy) /
            (vx * vx + vy * vy || 1),
        );
        if (snapOn) {
          const s2 = T.snapScale(d.b0, kk, d.o, d.c0, d.targets, tol);
          kk = s2.k;
          lines = s2.guides;
        }
        fn = (x) => T.scaleItem(x, kk, d.o.x, d.o.y);
        label = `${Math.round(d.b0.w * kk)} × ${Math.round(d.b0.h * kk)}`;
      } else {
        let a =
          ((Math.atan2(p[1] - d.mid[1], p[0] - d.mid[0]) - d.a0) * 180) /
          Math.PI;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        else if (Math.abs(a - Math.round(a / 45) * 45) < 2.5)
          a = Math.round(a / 45) * 45;
        a = T.wrapDeg(Math.round(a * 10) / 10);
        fn = (x) => turnWith(x, a, d.mid);
        label = `${Math.round(a)}°`;
        setManyTurn({ a, b: d.b0 });
      }
      d.moved = true;
      put({
        ...compRef.current,
        items: compRef.current.items.map((x) =>
          d.items.has(x.id) ? fn(d.items.get(x.id)) : x,
        ),
      });
      setGuides(lines);
      setHud(label);
      return;
    }
    if (d.kind === 'move') {
      let dx = p[0] - d.from[0],
        dy = p[1] - d.from[1];
      // ⇧: straight across or down.
      const lock = e.shiftKey
        ? Math.abs(dx) > Math.abs(dy)
          ? 'y'
          : 'x'
        : null;
      if (lock === 'y') dy = 0;
      if (lock === 'x') dx = 0;
      if (snapOn) {
        const s = T.snapMove(
          { ...d.b0, x: d.b0.x + dx, y: d.b0.y + dy },
          d.targets,
          tol,
        );
        if (lock !== 'x') dx += s.dx;
        if (lock !== 'y') dy += s.dy;
        lines = s.guides.filter((g) => g.axis !== lock);
      }
      next = T.moveItem(d.item, dx, dy);
    } else if (d.kind === 'rot') {
      let a =
        d.rot0 +
        ((Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) - d.a0) * 180) / Math.PI;
      // ⇧: in steps of 15°; else held at each eighth of a turn as it passes.
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else if (Math.abs(a - Math.round(a / 45) * 45) < 2.5)
        a = Math.round(a / 45) * 45;
      a = T.wrapDeg(Math.round(a * 10) / 10);
      next = T.spinAbout(d.item, d.f0, d.mid, a);
      label = `${Math.round(a)}°`;
    } else {
      // Resized in its own, upright frame.
      const q = T.unturn(p, d.f0, d.rot);
      const corner = d.h.length === 2;
      const snaps = snapOn && !d.rot;
      if (corner && !(e.shiftKey && d.item.type === 'image')) {
        // A corner keeps its shape (⇧ frees it).
        const vx = d.c0.x - d.o.x,
          vy = d.c0.y - d.o.y;
        let kk = Math.max(
          0.02,
          ((q[0] - d.o.x) * vx + (q[1] - d.o.y) * vy) /
            (vx * vx + vy * vy || 1),
        );
        if (snaps) {
          const s = T.snapScale(d.s0, kk, d.o, d.c0, d.targets, tol);
          kk = s.k;
          lines = s.guides;
        }
        next = T.scaleItem(d.item, kk, d.o.x, d.o.y);
      } else {
        const across = d.c0.x !== d.o.x,
          upDown = d.c0.y !== d.o.y;
        let kx = across ? Math.max(0.02, (q[0] - d.o.x) / (d.c0.x - d.o.x)) : 1,
          ky = upDown ? Math.max(0.02, (q[1] - d.o.y) / (d.c0.y - d.o.y)) : 1;
        if (snaps && !corner) {
          const s = T.snapScale(
            d.s0,
            across ? kx : ky,
            d.o,
            d.c0,
            d.targets,
            tol,
          );
          if (across) kx = s.k;
          else ky = s.k;
          lines = s.guides;
        }
        next = T.stretchItem(d.item, kx, ky, d.o.x, d.o.y);
      }
      if (d.rot)
        next = T.moveItem(
          next,
          ...T.keepPoint([d.o.x, d.o.y], d.f0, frameOf(next), d.rot),
        );
      const b = seen(next);
      label = `${Math.round(b.w)} × ${Math.round(b.h)}`;
    }
    d.moved = true;
    put({
      ...compRef.current,
      items: compRef.current.items.map((it) => (it.id === d.id ? next : it)),
    });
    setGuides(lines);
    setHud(label);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    setGuides([]);
    setHud(null);
    if (!d) return;
    if (d.kind === 'pan') return setPanning(false);
    if (d.kind === 'mask') {
      eraseQueue.current = eraseQueue.current.then(() => keepMask(d.work));
      return;
    }
    if (d.kind === 'draw') {
      if (d.stroke.erase) {
        eraseQueue.current = eraseQueue.current
          .then(() => eraseStroke(d.target, d.stroke))
          .finally(() => setStrokes((s) => s.filter((x) => x !== d.stroke)));
      }
      return;
    }
    if (d.kind === 'many') {
      setManyTurn(null);
      // A click on a layer that isn't one of a picked group picks it.
      if (!d.moved && d.click && !(pickedGroup && picks.includes(d.click.id)))
        setPicks(unitOf(d.click));
    }
    if (d.moved || d.added) record(d.before);
  }
  // The brush strokes being made, shown as they're drawn.
  useLayoutEffect(() => {
    const c = drawRef.current;
    if (!c || !comp) return;
    const s = c.width / comp.w;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.scale(s, s);
    for (const st of strokes) paint(ctx, st);
  }, [strokes, tool, fitted]);

  /* ---------- keys ---------- */
  const keys = useRef();
  keys.current = (e) => {
    if (!active || !comp) return;
    const typing = e.target.closest?.(
      'input,textarea,select,[contenteditable="true"]',
    );
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') {
      if (document.querySelector('.menu.on, .fz-pop, .lv-picker')) return;
      if (typing) {
        // A field puts back what it had; anything else lets go of the keys.
        if (
          !e.target.closest(
            '.fz-field, .fz-area, .lv-lx-num, .lv-lx-text, .lv-tl-secs',
          )
        ) {
          e.preventDefault();
          e.stopPropagation();
          e.target.blur();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      // Out of the video, back to the layers as they are.
      if (preview || playing) return seek(null);
      if (renaming) return setRenaming(null);
      if (PAINT.has(tool)) return pickTool('move');
      // Out of a group gone into: the group picked.
      if (inside && selected?.g === inside) {
        setPicks(T.membersOf(comp, inside).map((x) => x.id));
        return setInside(null);
      }
      if (picks.length) return setPicks([]);
      return close();
    }
    if (typing) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) setSpace(true);
      return;
    }
    const key = e.key.toLowerCase();
    const it = selected;
    let done = true;
    if (mod && key === 'z') (e.shiftKey ? redo : undo)();
    else if (mod && key === 'g') (e.shiftKey ? ungroup : group)();
    else if (mod && key === 'a') {
      setInside(null);
      setPicks(
        comp.items
          .filter((x) => x.id !== 'original' && !hiddenOf(x) && !lockedOf(x))
          .map((x) => x.id),
      );
    } else if (many && mod && (key === 'j' || key === 'd')) duplicate(picks);
    else if (many && mod && e.code === 'BracketRight')
      arrangeOf(picks, e.shiftKey ? 'front' : 'forward');
    else if (many && mod && e.code === 'BracketLeft')
      arrangeOf(picks, e.shiftKey ? 'back' : 'backward');
    else if (many && mod && e.shiftKey && key === 'h') toggleMany('hidden');
    else if (many && mod && e.shiftKey && key === 'l') toggleMany('locked');
    else if (
      many &&
      !mod &&
      !e.altKey &&
      (e.key === 'Delete' || e.key === 'Backspace')
    )
      remove(picks);
    else if (many && !mod && !e.altKey && e.key.startsWith('Arrow')) {
      const n = (e.shiftKey ? 10 : 1) / Math.min(1, k);
      const [dx, dy] = {
        ArrowLeft: [-n, 0],
        ArrowRight: [n, 0],
        ArrowUp: [0, -n],
        ArrowDown: [0, n],
      }[e.key];
      moveMany(dx, dy, { merge: 'nudge' });
    } else if (mod && key === 'y') redo();
    else if (mod && (key === '=' || key === '+')) zoomBy(1.25);
    else if (mod && (key === '-' || key === '_')) zoomBy(0.8);
    else if (mod && key === '0') fit();
    else if (mod && key === '1') actual();
    else if (mod && (key === 'j' || key === 'd') && it) duplicate([it.id]);
    else if (mod && e.code === 'BracketRight' && it)
      arrangeOf(it.id, e.shiftKey ? 'front' : 'forward');
    else if (mod && e.code === 'BracketLeft' && it)
      arrangeOf(it.id, e.shiftKey ? 'back' : 'backward');
    else if (mod && e.shiftKey && key === 'h' && it) toggle(it.id, 'hidden');
    else if (mod && e.shiftKey && key === 'l' && it) toggle(it.id, 'locked');
    else if (mod || e.altKey) done = false;
    else if ((e.key === 'Delete' || e.key === 'Backspace') && it) remove(it.id);
    else if (it && !it.locked && e.key.startsWith('Arrow')) {
      const n = (e.shiftKey ? 10 : 1) / Math.min(1, k);
      const [dx, dy] = {
        ArrowLeft: [-n, 0],
        ArrowRight: [n, 0],
        ArrowUp: [0, -n],
        ArrowDown: [0, n],
      }[e.key];
      patch(it.id, T.moveItem(it, dx, dy), { merge: 'nudge' });
    } else if (e.shiftKey && key === 'h' && it) flip(it.id, 'flipX');
    else if (e.shiftKey && key === 'v' && it) flip(it.id, 'flipY');
    else if (PAINT.has(tool) && (e.key === '[' || e.key === ']')) {
      const by = e.key === ']' ? 1.25 : 0.8;
      if (tool === 'brush')
        setBrush((b) => ({
          ...b,
          size: clamp(Math.round(brushSize * by), 1, sizeMax),
        }));
      else if (tool === 'mask')
        setMaskBrush((b) => ({
          ...b,
          size: clamp(Math.round(maskPx * by), 1, sizeMax),
        }));
      else setEraserSize(clamp(Math.round(eraserPx * by), 1, sizeMax));
    } else if (tool === 'mask' && key === 'x') {
      setMaskBrush((b) => ({ ...b, hide: !b.hide }));
    } else if (!e.shiftKey && TOOLS.some((t) => t[2].toLowerCase() === key))
      pickTool(TOOLS.find((t) => t[2].toLowerCase() === key)[0]);
    else done = false;
    if (done) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  useEffect(() => {
    const key = (e) => keys.current(e);
    const keyUp = (e) => e.key === ' ' && setSpace(false);
    const blur = () => setSpace(false);
    document.addEventListener('keydown', key, true);
    document.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /* ---------- the layers panel ---------- */
  const layersShown = comp ? comp.items.slice().reverse() : [];
  const runRows = comp?.runs || [];
  // The newest pictures here at hand, and everything else one search away.
  const pictureRows = (not) => [
    ...host.images
      .filter((a) => a.id !== not)
      .slice(0, RECENT_PICTURES)
      .map((a) => ({
        v: a.id,
        label:
          (a.name || 'Picture').length > 44
            ? (a.name || '').slice(0, 42).replace(/[\s,.;:]+\S*$/, '') + '…'
            : a.name || 'Picture',
        icon: <img className="lv-lx-mthumb" src={a.url} alt="" />,
      })),
    ...(host.pictures
      ? [{ v: 'library', label: 'Search your library…', icon: 'search' }]
      : []),
  ];
  // What to show in layer `it` instead.
  const swapMenu = (anchor, it) => {
    openMenu(
      anchor,
      [
        { h: 'Swap picture' },
        ...pictureRows(it.asset),
        { sep: true },
        { v: 'upload', label: 'Upload a picture…', icon: 'upload' },
      ],
      (v) => {
        if (v === 'upload') {
          swapping.current = it.id;
          return fileInput.current?.click();
        }
        if (v === 'library') {
          const place = anchor.getBoundingClientRect ? anchor : null;
          return setPicking({
            anchor: place,
            rect: place
              ? place.getBoundingClientRect()
              : {
                  left: anchor.x,
                  right: anchor.x,
                  top: anchor.y,
                  bottom: anchor.y,
                  width: 0,
                  height: 0,
                },
            swap: it.id,
            title: 'Swap picture',
          });
        }
        const a = host.images.find((x) => x.id === v);
        if (a) swapPicture(it.id, a.url, a.name || 'Picture', a.id);
      },
    );
  };
  const addMenu = (e) => {
    const anchor = e.currentTarget;
    openMenu(
      anchor,
      [
        { h: 'Add a picture' },
        ...pictureRows(asset.id),
        { sep: true },
        { v: 'upload', label: 'Upload a picture…', icon: 'upload' },
        { v: 'text', label: 'Text', icon: 'type', kbd: 'T' },
        { v: 'draw', label: 'Drawing', icon: 'brush', kbd: 'B' },
        ...(flare
          ? [{ v: 'element', label: 'An element, described…', icon: 'spark' }]
          : []),
      ],
      (v) => {
        if (v === 'upload') return fileInput.current?.click();
        if (v === 'text') return addText();
        if (v === 'draw') return pickTool('brush');
        if (v === 'element') return addInput.current?.focus();
        if (v === 'library')
          return setPicking({ anchor, rect: anchor.getBoundingClientRect() });
        const a = host.images.find((x) => x.id === v);
        if (a) addPicture(a.url, a.name || 'Picture', a.id);
      },
    );
  };
  // The list, top first: a group's row, then its layers unless it's folded.
  const rows = [];
  if (comp) {
    const listed = new Set();
    for (const x of layersShown) {
      const g = T.groupOf(comp, x);
      if (g && !listed.has(g.id)) {
        listed.add(g.id);
        rows.push({ key: 'g:' + g.id, group: g });
      }
      if (!g?.shut) rows.push({ key: x.id, it: x, g });
    }
  }
  const idsOf = (row) =>
    row.group ? T.membersOf(comp, row.group.id).map((x) => x.id) : [row.it.id];
  // A click picks a row (a group's row, its layers); ⇧ picks every row
  // from the last one clicked, ⌘ adds or takes one away.
  function rowClick(e, row) {
    const ids = idsOf(row);
    if (e.shiftKey && anchor.current) {
      const a = rows.findIndex((r) => r.key === anchor.current),
        b = rows.findIndex((r) => r.key === row.key);
      if (a >= 0 && b >= 0)
        return setPicks([
          ...new Set(
            rows.slice(Math.min(a, b), Math.max(a, b) + 1).flatMap(idsOf),
          ),
        ]);
    }
    if (e.metaKey || e.ctrlKey)
      setPicks((cur) =>
        ids.every((id) => cur.includes(id))
          ? cur.filter((id) => !ids.includes(id))
          : [...cur, ...ids.filter((id) => !cur.includes(id))],
      );
    else {
      setPicks(ids);
      setInside(row.it?.g || null);
    }
    anchor.current = row.key;
  }
  // A layer dropped on a row takes its place and its group (on a group's
  // row, the top of that group); a group dropped on a row of another group
  // goes beside that group.
  function dropOn(e, row) {
    e.preventDefault();
    setDropAt(null);
    let src;
    try {
      src = JSON.parse(e.dataTransfer.getData('text/plain'));
    } catch {
      return;
    }
    if (!src?.ids?.length) return;
    const c = compRef.current;
    const from = c.items.findIndex((x) => x.id === src.ids[0]);
    let to, g;
    if (row.group) {
      if (src.group === row.group.id) return;
      const m = T.membersOf(c, row.group.id);
      if (src.group)
        to = c.items.indexOf(from < c.items.indexOf(m[0]) ? m.at(-1) : m[0]);
      else [to, g] = [c.items.indexOf(m.at(-1)), row.group.id];
    } else {
      to = c.items.findIndex((x) => x.id === row.it.id);
      if (src.group) {
        if (row.it.g === src.group) return;
        if (row.it.g) {
          const m = T.membersOf(c, row.it.g);
          to = c.items.indexOf(from < to ? m.at(-1) : m[0]);
        }
      } else g = row.it.g || null;
    }
    change((cc) =>
      T.tidyGroups({ ...cc, items: T.moveRows(cc.items, src.ids, to, g) }),
    );
  }
  const left = (
    <aside className="dz-left lv-lx-left" aria-label="Layers">
      <header className="lv-lx-lhead">
        <b>Layers</b>
        <small>{comp?.items.length}</small>
        <span className="sp" />
        <button
          type="button"
          className="fz-ib"
          aria-haspopup="menu"
          aria-label="Add a layer"
          data-tip="Add a layer"
          onClick={addMenu}
          disabled={!comp}
        >
          <Icon name="plus" />
        </button>
      </header>
      {comp && !comp.split && !splitting && (
        <form
          className="lv-lx-split"
          onSubmit={(e) => {
            e.preventDefault();
            split();
          }}
        >
          <p>
            Lift each element of the picture onto its own layer, the scene
            behind them kept as the background.
          </p>
          <input
            value={splitWhat}
            maxLength={200}
            placeholder="What to separate (optional)"
            onChange={(e) => setSplitWhat(e.target.value)}
          />
          <GoButton
            busy={busy === 'split'}
            cost={splitCost}
            label="Split into layers"
          />
        </form>
      )}
      <ol className="lv-lx-list">
        {splitting && (
          <>
            <li className="lv-lx-run lv-lx-splitrow">
              <span className="spin" aria-hidden="true" />
              <span className="lv-ellipsis">
                {got.length
                  ? `Placing layers · ${got.length} of ${total || got.length}`
                  : RUN_LABEL.split}
              </span>
              <time className="lv-lx-time">{clock(splitSec)}</time>
            </li>
            {/* Top first, as the layers will list: still to come, then
                each that's arrived. */}
            {Array.from(
              { length: Math.max(0, sheets - got.length) },
              (_, i) => (
                <li
                  key={'sk' + i}
                  className="lv-lx-skel"
                  aria-hidden="true"
                  style={{ '--n': i }}
                >
                  <span />
                  <i />
                </li>
              ),
            )}
            {got
              .slice()
              .reverse()
              .map((a, i) => (
                <li key={a.id} className="lv-lx-got">
                  <Icon name="check" className="i lv-lx-ok" />
                  <span className="lv-lx-thumb">
                    <Thumb
                      url={a.url}
                      box={boxOf(a.url)}
                      ratio={comp.w / comp.h}
                    />
                  </span>
                  <span className="lv-ellipsis lv-lx-name">
                    {got.length - 1 - i === 0 ? 'Background' : a.name}
                  </span>
                </li>
              ))}
          </>
        )}
        {runRows
          .filter((r) => r.kind !== 'compose' && r.kind !== 'split')
          .map((r) => (
            <li key={r.job} className="lv-lx-run">
              <span className="spin" aria-hidden="true" />
              <span className="lv-ellipsis">{`${RUN_LABEL[r.kind]} ${r.name || ''}…`}</span>
            </li>
          ))}
        {rows.map((row) => {
          if (row.group) {
            const g = row.group;
            return (
              <li
                key={row.key}
                className={
                  'lv-lx-grp ' +
                  (pickedGroup?.id === g.id ? 'on ' : '') +
                  (g.hidden ? 'lv-off ' : '') +
                  (dropAt === row.key ? 'lv-drop' : '')
                }
                draggable={renaming !== row.key}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(
                    'text/plain',
                    JSON.stringify({ ids: idsOf(row), group: g.id }),
                  );
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropAt(row.key);
                }}
                onDragLeave={() => setDropAt(null)}
                onDrop={(e) => dropOn(e, row)}
                onClick={(e) => rowClick(e, row)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPicks(idsOf(row));
                  setInside(null);
                  manyMenu({ x: e.clientX, y: e.clientY }, idsOf(row));
                }}
              >
                <button
                  type="button"
                  className="lv-lx-fold"
                  aria-expanded={!g.shut}
                  aria-label={g.shut ? `Open ${g.name}` : `Fold ${g.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    patchGroup(
                      g.id,
                      { shut: !g.shut || undefined },
                      { record: false },
                    );
                  }}
                >
                  <Icon name={g.shut ? 'chev-r' : 'chev-d'} />
                </button>
                <span className="lv-lx-thumb lv-lx-gthumb">
                  <Icon name="group" />
                </span>
                {renaming === row.key ? (
                  <input
                    className="lv-lx-rename"
                    autoFocus
                    defaultValue={g.name}
                    maxLength={60}
                    aria-label="Group name"
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      patchGroup(g.id, {
                        name: e.target.value.trim() || g.name,
                      });
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                  />
                ) : (
                  <span
                    className="lv-ellipsis lv-lx-name"
                    onDoubleClick={() => setRenaming(row.key)}
                  >
                    {g.name}
                  </span>
                )}
                <span className="dz-ly-acts">
                  <button
                    type="button"
                    className={'dz-ly-b' + (g.locked ? ' set' : '')}
                    aria-label={
                      g.locked ? `Unlock ${g.name}` : `Lock ${g.name}`
                    }
                    data-tip={
                      g.locked ? 'Unlock' : 'Lock (can’t be picked or moved)'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      patchGroup(g.id, { locked: !g.locked || undefined });
                    }}
                  >
                    <Icon name={g.locked ? 'lock' : 'unlock'} />
                  </button>
                  <button
                    type="button"
                    className={'dz-ly-b' + (g.hidden ? ' set' : '')}
                    aria-label={g.hidden ? `Show ${g.name}` : `Hide ${g.name}`}
                    aria-pressed={!g.hidden}
                    data-tip={g.hidden ? 'Show' : 'Hide'}
                    onClick={(e) => {
                      e.stopPropagation();
                      patchGroup(g.id, { hidden: !g.hidden || undefined });
                    }}
                  >
                    <Icon name={g.hidden ? 'eye-off' : 'eye'} />
                  </button>
                </span>
              </li>
            );
          }
          const it = row.it;
          return (
            <li
              key={it.id}
              className={
                (picks.includes(it.id) && !pickedGroup ? 'on ' : '') +
                (pickedGroup && it.g === pickedGroup.id ? 'lv-gon ' : '') +
                (row.g ? 'lv-in ' : '') +
                (hiddenOf(it) ? 'lv-off ' : '') +
                (dropAt === row.key ? 'lv-drop ' : '') +
                (fresh.has(it.id) ? 'lv-new' : '')
              }
              // New rows come in top first, as they're listed.
              style={
                fresh.has(it.id)
                  ? { '--n': fresh.size - 1 - fresh.get(it.id) }
                  : undefined
              }
              draggable={renaming !== it.id}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData(
                  'text/plain',
                  JSON.stringify({ ids: [it.id] }),
                );
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropAt(row.key);
              }}
              onDragLeave={() => setDropAt(null)}
              onDrop={(e) => dropOn(e, row)}
              onClick={(e) => rowClick(e, row)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (many && picks.includes(it.id))
                  return manyMenu({ x: e.clientX, y: e.clientY });
                setSel(it.id);
                setInside(it.g || null);
                layerMenu({ x: e.clientX, y: e.clientY }, it);
              }}
            >
              <span className="lv-lx-thumb">
                {it.type === 'image' ? (
                  <Thumb
                    url={urlOf(it)}
                    box={boxOf(urlOf(it))}
                    ratio={it.w / it.h}
                  />
                ) : (
                  <Icon name="type" />
                )}
              </span>
              {it.mask && maskOf(it) && (
                <button
                  type="button"
                  className={
                    'lv-lx-maskchip' +
                    (it.mask.off ? ' off' : '') +
                    (tool === 'mask' && sel === it.id ? ' on' : '')
                  }
                  aria-label={`Paint ${it.name || 'this layer'}’s mask`}
                  data-tip="Layer mask"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPicks([it.id]);
                    setTool('mask');
                  }}
                >
                  <img src={maskOf(it)} alt="" draggable="false" />
                </button>
              )}
              {renaming === it.id ? (
                <input
                  className="lv-lx-rename"
                  autoFocus
                  defaultValue={it.name || ''}
                  maxLength={60}
                  aria-label="Layer name"
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    patch(it.id, { name: e.target.value.trim() || it.name });
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              ) : (
                <span
                  className="lv-ellipsis lv-lx-name"
                  onDoubleClick={() => setRenaming(it.id)}
                >
                  {it.type === 'text'
                    ? it.text.split('\n')[0] || 'Text'
                    : it.name || 'Layer'}
                </span>
              )}
              <span className="dz-ly-acts">
                <button
                  type="button"
                  className={'dz-ly-b' + (it.locked ? ' set' : '')}
                  aria-label={
                    it.locked
                      ? `Unlock ${it.name || 'layer'}`
                      : `Lock ${it.name || 'layer'}`
                  }
                  data-tip={
                    it.locked ? 'Unlock' : 'Lock (can’t be picked or moved)'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(it.id, 'locked');
                  }}
                >
                  <Icon name={it.locked ? 'lock' : 'unlock'} />
                </button>
                <button
                  type="button"
                  className={'dz-ly-b' + (it.hidden ? ' set' : '')}
                  aria-label={
                    it.hidden
                      ? `Show ${it.name || 'layer'}`
                      : `Hide ${it.name || 'layer'}`
                  }
                  aria-pressed={!it.hidden}
                  data-tip={it.hidden ? 'Show' : 'Hide'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(it.id, 'hidden');
                  }}
                >
                  <Icon name={it.hidden ? 'eye-off' : 'eye'} />
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      {flare && (
        <form
          className="lv-lx-add"
          onSubmit={(e) => {
            e.preventDefault();
            element();
          }}
        >
          <textarea
            ref={addInput}
            rows={2}
            value={what}
            maxLength={300}
            placeholder="Add an element: describe it, like a raven on the anvil"
            onChange={(e) => setWhat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                element();
              }
            }}
          />
          <GoButton
            busy={busy === 'element'}
            disabled={!what.trim() || !comp}
            cost={flareCost}
            label="Add"
          />
        </form>
      )}
    </aside>
  );

  /* ---------- the inspector ---------- */
  const it = selected;
  const merging = (o, key) => ({ merge: o?.merge ? key : undefined });
  const setPos = (axis, v, o) => {
    const b = outer(it);
    const n = num(v, b[axis]);
    patch(
      it.id,
      T.moveItem(it, axis === 'x' ? n - b.x : 0, axis === 'y' ? n - b.y : 0),
      merging(o, 'pos-' + axis),
    );
  };
  // A new width or height, about the top-left of where it shows (its shape
  // kept when locked).
  const setSize = (dim, v, o) => {
    const b = seen(it);
    const n = Math.max(1, num(v, b[dim]));
    let kx = dim === 'w' ? n / b.w : 1,
      ky = dim === 'h' ? n / b.h : 1;
    if (ratioLock) kx = ky = dim === 'w' ? kx : ky;
    let next = T.stretchItem(it, kx, ky, b.x, b.y);
    next = T.moveItem(
      next,
      ...T.keepPoint([b.x, b.y], frameOf(it), frameOf(next), it.rot || 0),
    );
    patch(it.id, next, merging(o, 'size-' + dim));
  };
  const kindOf = (x) =>
    x.type === 'text'
      ? ['type', 'Text']
      : /^Drawing/.test(x.name || '')
        ? ['brush', 'Drawing']
        : ['image', x.id === 'original' ? 'The picture' : 'Picture layer'];
  const sb = it ? seen(it) : null,
    ob = it ? outer(it) : null;
  const inspector = (
    <aside className="dz-right lv-lx-insp" aria-label="Inspector">
      <div className="lv-lx-ibody">
        <MissingFonts
          names={missingFonts}
          onReplace={(from, to) => change((c) => T.replaceFont(c, from, to))}
        />
        {many && manyBox ? (
          <header className="fz-head">
            <span className="fz-kind">
              <Icon name={pickedGroup ? 'group' : 'layers'} />
            </span>
            <span className="fz-who">
              {pickedGroup && naming ? (
                <input
                  className="fz-name-in"
                  autoFocus
                  defaultValue={pickedGroup.name}
                  maxLength={60}
                  aria-label="Group name"
                  onBlur={(e) => {
                    patchGroup(pickedGroup.id, {
                      name: e.target.value.trim() || pickedGroup.name,
                    });
                    setNaming(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              ) : (
                <b
                  onDoubleClick={
                    pickedGroup ? () => setNaming(true) : undefined
                  }
                  data-tip={pickedGroup ? 'Double-click to rename' : undefined}
                >
                  {pickedGroup ? pickedGroup.name : `${chosen.length} layers`}
                </b>
              )}
              <small>
                {pickedGroup ? `Group of ${chosen.length}` : 'Picked together'}{' '}
                · {Math.round(manyBox.w)} × {Math.round(manyBox.h)}
              </small>
            </span>
          </header>
        ) : it ? (
          <header className="fz-head">
            <span className="fz-kind">
              <Icon name={kindOf(it)[0]} />
            </span>
            <span className="fz-who">
              {naming ? (
                <input
                  className="fz-name-in"
                  autoFocus
                  defaultValue={it.name || ''}
                  maxLength={60}
                  aria-label="Layer name"
                  onBlur={(e) => {
                    patch(it.id, { name: e.target.value.trim() || it.name });
                    setNaming(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              ) : (
                <b
                  onDoubleClick={() => setNaming(true)}
                  data-tip="Double-click to rename"
                >
                  {it.type === 'text'
                    ? it.text.split('\n')[0] || 'Text'
                    : it.name || 'Layer'}
                </b>
              )}
              <small>
                {kindOf(it)[1]} · {Math.round(sb.w)} × {Math.round(sb.h)}
              </small>
            </span>
          </header>
        ) : (
          <header className="fz-head">
            <span className="fz-kind">
              <Icon name="layers" />
            </span>
            <span className="fz-who">
              <b>{asset.name || asset.prompt || 'Picture'}</b>
              <small>
                {comp
                  ? `${comp.w} × ${comp.h} · ${comp.items.length} ${comp.items.length === 1 ? 'layer' : 'layers'}`
                  : 'Layers'}
              </small>
            </span>
          </header>
        )}
        {tool === 'mask' && comp && (
          <Section title="Paint mask">
            <Seg
              col="ab"
              label="What it paints"
              value={maskBrush.hide ? 'hide' : 'show'}
              options={[
                { v: 'hide', label: 'Hide' },
                { v: 'show', label: 'Show' },
              ]}
              onChange={(v) =>
                setMaskBrush((b) => ({ ...b, hide: v === 'hide' }))
              }
            />
            <Slide
              label="Size"
              value={maskPx}
              min={1}
              max={sizeMax}
              unit="px"
              onChange={(v) => setMaskBrush((b) => ({ ...b, size: v }))}
            />
            <Slide
              label="Softness"
              value={maskBrush.soft}
              min={0}
              max={100}
              unit="%"
              def={50}
              onChange={(v) => setMaskBrush((b) => ({ ...b, soft: v }))}
            />
            <p className="fz-hint lv-lx-wide">
              {eraseTarget
                ? `Painting on ${eraseTarget.name || 'this layer'}. X swaps Hide and Show.`
                : 'Pick a picture layer to mask.'}
            </p>
            <div className="lv-lx-row lv-lx-wide">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => pickTool('move')}
              >
                Done
              </button>
            </div>
          </Section>
        )}
        {PAINT.has(tool) && tool !== 'mask' && comp && (
          <Section title={tool === 'brush' ? 'Brush' : 'Eraser'}>
            {tool === 'brush' && (
              <>
                <Swatches
                  value={brush.color}
                  onPick={(color) => setBrush((b) => ({ ...b, color }))}
                />
                <Slide
                  label="Opacity"
                  value={Math.round(brush.opacity * 100)}
                  min={1}
                  max={100}
                  unit="%"
                  def={100}
                  onChange={(v) =>
                    setBrush((b) => ({ ...b, opacity: v / 100 }))
                  }
                />
              </>
            )}
            <Slide
              label="Size"
              value={tool === 'brush' ? brushSize : eraserPx}
              min={1}
              max={sizeMax}
              unit="px"
              onChange={(v) =>
                tool === 'brush'
                  ? setBrush((b) => ({ ...b, size: v }))
                  : setEraserSize(v)
              }
            />
            {tool === 'eraser' ? (
              <p className="fz-hint lv-lx-wide">
                {eraseTarget
                  ? `Erasing from ${eraseTarget.name || 'this layer'}.`
                  : 'Pick a picture layer to erase from.'}
              </p>
            ) : (
              <div className="lv-lx-row lv-lx-wide">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setStrokes((s) =>
                      s.filter((x) => x !== s.filter((y) => !y.erase).at(-1)),
                    )
                  }
                  disabled={!strokes.some((s) => !s.erase)}
                >
                  Undo stroke
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => pickTool('move')}
                >
                  Done drawing
                </button>
              </div>
            )}
          </Section>
        )}
        {many && manyBox ? (
          <>
            <Section title="Position">
              <div
                className="lv-lx-icons lv-lx-wide"
                role="group"
                aria-label="Align"
              >
                {ALIGNS.map(([how, icon, tip]) => (
                  <IconBtn
                    key={how}
                    icon={icon}
                    tip={`${tip} ${pickedGroup ? 'to the picture' : 'to each other'}`}
                    onClick={() => alignMany(how)}
                  />
                ))}
              </div>
              <Field
                prefix="X"
                tip="X"
                unit=""
                col="a"
                value={fmt(manyBox.x)}
                onChange={(v, o) =>
                  moveMany(
                    num(v, manyBox.x) - manyBox.x,
                    0,
                    merging(o, 'many-x'),
                  )
                }
              />
              <Field
                prefix="Y"
                tip="Y"
                unit=""
                col="b"
                value={fmt(manyBox.y)}
                onChange={(v, o) =>
                  moveMany(
                    0,
                    num(v, manyBox.y) - manyBox.y,
                    merging(o, 'many-y'),
                  )
                }
              />
              <Field
                prefix="W"
                tip="Width (their shapes kept)"
                unit=""
                col="a"
                min={1}
                value={fmt(manyBox.w)}
                onChange={(v, o) =>
                  scaleMany(
                    Math.max(1, num(v, manyBox.w)) / manyBox.w,
                    merging(o, 'many-w'),
                  )
                }
              />
              <Field
                prefix="H"
                tip="Height (their shapes kept)"
                unit=""
                col="b"
                min={1}
                value={fmt(manyBox.h)}
                onChange={(v, o) =>
                  scaleMany(
                    Math.max(1, num(v, manyBox.h)) / manyBox.h,
                    merging(o, 'many-h'),
                  )
                }
              />
            </Section>
            <Section
              title={pickedGroup ? 'Group' : 'Layers'}
              actions={
                <>
                  <IconBtn
                    icon="dup"
                    tip="Duplicate · ⌘J"
                    onClick={() => duplicate(picks)}
                  />
                  <IconBtn
                    icon="trash"
                    tip="Delete · ⌫"
                    onClick={() => remove(picks)}
                  />
                </>
              }
            >
              <div className="lv-lx-row lv-lx-wide">
                {pickedGroup ? (
                  <button
                    type="button"
                    className="btn btn-sm lv-lx-grpbtn"
                    onClick={() => ungroup()}
                  >
                    Ungroup <kbd>⇧⌘G</kbd>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary lv-lx-grpbtn"
                    onClick={() => group()}
                  >
                    Group <kbd>⌘G</kbd>
                  </button>
                )}
              </div>
              <p className="fz-hint lv-lx-wide">
                {pickedGroup
                  ? 'Double-click a layer on the picture to pick it on its own.'
                  : '⇧-click on the picture, or in the list, to pick more.'}
              </p>
            </Section>
            <Section title="Arrange">
              <div
                className="lv-lx-icons lv-lx-wide"
                role="group"
                aria-label="Arrange"
              >
                {ARRANGE.map(([how, icon, tip, kbd]) => (
                  <IconBtn
                    key={how}
                    icon={icon}
                    tip={`${tip} · ${kbd}`}
                    onClick={() => arrangeOf(picks, how)}
                  />
                ))}
                <i className="lv-lx-sep" />
                {(() => {
                  const shut = pickedGroup
                      ? !!pickedGroup.locked
                      : chosen.every((x) => x.locked),
                    off = pickedGroup
                      ? !!pickedGroup.hidden
                      : chosen.every((x) => x.hidden);
                  return (
                    <>
                      <IconBtn
                        icon={shut ? 'lock' : 'unlock'}
                        tip={shut ? 'Unlock · ⇧⌘L' : 'Lock · ⇧⌘L'}
                        on={shut}
                        onClick={() => toggleMany('locked')}
                      />
                      <IconBtn
                        icon={off ? 'eye-off' : 'eye'}
                        tip={off ? 'Show · ⇧⌘H' : 'Hide · ⇧⌘H'}
                        on={off}
                        onClick={() => toggleMany('hidden')}
                      />
                    </>
                  );
                })()}
              </div>
            </Section>
          </>
        ) : it ? (
          <>
            <Section title="Position">
              <div
                className="lv-lx-icons lv-lx-wide"
                role="group"
                aria-label="Align and flip"
              >
                {ALIGNS.map(([how, icon, tip]) => (
                  <IconBtn
                    key={how}
                    icon={icon}
                    tip={`${tip} to the picture`}
                    onClick={() => alignTo(it.id, how)}
                    disabled={it.locked}
                  />
                ))}
                <i className="lv-lx-sep" />
                <IconBtn
                  icon="flip-h"
                  tip="Flip horizontal · ⇧H"
                  on={!!it.flipX}
                  onClick={() => flip(it.id, 'flipX')}
                />
                <IconBtn
                  icon="flip-v"
                  tip="Flip vertical · ⇧V"
                  on={!!it.flipY}
                  onClick={() => flip(it.id, 'flipY')}
                />
              </div>
              <Field
                prefix="X"
                tip="X"
                unit=""
                col="a"
                value={fmt(ob.x)}
                onChange={(v, o) => setPos('x', v, o)}
                disabled={it.locked}
              />
              <Field
                prefix="Y"
                tip="Y"
                unit=""
                col="b"
                value={fmt(ob.y)}
                onChange={(v, o) => setPos('y', v, o)}
                disabled={it.locked}
              />
              {it.type === 'image' ? (
                <>
                  <Field
                    prefix="W"
                    tip="Width"
                    unit=""
                    col="a"
                    min={1}
                    value={fmt(sb.w)}
                    onChange={(v, o) => setSize('w', v, o)}
                    disabled={it.locked}
                  />
                  <Field
                    prefix="H"
                    tip="Height"
                    unit=""
                    col="b"
                    min={1}
                    value={fmt(sb.h)}
                    onChange={(v, o) => setSize('h', v, o)}
                    disabled={it.locked}
                  />
                  <IconBtn
                    icon={ratioLock ? 'lock' : 'unlock'}
                    tip={
                      ratioLock
                        ? 'Shape kept · click to free it'
                        : 'Keep its shape'
                    }
                    on={ratioLock}
                    col="c"
                    onClick={() => setRatioLock((r) => !r)}
                  />
                </>
              ) : null}
              <Field
                icon="rotate-cw"
                tip="Rotation"
                unit=""
                suffix="°"
                col="a"
                value={fmt(it.rot || 0)}
                onChange={(v, o) =>
                  patch(
                    it.id,
                    T.spinAbout(
                      it,
                      frameOf(it),
                      [sb.x + sb.w / 2, sb.y + sb.h / 2],
                      num(v),
                    ),
                    merging(o, 'rot'),
                  )
                }
                disabled={it.locked}
              />
            </Section>
            <Section
              title="Layer"
              actions={
                <>
                  <IconBtn
                    icon="dup"
                    tip="Duplicate · ⌘J"
                    onClick={() => duplicate([it.id])}
                  />
                  <IconBtn
                    icon="trash"
                    tip="Delete · ⌫"
                    onClick={() => remove(it.id)}
                  />
                </>
              }
            >
              <Select
                col="a"
                icon="blend"
                tip="Blend mode"
                value={it.blend || 'normal'}
                options={T.BLENDS.map(([v, label]) => ({ v, label }))}
                onChange={(v) =>
                  patch(it.id, { blend: v === 'normal' ? undefined : v })
                }
              />
              <Field
                icon="droplet"
                tip="Opacity"
                unit=""
                suffix="%"
                col="b"
                min={0}
                max={100}
                value={String(Math.round((it.opacity ?? 1) * 100))}
                onChange={(v, o) => {
                  const op = clamp(num(v, 100), 0, 100) / 100;
                  patch(
                    it.id,
                    { opacity: op === 1 ? undefined : op },
                    merging(o, 'opacity'),
                  );
                }}
              />
              {it.type === 'image' && (
                <div className="lv-lx-row lv-lx-wide">
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-haspopup="menu"
                    onClick={(e) => swapMenu(e.currentTarget, it)}
                  >
                    <Icon name="image" />
                    Swap picture
                  </button>
                </div>
              )}
            </Section>
            {it.type === 'image' && (
              <Section
                title="Mask"
                actions={
                  it.mask ? (
                    <>
                      <IconBtn
                        icon={it.mask.off ? 'eye-off' : 'eye'}
                        tip={
                          it.mask.off ? 'Turn the mask on' : 'Turn the mask off'
                        }
                        on={!!it.mask.off}
                        onClick={() =>
                          patch(it.id, {
                            mask: {
                              ...it.mask,
                              off: it.mask.off ? undefined : true,
                            },
                          })
                        }
                      />
                      <IconBtn
                        icon="minus"
                        tip="Remove mask"
                        onClick={() => removeMask(it.id)}
                      />
                    </>
                  ) : null
                }
              >
                {!it.mask && (
                  <p className="fz-hint lv-lx-wide">
                    Paint on this layer to hide part of it, and bring it back
                    whenever you like.
                  </p>
                )}
                <div className="lv-lx-row lv-lx-wide">
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-pressed={tool === 'mask'}
                    onClick={() => pickTool(tool === 'mask' ? 'move' : 'mask')}
                  >
                    <Icon name="layer-mask" />
                    {it.mask ? 'Paint mask' : 'Add a mask'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => invertLayerMask(it)}
                  >
                    Invert
                  </button>
                </div>
              </Section>
            )}
            {it.type === 'text' && (
              <Section title="Text">
                <TextField
                  area
                  rows={2}
                  col="all"
                  tip="Text"
                  value={it.text}
                  onChange={(t) =>
                    t.trim()
                      ? patch(it.id, { text: t.slice(0, MAX_TEXT) })
                      : null
                  }
                />
                <FontField
                  value={T.fontName(it.font)}
                  fonts={textFonts(comp)}
                  ownTitle="In this picture"
                  onChange={(v) => patch(it.id, { font: v })}
                />
                <Select
                  col="a"
                  tip="Weight"
                  value={it.weight || 700}
                  options={WEIGHTS.map(([v, label]) => ({ v, label }))}
                  onChange={(v) => patch(it.id, { weight: v })}
                />
                <Field
                  icon="type"
                  tip="Size"
                  unit=""
                  col="b"
                  min={4}
                  value={fmt(it.size)}
                  onChange={(v, o) =>
                    patch(
                      it.id,
                      { size: Math.max(4, num(v, it.size)) },
                      merging(o, 'text-size'),
                    )
                  }
                />
                <Seg
                  col="ab"
                  label="Align text"
                  value={it.align || 'left'}
                  options={[
                    { v: 'left', icon: 'txt-l', tip: 'Align left' },
                    { v: 'center', icon: 'txt-c', tip: 'Align centre' },
                    { v: 'right', icon: 'txt-r', tip: 'Align right' },
                  ]}
                  onChange={(v) =>
                    patch(it.id, { align: v === 'left' ? undefined : v })
                  }
                />
                <ColorRow
                  value={it.color || '#ffffff'}
                  tip="Colour"
                  onChange={(c, o) =>
                    c && patch(it.id, { color: c }, merging(o, 'color'))
                  }
                />
              </Section>
            )}
            <EffectsSection
              key={'fx-' + it.id}
              list={effectsOf(it)}
              kind={it.type === 'text' ? 'text' : 'image'}
              size={Math.max(comp.w, comp.h)}
              onChange={(fx, o) =>
                patch(
                  it.id,
                  { fx, shadow: undefined },
                  merging(o, 'fx-' + o?.merge),
                )
              }
            />
            {it.type === 'image' && it.asset && flare && (
              <Section title="Change with AI">
                <form
                  className="lv-lx-ai lv-lx-wide"
                  onSubmit={(e) => {
                    e.preventDefault();
                    changeLayer(it);
                  }}
                >
                  <textarea
                    rows={2}
                    value={ask}
                    maxLength={300}
                    placeholder={`Change ${it.name || 'this layer'}: describe it`}
                    onChange={(e) => setAsk(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        changeLayer(it);
                      }
                    }}
                  />
                  <GoButton
                    busy={busy === 'change'}
                    disabled={!ask.trim()}
                    cost={flareCost}
                    label="Change"
                  />
                </form>
              </Section>
            )}
            <Section title="Arrange">
              <div
                className="lv-lx-icons lv-lx-wide"
                role="group"
                aria-label="Arrange"
              >
                {ARRANGE.map(([how, icon, tip, kbd]) => (
                  <IconBtn
                    key={how}
                    icon={icon}
                    tip={`${tip} · ${kbd}`}
                    onClick={() => arrangeOf(it.id, how)}
                  />
                ))}
                <i className="lv-lx-sep" />
                <IconBtn
                  icon={it.locked ? 'lock' : 'unlock'}
                  tip={it.locked ? 'Unlock · ⇧⌘L' : 'Lock · ⇧⌘L'}
                  on={!!it.locked}
                  onClick={() => toggle(it.id, 'locked')}
                />
                <IconBtn
                  icon={it.hidden ? 'eye-off' : 'eye'}
                  tip={it.hidden ? 'Show · ⇧⌘H' : 'Hide · ⇧⌘H'}
                  on={!!it.hidden}
                  onClick={() => toggle(it.id, 'hidden')}
                />
              </div>
            </Section>
          </>
        ) : (
          comp &&
          !PAINT.has(tool) && (
            <Section title="Keys">
              <dl className="lv-lx-keys lv-lx-wide">
                {KEYS.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      <kbd>{key}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </Section>
          )
        )}
      </div>
      <form
        className="lv-lx-make"
        onSubmit={(e) => {
          e.preventDefault();
          compose();
        }}
      >
        <b className="fz-t">Make it one picture</b>
        <textarea
          rows={2}
          value={finish}
          maxLength={600}
          placeholder="Anything to say about it (optional)"
          onChange={(e) => setFinish(e.target.value)}
        />
        <div className="lv-lx-chips">
          <RunChips
            models={setup.models}
            model={model}
            onModel={setModel}
            picked={picked}
            onPick={setPicked}
            settings={composeSettings}
            capabilities={setup.capabilities}
            keys={['res', 'quality']}
          />
        </div>
        <div className="lv-lx-row">
          <button
            type="button"
            className="btn btn-sm"
            disabled={!!busy || !comp}
            onClick={saveFlat}
            data-tip="Keep it as it is, as a new image beside this one"
          >
            {busy === 'save' ? 'Saving…' : 'Save image'}
          </button>
          <GoButton
            busy={busy === 'compose'}
            disabled={
              !comp ||
              !!whyCompose ||
              comp.runs.some((r) => r.kind === 'compose')
            }
            cost={composeCost}
            label="Make picture"
          />
        </div>
        {(ready ||
          comp?.runs.some((r) => r.kind === 'compose') ||
          whyCompose) && (
          <p className="fz-hint">
            {comp?.runs.some((r) => r.kind === 'compose') ? (
              'Making the picture; it joins this image’s grid.'
            ) : ready ? (
              <>
                The picture is ready, in this image’s grid.{' '}
                <button
                  type="button"
                  className="lv-lx-link"
                  onClick={() => onShow?.(ready)}
                >
                  View it
                </button>
              </>
            ) : (
              whyCompose
            )}
          </p>
        )}
      </form>
    </aside>
  );

  // Its pictures still on their way (opened by a link, say): the stage says so,
  // rather than showing an empty checkerboard. A while on, it stops saying.
  const coming = comp
    ? comp.items.filter(
        (x) =>
          x.type === 'image' &&
          !hiddenOf(x) &&
          (!urlOf(x) || !lookCache.get(urlOf(x))),
      )
    : [];
  const [gaveUp, setGaveUp] = useState(false);
  const loading = !gaveUp && !splitting && (!comp || coming.length > 0);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setGaveUp(true), 30000);
    return () => clearTimeout(t);
  }, [loading]);
  const sub = !comp
    ? 'Layers'
    : splitting
      ? 'Splitting into layers…'
      : `${comp.items.length} ${comp.items.length === 1 ? 'layer' : 'layers'}`;
  const pct = (n, of) => `${(n / of) * 100}%`;
  const showSel =
    it &&
    !hiddenOf(it) &&
    tool === 'move' &&
    editing !== it.id &&
    !splitting &&
    !space &&
    !preview;
  const showMany =
    many && manyBox && tool === 'move' && !splitting && !space && !preview;
  // What a picture layer's cut by on the stage: the canvas being painted, its
  // kept mask, or (a stroke's first, or its mask off) nothing.
  const maskShown = (x) => {
    const w = maskWork.current;
    const url = maskOf(x);
    if (w && w.id === x.id && w.painting) return { url, live: w.canvas };
    if (x.mask?.off) return null;
    if (w && w.id === x.id && w.url === url) return { url, live: w.canvas };
    return url ? { url } : null;
  };
  // The layers as the stage shows them: as they are, or a frame of the
  // video.
  const drawn = comp
    ? preview
      ? M.frameAt(comp, tracks, starts, tm, motionOpts)
      : comp.items
    : [];
  const timeline = comp && !splitting && comp.items.length > 1 && (
    <LayerTimeline
      rows={comp.items
        .slice()
        .reverse()
        .filter((x) => !hiddenOf(x))
        .map((x) => ({
          id: x.id,
          name:
            x.type === 'text'
              ? x.text.split('\n')[0] || 'Text'
              : x.name || 'Layer',
          thumb:
            x.type === 'image' ? (
              <Thumb url={urlOf(x)} box={boxOf(urlOf(x))} ratio={x.w / x.h} />
            ) : (
              <Icon name="type" />
            ),
        }))}
      tracks={tracks}
      length={vlen}
      motion={M.motionOf(comp)}
      tm={preview ? tm : null}
      playing={playing}
      open={tlOpen}
      sel={sel}
      size={videoSize(comp.w, comp.h)}
      exporting={exporting}
      onOpen={setTlOpen}
      onPlay={play}
      onSeek={seek}
      onPreset={preset}
      onRetime={retime}
      onPick={pickLayer}
      onStartHere={startHere}
      onResetTiming={() => preset({})}
      onExport={exportVideo}
      onStopExport={() => (stopExport.current = true)}
    />
  );

  return (
    <ToolFrame
      asset={asset}
      label="Layers"
      sub={sub}
      tabs={tabs}
      onClose={close}
      rail={rail}
      active={active}
      stage={stage}
      download={{
        onClick: download,
        busy: downloading,
        tip: 'Download the composition as a PNG',
      }}
      controls={
        <>
          <div className="seg" role="group" aria-label="Tool">
            {TOOLS.map(([id, label, key, icon]) => (
              <button
                key={id}
                type="button"
                aria-pressed={tool === id}
                aria-label={label}
                data-tip={label}
                data-key={key}
                onClick={() => pickTool(id)}
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Undo"
            data-tip="Undo"
            data-key="⌘Z"
            disabled={!hist.current.past.length}
            onClick={undo}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Redo"
            data-tip="Redo"
            data-key="⇧⌘Z"
            disabled={!hist.current.future.length}
            onClick={redo}
          >
            <Icon name="redo" />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-plain lv-lx-zoom"
            aria-haspopup="menu"
            data-tip="Zoom"
            onClick={zoomMenu}
            disabled={!comp || splitting}
          >
            {Math.round(k * 100)}%
            <Icon name="chev-d" />
          </button>
        </>
      }
      left={left}
      side={inspector}
    >
      <div className="lv-lx-col">
        <div
          ref={view}
          className={
            'lv-lx-view' +
            (space || tool === 'hand' ? ' lv-pan' : '') +
            (panning ? ' lv-panning' : '') +
            (preview ? ' lv-previewing' : '')
          }
          data-tool={tool}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setCursor(null)}
          onDoubleClick={(e) => {
            if (
              !comp ||
              !fitted ||
              preview ||
              tool !== 'move' ||
              e.target.closest('[data-h]')
            )
              return;
            const t = hit(at(e));
            if (!t) return;
            // Into a group: its layer is picked on its own.
            if (t.g) {
              setInside(t.g);
              setSel(t.id);
            }
            if (t.type === 'text') setEditing(t.id);
          }}
          onContextMenu={(e) => {
            if (!comp || !fitted || splitting || preview) return;
            const p = at(e);
            if (
              many &&
              manyBox &&
              p[0] >= manyBox.x &&
              p[0] <= manyBox.x + manyBox.w &&
              p[1] >= manyBox.y &&
              p[1] <= manyBox.y + manyBox.h
            ) {
              e.preventDefault();
              return manyMenu({ x: e.clientX, y: e.clientY });
            }
            const t = it && !hiddenOf(it) && over(it, p) ? it : hit(p);
            if (!t) return;
            e.preventDefault();
            if (t !== it && t.g && t.g !== inside) {
              const unit = unitOf(t);
              setPicks(unit);
              return manyMenu({ x: e.clientX, y: e.clientY }, unit);
            }
            setSel(t.id);
            layerMenu({ x: e.clientX, y: e.clientY }, t);
          }}
        >
          {loading && (
            <div className="lv-lx-status lv-lx-loading" role="status">
              <span className="spin" aria-hidden="true" />
              <span className="lv-ellipsis">
                {comp && comp.items.length > 1
                  ? `Loading layers · ${comp.items.filter((x) => x.type === 'image' && !hiddenOf(x)).length - coming.length} of ${comp.items.filter((x) => x.type === 'image' && !hiddenOf(x)).length}`
                  : 'Loading the picture'}
                …
              </span>
            </div>
          )}
          {comp && fitted && (
            <div
              className={'lv-lx-scene' + (splitting ? ' lv-splitting' : '')}
              style={{
                width: comp.w * k,
                height: comp.h * k,
                translate: `calc(-50% + ${shown.x}px) calc(-50% + ${shown.y}px)`,
              }}
            >
              <div className="lv-lx-stack">
                {/* The sheets it's coming apart into, below the picture. */}
                {Array.from(
                  { length: splitting ? sheets : MAX_SHEETS },
                  (_, i) => (
                    <span
                      key={i}
                      className={
                        'lv-lx-sheet' +
                        (splitting ? ' on' : '') +
                        (got[i] ? ' got' : '')
                      }
                      aria-hidden="true"
                      style={{
                        '--i': i,
                        '--gap': `${Math.max(10, Math.min(36, 220 / Math.max(1, sheets)))}px`,
                        '--n': sheets,
                        backgroundImage: `url("${got[i]?.url || asset.url}")`,
                      }}
                    />
                  ),
                )}
                <div ref={frame} className="lv-lx-frame">
                  <div className="lv-lx-layers">
                    {drawn.map((x) =>
                      hiddenOf(x) ? null : x.type === 'image' ? (
                        <LayerPicture
                          key={x.id}
                          it={x}
                          url={urlOf(x)}
                          mask={maskShown(x)}
                          tick={maskTick}
                          ghost={tool === 'mask' && sel === x.id}
                          k={k}
                          className={
                            'lv-lx-img' + (fresh.has(x.id) ? ' lv-new' : '')
                          }
                          style={{
                            left: pct(x.x, comp.w),
                            top: pct(x.y, comp.h),
                            width: pct(x.w, comp.w),
                            height: pct(x.h, comp.h),
                            opacity: x.opacity ?? 1,
                            transform: M.turnCss(x),
                            mixBlendMode: x.blend || undefined,
                            ...(fresh.has(x.id)
                              ? { '--n': fresh.get(x.id) }
                              : {}),
                          }}
                        />
                      ) : (
                        <TextLayer
                          key={x.id}
                          it={x}
                          k={k}
                          comp={comp}
                          editing={editing === x.id}
                          onDone={(text) => {
                            setEditing(null);
                            if (!text.trim()) remove(x.id);
                            else if (text !== x.text)
                              patch(x.id, { text: text.slice(0, MAX_TEXT) });
                          }}
                        />
                      ),
                    )}
                  </div>
                  {PAINT.has(tool) && (
                    <canvas
                      ref={drawRef}
                      className="lv-lx-draw"
                      width={Math.round(
                        comp.w * Math.min(1, 2048 / Math.max(comp.w, comp.h)),
                      )}
                      height={Math.round(
                        comp.h * Math.min(1, 2048 / Math.max(comp.w, comp.h)),
                      )}
                    />
                  )}
                  {splitting && <i className="lv-lx-scan" aria-hidden="true" />}
                </div>
              </div>
              {!splitting && (
                <div className="lv-lx-over" aria-hidden="true">
                  {showSel && (
                    <Selection
                      b={sb}
                      f={frameOf(it)}
                      rot={it.rot || 0}
                      comp={comp}
                      edges={
                        it.type === 'image' && sb.w * k > 48 && sb.h * k > 48
                      }
                      locked={lockedOf(it)}
                    />
                  )}
                  {/* Several picked: each outlined, and one box round them all. */}
                  {showMany &&
                    !manyTurn &&
                    chosen
                      .filter((x) => !hiddenOf(x))
                      .map((x) => {
                        const b = outer(x);
                        return (
                          <i
                            key={x.id}
                            className="lv-lx-pickbox"
                            style={{
                              left: pct(b.x, comp.w),
                              top: pct(b.y, comp.h),
                              width: pct(b.w, comp.w),
                              height: pct(b.h, comp.h),
                            }}
                          />
                        );
                      })}
                  {showMany && (
                    <Selection
                      b={manyTurn?.b || manyBox}
                      f={manyTurn?.b || manyBox}
                      rot={manyTurn?.a || 0}
                      comp={comp}
                      edges={false}
                      locked={chosen.every(lockedOf)}
                      many
                    />
                  )}
                  {guides.map((g, i) =>
                    g.axis === 'x' ? (
                      <i
                        key={i}
                        className="lv-lx-guide x"
                        style={{
                          left: pct(g.at, comp.w),
                          top: pct(g.from, comp.h),
                          height: pct(g.to - g.from, comp.h),
                        }}
                      />
                    ) : (
                      <i
                        key={i}
                        className="lv-lx-guide y"
                        style={{
                          top: pct(g.at, comp.h),
                          left: pct(g.from, comp.w),
                          width: pct(g.to - g.from, comp.w),
                        }}
                      />
                    ),
                  )}
                  {hud && (ob || manyTurn?.b || manyBox) && (
                    <span
                      className="lv-lx-hud"
                      style={{
                        left: pct(
                          (ob || manyTurn?.b || manyBox).x +
                            (ob || manyTurn?.b || manyBox).w / 2,
                          comp.w,
                        ),
                        top: pct(
                          (ob || manyTurn?.b || manyBox).y +
                            (ob || manyTurn?.b || manyBox).h,
                          comp.h,
                        ),
                      }}
                    >
                      {hud}
                    </span>
                  )}
                  {PAINT.has(tool) && cursor && (
                    <span
                      className={
                        'lv-lx-ring' + (tool === 'eraser' ? ' erase' : '')
                      }
                      style={{
                        left: pct(cursor[0], comp.w),
                        top: pct(cursor[1], comp.h),
                        width: ringPx * k,
                        height: ringPx * k,
                      }}
                    />
                  )}
                </div>
              )}
              {splitting && (
                <div className="lv-lx-status" role="status">
                  <span className="spin" aria-hidden="true" />
                  <span className="lv-ellipsis">
                    {busy === 'split' && !splitRun
                      ? 'Starting the split'
                      : stepText}
                    …
                  </span>
                  <time className="lv-lx-time">{clock(splitSec)}</time>
                  {total && (
                    <span className="lv-lx-bar" aria-hidden="true">
                      <i style={{ width: `${(got.length / total) * 100}%` }} />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              const to = swapping.current;
              swapping.current = null;
              if (f) to ? swapUpload(to, f) : upload(f);
            }}
          />
          {preview && (
            <div className="lv-lx-previewing" role="status">
              <Icon name="film" />
              <span>{tm === 0 ? 'Before' : `Preview · ${M.clockOf(tm)}`}</span>
              <button type="button" onClick={() => seek(null)}>
                Edit layers
              </button>
            </div>
          )}
        </div>
        {timeline}
      </div>
      {picking &&
        host.pictures({
          ...picking,
          onPick: (src, a) => {
            setPicking(null);
            if (a)
              picking.swap
                ? swapPicture(picking.swap, a.url, a.name || 'Picture', a.id)
                : addPicture(a.url, a.name || 'Picture', a.id);
          },
          onClose: () => setPicking(null),
        })}
    </ToolFrame>
  );
}

/** The selected layer's box where it shows, turned with it about its
    frame's middle (`f`): corner handles to resize it (its shape kept; ⇧
    frees it), edge handles to stretch a picture, and a handle above to
    turn it. */
function Selection({ b, f, rot, comp, edges, locked, many }) {
  const ox = b.w ? ((f.x + f.w / 2 - b.x) / b.w) * 100 : 50,
    oy = b.h ? ((f.y + f.h / 2 - b.y) / b.h) * 100 : 50;
  return (
    <div
      className={
        'lv-lx-sel' + (locked ? ' locked' : '') + (many ? ' many' : '')
      }
      style={{
        left: `${(b.x / comp.w) * 100}%`,
        top: `${(b.y / comp.h) * 100}%`,
        width: `${(b.w / comp.w) * 100}%`,
        height: `${(b.h / comp.h) * 100}%`,
        transform: rot ? `rotate(${rot}deg)` : undefined,
        transformOrigin: `${ox}% ${oy}%`,
      }}
    >
      {!locked && (
        <>
          {CORNERS.map((h) => (
            <span
              key={'r' + h}
              data-h="rot"
              className={'lv-lx-rz lv-lx-' + h}
            />
          ))}
          {edges &&
            EDGES.map((h) => (
              <span
                key={h}
                data-h={h}
                className={'lv-lx-h lv-lx-edge lv-lx-' + h}
              />
            ))}
          {CORNERS.map((h) => (
            <span key={h} data-h={h} className={'lv-lx-h lv-lx-' + h} />
          ))}
          <span data-h="rot" className="lv-lx-rot" />
        </>
      )}
    </div>
  );
}

/** A text layer: its words where they sit, turned, blended and adjusted
    as set, and typed into where it's being edited (Enter makes a new line;
    leaving the field or Esc keeps them). */
function TextLayer({ it, k, comp, editing, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    // After the click that placed it has finished moving the focus.
    const t = setTimeout(() => {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }, 0);
    return () => clearTimeout(t);
  }, [editing]);
  return (
    <div
      ref={ref}
      className={'lv-lx-text' + (editing ? ' lv-editing' : '')}
      contentEditable={editing}
      suppressContentEditableWarning
      spellCheck={false}
      style={{
        left: `${(it.x / comp.w) * 100}%`,
        top: `${(it.y / comp.h) * 100}%`,
        fontSize: it.size * k,
        lineHeight: LINE,
        color: it.color,
        fontFamily: T.fontOf(it.font),
        fontWeight: it.weight || 700,
        textAlign: it.align || 'left',
        opacity: it.opacity ?? 1,
        transform: M.turnCss(it),
        filter: T.filterOf(it, k) || undefined,
        mixBlendMode: it.blend || undefined,
      }}
      onPointerDown={(e) => editing && e.stopPropagation()}
      onBlur={(e) =>
        editing && onDone(e.currentTarget.innerText.replace(/\n$/, ''))
      }
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    >
      {it.text}
    </div>
  );
}

/** A picture layer on the stage: its picture, or with pixel effects
    (effects.js) a canvas they're drawn on (fxRender.js), as large as it
    shows, as the flattened picture draws it; the layer's own effects as
    its CSS filter (`k` screen pixels to each of the composition's). */
function LayerPicture({ it, url, mask, tick, ghost, k, className, style }) {
  const ref = useRef(null);
  const fx = effectsOf(it);
  const pix = hasPixels(fx) && canPixels();
  // With a mask (layerMasks.js), it's cut on that canvas too: its mask being
  // painted (`mask.live`), or the one at its link.
  const [img, setImg] = useState(null);
  const [read, setRead] = useState(null);
  const [drawn, setDrawn] = useState(false);
  const cut = mask ? mask.live || read : null;
  const onCanvas = pix || !!mask;
  useEffect(() => {
    if (!mask?.url) return setRead(null);
    let on = true;
    readMask(mask.url, loadImage)
      .then((c) => on && setRead(c))
      .catch(() => on && setRead(null));
    return () => {
      on = false;
    };
  }, [mask?.url]);
  useEffect(() => {
    if (!onCanvas || !url) return;
    let on = true;
    loadImage(url)
      .then((i) => on && setImg(i))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [onCanvas, url]);
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const dw = Math.round(it.w * k * dpr);
  const sig = JSON.stringify(pixelList(fx));
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!onCanvas || !img || !cv || (mask && !cut)) {
      setDrawn(false);
      return;
    }
    const iw = img.naturalWidth,
      ih = img.naturalHeight;
    const w = Math.max(1, Math.min(iw, dw)),
      h = Math.max(1, Math.round((w * ih) / iw));
    let ok = true;
    if (pix) ok = !!fxCopy(img, fx, { w, h, k: w / Math.max(1, it.w) }, cv);
    else {
      if (cv.width !== w) cv.width = w;
      if (cv.height !== h) cv.height = h;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
    }
    if (ok && cut) {
      const g = cv.getContext('2d');
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(cut, 0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
    }
    setDrawn(ok);
  }, [onCanvas, pix, img, dw, sig, it.w, cut, tick]);
  const filter = T.filterOf(it, k, { pixels: pix }) || undefined;
  // What the mask hides, faint, to paint back while its mask is painted.
  const under = ghost && mask && (
    <img
      className="lv-lx-img lv-lx-ghost"
      src={url}
      alt=""
      draggable="false"
      style={{ ...style, opacity: 0.2, mixBlendMode: undefined }}
    />
  );
  if (!onCanvas)
    return (
      <img
        className={className}
        src={url}
        alt=""
        draggable="false"
        style={{ ...style, filter }}
      />
    );
  return (
    <>
      {under}
      {!drawn && !mask && (
        <img
          className={className}
          src={url}
          alt=""
          draggable="false"
          style={{ ...style, filter: T.filterOf(it, k) || undefined }}
        />
      )}
      <canvas
        ref={ref}
        className={className}
        aria-hidden="true"
        style={{ ...style, filter, ...(drawn ? {} : { visibility: 'hidden' }) }}
      />
    </>
  );
}

/** A setting on a slider, with its value to type in; a double-click on
    its name puts it back to `def`. */
function Slide({ label, value, min, max, step = 1, unit = '', def, onChange }) {
  const [text, setText] = useState(null);
  const commit = () => {
    if (text == null) return;
    const n = parseFloat(text);
    setText(null);
    if (Number.isFinite(n)) onChange(clamp(n, min, max));
  };
  return (
    <div className="lv-lx-slide lv-lx-wide">
      <span
        onDoubleClick={def != null ? () => onChange(def) : undefined}
        data-tip={
          def != null && value !== def ? 'Double-click to reset' : undefined
        }
      >
        {label}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--v': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(+e.target.value, { merge: 'slide' })}
      />
      <label className="lv-lx-num">
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} value`}
          value={text ?? String(Math.round(value))}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') {
              setText(null);
              requestAnimationFrame(() => e.target.blur());
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              setText(null);
              onChange(
                clamp(
                  value +
                    (e.key === 'ArrowUp' ? 1 : -1) *
                      step *
                      (e.shiftKey ? 10 : 1),
                  min,
                  max,
                ),
                { merge: 'slide' },
              );
            }
          }}
        />
        {unit && <small>{unit}</small>}
      </label>
    </div>
  );
}

/** Colour swatches, and any colour. */
function Swatches({ value, onPick }) {
  return (
    <span
      className="lv-lx-swatches lv-lx-wide"
      role="group"
      aria-label="Colour"
    >
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          aria-pressed={value === c}
          style={{ '--c': c }}
          onClick={() => onPick(c)}
        />
      ))}
      <label className="lv-lx-any" data-tip="Any colour">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#ffffff'}
          onChange={(e) => onPick(e.target.value)}
        />
      </label>
    </span>
  );
}

/** A layer's thumbnail, zoomed to where its pixels show (its frame is
    often the whole composition, the element small in it). */
const THUMB = 28;
function Thumb({ url, box, ratio }) {
  const [x0, y0, x1, y1] = box;
  // In units of the picture's height: the part that shows, and the scale
  // that fits it in the thumbnail.
  const rw = (x1 - x0) * ratio,
    rh = y1 - y0;
  const s = THUMB / Math.max(rw, rh, 1e-3);
  return (
    <img
      src={url}
      alt=""
      draggable="false"
      style={{
        position: 'absolute',
        maxWidth: 'none',
        height: s,
        width: s * ratio,
        left: -x0 * s * ratio + (THUMB - rw * s) / 2,
        top: -y0 * s + (THUMB - rh * s) / 2,
      }}
    />
  );
}
