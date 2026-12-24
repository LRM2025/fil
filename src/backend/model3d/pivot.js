import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Euler,
  MathUtils,
  Matrix4,
  PropertyBinding,
  Quaternion,
  Vector3,
  AnimationClip,
  VectorKeyframeTrack,
} from 'three';
import { pivotSpot, pivotSpotName } from './arrange.js';
import { bake, trackId as clipTrack, valueAt as clipValueAt } from './anim.js';
import {
  MAIN,
  normalTimeline,
  timelinesOf,
  trackId as tlTrack,
  valueAt as tlValueAt,
} from './timeline.js';

/* A part's pivot (Part › Transform, the agent's set_pivot): the point it
   turns and sizes about. It is the part's real origin, not where a handle is
   drawn: its mesh (or what's in it) moved the opposite way so nothing shows
   any change, and its own position moved to the new place. Keys, states and
   motions keep only a position, a rotation and a scale, so this is what makes
   a door turn on its hinge in the editor, a timeline, an interaction, a saved
   file, its page and a GLB in another tool, with nothing there knowing about
   pivots at all.

   - A mesh gets a copy of its geometry (its positions new, the rest shared),
     so linked copies keep theirs and don't move; this one stops being linked.
   - A group's children move instead; a skinned mesh's bones decide where it
     is, so it can't, nor a bone, nor a scatter (its copies are rebuilt from
     its settings), nor an emitter (the place it leaves from is all it is).
   - `userData.pivot` says it was set, so the gizmo sits on it (not on the
     part's middle, where it sits on a part whose origin was never asked for)
     and a shape remade from its settings keeps it, as the same share of its
     box (shapes.js reshape).

   What's keyed follows, so the part looks right, as it does now, wherever it's
   played:
   - Keys or a state that only place it move with it, exactly.
   - One that turns or sizes where it stands (a door's swing, a pop) does so
     about the new pivot from then on, starting where it was: that's what a
     pivot is for.
   - One that travels as it turns or sizes (its position changing too) was
     choreographed about the old pivot, so it keeps its path: its place worked
     out again at each key, with more keys where a straight line between two
     would cut the corner of a turn.
   - A group's children's keys move the opposite way, so they stay put too. */

const NEAR = 1e-5;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const turnOf = (deg) =>
  new Quaternion().setFromEuler(new Euler(...deg.map(MathUtils.degToRad)));
const same = (a, b, e = NEAR) => a.every((x, i) => Math.abs(x - b[i]) <= e);
/** How far `d`, a place in a part's own space, is from its origin in its
    parent's, turned `q` and sized `s`. */
const reach = (d, q, s) => d.clone().multiply(s).applyQuaternion(q);

/** Why part `o`'s pivot can't move, in words, or null when it can. */
export function pivotRefusal(o) {
  if (o.isBone) return 'A bone turns about its own joint.';
  if (o.isSkinnedMesh)
    return 'It’s rigged: its bones decide where its mesh is, so it has no pivot of its own. Pose its bones, or group it and move the group’s pivot.';
  if (o.children?.some((c) => c.isBone))
    return 'It holds a rig: its bones decide where it is, so it has no pivot of its own. Pose its bones, or group it and move the group’s pivot.';
  if (o.isInstancedMesh || o.userData?.scatter)
    return 'A scatter’s copies are made again from its settings, so it has no pivot to move. Group it to turn it about a place of your own.';
  if (o.userData?.emitter)
    return 'An emitter is only where its particles leave from: move it instead.';
  return null;
}

/** The box of what part `o` draws, in its own space (a mesh's own geometry
    exactly; anything inside it by its box's corners). */
export function ownBox(o) {
  const box = new Box3();
  const one = new Box3();
  o.updateWorldMatrix(true, false);
  o.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(o.matrixWorld).invert();
  const rel = new Matrix4();
  o.traverse((x) => {
    if (!x.isMesh || x.userData?.letterOf || !x.geometry?.attributes?.position)
      return;
    rel.multiplyMatrices(inverse, x.matrixWorld);
    if (x.isSkinnedMesh) {
      // As posed now, as worldBox has it.
      x.skeleton?.update();
      x.computeBoundingBox();
      one.copy(x.boundingBox);
    } else if (x.isInstancedMesh) {
      x.computeBoundingBox();
      one.copy(x.boundingBox);
    } else {
      if (!x.geometry.boundingBox) x.geometry.computeBoundingBox();
      one.copy(x.geometry.boundingBox);
    }
    box.union(one.applyMatrix4(rel));
  });
  return box;
}

