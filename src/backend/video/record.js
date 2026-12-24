import {
  addItemAt,
  endOf,
  frameOf,
  maxDurOf,
  patchClip,
  replaceMedia,
  trimClip,
  trimStory,
  isScene,
  MIN_DUR,
} from './edit.js';
import { fitSize } from './frame.js';
import { lookPatch } from './camLook.js';
import { CROP_KEYS, NEAR, valueAt } from './keys.js';
import { ramped } from './speedMap.js';

/* Recordings in a video edit (Recorder.jsx, ScreenRecorder.jsx). The Insert
   tab's Camera and Screen put a placeholder over the video at the playhead: a
   video clip with `rec` ('cam', 'screen') and no file yet, on a lane of its own
   (edit.js recLanes: cameras over screens over the rest), drawn on the stage
   only (frame.js), not in the export. Screen and camera puts both, the camera
   in the corner over the screen, recorded together. Recorded, a take goes in
   its place (withTake, withTakes), and the clip keeps `rec`, so it can be
   recorded again. A camera shows in a circle in the corner, in a rounded box,
   or filling the frame (CAM_SHAPES): its `mask`, `rad` and place, drawn by
   frame.js. A screen shows all of itself. */

/** How long a placeholder is when it's put in (seconds). */
export const REC_DUR = 10;
// A camera's shape until its take says otherwise.
export const CAM_AR = 16 / 9;
/** What's recorded: the camera, the screen, a voice (a sound clip). */
export const REC_LABEL = { cam: 'Camera', screen: 'Screen', mic: 'Voice' };
/** The ways to record, as the canvas's + › Record lists them and the video
    editor's Record menus do: [way, label, line, icon], `way` 'camera',
    'screen' or 'mic'. */
export const RECORD_WAYS = [
  ['camera', 'Camera recording', 'You, by this computer’s camera', 'webcam'],
  [
    'screen',
    'Screen recording',
    'Cursor followed, zooms where you click',
    'monitor',
  ],
  ['mic', 'Voice recording', 'From your microphone', 'mic'],
];
/** What a way to record (RECORD_WAYS) puts in the video: its `rec`. */
export const recOfWay = (way) =>
  way === 'screen' ? 'screen' : way === 'mic' ? 'mic' : 'cam';
export const isRec = (c) => !!c && Object.hasOwn(REC_LABEL, c.rec || '');
/** Whether clip `c` is a placeholder still to be recorded. */
export const toRecord = (c) => isRec(c) && !c.asset;
/** The placeholders still to be recorded in `edit`. */
export const unrecorded = (edit) => edit.clips.filter(toRecord);

/** How a camera can show: [shape, label, tip]. */
export const CAM_SHAPES = [
  ['circle', 'Circle', 'In a circle in the corner'],
  ['round', 'Rounded', 'In a box with rounded corners, in the corner'],
  ['full', 'Full frame', 'Filling the frame'],
];
export const camShapeOf = (c) =>
  c?.mask === 'circle' || c?.mask === 'round' ? c.mask : 'full';
/** camLayout for camera clip `c`: one lifted out of a recording (lift.js) is
    laid out as though its box were its whole picture. */
export function camLayoutOf(c, shape, F, o) {
  if (!c?.lifted) return camLayout(shape, F, c?.ar || CAM_AR, o);
  const b = c.lifted;
  const lay = camLayout(
    shape,
    F,
    ((c.ar || CAM_AR) * (b[2] - b[0])) / Math.max(1e-3, b[3] - b[1]),
    o,
  );
  const k = lay.crop;
  const crop = k
    ? [
        b[0] + k[0] * (b[2] - b[0]),
        b[1] + k[1] * (b[3] - b[1]),
        b[0] + k[2] * (b[2] - b[0]),
        b[1] + k[3] * (b[3] - b[1]),
      ].map(r3)
    : b;
  return { ...lay, crop };
}
/** The boxes a camera in a rounded box can be, each filled by the camera
    (its middle cropped to it): [box, label, width over height]. */
export const CAM_BOXES = [
  ['landscape', 'Landscape', 16 / 9],
  ['square', 'Square', 1],
  ['portrait', 'Portrait', 3 / 4],
];
/** How much of the frame a camera fills, past its own size (a rounded
    box in the corner, or the whole frame): [fill, label, share]. */
