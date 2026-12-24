import * as E from './edit.js';
import { cropOf, fitSize, poseAt, shownOf } from './frame.js';
import { fxOf, hasFx, layoutOf } from './screenFx.js';
import { ramped } from './speedMap.js';

/* A camera burned into a recording, lifted out: two things where there was
   one. The recording keeps its sound and has the box gone (`lift`: where the
   box is, and what goes there, drawn by liftFill.js, nothing written to its
   file). The camera's a clip of its own over it (`lifted`: the same box),
   showing that box of the same file at the same moments, silent, to move,
   size, reshape or record over like any camera. They share `lf` and, while the
   camera still shows that file, stay in step: what changes one's time on the
   timeline (a trim, a move, a speed, a split) changes the other's (keepLifts,
   run on every change). Deleting one leaves the other. Where a camera shows for
   only part of a clip, the clip's cut there and only that part's lifted. */

const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;
const r4 = (n) => Math.round(n * 10000) / 10000;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const MS = 2e-3;

/** How far past its box the fill reaches to start with, a share of the
    picture's width: a border's soft edge. */
export const LIFT_GROW = 0.002;
/** The smallest a box can be, a share of the picture across and down. */
export const LIFT_LEAST = 0.03;
/** What goes where a camera was: [id, label]. Straight lines carry a screen's
    panels through it, smooth is for a moving picture; crop takes the box out
    of the frame altogether. */
export const LIFT_FILLS = [
  ['smooth', 'Smooth'],
  ['lines', 'Lines'],
  ['crop', 'Crop'],
];

/** Whether a camera could be lifted out of clip `c` but for its speed ramp
    (speedMap.js): the two keep one speed, so a ramped one waits for one
    speed again. */
export const liftsAtOneSpeed = (c) =>
  c?.kind === 'video' &&
  !!c.asset &&
  !c.html &&
  !c.lifted &&
  c.rec !== 'cam' &&
  !c.grp &&
  !c.rx &&
  !c.ry &&
  !c.keys?.rx?.length &&
  !c.keys?.ry?.length;
/** Whether a camera can be lifted out of clip `c`. */
export const liftable = (c) => liftsAtOneSpeed(c) && !ramped(c);

/** Box `box` ([x0, y0, x1, y1], shares) as it's checked: in the picture, and
    not too small; null when it can't be one. */
export function normBox(box) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite))
    return null;
  const [x0, y0, x1, y1] = [
    clamp(box[0], 0, 1),
    clamp(box[1], 0, 1),
    clamp(box[2], 0, 1),
    clamp(box[3], 0, 1),
  ];
  return x1 - x0 >= LIFT_LEAST && y1 - y0 >= LIFT_LEAST
    ? [r4(x0), r4(y0), r4(x1), r4(y1)]
    : null;
}

const fileOf = (c, dims) => {
  const d = c.asset && dims?.(c);
  return d?.w > 0 && d?.h > 0
    ? d
    : { w: (c.ar > 0 ? c.ar : 16 / 9) * 1000, h: 1000 };
};
// The size of what clip `c` shows of its `d`-sized picture on frame `F`, at
// its own size 1: a screen look's window (frame.js), else as it's fitted.
function pictureSize(c, F, d) {
  if (hasFx(c)) {
    const k = cropOf(c);
    const L = layoutOf(
      fxOf(c),
      c,
      F,
      k ? d.w * (k[2] - k[0]) : d.w,
      k ? d.h * (k[3] - k[1]) : d.h,
      fitSize,
    );
    return [L.ww, L.wh];
  }
  return fitSize(...shownOf(c, d.w, d.h), F, c.fit);
}

/** Box `box` of clip `c`'s picture on frame `F`, at pose `P` (frame.js
    poseAt's): { cx, cy, w, h, rot }, frame pixels. `d`: its picture's size. */
export function boxOnFrame(c, P, F, d, box) {
  const [pw, ph] = pictureSize(c, F, d);
  const k = cropOf(c) || [0, 0, 1, 1];
  const u =
      (((box[0] + box[2]) / 2 - (k[0] + k[2]) / 2) / (k[2] - k[0])) * pw * P.s,
    v =
      (((box[1] + box[3]) / 2 - (k[1] + k[3]) / 2) / (k[3] - k[1])) * ph * P.s;
  const a = ((P.rot || 0) * Math.PI) / 180;
  return {
    cx: F.w / 2 + P.x + u * Math.cos(a) - v * Math.sin(a),
    cy: F.h / 2 + P.y + u * Math.sin(a) + v * Math.cos(a),
    w: ((box[2] - box[0]) / (k[2] - k[0])) * pw * P.s,
    h: ((box[3] - box[1]) / (k[3] - k[1])) * ph * P.s,
    rot: P.rot || 0,
  };
}
/** A move of (`dx`, `dy`) frame pixels on clip `c`'s picture at pose `P`, as
    shares of the picture across and down. */
