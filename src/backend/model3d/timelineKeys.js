import { Euler } from 'three';
import { lookOf } from './look.js';
import { byId } from './scene.js';
import { findCamera } from './shots.js';
import {
  MAIN,
  nearTurn,
  partValue,
  timelineOf,
  trackId,
  valueAt,
} from './timeline.js';

/* Changes made while the Timeline's Scene is open, as its keys (the
   editor's run() and preview() through asStateOps): a part placed with
   the gizmo, transformed, recoloured, faded, made to glow or hidden in the
   Part tab or Layers, a light or the look changed in the Scene tab. And
   its shots, for a render of it and the video edit made from one. */

const LIGHT_PROPS = ['strength', 'color', 'around', 'height'];
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const degOf = (q) => {
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z].map((x) => r4((x * 180) / Math.PI));
};

/** What `kind` `target` shows for `prop` at time `t` of timeline `tl`:
    its track's value there, else as it is (a part's own, the look's). */
export function shownValue(root, tl, kind, target, prop, t) {
  const tr = tl?.tracks[trackId(kind, target, prop)];
  if (tr) return valueAt(tr, t);
  if (kind === 'part') {
    const o = byId(root, target);
    return o ? partValue(o, prop) : null;
  }
  const look = lookOf(root);
  if (kind === 'light') return look.lights.find((l) => l.id === target)?.[prop];
  return prop === 'background' ? look.background.color : look[prop];
}

/** Ops `ops` made while the scene timeline is open at time `time`, as its
    keys: a part placed, transformed, recoloured, faded, lit or hidden, a
    light or the look changed in the Scene tab. `from` is what each was
    before, keyed at the start too when it's the first key of its track.
    `id`: the timeline open (its first unless given). */
export function timelineKeyOps(root, ops, time, id = MAIN) {
  const tl = timelineOf(root, id);
  const keyed = (o) => (o.t === 'tlKey' && id !== MAIN ? { ...o, tl: id } : o);
  return keyOps(root, tl, ops, time).map(keyed);
}
function keyOps(root, tl, ops, time) {
  const shown = (kind, target, prop) =>
    shownValue(root, tl, kind, target, prop, time);
  return ops.flatMap((op) => {
    if (op?.t === 'look') {
      const p = op.patch || {};
      const out = [];
      const rest = { ...p };
      for (const k of ['exposure', 'skyStrength', 'skyRotation'])
        if (typeof p[k] === 'number') {
          out.push({
            t: 'tlKey',
            kind: 'look',
            prop: k,
            time,
            value: p[k],
            from: shown('look', 'scene', k),
          });
          delete rest[k];
        }
      if (
        p.background &&
        typeof p.background.color === 'string' &&
        Object.keys(p.background).length === 1
      ) {
        out.push({
          t: 'tlKey',
          kind: 'look',
          prop: 'background',
          time,
          value: p.background.color,
          from: shown('look', 'scene', 'background'),
        });
        delete rest.background;
      }
      const l = p.light;
      if (
        l?.id &&
        !l.remove &&
        lookOf(root).lights.some((x) => x.id === l.id)
      ) {
        const left = { ...l };
        for (const k of LIGHT_PROPS)
          if (l[k] !== undefined) {
            out.push({
              t: 'tlKey',
              kind: 'light',
              target: l.id,
              prop: k,
              time,
              value: l[k],
              from: shown('light', l.id, k),
            });
            delete left[k];
          }
        if (Object.keys(left).length > 1) rest.light = left;
        else delete rest.light;
      }
      return out.length
        ? [
            ...out,
            ...(Object.keys(rest).length ? [{ ...op, patch: rest }] : []),
          ]
        : [op];
    }
    const o = op?.id && byId(root, op.id);
    if (!o || o.isBone || !o.userData?.fid) return [op];
    const fid = o.userData.fid;
    const key = (prop, value) => ({
      t: 'tlKey',
      kind: 'part',
      target: fid,
      prop,
      time,
      value,
      from: shown('part', fid, prop),
    });
    if (op.t === 'place') {
      const out = [];
      if (!op.from.p.equals(op.to.p))
        out.push(key('position', op.to.p.toArray().map(r4)));
      if (!op.from.q.equals(op.to.q))
        out.push(
          key(
            'rotation',
            nearTurn(degOf(op.to.q), shown('part', fid, 'rotation')),
          ),
        );
      if (!op.from.s.equals(op.to.s))
        out.push(key('scale', op.to.s.toArray().map(r4)));
      return out.length ? out : [op];
    }
    if (op.t === 'xf') {
      const out = [];
      const p = shown('part', fid, 'position');
      const r = shown('part', fid, 'rotation');
      const s = shown('part', fid, 'scale');
      if (Array.isArray(op.p))
        out.push(
          key(
            'position',
            op.p.map((v, i) => r4(op.rel ? p[i] + v : v)),
          ),
        );
      if (Array.isArray(op.r))
        out.push(
          key(
            'rotation',
            op.r.map((v, i) => r4(op.rel ? r[i] + v : v)),
          ),
        );
      if (Array.isArray(op.s) && op.s.every((v) => Math.abs(v) > 1e-6))
        out.push(
          key(
            'scale',
            op.s.map((v, i) => r4(op.rel ? s[i] * v : v)),
          ),
        );
      return out.length ? out : [op];
    }
    if (op.t === 'vis') return [key('visible', !!op.v)];
    if (op.t === 'mat') {
      const { t, id, color, opacity, emissive, emissiveIntensity, ...rest } =
        op;
      const out = [];
      if (typeof color === 'string') out.push(key('color', color));
      if (typeof opacity === 'number') out.push(key('opacity', opacity));
      if (typeof emissive === 'string') out.push(key('glow', emissive));
      if (!out.length) return [op];
      return Object.keys(rest).length ? [...out, { t, id, ...rest }] : out;
    }
    return [op];
  });
}

/** The shots of timeline `tl` (`cameras`: the scene's), for a render of it
    and its video edit: where each starts (0, then each cut: a key cut to,
    or the one after a Hold) and the camera it looks through, [{ at,
    camera: an id or null (a view keyed), name }]. One, the view's, when it
    keys no camera. */
export function timelineShots(tl, cameras = []) {
  const keys =
    (tl && Object.values(tl.tracks).find((tr) => tr.kind === 'camera')?.keys) ||
    [];
  const shot = (k, at) => ({
    at,
    camera: k.v.camera || null,
    name: k.v.camera
      ? findCamera(cameras, k.v.camera)?.name || 'Camera'
      : 'View',
  });
  if (!keys.length) return [{ at: 0, camera: null, name: 'View' }];
  const shots = [shot(keys[0], 0)];
  keys.forEach((k, i) => {
    // A cut at the very start or end makes no shot of its own.
    if (
      i &&
      (k.cut || keys[i - 1].e === 'step') &&
      k.t > 0.05 &&
      k.t < tl.length - 0.05
    )
      shots.push(shot(k, Math.round(k.t * 1000) / 1000));
  });
  return shots;
}