export const CAM_FILLS = [
  ['half', 'Half', 1 / 2],
  ['third', 'Third', 1 / 3],
];
/** Whether camera fields `fill` fill part of the frame (CAM_FILLS). */
const parted = (fill) => CAM_FILLS.some(([f]) => f === fill);
/** The part of frame `F` a camera of `shape` filling `fill` split `split`
    takes (CAM_FILLS, CAM_SPLITS): { W, H } its box and { x, y } its middle
    from the frame's (a rounded one a little in from the part's edges). */
function partBox(shape, fill, split, F) {
  const part = CAM_FILLS.find(([f]) => f === fill)?.[2] || 1;
  const side = split !== 'h';
  const W0 = side ? F.w * part : F.w,
    H0 = side ? F.h : F.h * part;
  const inset = shape === 'round' ? Math.min(F.w, F.h) * 0.04 : 0;
  return {
    W: W0 - 2 * inset,
    H: H0 - 2 * inset,
    x: side ? F.w / 2 - W0 / 2 : 0,
    y: side ? 0 : F.h / 2 - H0 / 2,
  };
}
/** Which way a camera filling part of the frame splits it: [split,
    label, tip] ('v': side by side, the camera on the right; 'h': top and
    bottom, the camera at the foot). */
export const CAM_SPLITS = [
  ['v', 'Vertical', 'Side by side'],
  ['h', 'Horizontal', 'Top and bottom'],
];
/** The crop ([x0, y0, x1, y1], frame.js cropOf) that shows the middle of a
    picture `ar` wide over high in a box `r` wide over high, filling it;
    undefined when it already fits. */
export function cropFor(ar, r) {
  if (!(ar > 0) || !(r > 0) || Math.abs(ar / r - 1) < 0.01) return undefined;
  if (ar > r) {
    const w = r / ar;
    return [r3((1 - w) / 2), 0, r3((1 + w) / 2), 1];
  }
  const h = ar / r;
  return [0, r3((1 - h) / 2), 1, r3((1 + h) / 2)];
}
/** The box camera clip `c` is cropped to fill on frame `F`, width over
    height (a rounded box's, or the part of the frame it fills), or null
    when it shows its whole picture. */
export function camRatio(c, F) {
  const shape = camShapeOf(c);
  if (shape !== 'circle' && parted(c.fill)) {
    const { W, H } = partBox(shape, c.fill, c.split, F);
    return W / H;
  }
  if (shape === 'round' && c.box)
    return CAM_BOXES.find(([b]) => b === c.box)?.[2] || null;
  return null;
}

const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;

// What a clip of ratio `ar` with `fit`, at `scale`, takes up on frame `F`
// (frame pixels): its box, and what's seen of it (a circle shows a square).
function shownSize(F, ar, mask, scale = 1) {
  const [bw, bh] = fitSize(ar * 1000, 1000, F, 'contain');
  if (mask === 'circle') {
    const d = Math.min(bw, bh) * scale;
    return { bw, bh, w: d, h: d };
  }
  return { bw, bh, w: bw * scale, h: bh * scale };
}

/** How far a camera in the corner of frame `F` sits from its right and
    bottom edges: the same both ways, 40 pixels on a frame 1080 across its
    short side. */
export const camMargin = (F) => (Math.min(F.w, F.h) * 40) / 1080;

/** The fields that show a camera of ratio `ar` as `shape` ('circle',
    'round', 'full') on frame `F`: in the bottom right corner (camMargin
    in from both edges), or filling the frame. Fields left out go back to their
    defaults. A rounded box in the corner can be a `box` (CAM_BOXES: as
    big as a landscape one); a rounded box or a full frame can `fill`
    half or a third of the frame (CAM_FILLS), split side by side or top
    and bottom (`split`, CAM_SPLITS). Either way the camera's middle fills
    it (`crop`). */