/** Where part `o`'s origin is in its own box: shares of it across, up and
    deep (a box flat one way is its middle that way), or null with no box. */
export function originShares(o) {
  const b = ownBox(o);
  if (b.isEmpty()) return null;
  const size = b.getSize(new Vector3());
  const big = Math.max(size.x, size.y, size.z, 1e-9);
  return ['x', 'y', 'z'].map((k) =>
    size[k] < big * 1e-4 ? 0.5 : (0 - b.min[k]) / size[k],
  );
}

/** Which of the quick spots part `o`'s pivot is on, for the panel: shares
    [across, up, deep] each 0, ½ or 1 (null for a way it's between them), and
    the spot's name when it's on one. A part whose pivot was never moved shows
    it only when its origin really is its middle, where its handle is. */
export function pivotNow(o) {
  const at = originShares(o);
  if (!at) return { at: [null, null, null], name: null };
  const snap = at.map(
    (x) => [0, 0.5, 1].find((s) => Math.abs(x - s) < 0.01) ?? null,
  );
  if (!o.userData?.pivot && !snap.every((x) => x === 0.5))
    return { at: [null, null, null], name: null };
  return { at: snap, name: snap.includes(null) ? null : pivotSpotName(snap) };
}

/** A geometry drawing what `g` does, `d` further back in its own space:
    new positions, everything else shared with `g`, which isn't touched
    (a linked copy still draws it). Positions may have come quantized (a
    packed GLB's), and a shift can pass what those hold, so they're floats. */
export function shiftedGeometry(g, d) {
  const out = new BufferGeometry();
  out.name = g.name;
  out.userData = { ...g.userData };
  out.index = g.index;
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  const shift = (a) => {
    const v = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      v[i * 3] = a.getX(i) - d.x;
      v[i * 3 + 1] = a.getY(i) - d.y;
      v[i * 3 + 2] = a.getZ(i) - d.z;
    }
    return new BufferAttribute(v, 3);
  };
  out.setAttribute('position', shift(g.attributes.position));
  out.morphTargetsRelative = g.morphTargetsRelative;
  for (const [k, list] of Object.entries(g.morphAttributes || {}))
    // (Blend shapes kept as offsets, as a GLB's are, need nothing.)
    out.morphAttributes[k] =
      k === 'position' && !g.morphTargetsRelative ? list.map(shift) : list;
  for (const x of g.groups) out.addGroup(x.start, x.count, x.materialIndex);
  out.setDrawRange(g.drawRange.start, g.drawRange.count);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** The times to keep a part's place at so it follows `at(t)` (a Vector3):
    `times`, and between any two as many more as hold it within `tol` of that
    (a straight line between two keys cuts the corner of a turn). */
function pathTimes(times, at, tol) {
  const out = [];
  const fit = (a, b, n) => {
    const m = (a + b) / 2;
    if (n <= 0 || at(m).distanceTo(at(a).lerp(at(b), 0.5)) <= tol) return;
    fit(a, m, n - 1);
    out.push(m);
    fit(m, b, n - 1);
  };
  times.forEach((t, i) => {
    if (i) fit(times[i - 1], t, 4);
    out.push(t);
  });
  return out;
}
const sorted = (...lists) =>
  [...new Set(lists.flat().map(r4))].sort((a, b) => a - b);
/** Ease kept on a key only when nothing was put between it and the next. */
const easeAt = (keys, t, next, fallback = 'linear') => {
  const k = keys.find((x) => Math.abs(x.t - t) < 1e-3);
  return k &&
    next !== undefined &&
    keys.some((x) => Math.abs(x.t - next) < 1e-3)
    ? k.e
    : fallback;
};

