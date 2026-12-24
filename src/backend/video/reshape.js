import { frameOf, groupOf, groupsOf, layersOf } from './edit.js';
import { shownOf, windowOf } from './frame.js';
import { hasBack, isBack } from './fitBack.js';
import { CROP_KEYS, NEAR, keyedAt, valueAt } from './keys.js';
import { bendOf } from './paths.js';
import { camLayoutOf, camShapeOf } from './record.js';
import { isBackground, isScreen } from './screenFx.js';
import { LINE_SHAPES, shapeSize } from './shapes.js';
import { styleOf, withStyle } from './captions.js';

/* A whole edit turned into another shape, looking made for it. A clip's place
   and size are frame pixels, so changing `ratio` alone leaves a corner camera
   adrift and a full-frame one zoomed in. Here each clip keeps what it was doing
   on the frame, at every keyframe:

   - what covered the frame covers the new one, as far in as it was;
   - what spanned one way spans the new frame that way;
   - anything else stays the same size, the same way from the edge it was near,
     or as far across as it was, and on the frame if it was on it;
   - a story scene whose picture no longer fills the frame is shown whole on a
     background (fitBack.js) or fills it, cropped: fit when filling would lose
     much of it, and either can be chosen, for all or scene by scene;
   - an HTML page is drawn again at the new shape (media.js), and captions keep
     their place in the frame's height.

   One pure call, so the editor's one undo step and an agent's `settings` do the
   same. It says what it did and what a person should look at (`reshaped`, read
   back by get_video). Times aren't touched: chapters, cameras still to record
   and the words read from the teleprompter stay as they are. */

// A box this near an edge (a share of the frame's short side) stays that near it.
const EDGE = 0.15;
// Filling the frame may cost this much of a picture without asking.
const FILL_LOSS = 0.08;
// Within this much of a frame's width or height, it spans it.
const SPAN = 0.98;
// A share of a frame's half width: off its middle by less isn't by an edge.
const CENTRE = 0.1;
const SLACK = 1.5;
const NOTES = 12;

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;
const isMedia = (c) => c.kind === 'video' || c.kind === 'image';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const UNIT = { x: 0, y: 0, s: 1, rot: 0 };
const nameOf = (c) =>
  String(c.name || c.text || 'A clip')
    .replace(/\s+/g, ' ')
    .slice(0, 48);