export function camLayout(shape, F, ar = CAM_AR, { box, fill, split } = {}) {
  const none = {
    crop: undefined,
    box: undefined,
    fill: undefined,
    split: undefined,
  };
  if (shape !== 'circle' && parted(fill)) {
    const p = partBox(shape, fill, split, F);
    const [bw] = fitSize(p.W, p.H, F, 'contain');
    const round = shape === 'round';
    return {
      ...none,
      fit: 'contain',
      mask: round ? 'round' : undefined,
      rad: round ? Math.round(Math.min(F.w, F.h) * 0.03) : undefined,
      crop: cropFor(ar, p.W / p.H),
      scale: r3(p.W / bw),
      x: p.x ? r1(p.x) : undefined,
      y: p.y ? r1(p.y) : undefined,
      keys: undefined,
      fill,
      split: split === 'h' ? 'h' : 'v',
    };
  }
  if (shape === 'full')
    return {
      ...none,
      fit: undefined,
      mask: undefined,
      rad: undefined,
      scale: undefined,
      x: undefined,
      y: undefined,
      keys: undefined,
    };
  const short = Math.min(F.w, F.h);
  const m = camMargin(F);
  const r =
    shape === 'round' && box ? CAM_BOXES.find(([b]) => b === box)?.[2] : null;
  if (r) {
    // As much of the frame as a landscape box takes, whatever its shape.
    const area = ((F.w >= F.h ? 0.3 : 0.5) * F.w) ** 2 / (16 / 9);
    const w = Math.sqrt(area * r),
      h = w / r;
    const [bw] = fitSize(r * 1000, 1000, F, 'contain');
    return {
      ...none,
      fit: 'contain',
      mask: 'round',
      rad: Math.round(short * 0.03),
      crop: cropFor(ar, r),
      box,
      scale: r3(w / bw),
      x: r1(F.w / 2 - m - w / 2),
      y: r1(F.h / 2 - m - h / 2),
      keys: undefined,
    };
  }
  const { bw, bh } = shownSize(F, ar, shape);
  // A circle a third of the frame's short side across; a box a third of
  // the frame wide (half, on a tall frame).
  const scale =
    shape === 'circle'
      ? (short * 0.34) / Math.min(bw, bh)
      : ((F.w >= F.h ? 0.3 : 0.5) * F.w) / bw;
  const { w, h } = shownSize(F, ar, shape, scale);
  return {
    ...none,
    fit: 'contain',
    mask: shape,
    rad: shape === 'round' ? Math.round(short * 0.03) : undefined,
    scale: r3(scale),
    x: r1(F.w / 2 - m - w / 2),
    y: r1(F.h / 2 - m - h / 2),
    keys: undefined,
  };
}

/* A camera's shape changing within a take: a portrait corner gliding to full
   frame and back in one 30 s part. Every shape is the same few numbers, a box
   in the frame with its crop and corners, so keyframes can move between them
   (keys.js CROP_KEYS; a circle is a square with its corners all the way in). */
const SHAPE_KEYS = ['x', 'y', 'scale', 'rad', ...CROP_KEYS];
export const SHAPE_GLIDE = 0.6;
const WHOLE = [0, 0, 1, 1];

// The fields `lay` (camLayout's, or a clip's own) of a camera of ratio `ar` on
// frame `F` as those numbers.
function shapePose(lay, F, ar) {
  if (lay.mask === 'circle') {
    const d = shownSize(F, ar, 'circle', lay.scale ?? 1).w;
    return {
      x: lay.x || 0,
      y: lay.y || 0,
      scale: r3(d / Math.min(F.w, F.h)),
      rad: r1(d / 2),
      crop: cropFor(ar, 1) || WHOLE,
    };
  }
  // A full frame covers it, cropped to the frame.
  const crop =
    lay.fit === 'contain' ? lay.crop || WHOLE : cropFor(ar, F.w / F.h) || WHOLE;
  return {
    x: lay.x || 0,
    y: lay.y || 0,
    scale: lay.scale ?? 1,
    rad: lay.mask === 'round' ? (lay.rad ?? 24) : 0,
    crop,
  };
}
// Camera clip `c` as those numbers `lt` seconds into it.
function shapeNow(c, lt, F) {
  const v = (p) => valueAt(c, p, lt);
  if (c.keys?.cropl?.length)
    return {
      x: v('x'),
      y: v('y'),
      scale: v('scale'),
      rad: v('rad'),
      crop: CROP_KEYS.map(v),
    };
  return shapePose(
    { ...c, x: v('x'), y: v('y'), scale: v('scale') },
    F,
    c.ar || CAM_AR,
  );
}

/** What to change on camera clip `c` so it glides over `glide` seconds to
    layout `lay` (camLayout's) by `lt` seconds into it, and keeps that until
    any later change, which then starts from it. At its very start: the whole
    take takes that layout. */