export function moveInPicture(c, P, F, d, dx, dy) {
  const [pw, ph] = pictureSize(c, F, d);
  const k = cropOf(c) || [0, 0, 1, 1];
  const a = (-(P.rot || 0) * Math.PI) / 180;
  const u = (dx * Math.cos(a) - dy * Math.sin(a)) / Math.max(P.s, 1e-3),
    v = (dx * Math.sin(a) + dy * Math.cos(a)) / Math.max(P.s, 1e-3);
  return [(u / pw) * (k[2] - k[0]), (v / ph) * (k[3] - k[1])];
}
/** Box `box` with its sides moved as handle `h` ('move', or 't', 'tl', …)
    moved by (`dx`, `dy`) shares; a circle stays round on a picture `ar` wide
    over high. It stays in the picture, and no smaller than LIFT_LEAST. */
export function dragBox(box, h, dx, dy, { round = false, ar = 16 / 9 } = {}) {
  let [x0, y0, x1, y1] = box;
  if (h === 'move') {
    const mx = clamp(dx, -x0, 1 - x1),
      my = clamp(dy, -y0, 1 - y1);
    return [x0 + mx, y0 + my, x1 + mx, y1 + my].map(r4);
  }
  if (h.includes('l')) x0 = clamp(x0 + dx, 0, x1 - LIFT_LEAST);
  if (h.includes('r')) x1 = clamp(x1 + dx, x0 + LIFT_LEAST, 1);
  if (h.includes('t')) y0 = clamp(y0 + dy, 0, y1 - LIFT_LEAST);
  if (h.includes('b')) y1 = clamp(y1 + dy, y0 + LIFT_LEAST, 1);
  if (round) {
    // As wide as it's high on the picture, its corner opposite staying.
    const side = Math.max((x1 - x0) * ar, y1 - y0);
    const w = side / ar;
    if (h.includes('l')) x0 = x1 - w;
    else x1 = x0 + w;
    if (h.includes('t')) y0 = y1 - side;
    else y1 = y0 + side;
    if (x0 < 0 || x1 > 1 || y0 < 0 || y1 > 1) return box;
  }
  return [x0, y0, x1, y1].map(r4);
}
/** Box `box` made square on a picture `ar` wide over high, about its middle
    (a circle's), kept in the picture. */
export function squareBox(box, ar = 16 / 9) {
  const side = Math.min(
    Math.max((box[2] - box[0]) * ar, box[3] - box[1]),
    1,
    ar,
  );
  const w = side / ar;
  const x = clamp((box[0] + box[2]) / 2, w / 2, 1 - w / 2),
    y = clamp((box[1] + box[3]) / 2, side / 2, 1 - side / 2);
  return [x - w / 2, y - side / 2, x + w / 2, y + side / 2].map(r4);
}

/** The fields of a camera showing `lift`'s box of recording `c`'s picture,
    exactly over where it is at pose `P`. */
function camOver(c, lift, P, F, d) {
  const b = boxOnFrame(c, P, F, d, lift.box);
  const [cw, ch] = [
    (lift.box[2] - lift.box[0]) * d.w,
    (lift.box[3] - lift.box[1]) * d.h,
  ];
  const circle = lift.shape === 'circle';
  const [bw] = fitSize(cw, ch, F, 'contain');
  return {
    crop: lift.box,
    lifted: lift.box,
    box: undefined,
    fill: undefined,
    split: undefined,
    fit: 'contain',
    mask: circle ? 'circle' : 'round',
    rad: circle
      ? undefined
      : r1(clamp(lift.r ?? 0.1, 0, 0.5) * Math.min(b.w, b.h)),
    scale: r3(b.w / bw),
    x: r1(b.cx - F.w / 2),
    y: r1(b.cy - F.h / 2),
    rot: b.rot || undefined,
  };
}
const poseOf = (c, F, t) =>
  poseAt(
    c,
    t >= c.at && t < E.endOf(c) ? t : c.at + Math.min(c.dur / 2, 0.5),
    F,
  );