/* A scene timeline: its tracks on the part itself, then on what's in it. */
function timelineFollows(tl, id, kids, base, d, tol) {
  const tracks = { ...tl.tracks };
  const pos = tracks[tlTrack('part', id, 'position')];
  const rot = tracks[tlTrack('part', id, 'rotation')];
  const sc = tracks[tlTrack('part', id, 'scale')];
  const said = [];
  const posId = tlTrack('part', id, 'position');
  // Turned and sized as it is at `t`.
  const qAt = (t) => (rot ? turnOf(tlValueAt(rot, t)) : base.q);
  const sAt = (t) => (sc ? new Vector3(...tlValueAt(sc, t)) : base.s);
  if (pos || rot || sc) {
    if (!rot && !sc) {
      // Only placed: moved with it, exactly.
      const by = reach(d, base.q, base.s);
      tracks[posId] = {
        ...pos,
        keys: pos.keys.map((k) => ({
          ...k,
          v: k.v.map((x, i) => r4(x + by.getComponent(i))),
        })),
      };
      said.push(
        `its ${pos.keys.length} position key${pos.keys.length === 1 ? '' : 's'} moved with it`,
      );
    } else {
      const travels = pos && pos.keys.some((k) => !same(k.v, pos.keys[0].v));
      if (!travels) {
        // Turns or sizes where it stands: about the new pivot, from where it
        // starts. (The part's own place has moved too; a first key turned
        // otherwise than the part needs its place said.)
        const t0 = Math.min(
          ...[rot, sc].filter(Boolean).map((tr) => tr.keys[0].t),
        );
        const from = pos ? new Vector3(...pos.keys[0].v) : base.p;
        const to = from.clone().add(reach(d, qAt(t0), sAt(t0)));
        const own = base.p.clone().add(reach(d, base.q, base.s));
        if (pos)
          tracks[posId] = {
            ...pos,
            keys: pos.keys.map((k) => ({ ...k, v: to.toArray().map(r4) })),
          };
        else if (to.distanceTo(own) > 1e-4)
          tracks[posId] = {
            kind: 'part',
            target: id,
            prop: 'position',
            keys: [{ t: t0, v: to.toArray().map(r4), e: 'inout' }],
          };
        said.push(
          `its keyed ${rot && sc ? 'turn and size' : rot ? 'turn' : 'size'} now happen${rot && sc ? '' : 's'} about the new pivot, starting where it was`,
        );
      } else {
        // Travels as it turns or sizes: its path kept, key by key.
        const at = (t) =>
          new Vector3(...tlValueAt(pos, t)).add(reach(d, qAt(t), sAt(t)));
        const times = pathTimes(
          sorted(
            pos.keys.map((k) => k.t),
            rot?.keys.map((k) => k.t) || [],
            sc?.keys.map((k) => k.t) || [],
          ),
          at,
          tol,
        );
        tracks[posId] = {
          ...pos,
          keys: times.map((t, i) => ({
            t,
            v: at(t).toArray().map(r4),
            e: easeAt(pos.keys, t, times[i + 1]),
          })),
        };
        said.push(
          `its position keys were worked out again (${pos.keys.length} → ${times.length}) so it follows the same path`,
        );
      }
    }
  }
  let moved = 0;
  for (const k of kids) {
    const tr = tracks[tlTrack('part', k, 'position')];
    if (!tr) continue;
    tracks[tlTrack('part', k, 'position')] = {
      ...tr,
      keys: tr.keys.map((x) => ({
        ...x,
        v: [r4(x.v[0] - d.x), r4(x.v[1] - d.y), r4(x.v[2] - d.z)],
      })),
    };
    moved += tr.keys.length;
  }
  if (moved)
    said.push(
      `${moved} position key${moved === 1 ? '' : 's'} of what's in it moved so it stays put`,
    );
  return said.length ? { tl: { ...tl, tracks }, said } : null;
}