// How far a `w` × `h` box turned `rot` degrees reaches each way from its middle.
function reach(w, h, rot) {
  const a = ((rot || 0) * Math.PI) / 180;
  return [
    (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2,
    (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2,
  ];
}

/** Where a box's middle goes on one axis: `p` from the frame's middle, `half`
    the old frame's half size and `half2` the new one's, `b` and `b2` how far
    the box reaches, `short` the frame's short side. By an edge, as far from
    it, hanging over it as far if it did; else as far across as it was, kept on
    the frame if it was on it. */
export function placeOn(p, half, half2, b, b2, short) {
  if (Math.abs(half2 - half) < 0.5 && Math.abs(b2 - b) < 0.5) return p;
  const near = half - Math.abs(p) - b;
  if (Math.abs(p) >= half * CENTRE && near <= short * EDGE)
    return Math.sign(p) * (half2 - near - b2);
  const q = (p * half2) / half;
  const room = Math.max(0, half2 - b2);
  return near >= 0 ? clamp(q, -room, room) : q;
}

/** How much of a picture `ar` wide over high a frame `F` crops away to fill it,
    0–1. */
export const fillLoss = (ar, F) => {
  const r = F.w / F.h;
  return ar > 0 ? 1 - Math.min(ar, r) / Math.max(ar, r) : 0;
};

// Clip `c` as its window's worked out on frame `F`: a page is drawn at the
// frame's shape; a file not read yet goes by `dims`, else by the old frame's.
function sized(c, F, dims, was) {
  if (c.html) return { ...c, ar: F.w / F.h };
  if (c.ar > 0) return c;
  const d = dims?.(c);
  return { ...c, ar: d?.w > 0 && d?.h > 0 ? d.w / d.h : was.w / was.h };
}
// Its whole picture's shape as it's shown (its crop).
const shownShape = (c) => {
  const [w, h] = shownOf(c, (c.ar || 1) * 1000, 1000);
  return w / h;
};

// Whether picture clip `c` is a plain scene: it fills the frame `F` as it is,
// not framed, moved, sized or masked, so it could fit or fill any shape. (A
// camera fills: a face in a strip on a background helps nobody. A screen look
// lays itself out; a page is drawn at the frame's shape.) `bars`: one shown
// whole, with bars of its own, counts too.
export function plainScene(c, F, dims, { bars = false } = {}) {
  if (
    !isMedia(c) ||
    !c.asset ||
    c.html ||
    c.mask ||
    c.cut ||
    c.rec === 'cam' ||
    c.grp ||
    isScreen(c)
  )
    return false;
  if (
    c.x ||
    c.y ||
    c.rot ||
    c.rx ||
    c.ry ||
    Math.abs((c.scale ?? 1) - 1) > 0.02
  )
    return false;
  if (
    ['x', 'y', 'scale', 'rot', 'rx', 'ry', 'cropl'].some(
      (p) => c.keys?.[p]?.length,
    )
  )
    return false;
  if (c.fit !== 'contain' || hasBack(c) || bars) return true;
  // Shown whole with bars: only a scene of the story, and only one that had
  // none (a graphic shows small, over the story).
  return !c.ov && fillLoss(shownShape(sized(c, F, dims, F)), F) < 0.01;
}

// Whether clip `c`'s file's shape is known here. (An edit made by an agent may
// not say: a clip's only drawn knowing it. Fit is safe either way, as a picture
// that fits the frame shows nothing behind it.)
const measured = (c, dims) => c.ar > 0 || c.html || dims?.(c)?.w > 0;
/** The scenes of edit `edit` whose picture doesn't fill its frame: fit on a
    background or filling it, cropped. One of a shape not known yet counts,
    unless `sure` (for saying how many there are). */
export function scenesOff(edit, { dims, sure = false } = {}) {
  const F = frameOf(edit.ratio);
  return edit.clips.filter(
    (c) =>
      plainScene(c, F, dims) &&
      (measured(c, dims)
        ? fillLoss(shownShape(sized(c, F, dims, F)), F) >= 0.01
        : !sure || hasBack(c)),
  );
}
/** How edit `edit`'s scenes that don't fill it are shown: { list, fit: 'fit' |
    'fill' | 'mixed', back: what's behind those fit, when they share it }. */
export function scenesFitOf(edit, opts) {
  const list = scenesOff(edit, { ...opts, sure: true });
  const fits = list.filter((c) => c.fit === 'contain');
  const backs = new Set(fits.map((c) => c.back || null));
  return {
    list,
    fit: !fits.length ? 'fill' : fits.length === list.length ? 'fit' : 'mixed',
    back: backs.size === 1 ? [...backs][0] : null,
  };
}
/** What the Fit control sets on clip `c` on frame `F`: shown whole ('contain'),
    a plain scene on a background of its own unless it has one; else filling
    the frame. */
export const fitPatch = (c, v, F) =>
  v === 'contain'
    ? {
        fit: v,
        back: isBack(c.back) ? c.back : plainScene(c, F) ? 'auto' : undefined,
      }
    : { fit: v, back: undefined };
/** Clip `c` fit on background `back` ('fit') or filling its frame ('fill'). */
export const fitted = (c, mode, back = 'auto') =>
  mode === 'fill'
    ? { ...c, fit: undefined, back: undefined }
    : { ...c, fit: 'contain', back: isBack(back) ? back : c.back || 'auto' };
/** Edit `edit` with its scenes that don't fill it (or those of `ids`) fit on a
    background or filling it. `back` left out keeps what each has. */
export function withScenesFit(edit, mode, back, { dims, ids } = {}) {
  const on = new Set(ids || scenesOff(edit, { dims }).map((c) => c.id));
  if (!on.size) return edit;
  return {
    ...edit,
    clips: edit.clips.map((c) => (on.has(c.id) ? fitted(c, mode, back) : c)),
  };
}

// The keyframes that move or size clip `c`, each time once.
function timesOf(c) {
  const out = [];
  for (const p of ['x', 'y', 'scale', 'rot', 'w', 'h', 'rad', ...CROP_KEYS])
    for (const [t] of c.keys?.[p] || [])
      if (!out.some((o) => Math.abs(o - t) <= NEAR)) out.push(t);
  return out.sort((a, b) => a - b);
}
// How clip `c` eases from its keyframes at `lt`, to key what wasn't.
function easeNear(c, lt) {
  for (const p of ['x', 'y', 'scale']) {
    const k = c.keys?.[p]?.find(([t]) => Math.abs(t - lt) <= NEAR);
    if (k?.[2]) return k[2];
  }
  return null;
}
// As it is `lt` seconds in (null: its own values, with no keyframes).
const poseOf = (c, lt) =>
  lt == null
    ? { x: c.x || 0, y: c.y || 0, s: c.scale ?? 1, rot: c.rot || 0, clip: c }
    : {
        x: Number(valueAt(c, 'x', lt)) || 0,
        y: Number(valueAt(c, 'y', lt)) || 0,
        s: Number(valueAt(c, 'scale', lt)) || 0,
        rot: Number(valueAt(c, 'rot', lt)) || 0,
        clip: keyedAt(c, lt),
      };
const KEPT = { x: r1, y: r1, scale: r3, w: r1, h: r1, rad: r1 };
const DROPPED = { x: 0, y: 0, scale: 1 };
// A clip's field as it's kept: nothing when it's what it would be anyway.
const field = (p, v) => {
  const n = KEPT[p](v);
  return n === DROPPED[p] ? undefined : n;
};
// Clip `c` with `pose(as)` ({ x, y, scale, ... }: where it is, as poseOf says)
// on its own values and at each of its keyframes; a value that wasn't keyed
// and now moves is keyed. Its path's bends scale with the frame.
function remapped(c, pose, F, F2) {
  const out = { ...c };
  const rest = pose(poseOf(c, null));
  for (const [p, v] of Object.entries(rest)) out[p] = field(p, v);
  const times = timesOf(c);
  if (!times.length) return out;
  const at = times.map((t) => [t, pose(poseOf(c, t))]);
  const bent = { x: F2.w / F.w, y: F2.h / F.h };
  const keys = { ...c.keys };
  for (const p of Object.keys(rest)) {
    const list = c.keys?.[p];
    if (list?.length) {
      keys[p] = list.map((k) => {
        const v = KEPT[p](at.find(([t]) => Math.abs(t - k[0]) <= NEAR)[1][p]);
        const b = bendOf(k);
        return b
          ? [k[0], v, k[2] ?? null, [r1(b[0] * bent[p]), r1(b[1] * bent[p])]]
          : [k[0], v, ...k.slice(2)];
      });
      continue;
    }
    const vals = at.map(([, m]) => KEPT[p](m[p]));
    if (
      vals.every(
        (v) => Math.abs(v - vals[0]) <= 0.5 * (p === 'scale' ? 0.002 : 1),
      )
    )
      out[p] = field(p, at[0][1][p]);
    else
      keys[p] = at.map(([t, m], i) =>
        easeNear(c, t) ? [t, vals[i], easeNear(c, t)] : [t, vals[i]],
      );
  }
  out.keys = keys;
  return out;
}

// Where a picture or a video goes: as poseOf says it is on `F`, where it is on
// `F2`.
function mediaPose(c, { x, y, s, rot, clip }, F, F2, dims) {
  const k = clip;
  const a = sized(k, F, dims, F),
    b = sized(k, F2, dims, F);
  const one = windowOf(a, UNIT, F),
    two = windowOf(b, UNIT, F2);
  // Laid out by the frame itself (a background of its own, a screen look's).
  if (hasBack(k) || (isScreen(k) && isBackground(k.bgc)))
    return { x: (x * F2.w) / F.w, y: (y * F2.h) / F.h, scale: s };
  const w = one.w * s,
    h = one.h * s;
  const short = Math.min(F.w, F.h);
  const covers =
    !rot &&
    w >= F.w - SLACK &&
    h >= F.h - SLACK &&
    Math.abs(x) <= (w - F.w) / 2 + SLACK &&
    Math.abs(y) <= (h - F.h) / 2 + SLACK;
  if (covers) {
    // As far in as it was, showing the same middle.
    const z = Math.max(1, Math.min(w / F.w, h / F.h));
    const s2 = Math.max(F2.w / two.w, F2.h / two.h) * z;
    const w2 = two.w * s2,
      h2 = two.h * s2;
    const out = {
      x: clamp((x * w2) / w, -(w2 - F2.w) / 2, (w2 - F2.w) / 2),
      y: clamp((y * h2) / h, -(h2 - F2.h) / 2, (h2 - F2.h) / 2),
      scale: s2,
    };
    if (k.mask !== 'round') return out;
    // Rounded corners were past the old frame's edge. Where the new frame's
    // edges would show them, they're square while it fills the frame.
    const rad = k.rad ?? 24;
    return { ...out, rad: Math.max(w2 - F2.w, h2 - F2.h) / 2 < rad ? 0 : rad };
  }
  let s2;
  if (k.html) s2 = s;
  else {
    const spanW = w >= F.w * SPAN,
      spanH = h >= F.h * SPAN;
    let n = 1;
    if (spanW && !spanH)
      n = h <= F.h ? Math.min(F2.w / F.w, F2.h / h) : F2.w / F.w;
    else if (spanH && !spanW)
      n = w <= F.w ? Math.min(F2.h / F.h, F2.w / w) : F2.h / F.h;
    else if (spanW && spanH) n = Math.max(F2.w / F.w, F2.h / F.h);
    else {
      // Too big for the new frame: as much of it as it was of the old.
      if (w > F2.w * SPAN) n = Math.min(n, F2.w / F.w);
      if (h > F2.h * SPAN) n = Math.min(n, F2.h / F.h);
    }
    s2 = (w * n) / two.w;
  }
  const [bx, by] = reach(w, h, rot);
  const [bx2, by2] = reach(two.w * s2, two.h * s2, rot);
  return {
    x: placeOn(x, F.w / 2, F2.w / 2, bx, bx2, short),
    y: placeOn(y, F.h / 2, F2.h / 2, by, by2, short),
    scale: s2,
    ...(k.mask === 'round' ? { rad: k.rad ?? 24 } : {}),
  };
}

// How wide and high words `c` run at about their size, by what they say: the
// server has no fonts to measure with, and this only places them.
const LETTER = 0.52;
const NO_WRAP = 1.5;
function wordsBox(c, F, s = 1) {
  const size = c.size || 96;
  const paras = String(c.text ?? '').split('\n');
  const wrap = (c.wrap ?? 0.84) * F.w;
  const widest = Math.max(1, ...paras.map((l) => l.length)) * size * LETTER;
  const lines = paras.reduce(
    (n, l) => n + Math.max(1, Math.ceil((l.length * size * LETTER) / wrap)),
    0,
  );
  return {
    w: Math.min(widest, wrap) * s,
    h: lines * size * (c.lh ?? 1.15) * s,
  };
}
// Words keep their line breaks where the frame has room for them.
function wrapFor(c, F, F2) {
  const was = c.wrap ?? 0.84;
  if (was >= NO_WRAP) return c.wrap;
  const now = Math.min((was * F.w) / F2.w, 0.9);
  return Math.abs(now - 0.84) < 0.005 ? undefined : r3(now);
}
function wordsPose(c, { x, y, s, clip }, F, F2) {
  const pos = c.pos || 'c';
  const byCol = pos.endsWith('l') || pos.endsWith('r'),
    byRow = pos.startsWith('t') || pos.startsWith('b');
  const was = wordsBox(clip, F, s);
  const next = { ...clip, wrap: wrapFor(c, F, F2) };
  // Longer than a line of the new frame can hold: smaller.
  const size = clip.size || 96;
  const word = Math.max(
    1,
    ...String(c.text ?? '')
      .split(/\s+/)
      .map((w) => w.length),
  );
  const need =
    (next.wrap >= NO_WRAP
      ? Math.max(
          ...String(c.text ?? '')
            .split('\n')
            .map((l) => l.length),
        )
      : word) *
    size *
    LETTER;
  const s2 = F2.w < F.w && need * s > F2.w * 0.92 ? (F2.w * 0.92) / need : s;
  const now = wordsBox(next, F2, s2);
  const short = Math.min(F.w, F.h);
  return {
    x: byCol ? x : placeOn(x, F.w / 2, F2.w / 2, was.w / 2, now.w / 2, short),
    y: byRow ? y : placeOn(y, F.h / 2, F2.h / 2, was.h / 2, now.h / 2, short),
    scale: s2,
  };
}

// Shapes stretch: what covered or spanned the frame still does, wider or
// taller, and the rest stay as they are. (A drawing or a turned one keeps its
// shape.)
function shapePose(c, { x, y, s, rot, clip }, F, F2) {
  const { w: w0, h: h0 } = shapeSize(clip);
  const w = w0 * s,
    h = h0 * s;
  const lines = LINE_SHAPES.includes(c.shape);
  const free = !rot && c.shape !== 'pen';
  const spanW = free && w >= F.w * SPAN,
    spanH = free && !lines && h >= F.h * SPAN;
  const w2 = spanW ? (w * F2.w) / F.w : w,
    h2 = spanH ? (h * F2.h) / F.h : h;
  const short = Math.min(F.w, F.h);
  const [bx, by] = reach(w, h, rot);
  const [bx2, by2] = reach(w2, h2, rot);
  const place = {
    x: spanW ? (x * F2.w) / F.w : placeOn(x, F.w / 2, F2.w / 2, bx, bx2, short),
    y: spanH ? (y * F2.h) / F.h : placeOn(y, F.h / 2, F2.h / 2, by, by2, short),
  };
  return { ...place, w: w2 / s, ...(lines ? {} : { h: h2 / s }) };
}

// Clip `c` on `F2`, moved by a keyframe or not.
function moveClip(c, F, F2, dims) {
  if (c.kind === 'text') {
    const out = remapped(c, (st) => wordsPose(c, st, F, F2), F, F2);
    out.wrap = wrapFor(c, F, F2);
    return out;
  }
  if (c.kind === 'shape')
    return remapped(c, (st) => shapePose(c, st, F, F2), F, F2);
  return remapped(c, (st) => mediaPose(c, st, F, F2, dims), F, F2);
}

// Where a clip rests on `F`, from the frame's middle: its middle and its size.
function restBox(c, F, dims) {
  const st = poseOf(
    c,
    c.keys?.x?.length || c.keys?.y?.length || c.keys?.scale?.length ? 0 : null,
  );
  if (c.kind === 'text') {
    const b = wordsBox(c, F, st.s);
    const pos = c.pos || 'c';
    const col = pos.endsWith('l') ? -1 : pos.endsWith('r') ? 1 : 0,
      row = pos.startsWith('t') ? -1 : pos.startsWith('b') ? 1 : 0;
    return {
      x: st.x + col * (F.w / 2 - b.w / 2),
      y: st.y + row * (F.h / 2 - b.h / 2),
      w: b.w,
      h: b.h,
    };
  }
  if (c.kind === 'shape') {
    const b = shapeSize(c);
    return { x: st.x, y: st.y, w: b.w * st.s, h: b.h * st.s };
  }
  const W = windowOf(sized(c, F, dims, F), UNIT, F);
  return { x: st.x, y: st.y, w: W.w * st.s, h: W.h * st.s };
}
const shifted = (list, by) =>
  list?.map((k) => [k[0], r1(k[1] + by), ...k.slice(2)]);
// How far group `g`'s layers `list` move as one: where the box round them goes.
function groupShift(list, F, F2, dims) {
  const boxes = list.map((c) => restBox(c, F, dims));
  const x0 = Math.min(...boxes.map((b) => b.x - b.w / 2)),
    x1 = Math.max(...boxes.map((b) => b.x + b.w / 2)),
    y0 = Math.min(...boxes.map((b) => b.y - b.h / 2)),
    y1 = Math.max(...boxes.map((b) => b.y + b.h / 2));
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const w = x1 - x0,
    h = y1 - y0;
  const short = Math.min(F.w, F.h);
  return {
    dx: placeOn(cx, F.w / 2, F2.w / 2, w / 2, w / 2, short) - cx,
    dy: placeOn(cy, F.h / 2, F2.h / 2, h / 2, h / 2, short) - cy,
  };
}
// A layer of a group moved with it (it fills the frame: it fills the new one),
// words making up for how far their spot moved by itself.
function layerMoved(c, { dx, dy }, F, F2, dims) {
  const box = restBox(c, F, dims);
  if (box.w >= F.w * SPAN && box.h >= F.h * SPAN)
    return moveClip(c, F, F2, dims);
  const out = { ...c };
  let ex = dx,
    ey = dy;
  if (c.kind === 'text') {
    const pos = c.pos || 'c';
    ex -=
      (pos.endsWith('l') ? -1 : pos.endsWith('r') ? 1 : 0) *
      (F2.w / 2 - F.w / 2);
    ey -=
      (pos.startsWith('t') ? -1 : pos.startsWith('b') ? 1 : 0) *
      (F2.h / 2 - F.h / 2);
    out.wrap = wrapFor(c, F, F2);
  }
  if (Math.abs(ex) > 0.05) {
    out.x = field('x', (c.x || 0) + ex);
    if (c.keys?.x)
      out.keys = { ...(out.keys || c.keys), x: shifted(c.keys.x, ex) };
  }
  if (Math.abs(ey) > 0.05) {
    out.y = field('y', (c.y || 0) + ey);
    if (c.keys?.y)
      out.keys = { ...(out.keys || c.keys), y: shifted(c.keys.y, ey) };
  }
  return out;
}

// Captions keep their place in the frame's height, and fit its width: the
// frame's height makes `y` a share of it, and a line too long for a narrower
// frame breaks sooner (a wider one keeps its breaks).
function capFor(cap, F, F2) {
  if (!cap) return cap;
  const k = F2.h / F.h;
  const S = styleOf(cap);
  let out = cap;
  if (S.y) out = withStyle(out, { y: Math.round(S.y * k) });
  const room = (F2.w * 0.9) / (S.size * LETTER);
  if (F2.w < F.w && S.chars > room)
    out = withStyle(out, { chars: Math.max(8, Math.floor(room)) });
  if (cap.places?.length && k !== 1)
    out = {
      ...out,
      places: cap.places.map((p) => ({ ...p, y: Math.round((p.y || 0) * k) })),
    };
  return out;
}

/** Edit `edit` made `ratio`, and what was done: `{ edit, report: { from, to,
    said, look: [{ clip, at, text }], scenes: { fit, fill }, cameras, pages,
    moved } }`, the same as `edit.reshaped` keeps. `scenes`: how a scene whose
    picture doesn't fill the new frame shows ('auto': fit, unless filling costs
    little of it; 'fit'; 'fill'), `back` what's behind those fit (fitBack.js),
    `dims(c)` a clip's file's size where it's not on the clip. Nothing changes
    when it's that shape already. */
export function reshapeEdit(
  edit,
  ratio,
  { scenes = 'auto', back = 'auto', dims } = {},
) {
  if (edit.ratio === ratio) return { edit, report: null };
  const F = frameOf(edit.ratio),
    F2 = frameOf(ratio);
  const look = [];
  const note = (c, text) =>
    look.push(c ? { clip: c.id, at: c.at, text } : { text });
  const count = { fit: 0, fill: 0, cameras: 0, pages: 0, moved: 0 };
  // Groups move as one: by what's round their layers (all of a group in a
  // group by its outermost's, so it keeps its place in that).
  const shifts = new Map();
  for (const g of edit.clips.filter(
    (c) => c.kind === 'group' && !groupOf(edit, c),
  )) {
    const list = layersOf(edit, g.id);
    if (list.length) shifts.set(g.id, groupShift(list, F, F2, dims));
  }
  const top = (c) => groupsOf(edit, c).at(-1)?.id;
  const mapped = (c) => {
    if (c.kind === 'audio') return c;
    if (c.kind === 'group') {
      const by = shifts.get(groupOf(edit, c) ? top(c) : c.id);
      if (!by || (Math.abs(by.dx) < 0.5 && Math.abs(by.dy) < 0.5)) return c;
      if (!groupOf(edit, c)) {
        note(
          c,
          `${nameOf(c)} moved as one, so check it against what’s around it.`,
        );
        count.moved++;
      }
      return {
        ...c,
        px: r1((c.px || 0) + by.dx) || undefined,
        py: r1((c.py || 0) + by.dy) || undefined,
      };
    }
    if (c.grp && shifts.has(top(c)))
      return layerMoved(c, shifts.get(top(c)), F, F2, dims);
    if (plainScene(c, F, dims)) {
      const known = measured(c, dims);
      const shape = known ? shownShape(sized(c, F, dims, F)) : 0;
      const lost = known ? fillLoss(shape, F2) : 1;
      // It fills the new frame exactly, however it's kept.
      if (lost < 0.01) return c;
      const mode =
        scenes === 'auto'
          ? hasBack(c) || lost > FILL_LOSS
            ? 'fit'
            : 'fill'
          : scenes;
      if (mode === 'fit') {
        count.fit++;
        return fitted(
          c,
          'fit',
          c.back && hasBack(c) && back === 'auto' ? c.back : back,
        );
      }
      count.fill++;
      if (known && lost > FILL_LOSS)
        note(
          c,
          `${nameOf(c)} fills the frame and loses ${Math.round(lost * 100)}% of its ${shape < F2.w / F2.h ? 'height' : 'width'}.`,
        );
      return fitted(c, 'fill');
    }
    if (isMedia(c) && !c.html && !measured(c, dims))
      note(
        c,
        `${nameOf(c)} hasn’t been read yet, so its new size is a guess. Check it.`,
      );
    if (c.html) {
      count.pages++;
      note(
        c,
        `${nameOf(c)} is a page, laid out again for ${ratio}. Check its type and spacing.`,
      );
    } else if (c.rec === 'cam') count.cameras++;
    else count.moved++;
    if (c.rec === 'cam' && c.fill && !timesOf(c).length) {
      // Half or a third of the frame: of the new one.
      const lay = camLayoutOf(c, camShapeOf(c), F2, {
        box: c.box,
        fill: c.fill,
        split: c.split,
      });
      return { ...c, ...lay, keys: c.keys };
    }
    const out = moveClip(c, F, F2, dims);
    // A camera filling a much narrower frame loses its sides: is it framed?
    if (
      c.rec === 'cam' &&
      c.ar > 0 &&
      fillLoss(shownShape(c), F2) > 0.4 &&
      [null, ...timesOf(out)].some((t) => {
        const st = poseOf(out, t);
        const W = windowOf(st.clip, UNIT, F2);
        return W.w * st.s >= F2.w - SLACK && W.h * st.s >= F2.h - SLACK;
      })
    )
      note(
        c,
        `${nameOf(c)} fills the frame and loses ${Math.round(fillLoss(shownShape(c), F2) * 100)}% of its picture. Check it’s framed on the face.`,
      );
    // A window down one side of the old frame leaves room beside it in a wider
    // one; a person's eye decides what goes there.
    if (isMedia(c) && !c.html && c.rec !== 'cam' && !timesOf(c).length) {
      const b = restBox(c, F, dims);
      const side =
        b.h >= F.h * SPAN &&
        b.w < F.w * SPAN &&
        Math.abs(b.x) + b.w / 2 >= F.w / 2 - SLACK;
      if (side && F2.w > F.w)
        note(
          c,
          `${nameOf(c)} fills one side of the frame, and there’s more room beside it now.`,
        );
    }
    if (c.kind === 'text' && (out.scale ?? 1) < (c.scale ?? 1) - 0.001)
      note(
        c,
        `“${nameOf(c)}” is too long for ${ratio}, so it’s smaller. Check it fits.`,
      );
    return out;
  };
  // (A page is drawn at the frame's shape.)
  const clips = edit.clips.map((c) =>
    c.html ? { ...mapped(c), ar: r3(F2.w / F2.h) } : mapped(c),
  );
  const said = [
    count.fit &&
      `${plural(count.fit, 'scene fits', 'scenes fit')} on a background`,
    count.fill &&
      `${plural(count.fill, 'scene fills', 'scenes fill')} the frame`,
    count.cameras &&
      plural(
        count.cameras,
        'camera kept its place',
        'cameras kept their place',
      ),
    count.pages && `${plural(count.pages, 'page', 'pages')} laid out again`,
    count.moved && plural(count.moved, 'overlay moved', 'overlays moved'),
  ].filter(Boolean);
  const kept = look
    .slice(0, NOTES)
    .map((n) => ({ ...n, at: n.at != null ? r3(n.at) : undefined }));
  if (look.length > NOTES)
    kept.push({ text: `And ${look.length - NOTES} more.` });
  const report = {
    from: edit.ratio,
    to: ratio,
    said: said.join(', '),
    look: kept,
    scenes: { fit: count.fit, fill: count.fill },
    cameras: count.cameras,
    pages: count.pages,
    moved: count.moved,
  };
  const { auto: _auto, ...rest } = edit;
  return {
    edit: {
      ...rest,
      ratio,
      clips,
      ...(edit.cap ? { cap: capFor(edit.cap, F, F2) } : {}),
      reshaped: { from: report.from, said: report.said, look: kept },
    },
    report,
  };
}

/** The name of a copy of edit `name` in another shape. */
export const copyName = (name, ratio) =>
  `${String(name || 'Video edit')
    .replace(/ · (16:9|9:16|1:1|4:5|4:3|21:9)$/, '')
    .slice(0, 52)} · ${ratio}`;

/** What edit `edit` says of its last change of shape, as it's kept, or null:
    its shape's words and what a person should look at. */
export function reshapedOf(edit) {
  const r = edit?.reshaped;
  return r?.from && r.from !== edit.ratio ? r : null;
}