// `lift` as a recording keeps it.
function normLift({ box, shape, r, grow, lines }) {
  const b = normBox(box);
  if (!b) return null;
  const circle = shape === 'circle';
  return {
    box: b,
    shape: circle ? 'circle' : 'round',
    ...(circle ? {} : { r: r3(clamp(r ?? 0.1, 0, 0.5)) }),
    grow: r4(clamp(grow ?? LIFT_GROW, 0, 0.1)),
    ...(lines ? { lines: true } : {}),
  };
}
const pairId = (edit) =>
  E.shortId(new Set(edit.clips.map((c) => c.lf).filter(Boolean)));

// A camera for recording `c`, lifted `lift`, over it at `t`.
function withCamera(edit, c, lift, F, d, t, lf) {
  const look = camOver(c, lift, poseOf(c, F, t), F, d);
  const [e, id] = E.addItemAt(
    edit,
    {
      kind: 'video',
      rec: 'cam',
      name: 'Camera',
      ov: true,
      asset: c.asset,
      ...(c.node ? { node: c.node } : {}),
      ...(c.len > 0 ? { len: c.len } : {}),
      w: d.w,
      h: d.h,
      dur: c.dur,
      set: look,
    },
    c.at,
    null,
  );
  return [
    E.patchClip(e, id, {
      dur: c.dur,
      ...(c.in ? { in: c.in } : {}),
      ...(c.speed ? { speed: c.speed } : {}),
      mute: true,
      lf,
    }),
    id,
  ];
}

/** Edit `edit` with a camera lifted out of clip `id`: `o` { box, shape, r,
    grow, lines }, and `spans` (seconds of its file; none, all of it) where it
    shows, the clip cut at their ends and only those parts lifted. `dims(c)`: a
    clip's picture size; `t`: where the playhead is, the recording's pose then
    placing the camera. { edit, recs, cams }: the parts lifted, their cameras. */
export function withLift(edit, id, o, { dims, t = 0, spans = null } = {}) {
  const c = E.clipOf(edit, id);
  const lift = c && normLift(o);
  if (!lift || !liftable(c)) return { edit, recs: [], cams: [] };
  const F = E.frameOf(edit.ratio);
  const d = fileOf(c, dims);
  // Cut where it starts and stops showing.
  let e = edit;
  const sp = E.speedOf(c);
  const onTimeline = (s) => c.at + (s - (c.in || 0)) / sp;
  const parts = [];
  if (spans?.length) {
    const ends = [...new Set(spans.flat().map((s) => r3(onTimeline(s))))]
      .filter((u) => u > c.at + E.MIN_DUR && u < E.endOf(c) - E.MIN_DUR)
      .sort((a, b) => a - b);
    let last = id;
    const list = [id];
    for (const u of ends) {
      const [next, made] = E.splitClips(e, [last], u);
      if (!made.length) continue;
      e = next;
      last = made[0];
      list.push(last);
    }
    for (const pid of list) {
      const x = E.clipOf(e, pid);
      const mid = (x.in || 0) + (x.dur * sp) / 2;
      if (spans.some(([a, b]) => mid >= a && mid <= b)) parts.push(pid);
    }
  } else parts.push(id);
  const recs = [],
    cams = [];
  for (const pid of parts) {
    const x = E.clipOf(e, pid);
    const lf = pairId(e);
    let cam;
    [e, cam] = withCamera(e, x, lift, F, d, t, lf);
    e = E.patchClip(e, pid, { lift, lf });
    recs.push(pid);
    cams.push(cam);
  }
  return { edit: e, recs, cams };
}

/** The camera lifted out of recording `c` of `edit`, still its own, or null. */
export const cameraOf = (edit, c) =>
  c?.lf
    ? edit.clips.find((x) => x.lf === c.lf && x.lifted && x.id !== c.id) || null
    : null;
/** The recording camera `c` of `edit` was lifted out of, or null. */
export const recordingOf = (edit, c) =>
  c?.lf
    ? edit.clips.find((x) => x.lf === c.lf && x.lift && x.id !== c.id) || null
    : null;

/** Edit `edit` with recording `id`'s lift changed by `patch`: a new box, shape
    or fill for what's there. Its camera shows the new box, as big and where it
    was unless it's still exactly over the old one (then it stays over it). */