/* A keyed clip (anim.js): each key holds a place, a turn and a size. */
function keyedFollows(data, id, kids, d, tol) {
  const tracks = { ...data.tracks };
  const qOf = (v) => new Quaternion().fromArray(v, 3);
  const sOf = (v) => new Vector3(v[7], v[8], v[9]);
  const tr = tracks[clipTrack('part', id)];
  let changed = false;
  if (tr) {
    changed = true;
    const a = tr.keys[0].v;
    const travels = tr.keys.some((k) => !same(k.v.slice(0, 3), a.slice(0, 3)));
    const turns = tr.keys.some((k) => !same(k.v.slice(3), a.slice(3)));
    if (!travels || !turns) {
      const by = reach(d, qOf(a), sOf(a));
      tracks[clipTrack('part', id)] = {
        ...tr,
        keys: tr.keys.map((k) => ({
          ...k,
          v: k.v.map((x, i) => (i < 3 ? r5(x + by.getComponent(i)) : x)),
        })),
      };
    } else {
      const at = (t) => {
        const v = clipValueAt(tr, t);
        return new Vector3(v[0], v[1], v[2]).add(reach(d, qOf(v), sOf(v)));
      };
      const times = pathTimes(
        tr.keys.map((k) => k.t),
        at,
        tol,
      );
      tracks[clipTrack('part', id)] = {
        ...tr,
        keys: times.map((t, i) => {
          const v = clipValueAt(tr, t);
          return {
            t,
            v: [...at(t).toArray().map(r5), ...v.slice(3)],
            e: easeAt(tr.keys, t, times[i + 1]),
          };
        }),
      };
    }
  }
  for (const k of kids) {
    const kt = tracks[clipTrack('part', k)];
    if (!kt) continue;
    changed = true;
    tracks[clipTrack('part', k)] = {
      ...kt,
      keys: kt.keys.map((x) => ({
        ...x,
        v: x.v.map((n, i) => (i < 3 ? r5(n - d.getComponent(i)) : n)),
      })),
    };
  }
  return changed ? { ...data, tracks } : null;
}

/* A motion that isn't keyed (a GLB's own) moving the part by its node. */
const parseTrack = (t) => PropertyBinding.parseTrackName(t.name);
const samplerOf = (track) => {
  if (!track) return null;
  const it = track.createInterpolant();
  const [lo, hi] = [track.times[0], track.times[track.times.length - 1]];
  return (t) => Array.from(it.evaluate(Math.min(hi, Math.max(lo, t))));
};
function clipFollows(clip, namesOf, kidNames, base, d) {
  const mine = {};
  const kept = [];
  let changed = false;
  for (const t of clip.tracks) {
    const p = parseTrack(t);
    if (
      namesOf.has(p.nodeName) &&
      ['position', 'quaternion', 'scale'].includes(p.propertyName)
    )
      mine[p.propertyName] = t;
    else if (kidNames.has(p.nodeName) && p.propertyName === 'position') {
      const nt = t.clone();
      for (let i = 0; i < nt.values.length; i += 3) {
        nt.values[i] -= d.x;
        nt.values[i + 1] -= d.y;
        nt.values[i + 2] -= d.z;
      }
      kept.push(nt);
      changed = true;
    } else kept.push(t);
  }
  const { position: P, quaternion: Q, scale: S } = mine;
  if (!P && !Q && !S)
    return changed ? new AnimationClip(clip.name, clip.duration, kept) : null;
  const [pAt, qAt, sAt] = [samplerOf(P), samplerOf(Q), samplerOf(S)];
  const turn = (t) => (qAt ? new Quaternion().fromArray(qAt(t)) : base.q);
  const size = (t) => (sAt ? new Vector3(...sAt(t)) : base.s);
  const node = parseTrack(P || Q || S).nodeName;
  let nextP = null;
  if (!Q && !S) {
    nextP = P.clone();
    const by = reach(d, base.q, base.s);
    for (let i = 0; i < nextP.values.length; i += 3) {
      nextP.values[i] += by.x;
      nextP.values[i + 1] += by.y;
      nextP.values[i + 2] += by.z;
    }
  } else {
    let travels = false;
    if (P)
      for (let i = 3; i < P.values.length && !travels; i++)
        travels = Math.abs(P.values[i] - P.values[i % 3]) > NEAR;
    if (travels) {
      const times = [
        ...new Set([...P.times, ...(Q?.times || []), ...(S?.times || [])]),
      ].sort((a, b) => a - b);
      nextP = new VectorKeyframeTrack(
        `${node}.position`,
        times,
        times.flatMap((t) =>
          new Vector3(...pAt(t)).add(reach(d, turn(t), size(t))).toArray(),
        ),
      );
    } else {
      const t0 = Math.min(...[Q, S].filter(Boolean).map((x) => x.times[0]));
      const to = (
        P ? new Vector3(...P.values.slice(0, 3)) : base.p.clone()
      ).add(reach(d, turn(t0), size(t0)));
      const own = base.p.clone().add(reach(d, base.q, base.s));
      if (P || to.distanceTo(own) > 1e-5)
        nextP = new VectorKeyframeTrack(`${node}.position`, [t0], to.toArray());
    }
  }
  const tracks = [
    ...kept,
    ...(Q ? [Q] : []),
    ...(S ? [S] : []),
    ...(nextP ? [nextP] : []),
  ];
  return new AnimationClip(clip.name, clip.duration, tracks);
}