export function shapeChange(c, lt, lay, F, glide = SHAPE_GLIDE) {
  const t1 = r3(Math.max(0, Math.min(lt, c.dur)));
  if (t1 < 0.05) return lay;
  const t0 = r3(Math.max(0, t1 - Math.max(0.03, glide)));
  const from = shapeNow(c, t0, F),
    to = shapePose(lay, F, c.ar || CAM_AR);
  const value = (pose, p) =>
    CROP_KEYS.includes(p) ? pose.crop[CROP_KEYS.indexOf(p)] : pose[p];
  const keys = { ...c.keys };
  for (const p of SHAPE_KEYS) {
    const kept = (c.keys?.[p] || [])
      .filter(([t]) => t < t0 - NEAR || t > t1 + NEAR)
      .map((k) => k.slice());
    // The next change starts from this shape, not the one it replaced.
    const later = kept.find(([t]) => t > t1);
    if (later) later[1] = value(to, p);
    keys[p] = [...kept, [t0, value(from, p)], [t1, value(to, p)]].sort(
      (a, b) => a[0] - b[0],
    );
  }
  return {
    fit: 'contain',
    mask: 'round',
    box: undefined,
    fill: undefined,
    split: undefined,
    crop: from.crop === WHOLE ? undefined : from.crop,
    keys,
  };
}

/** How camera clip `c` is shaped `lt` seconds into it on frame `F`, as the
    inspector's rows have it: { shape, box, size, split }. */
export function shapeAt(c, lt, F) {
  if (!c.keys?.cropl?.length)
    return { shape: camShapeOf(c), box: c.box, size: null };
  const p = shapeNow(c, lt, F);
  const ar = c.ar || CAM_AR;
  const ratio =
    (ar * (p.crop[2] - p.crop[0])) / Math.max(0.01, p.crop[3] - p.crop[1]);
  const full =
    Math.abs(p.x) < 1 &&
    Math.abs(p.y) < 1 &&
    Math.abs(p.scale - 1) < 0.01 &&
    p.rad < 1;
  if (full) return { shape: 'full', box: undefined, size: 'whole' };
  // Half or a third of the frame, either way (its numbers are that layout's).
  for (const shape of ['round', 'full'])
    for (const [fill] of CAM_FILLS)
      for (const [split] of CAM_SPLITS) {
        const q = shapePose(camLayout(shape, F, ar, { fill, split }), F, ar);
        const same =
          Math.abs(p.x - q.x) < 1 &&
          Math.abs(p.y - q.y) < 1 &&
          Math.abs(p.scale - q.scale) < 0.01 &&
          Math.abs(p.rad - q.rad) < 1 &&
          p.crop.every((v, i) => Math.abs(v - q.crop[i]) < 0.01);
        if (same) return { shape, box: undefined, size: fill, split };
      }
  const [bw, bh] = fitSize(ratio * 1000, 1000, F, 'contain');
  if (p.rad >= (Math.min(bw, bh) * p.scale) / 2 - 1)
    return { shape: 'circle', box: undefined, size: null };
  return {
    shape: 'round',
    box: CAM_BOXES.find(([, , r]) => Math.abs(r / ratio - 1) < 0.05)?.[0],
    size: 'corner',
  };
}

/** A placeholder for `rec` ('cam', 'screen') on frame `F`, a camera shown
    as `shape` (CAM_SHAPES), a rounded one as `box` (CAM_BOXES), as edit.js
    addItemAt takes it: a portrait box with rounded corners in the corner,
    unless said. `withCam`: a screen with a camera in the corner over it
    (its `cam`, which addItemAt puts in at the same time). */
export function recItem(
  rec,
  F,
  shape = 'round',
  { withCam, box = shape === 'round' ? 'portrait' : undefined } = {},
) {
  // A voice is a sound, on a sound lane.
  if (rec === 'mic')
    return { kind: 'audio', rec, name: REC_LABEL[rec], dur: REC_DUR };
  const item = {
    kind: 'video',
    rec,
    name: REC_LABEL[rec],
    ov: true,
    dur: REC_DUR,
    w: 1920,
    h: 1080,
  };
  // Coming in and going out softly, as a camera does over a video.
  const soft = { anIn: 'fade', anInDur: 0.3, anOut: 'fade', anOutDur: 0.3 };
  if (rec === 'cam')
    item.set = { ...camLayout(shape, F, CAM_AR, { box }), ...soft };
  // A screen shows all of itself.
  if (rec === 'screen') {
    item.set = { fit: 'contain', ...soft };
    if (withCam) item.cam = recItem('cam', F);
  }
  return item;
}
/** The camera recorded with screen clip `c` in `edit`: one starting with it
    (a placeholder or a take), or null. */