export function setLift(edit, id, patch, { dims, t = 0 } = {}) {
  const c = E.clipOf(edit, id);
  if (!c?.lift) return edit;
  const next = normLift({ ...c.lift, ...patch });
  if (!next) return edit;
  const kept = c.lift.away
    ? { away: true, ...(c.lift.was ? { was: c.lift.was } : {}) }
    : {};
  // (Cropped away: the new box out of what shows.)
  const crop = c.lift.away
    ? cropAway(next.box, c.lift.was || undefined) || c.crop
    : c.crop;
  let e = E.patchClip(edit, id, { lift: { ...next, ...kept }, crop });
  const cam = cameraOf(e, c);
  if (!cam) return e;
  const F = E.frameOf(edit.ratio);
  const d = fileOf(c, dims);
  const P = poseOf(c, F, t);
  const was = camOver(c, c.lift, P, F, d);
  const now = camOver(c, next, P, F, d);
  const still =
    Math.abs((cam.x || 0) - was.x) < 1 &&
    Math.abs((cam.y || 0) - was.y) < 1 &&
    Math.abs((cam.scale ?? 1) - was.scale) < 0.01;
  if (still) return E.patchClip(e, cam.id, now);
  // Moved or sized since: as wide as it was, showing the new box.
  const ow =
    fitSize(
      (c.lift.box[2] - c.lift.box[0]) * d.w,
      (c.lift.box[3] - c.lift.box[1]) * d.h,
      F,
      'contain',
    )[0] * (cam.scale ?? 1);
  const nw = fitSize(
    (next.box[2] - next.box[0]) * d.w,
    (next.box[3] - next.box[1]) * d.h,
    F,
    'contain',
  )[0];
  return E.patchClip(e, cam.id, {
    crop: withinBox(next.box, cam.crop, c.lift.box),
    lifted: next.box,
    mask: now.mask,
    rad: now.rad === undefined ? undefined : (cam.rad ?? now.rad),
    scale: r3(ow / nw),
  });
}
// Crop `crop` of box `from` (a part of it, a shape's) as that part of `box`.
function withinBox(box, crop, from) {
  if (!crop) return box;
  const [w, h] = [from[2] - from[0], from[3] - from[1]];
  const u = [
    (crop[0] - from[0]) / w,
    (crop[1] - from[1]) / h,
    (crop[2] - from[0]) / w,
    (crop[3] - from[1]) / h,
  ];
  return inBox(box, u);
}
// Crop `part` ([x0, y0, x1, y1], shares of box `box`) as shares of the picture.
const inBox = (box, part) =>
  [
    box[0] + part[0] * (box[2] - box[0]),
    box[1] + part[1] * (box[3] - box[1]),
    box[0] + part[2] * (box[2] - box[0]),
    box[1] + part[3] * (box[3] - box[1]),
  ].map(r4);

/** Recording `id` of `edit` and the other clips cut from it with the same box:
    its box, what fills it and how far are the same in each. */
export function liftPieces(edit, id) {
  const c = E.clipOf(edit, id);
  if (!c?.lift) return [];
  return edit.clips
    .filter(
      (x) =>
        x.lift &&
        x.asset === c.asset &&
        x.lift.box.every((v, i) => Math.abs(v - c.lift.box[i]) < 1e-3),
    )
    .map((x) => x.id);
}

/** The biggest part of what clip `c` shows, its shape kept, with box `box` out
    of it (`k`: what it shows now, [x0, y0, x1, y1]), for cropping it away: it
    fills the frame as it did, a little larger. Null when nothing's left to
    speak of. */
export function cropAway(box, k = [0, 0, 1, 1]) {
  const w = k[2] - k[0],
    h = k[3] - k[1];
  const sides = [
    [(box[0] - k[0]) / w, 'l'],
    [(k[2] - box[2]) / w, 'r'],
    [(box[1] - k[1]) / h, 't'],
    [(k[3] - box[3]) / h, 'b'],
  ];
  const [s, side] = sides.reduce((a, b) => (b[0] > a[0] ? b : a));
  if (s < 0.4) return null;
  const nw = w * s,
    nh = h * s;
  // Against the far edge, its other way centred.
  const x0 =
      side === 'l' ? k[0] : side === 'r' ? k[2] - nw : k[0] + (w - nw) / 2,
    y0 = side === 't' ? k[1] : side === 'b' ? k[3] - nh : k[1] + (h - nh) / 2;
  return [x0, y0, x0 + nw, y0 + nh].map(r4);
}
/** What fills recording `c`'s box (LIFT_FILLS). */
export const fillOf = (c) =>
  c?.lift?.away ? 'crop' : c?.lift?.lines ? 'lines' : 'smooth';