/* States: their place follows as keys' does (a state that only says a turn
   or a size takes the part's own place, which has moved). */
function stateFollows(list, base, d, baseNow) {
  return list.map((st) => {
    if (!st.p) return st;
    const at = new Vector3(...st.p);
    if (!st.r && !st.s)
      return {
        ...st,
        p: at
          .add(reach(d, base.q, base.s))
          .toArray()
          .map(r5),
      };
    // Where the part is, only turned or sized: about the new pivot.
    if (at.distanceTo(base.p) < 1e-4)
      return { ...st, p: baseNow.toArray().map(r5) };
    // Moved as well: as it looked.
    return {
      ...st,
      p: at
        .add(
          reach(
            d,
            st.r ? turnOf(st.r) : base.q,
            st.s ? new Vector3(...st.s) : base.s,
          ),
        )
        .toArray()
        .map(r5),
    };
  });
}

const named = (o) => {
  const out = new Set([o.uuid]);
  if (o.name) {
    out.add(o.name);
    out.add(PropertyBinding.sanitizeNodeName(o.name));
  }
  return out;
};

/** The op { t: 'pivot', id, spot | local | at }: part `id`'s pivot moved to
    a spot of its box (pivotSpot's), a place in its own space (`local`) or a
    place in the world (`at`), nothing moving. Its helpers come from scene.js
    (which imports this). */