export const camWith = (edit, c) =>
  c?.rec === 'screen'
    ? edit.clips.find((o) => o.rec === 'cam' && Math.abs(o.at - c.at) < 0.05) ||
      null
    : null;

/** Clip `c` (a camera) refitted for a take of ratio `ar` on frame `F`,
    seen as big as it was: a circle as wide, a box as wide, and held to
    the corner it's in. */
export function refit(c, ar, F) {
  // Its shape changing as it plays: as it was set.
  if (c.keys?.cropl?.length) return c;
  const shape = camShapeOf(c);
  // Cropped to fill its box or its part of the frame: cropped again for
  // the take's shape, the box as it was.
  const r = camRatio(c, F);
  if (r && ar > 0) return { ...c, crop: cropFor(ar, r) };
  if (shape === 'full' || !(ar > 0)) return c;
  const was = shownSize(F, c.ar || CAM_AR, shape, c.scale ?? 1);
  const unit = shownSize(F, ar, shape, 1);
  const scale = was.w / unit.w;
  const now = shownSize(F, ar, shape, scale);
  // Its edge nearest the frame's stays put.
  const hold = (p, d) => (p > 0.5 ? p - d : p < -0.5 ? p + d : p);
  return {
    ...c,
    scale: r3(scale),
    x: r1(hold(c.x || 0, (now.w - was.w) / 2)),
    y: r1(hold(c.y || 0, (now.h - was.h) / 2)),
  };
}

/** Edit `edit` with take `item` ({ kind: 'video', asset, node, name, len,
    w, h }, as a canvas file goes in) in placeholder (or earlier take) `id`'s
    place, on frame `F`: it keeps its place and look (edit.js replaceMedia),
    refitted to the take's shape; as long as the clip was (`whole` false,
    a shorter take shortening it), or as long as the take (`whole`). A
    camera's `look` (as the recorder showed it, camLook.js) goes on the clip:
    its file stays as it was shot. */
export function withTake(edit, id, item, F, { whole } = {}) {
  const c = edit.clips.find((x) => x.id === id);
  if (!c || !item?.asset) return edit;
  // A new take plays at its clip's one speed: a ramp set on the take before
  // was for that one's moments (speedMap.js), and a take goes in in time at
  // one speed (rerecord.js placeInTime).
  if (ramped(c)) {
    const { speed, ...keys } = c.keys;
    edit = patchClip(edit, id, {
      keys: Object.keys(keys).length ? keys : undefined,
    });
  }
  // A voice's take: a sound in its place.
  if (c.rec === 'mic') {
    const len = item.len > 0 ? item.len : c.dur;
    let e = patchClip(edit, id, {
      asset: item.asset,
      node: item.node,
      name: item.name || c.name,
      len,
      in: 0,
      clean: item.clean || (item.asset === c.asset ? c.clean : undefined),
    });
    const to = c.at + Math.max(MIN_DUR, whole ? len : Math.min(len, c.dur));
    if (Math.abs(to - endOf(c)) > 1e-3)
      e = patchClip(e, id, { dur: to - c.at });
    return e;
  }
  let e = replaceMedia(edit, id, item);
  const x = e.clips.find((o) => o.id === id);
  if (!x) return e;
  let next = { ...x, rec: c.rec };
  // (One lifted out of a recording is its box's shape already: replaceMedia.)
  if (c.rec === 'cam' && !c.lifted && item.w > 0 && item.h > 0)
    next = refit({ ...next, ar: c.ar }, item.w / item.h, F);
  if (c.rec === 'cam' && item.look)
    Object.assign(next, lookPatch(c, item.look));
  // A screen's look (screenFx.js) comes with its first take; a new take
  // brings its own zooms (where it was clicked), the look staying.
  if (c.rec === 'screen' && item.fx) {
    const { zooms, ...look } = item.fx;
    if (!c.asset) Object.assign(next, look);
    next.zooms = zooms?.length ? zooms : undefined;
  }
  if (item.w > 0 && item.h > 0) next.ar = r3(item.w / item.h);
  e = { ...e, clips: e.clips.map((o) => (o.id === id ? next : o)) };
  if (whole && item.len > 0) {
    const to =
      next.at +
      Math.max(MIN_DUR, Math.min(maxDurOf(next), item.len / (next.speed || 1)));
    if (Math.abs(to - endOf(next)) > 1e-3)
      e = isScene(next)
        ? trimStory(e, id, 'end', to)
        : trimClip(e, id, 'end', to);
  }
  return e;
}