/** Edit `edit` with what goes where recording `id`'s camera was set to `fill`
    (LIFT_FILLS): cropped away, its crop before that kept to go back to. */
export function setFill(edit, id, fill) {
  const c = E.clipOf(edit, id);
  if (!c?.lift || fillOf(c) === fill) return edit;
  const { away: _a, was: _w, ...plain } = c.lift;
  const back = c.lift.away ? { crop: c.lift.was || undefined } : {};
  const base = { ...c, ...back };
  if (fill === 'crop') {
    const crop = cropAway(c.lift.box, cropOf(base) || undefined);
    if (!crop) return edit;
    return E.patchClip(edit, id, {
      crop,
      lift: {
        ...plain,
        away: true,
        ...(cropOf(base) ? { was: cropOf(base) } : {}),
      },
    });
  }
  const { lines: _l, ...rest } = plain;
  return E.patchClip(edit, id, {
    ...back,
    lift: { ...rest, ...(fill === 'lines' ? { lines: true } : {}) },
  });
}

/** Edit `edit` with recording `id` (or the recording camera `id` came from) as
    it was: the camera in its picture again, its own clip gone (one recorded
    over stays: it's a take now). */
export function withoutLift(edit, id) {
  let c = E.clipOf(edit, id);
  if (c?.lifted) c = recordingOf(edit, c) || c;
  if (!c) return edit;
  if (c.lifted)
    return { ...edit, clips: edit.clips.filter((x) => x.id !== c.id) };
  if (!c.lift) return edit;
  const cam = cameraOf(edit, c);
  const { lift: _l, lf: _f, ...rest } = c;
  const was = { ...rest };
  if (c.lift.away) {
    if (c.lift.was) was.crop = c.lift.was;
    else delete was.crop;
  }
  return {
    ...edit,
    clips: edit.clips
      .filter((x) => x.id !== cam?.id)
      .map((x) => (x.id === c.id ? was : x)),
  };
}
/** Edit `edit` as recording `id` is in its file, for finding the box again:
    no fill, and no camera over it. */
export function rawOf(edit, id) {
  const c = E.clipOf(edit, id);
  return c?.lift ? withoutLift(edit, id) : edit;
}
/** Edit `edit` with camera `id` back exactly over the box it came from. */
export function camBack(edit, id, { dims, t = 0 } = {}) {
  const cam = E.clipOf(edit, id);
  const c = cam?.lifted ? recordingOf(edit, cam) : null;
  if (!c) return edit;
  const F = E.frameOf(edit.ratio);
  return E.patchClip(edit, id, {
    ...camOver(c, c.lift, poseOf(c, F, t), F, fileOf(c, dims)),
    keys: undefined,
  });
}

/* Keeping the two in step. */
const TIMES = ['at', 'dur', 'in', 'speed'];
const sameTime = (a, b) =>
  TIMES.every(
    (k) =>
      Math.abs(
        (a[k] ?? (k === 'speed' ? 1 : 0)) - (b[k] ?? (k === 'speed' ? 1 : 0)),
      ) < MS,
  );