export function pivotStep(ctx, op, { need, fail, displayName }) {
  const { root, anims } = ctx;
  const o = need(root, op.id);
  const name = displayName(o);
  const why = pivotRefusal(o);
  if (why) throw fail(`${name} (${op.id}) keeps its pivot. ${why}`);
  const box = ownBox(o);
  if (box.isEmpty()) throw fail(`${name} draws nothing to turn about.`);
  const spot = pivotSpot(op.spot);
  const three = (v) =>
    Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  let d;
  if (spot)
    d = box.min
      .clone()
      .add(box.getSize(new Vector3()).multiply(new Vector3(...spot)));
  else if (three(op.local)) d = new Vector3(...op.local);
  else if (three(op.at)) d = o.worldToLocal(new Vector3(...op.at));
  else
    throw fail(
      `Say where ${name}’s pivot goes: a spot of its box (left, bottom, top back…) or a place.`,
    );
  const size = box.getSize(new Vector3()).length();
  const unmoved = d.length() < Math.max(size, 1e-9) * 1e-6;
  if (unmoved) d.set(0, 0, 0);

  const base = {
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
  };
  const placeWas = base.p.clone();
  const placeNow = base.p.clone().add(reach(d, base.q, base.s));
  const geoWas = o.isMesh ? o.geometry : null;
  const geoNow = geoWas && !unmoved ? shiftedGeometry(geoWas, d) : geoWas;
  // (A text's letters, while they play, go with the part: textAnim.js.)
  const kids = o.children.filter((c) => !c.userData?.letterOf);
  const kidsWas = kids.map((c) => c.position.clone());
  const kidsNow = kids.map((c) => c.position.clone().sub(d));
  const pivotWas = o.userData.pivot;
  // Those drawing this very mesh, who keep it.
  let linked = 0;
  if (geoWas && !unmoved)
    root.traverse(
      (x) => (linked += x !== o && x.isMesh && x.geometry === geoWas ? 1 : 0),
    );

  // What's kept about it follows.
  const filWas = root.userData.fil;
  const clipsWas = anims?.current;
  let filNow = filWas;
  let clipsNow = clipsWas;
  const said = [];
  if (!unmoved && filWas) {
    const id = op.id;
    const kidIds = kids.map((c) => c.userData?.fid).filter(Boolean);
    const tol = Math.max(d.length() * 0.01, 1e-4);
    const put = { ...filWas };
    for (const t of timelinesOf(root)) {
      const raw =
        t.id === MAIN
          ? filWas.timeline
          : (filWas.timelines || []).find((x) => x?.id === t.id);
      if (!raw) continue;
      const out = timelineFollows(
        normalTimeline(raw),
        id,
        kidIds,
        base,
        d,
        tol,
      );
      if (!out) continue;
      said.push(`${t.name}: ${out.said.join('; ')}`);
      if (t.id === MAIN) put.timeline = out.tl;
      else
        put.timelines = (put.timelines || filWas.timelines).map((x) =>
          x?.id === t.id ? { ...out.tl, id: t.id } : x,
        );
    }
    if (filWas.keys) {
      const keys = {};
      for (const [clip, data] of Object.entries(filWas.keys)) {
        const out = keyedFollows(data, id, kidIds, d, tol);
        if (out) keys[clip] = out;
      }
      if (Object.keys(keys).length) {
        put.keys = { ...filWas.keys, ...keys };
        said.push(`its keys in ${Object.keys(keys).join(', ')} follow it`);
      }
    }
    if (filWas.states) {
      const states = { ...filWas.states };
      let any = false;
      if (states[id]?.length) {
        states[id] = stateFollows(states[id], base, d, placeNow);
        any = true;
      }
      for (const k of kidIds)
        if (states[k]?.length) {
          states[k] = states[k].map((st) =>
            st.p
              ? {
                  ...st,
                  p: [r5(st.p[0] - d.x), r5(st.p[1] - d.y), r5(st.p[2] - d.z)],
                }
              : st,
          );
          any = true;
        }
      if (any) {
        put.states = states;
        said.push('its states follow it');
      }
    }
    if (said.length) filNow = put;
  }
  const apply = (p, g, kidPlaces, flag, fil, clips) => {
    o.position.copy(p);
    if (o.isMesh) o.geometry = g;
    kids.forEach((c, i) => c.position.copy(kidPlaces[i]));
    if (flag === undefined) delete o.userData.pivot;
    else o.userData.pivot = flag;
    root.userData.fil = fil;
    if (anims) anims.current = clips;
  };
  apply(placeNow, geoNow, kidsNow, true, filNow, clipsWas);
  // Motions made again once the part is as it now is (a keyed clip bakes
  // from it); one of a GLB's own by its tracks.
  if (!unmoved && clipsWas?.length) {
    const keyedNow = filNow?.keys || {};
    const mine = named(o);
    const kidNames = new Set(kids.flatMap((c) => [...named(c)]));
    let touched = 0;
    clipsNow = clipsWas.map((c) => {
      if (keyedNow[c.name]) {
        if (keyedNow[c.name] === filWas?.keys?.[c.name]) return c;
        touched += 1;
        return bake(root, c.name, keyedNow[c.name]);
      }
      const out = clipFollows(c, mine, kidNames, base, d);
      if (out) touched += 1;
      return out || c;
    });
    if (touched)
      said.push(
        `${touched} of its motion${touched === 1 ? '' : 's'} adjusted to it`,
      );
    anims.current = clipsNow;
  }
  o.updateMatrixWorld(true);
  const world = o
    .getWorldPosition(new Vector3())
    .toArray()
    .map((v) => Math.round(v * 1000) / 1000);
  const spotName = spot ? pivotSpotName(spot) : null;
  const fact =
    `${name} (${op.id}) now turns and sizes about ${spotName ? `its ${spotName.toLowerCase()}` : 'a place of its own'}, at [${world.join(', ')}] in the scene; it didn't move. Its position is that place now, in keys, states, its page and a GLB.` +
    (said.length ? ` ${said.join('. ')}.` : '') +
    (linked
      ? ` It has its own mesh now, no longer linked: ${linked} linked cop${linked === 1 ? 'y keeps' : 'ies keep'} theirs.`
      : '');
  return {
    undo: () => apply(placeWas, geoWas, kidsWas, pivotWas, filWas, clipsWas),
    redo: () => apply(placeNow, geoNow, kidsNow, true, filNow, clipsNow),
    ids: [op.id],
    timeline: filNow !== filWas,
    fact,
  };
}

/** The shares of its box part `o`'s origin is at, before a shape is remade
    (shapes.js reshape), and its origin put at the same shares after: on a
    mesh by its geometry, on a drawing by the meshes in it. */
export function keepOriginShares(o, at) {
  if (!at) return;
  const box = ownBox(o);
  if (box.isEmpty()) return;
  const d = box.min
    .clone()
    .add(box.getSize(new Vector3()).multiply(new Vector3(...at)));
  if (o.isMesh) o.geometry = shiftedGeometry(o.geometry, d);
  else for (const c of o.children) c.position.sub(d);
}