/** Edit `edit` with a screen take in clip `id` (withTake), and with it the
    camera recorded at the same time (`cam`: { item, into }): into camera
    clip `into`, or into a new one in the corner starting with the screen.
    One change, both as long as the screen's clip (`whole`: as the takes). */
export function withTakes(edit, id, item, F, { whole, cam } = {}) {
  let e = withTake(edit, id, item, F, { whole });
  if (!cam?.item?.asset) return e;
  let into =
    cam.into && e.clips.some((c) => c.id === cam.into) ? cam.into : null;
  if (!into) {
    const s = e.clips.find((c) => c.id === id);
    [e, into] = addItemAt(e, recItem('cam', F), s.at, null);
    const s2 = e.clips.find((c) => c.id === id);
    e = {
      ...e,
      clips: e.clips.map((c) => (c.id === into ? { ...c, dur: s2.dur } : c)),
    };
  }
  return withTake(e, into, cam.item, F, { whole });
}

/** Edit `edit` with what an agent's capture took (CaptureCard.jsx) at `t`
    seconds, over what plays, as the Insert tab's recording goes in: a
    screen take (`take`, the recorder's, its file in the library as `g`)
    as a screen recording clip as long as the take, shown cropped to its
    region (`crop`), or with no take, a screenshot (`g` its picture)
    showing all of itself for 4 s. The clip keeps the reply it was for
    (`message`), and `name` when given. Returns [edit, its clip's id]. */
export function withCapture(
  edit,
  t,
  g,
  take,
  { crop = null, name = null, message = null } = {},
) {
  const F = frameOf(edit.ratio);
  const soft = { anIn: 'fade', anInDur: 0.3, anOut: 'fade', anOutDur: 0.3 };
  let [e, id] = take
    ? addItemAt(edit, recItem('screen', F), t, null)
    : addItemAt(
        edit,
        {
          kind: 'image',
          asset: g.asset,
          name: name || g.name || 'Screenshot',
          ov: true,
          dur: 4,
          set: { fit: 'contain', ...soft },
        },
        t,
        null,
      );
  if (take)
    e = withTakes(
      e,
      id,
      {
        ...g,
        kind: 'video',
        name: take.name,
        len: take.len || g.len,
        w: take.w,
        h: take.h,
        fx: take.fx,
      },
      F,
      { whole: true },
    );
  e = patchClip(e, id, {
    ...(message ? { captured: message } : {}),
    ...(take && crop ? { crop } : {}),
    ...(take && name ? { name } : {}),
  });
  return [e, id];
}

/** The name a take is kept under in the library: "Camera · 16 Oct 14.05". */
export function takeName(rec, when = new Date()) {
  const d = when.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  const t = when
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    .replace(':', '.');
  return `${REC_LABEL[rec] || 'Recording'} · ${d} ${t}`;
}

/** A recorder's backdrop's classes (`more` its own): over a full editor
    when one's open, as when opened from the canvas over the video editor
    (rerecord.js). (Asked here, not by a :root:has() rule: one had Chrome
    restyle much of the editor on every change while it showed.) */
export const recScrim = (more = '') =>
  've-rec-scrim' +
  (more ? ' ' + more : '') +
  (typeof document !== 'undefined' &&
  document.querySelector('.scrim.lv-editor:not([hidden])')
    ? ' ve-rec-over'
    : '');

/** What a recorder's ✕ does in `phase`: while a take records, it stops it
    and keeps it to look at (as Esc does), so nothing recorded is thrown
    away unasked; else it closes. */
export const closeDoes = (phase) =>
  phase === 'rec' || phase === 'paused' ? 'stop' : 'close';

/** Records each of `files` ({ key, stream, bits }) with MediaRecorder as
    `type` (the screen's and the camera's at once), each counted against the
    largest file kept (`max` bytes) on its own, as each is kept on its own: one
    about to pass it calls `onFull(key)`, short of it by room for the remux and
    for what comes once it's stopped (about one more piece, as large as the
    largest yet). A key frame each second: Chrome's MP4s hand their file over
    only at key frames, otherwise 5–10 s apart, so a limit was passed before it
    was seen (about 5% larger). `onDone(blobs)` once every one has stopped, by
    key; one that can't be made calls `onError(err)` and is left out. Returns
    the recorders, to start and stop (each its file's `key` as `file`). */