function pairsOf(edit) {
  const by = new Map();
  for (const c of edit.clips) {
    if (!c.lf) continue;
    const p = by.get(c.lf) || {};
    if (c.lifted) p.cam = c;
    else if (c.lift) p.rec = c;
    by.set(c.lf, p);
  }
  return [...by.values()].filter(
    (p) => p.cam && p.rec && p.cam.asset === p.rec.asset,
  );
}
// Camera `cam` playing what recording `rec` plays: its keyframes where they
// were on what it shows, on a lane it fits.
function camTo(edit, cam, rec) {
  let x = cam;
  const k = E.speedOf(cam) / E.speedOf(rec);
  const shift = ((rec.in || 0) - (cam.in || 0)) / E.speedOf(rec);
  if (x.keys && (k !== 1 || Math.abs(shift) > 1e-3))
    x = {
      ...x,
      keys: Object.fromEntries(
        Object.entries(x.keys).map(([p, list]) => [
          p,
          list.map(([t, ...rest]) => [r3(t * k - shift), ...rest]),
        ]),
      ),
    };
  x = { ...x, at: rec.at, dur: rec.dur };
  if (rec.in) x.in = rec.in;
  else delete x.in;
  if (rec.speed) x.speed = rec.speed;
  else delete x.speed;
  const skip = new Set([cam.id]);
  let e = edit;
  let lane = x.track;
  if (!E.isFree(e, lane, x.at, x.dur, skip))
    [e, lane] = E.laneFor(e, 'video', x.at, x.dur, lane, skip);
  x.track = lane;
  return { ...e, clips: e.clips.map((o) => (o.id === cam.id ? x : o)) };
}
// Recording `rec` changed as camera `cam` was (from `was`), through what the
// timeline itself uses, the story keeping together.
function recTo(edit, rec, cam, was) {
  let e = edit;
  if (Math.abs(E.speedOf(cam) - E.speedOf(was)) > 1e-3)
    e = E.setSpeed(e, rec.id, E.speedOf(cam));
  const moved = cam.at - was.at;
  const into = (cam.in || 0) - (was.in || 0);
  if (Math.abs(into) > MS)
    e = E.trimStory(
      e,
      rec.id,
      'start',
      E.clipOf(e, rec.id).at + into / E.speedOf(cam),
    );
  else if (Math.abs(moved) > MS) {
    const x = E.clipOf(e, rec.id);
    e =
      E.isScene(x) && E.inStory(e, x)
        ? E.tidyLanes(
            E.insertScenes(
              e,
              [x.id],
              E.insertPoint(e, [x.id], x.at + moved),
              {},
              { riders: E.attachedTo(e, [x.id]).filter((id) => id !== cam.id) },
            ),
          )
        : E.moveClips(e, [x.id], moved);
  }
  const x = E.clipOf(e, rec.id);
  if (Math.abs(cam.dur - x.dur) > MS)
    e = E.trimStory(e, rec.id, 'end', x.at + cam.dur);
  return e;
}

/** Edit `after` as `before` went to it, each lifted camera in step with its
    recording: what's changed the time of one has changed the other (the
    recording says, if both changed), and what's been cut in two or copied is
    a pair of its own, or none. Run on every change. */
export function keepLifts(before, after) {
  if (!after || before === after || !after.clips.some((c) => c.lf))
    return after;
  let e = after;
  // New pieces: both of a pair copied or cut alike are a pair; one alone isn't.
  // (A mark that's new is a camera just lifted out.)
  const had = new Set(before.clips.map((c) => c.id));
  const old = new Set(before.clips.map((c) => c.lf).filter(Boolean));
  const fresh = e.clips.filter((c) => c.lf && !had.has(c.id) && old.has(c.lf));
  if (fresh.length) {
    const mark = new Map();
    for (const c of fresh) {
      if (mark.has(c.id)) continue;
      const mate = fresh.find(
        (x) =>
          x !== c &&
          x.lf === c.lf &&
          !mark.has(x.id) &&
          !!x.lift !== !!c.lift &&
          Math.abs(x.at - c.at) < MS &&
          Math.abs(x.dur - c.dur) < MS,
      );
      if (mate) {
        const lf = E.shortId(
          new Set([
            ...e.clips.map((x) => x.lf).filter(Boolean),
            ...mark.values(),
          ]),
        );
        mark.set(c.id, lf);
        mark.set(mate.id, lf);
      } else mark.set(c.id, null);
    }
    e = {
      ...e,
      clips: e.clips.map((c) => {
        if (!mark.has(c.id)) return c;
        const lf = mark.get(c.id);
        if (lf) return { ...c, lf };
        const { lf: _f, ...rest } = c;
        return rest;
      }),
    };
  }
  for (const { rec: recB, cam: camB } of pairsOf(before)) {
    let rec = E.clipOf(e, recB.id),
      cam = E.clipOf(e, camB.id);
    if (
      !rec ||
      !cam ||
      !cam.lifted ||
      !rec.lift ||
      rec.lf !== cam.lf ||
      cam.asset !== rec.asset ||
      sameTime(rec, cam)
    )
      continue;
    if (sameTime(rec, recB) && !sameTime(cam, camB)) {
      e = recTo(e, rec, cam, camB);
      rec = E.clipOf(e, rec.id);
      cam = E.clipOf(e, cam.id);
      if (!rec || !cam || sameTime(rec, cam)) continue;
    }
    e = camTo(e, cam, rec);
  }
  return e;
}