export function recordFiles(
  files,
  { type, max = 0, onFull, onDone, onError } = {},
) {
  const list = [];
  const out = {};
  for (const { key, stream, bits } of files) {
    let r;
    try {
      r = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        videoBitsPerSecond: bits,
        audioBitsPerSecond: 160_000,
        videoKeyFrameIntervalDuration: 1000,
      });
    } catch (err) {
      onError?.(err);
      continue;
    }
    const chunks = [];
    let bytes = 0,
      big = 0;
    r.ondataavailable = (e) => {
      if (!e.data?.size) return;
      chunks.push(e.data);
      bytes += e.data.size;
      big = Math.max(big, e.data.size);
      if (max > 0 && bytes + 1.5 * big > max * 0.94 && r.state === 'recording')
        onFull?.(key);
    };
    r.onstop = () => {
      out[key] = new Blob(chunks, {
        type: (r.mimeType || type || 'video/webm').split(';')[0],
      });
      if (list.every((x) => x.state === 'inactive')) onDone?.(out);
    };
    r.file = key;
    list.push(r);
  }
  return list;
}
/** Starts recorders `list` (recordFiles'), each handing its pieces over
    every `ms`: the ones that started. One whose stream has ended (a camera
    unplugged, or gone with Continuity Camera, before it records) can't, and
    is left out, the others recording without it. */
export function startFiles(list, ms = 500) {
  return list.filter((r) => {
    try {
      r.start(ms);
      return true;
    } catch {
      return false;
    }
  });
}

/* How long a take can be: each file's within the largest kept (`max` bytes), so
   its video's bitrate is held to what keeps TAKE_SECS of it there (never under
   1.5 Mbps, nor over what its size asks), and the recorders say about how long
   a take fits before it records. Bitrates are what the encoder aims for: a
   screen where little moves takes less, so its takes run longer. */
export const TAKE_SECS = 120;
const SOUND_BITS = 160_000;
const LEAST_BITS = 1_500_000;
/** A take's video bitrate: `want` (what its size and frame rate call for),
    held to what keeps `secs` (TAKE_SECS, or how long a take is known to
    run: a clip recorded again) within `max` bytes (0: no limit). */
export function takeBits(want, max, secs = TAKE_SECS) {
  if (!(max > 0)) return Math.round(want);
  const cap = (max * 8 * 0.9) / Math.max(10, secs || TAKE_SECS) - SOUND_BITS;
  return Math.round(Math.max(LEAST_BITS, Math.min(want, cap)));
}
/** How long a take into clip `c` is known to run, for takeBits: a clip
    recorded again (`rr`) runs about its length, and a little over; else
    undefined (TAKE_SECS). */
export const knownSecs = (c) =>
  c?.rr && c.rr.b > c.rr.a ? c.rr.b - c.rr.a + 20 : undefined;
/** About how many seconds of a take at video bitrate `bits` (and sound)
    fit in `max` bytes, as recordFiles stops it; Infinity with no limit. */
export const takeSecs = (bits, max) =>
  max > 0 ? (max * 8 * 0.9) / (bits + SOUND_BITS) : Infinity;
/** What's said before recording, for takes of about `secs`: "Takes fit
    about 2 min." ('' with no limit); a `screen`'s run longer
    where little moves. */
export function takeAbout(secs, screen = false) {
  if (!Number.isFinite(secs)) return '';
  const n =
    secs >= 90
      ? `${Math.round(secs / 60)} min`
      : `${Math.max(1, Math.round(secs / 5) * 5 || Math.round(secs))} s`;
  return `Takes fit about ${n}${screen ? ', more when little moves' : ''}.`;
}

/** How a take of `took` seconds compares with stretch `secs` it records
    again: { over } seconds past it, or { under } short of it, when that's
    more than a little (2 s, or a fifth of it), else {}. */
export function takeFit(took, secs) {
  if (!(secs > 0) || !(took > 0)) return {};
  const most = Math.max(2, secs * 0.2);
  if (took - secs > most) return { over: Math.round((took - secs) * 10) / 10 };
  if (secs - took > most) return { under: Math.round((secs - took) * 10) / 10 };
  return {};
}
