import {
  AnimationClip,
  AnimationMixer,
  Color,
  LoopOnce,
  PropertyBinding,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { aimBone, poseOf, setPose, skeletonOf } from './pose.js';
import { EASES, EASE_CURVES, easeFn } from './motion.js';
import { normalCurve } from './curves.js';

/* Motion made and changed in the 3D editor (the Timeline, the Motion tab,
   the agent's commands):
   - keyed clips: keys on bones, parts, lights and the camera, each eased to
     the next, kept in the file's extras (root.userData.fil.keys[clip]) and
     baked to an ordinary clip at FPS for bones and parts, so the GLB plays
     anywhere; lights and the camera play in the editor from the keys
   - clip tools on any clip: speed, a seamless loop, in place, one clip
     layered over another through a mask of bones, and a clip retargeted
     from another rig by its bones' roles.
   Times are in seconds; directions in the scene's space (y up, +z front). */

export const FPS = 30;
export { EASES } from './motion.js';

const r5 = (v) => Math.round(v * 1e5) / 1e5;
const times = (length) => {
  const n = Math.max(1, Math.ceil(length * FPS - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => Math.min(length, i / FPS));
};

/* Keyed clips: { length, tracks: { 'kind:target': { kind, target, keys:
   [{ t, v, e }] } } }, keys in time order, `e` the easing to the next. */
export const trackId = (kind, target) => `${kind}:${target}`;
export const keyedOf = (root, clip) => root?.userData.fil?.keys?.[clip] || null;

/** Track `tr`'s value at time `t`: its keys eased between. */
export function valueAt(tr, t) {
  const k = tr.keys;
  if (!k.length) return null;
  if (t <= k[0].t) return k[0].v.slice();
  if (t >= k[k.length - 1].t) return k[k.length - 1].v.slice();
  let i = 0;
  while (k[i + 1].t < t) i++;
  const a = k[i];
  const b = k[i + 1];
  const f = (easeFn(a.e) || EASE_CURVES.linear)(
    (t - a.t) / Math.max(1e-6, b.t - a.t),
  );
  const out = a.v.map((x, j) => x + (b.v[j] - x) * f);
  // Turns go the short way round, at an even speed.
  const qAt = tr.kind === 'bone' ? 0 : tr.kind === 'part' ? 3 : -1;
  if (qAt >= 0) {
    const q = new Quaternion()
      .fromArray(a.v, qAt)
      .slerp(new Quaternion().fromArray(b.v, qAt), f);
    q.toArray(out, qAt);
  }
  return out;
}

/** Keyed clip `data` with a key set: at time `t` on `kind` `target`,
    values `v`, eased `e` to the next (one at the same time is replaced). */
export function withKey(data, { kind, target, t, v, e = 'inout' }) {
  const id = trackId(kind, target);
  const tr = data.tracks[id] || { kind, target, keys: [] };
  const keys = tr.keys.filter((k) => Math.abs(k.t - t) > 1e-3);
  keys.push({
    t: r5(t),
    v: v.map(r5),
    e: EASES[e] ? e : normalCurve(e) || 'inout',
  });
  keys.sort((a, b) => a.t - b.t);
  return {
    ...data,
    length: Math.max(data.length, t),
    tracks: { ...data.tracks, [id]: { ...tr, keys } },
  };
}
/** Keyed clip `data` with the key at `t` on track `id` changed by `fn`
    (null takes it away; a track left with none goes). */
export function mapKey(data, id, t, fn) {
  const tr = data.tracks[id];
  const at = tr?.keys.findIndex((k) => Math.abs(k.t - t) < 1e-3);
  if (!tr || at < 0) throw new Error('There’s no key there.');
  const keys = tr.keys.map((k, i) => (i === at ? fn(k) : k)).filter(Boolean);
  keys.sort((a, b) => a.t - b.t);
  const tracks = { ...data.tracks };
  if (keys.length) tracks[id] = { ...tr, keys };
  else delete tracks[id];
  return { ...data, tracks };
}
/** Keyed clip `data` with its keys' times multiplied by `k`. */
export const scaleKeys = (data, k) => ({
  length: r5(data.length * k),
  tracks: Object.fromEntries(
    Object.entries(data.tracks).map(([id, tr]) => [
      id,
      { ...tr, keys: tr.keys.map((x) => ({ ...x, t: r5(x.t * k) })) },
    ]),
  ),
});

const byFid = (root, fid) => {
  let o = null;
  root.traverse((x) => {
    if (!o && x.userData?.fid === fid) o = x;
  });
  return o;
};
/** Keyed clip `data` baked as `name`: a track for each bone and part it
    keys, sampled at FPS (position where it moves). */
export function bake(root, name, data) {
  const sk = skeletonOf(root);
  const at = times(data.length);
  const tracks = [];
  for (const tr of Object.values(data.tracks)) {
    if (tr.kind !== 'bone' && tr.kind !== 'part') continue;
    const node =
      tr.kind === 'bone' ? sk.byName.get(tr.target) : byFid(root, tr.target);
    if (!node) continue;
    const ref = tr.kind === 'bone' ? node.name : node.uuid;
    const vals = at.map((t) => valueAt(tr, t));
    const pick = (from, n) => vals.flatMap((v) => v.slice(from, from + n));
    const varies = (from, n) =>
      vals.some((v) =>
        v
          .slice(from, from + n)
          .some((x, j) => Math.abs(x - vals[0][from + j]) > 1e-5),
      );
    if (tr.kind === 'bone') {
      tracks.push(
        new QuaternionKeyframeTrack(`${ref}.quaternion`, at, pick(0, 4)),
      );
      if (varies(4, 3))
        tracks.push(new VectorKeyframeTrack(`${ref}.position`, at, pick(4, 3)));
    } else {
      tracks.push(
        new VectorKeyframeTrack(`${ref}.position`, at, pick(0, 3)),
        new QuaternionKeyframeTrack(`${ref}.quaternion`, at, pick(3, 4)),
        new VectorKeyframeTrack(`${ref}.scale`, at, pick(7, 3)),
      );
    }
  }
  return new AnimationClip(name, Math.max(data.length, 1 / FPS), tracks);
}

/** What a key on `kind` `target` holds now: a bone's or part's own
    place, a light's from the look (`look`); the camera's is given. */
export function valueNow(root, kind, target, look) {
  if (kind === 'bone') {
    const b = skeletonOf(root).byName.get(target);
    if (!b) throw new Error(`There's no bone ${target}.`);
    return [...b.quaternion.toArray(), ...b.position.toArray()];
  }
  if (kind === 'part') {
    const o = byFid(root, target);
    if (!o) throw new Error(`There's no part ${target}.`);
    return [
      ...o.position.toArray(),
      ...o.quaternion.toArray(),
      ...o.scale.toArray(),
    ];
  }
  if (kind === 'light') {
    const l = look?.lights.find((x) => x.id === target);
    if (!l) throw new Error(`There's no light ${target}.`);
    const c = new Color(l.color);
    return [l.strength, l.around, l.height, c.r, c.g, c.b];
  }
  throw new Error('The camera’s key needs where it is.');
}

/** The keyed clip's lights at time `t`: { id: { strength, around, height,
    color } }; and its camera: { position, target } or null. */
export function lightsAt(data, t) {
  const out = {};
  for (const tr of Object.values(data?.tracks || {}))
    if (tr.kind === 'light') {
      const v = valueAt(tr, t);
      out[tr.target] = {
        strength: v[0],
        around: v[1],
        height: v[2],
        color: '#' + new Color(v[3], v[4], v[5]).getHexString(),
      };
    }
  return out;
}
export function cameraAt(data, t) {
  const tr = data?.tracks?.[trackId('camera', 'view')];
  if (!tr) return null;
  const v = valueAt(tr, t);
  return { position: v.slice(0, 3), target: v.slice(3, 6) };
}

/* Clip tools. */
const parse = (track) => PropertyBinding.parseTrackName(track.name);
/** A mixer on `root` playing `clip` once and holding its end (a looping
    one wraps to its start at its very end). */
const once = (root, clip) => {
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  return mixer;
};
const sampler = (track) => {
  const it = track.createInterpolant();
  return (t) =>
    Array.from(
      it.evaluate(
        Math.min(
          Math.max(t, track.times[0]),
          track.times[track.times.length - 1],
        ),
      ),
    );
};
const trackLike = (track, at, values) =>
  track instanceof QuaternionKeyframeTrack
    ? new QuaternionKeyframeTrack(track.name, at, values)
    : new VectorKeyframeTrack(track.name, at, values);

/** `clip` played `speed` times as fast, as a clip named `name`. */
export function speedClip(clip, speed, name = clip.name) {
  const k = 1 / Math.min(8, Math.max(0.125, speed));
  return new AnimationClip(
    name,
    clip.duration * k,
    clip.tracks.map((t) => t.clone().scale(k)),
  );
}

const smooth = (x) => x * x * (3 - 2 * x);
/** `clip` ending where it starts, so it loops without a jump: its last
    `blend` seconds eased into its first frame (a place's height only, so
    a walk still travels). */
export function loopClip(clip, blend = 0.3, name = clip.name) {
  const L = clip.duration;
  const b = Math.min(Math.max(blend, 1 / FPS), L / 2);
  const at = times(L);
  return new AnimationClip(
    name,
    L,
    clip.tracks.map((track) => {
      const f = sampler(track);
      const start = f(0);
      const quat = track instanceof QuaternionKeyframeTrack;
      const pos = parse(track).propertyName === 'position';
      const values = at.flatMap((t) => {
        const v = f(t);
        const w = t > L - b ? smooth((t - (L - b)) / b) : 0;
        if (!w) return v;
        if (quat)
          return new Quaternion()
            .fromArray(v)
            .slerp(new Quaternion().fromArray(start), w)
            .toArray();
        return v.map((x, j) => (pos && j !== 1 ? x : x + (start[j] - x) * w));
      });
      return trackLike(track, at, values);
    }),
  );
}

/** `clip` in place: the hips' travel over the ground (the straight line
    from where they start to where they end) taken out, their sway and
    bounce kept. { clip, travel } (metres it travelled). */
export function inPlaceClip(root, clip, name = clip.name) {
  const hips = skeletonOf(root).roles.hips;
  const track =
    hips &&
    clip.tracks.find(
      (t) =>
        parse(t).nodeName === hips.name && parse(t).propertyName === 'position',
    );
  if (!track)
    throw new Error(
      'This motion doesn’t move its hips, so it’s already in place.',
    );
  const f = sampler(track);
  const L = clip.duration;
  const a = f(0);
  const z = f(L);
  const travel = Math.hypot(z[0] - a[0], z[2] - a[2]);
  const out = track.clone();
  const v = out.values;
  for (let i = 0; i < out.times.length; i++) {
    const k = out.times[i] / L;
    v[i * 3] -= (z[0] - a[0]) * k;
    v[i * 3 + 2] -= (z[2] - a[2]) * k;
  }
  return {
    clip: new AnimationClip(
      name,
      L,
      clip.tracks.map((t) => (t === track ? out : t.clone())),
    ),
    travel,
  };
}

/** The bones of mask `mask` (MASKS) by name. */
export function maskBones(root, mask) {
  const sk = skeletonOf(root);
  const r = sk.roles;
  const under = (b) => {
    const out = [];
    b?.traverse((x) => x.isBone && out.push(x.name));
    return out;
  };
  if (mask === 'all') return new Set(sk.list.map((b) => b.name));
  if (mask === 'upper')
    return new Set(
      r.spine
        ? under(r.spine)
        : sk.list.filter((b) => b !== r.hips).map((b) => b.name),
    );
  if (mask === 'lower')
    return new Set(
      [r.hips?.name, ...under(r.leftThigh), ...under(r.rightThigh)].filter(
        Boolean,
      ),
    );
  if (mask === 'head') return new Set(under(r.neck || r.head));
  const arm = (side) => under(r[side + 'Shoulder'] || r[side + 'UpperArm']);
  if (mask === 'left_arm') return new Set(arm('left'));
  if (mask === 'right_arm') return new Set(arm('right'));
  return new Set([...arm('left'), ...arm('right')]);
}

/** Clip `over` laid on clip `base` for the bones in `mask` (a walk with a
    wave on the arms), as a new clip `name` as long as `base` (`over`
    loops): 'override' takes over's turn for those bones, 'additive' adds
    over's turn from its rest to base's; `weight` how much (0 to 1). */
export function layerClips(
  root,
  base,
  over,
  {
    mask = 'upper',
    mode = 'override',
    weight = 1,
    name = `${base.name} + ${over.name}`,
  } = {},
) {
  const bones = maskBones(root, mask);
  const rest = poseOf(root);
  const L = base.duration;
  const at = times(L);
  const overBy = new Map(over.tracks.map((t) => [t.name, t]));
  const used = new Set();
  const tracks = base.tracks.map((track) => {
    const { nodeName, propertyName } = parse(track);
    const o = overBy.get(track.name);
    if (!bones.has(nodeName) || !o) return track.clone();
    used.add(track.name);
    const fb = sampler(track);
    const fo = sampler(o);
    const quat = propertyName === 'quaternion';
    const values = at.flatMap((t) => {
      const vb = fb(t);
      const vo = fo(over.duration ? t % over.duration : 0);
      // A place: the layer's over the base's (adding places means nothing).
      if (!quat)
        return mode === 'additive'
          ? vb
          : vb.map((x, j) => x + (vo[j] - x) * weight);
      const qb = new Quaternion().fromArray(vb);
      let q = new Quaternion().fromArray(vo);
      if (mode === 'additive')
        q = qb.clone().multiply(
          new Quaternion()
            .fromArray(rest[nodeName] || [0, 0, 0, 1])
            .invert()
            .multiply(q),
        );
      return qb.slerp(q, weight).toArray();
    });
    return trackLike(track, at, values);
  });
  // Bones only the layer moves.
  for (const o of over.tracks) {
    const { nodeName } = parse(o);
    if (
      used.has(o.name) ||
      !bones.has(nodeName) ||
      base.tracks.some((t) => t.name === o.name)
    )
      continue;
    const fo = sampler(o);
    tracks.push(
      trackLike(
        o,
        at,
        at.flatMap((t) => fo(over.duration ? t % over.duration : 0)),
      ),
    );
  }
  return new AnimationClip(name, L, tracks);
}

/* Retargeting: a clip from another rig played on this one, bone by role. */
const TORSO = ['hips', 'spine', 'chest', 'neck', 'head'];
const LIMBS_IN = [
  'leftShoulder',
  'rightShoulder',
  'leftUpperArm',
  'leftForearm',
  'leftHand',
  'rightUpperArm',
  'rightForearm',
  'rightHand',
  'leftThigh',
  'leftShin',
  'leftFoot',
  'rightThigh',
  'rightShin',
  'rightFoot',
];
const AIMED = /UpperArm|Forearm|Thigh|Shin/;
const NEXT = {
  UpperArm: 'Forearm',
  Forearm: 'Hand',
  Thigh: 'Shin',
  Shin: 'Foot',
};
const wq = (o) => o.getWorldQuaternion(new Quaternion());
const wp = (o) => o.getWorldPosition(new Vector3());
function setWorld(b, q) {
  const parent = b.parent ? wq(b.parent) : new Quaternion();
  b.quaternion.copy(parent.invert().multiply(q));
  b.updateMatrixWorld(true);
}
/** Clip `clip` of rig `src` as a clip for rig `tgt` named `name`: each
    arm and leg bone pointed the way the source's points (whatever their
    rest poses: A or T), the hips, spine, head, hands and feet turned as
    the source's turn from rest, and the hips moving as far, by the legs'
    length. Both as they stand now are their rests. */
export function retargetClip(src, clip, tgt, name = clip.name) {
  if (!(clip.duration > 0) || !clip.tracks.length)
    throw new Error(`${clip.name} has no frames to bring over.`);
  const S = skeletonOf(src);
  const T = skeletonOf(tgt);
  const roles = [...TORSO, ...LIMBS_IN].filter((r) => S.roles[r] && T.roles[r]);
  if (!roles.includes('hips') || roles.length < 8)
    throw new Error(
      'These two skeletons don’t share enough bones (hips, spine, arms, legs) to move one like the other.',
    );
  src.updateMatrixWorld(true);
  tgt.updateMatrixWorld(true);
  const tRest = poseOf(tgt);
  const sRest = poseOf(src);
  const s0 = new Map(roles.map((r) => [r, wq(S.roles[r])]));
  const t0 = new Map(roles.map((r) => [r, wq(T.roles[r])]));
  const legOf = (sk) =>
    wp(sk.roles.hips).y -
    Math.min(
      ...['leftFoot', 'rightFoot']
        .filter((r) => sk.roles[r])
        .map((r) => wp(sk.roles[r]).y),
    );
  const scale = legOf(T) / Math.max(1e-6, legOf(S));
  const sHips0 = wp(S.roles.hips);
  const tHips0 = wp(T.roles.hips);
  const tHipsAt = T.roles.hips.position.clone();
  const mixer = once(src, clip);
  const at = times(clip.duration);
  const rec = new Map(roles.map((r) => [r, []]));
  const hipsPos = [];
  try {
    for (const t of at) {
      mixer.setTime(t);
      src.updateMatrixWorld(true);
      setPose(tgt, tRest);
      T.roles.hips.position.copy(tHipsAt);
      tgt.updateMatrixWorld(true);
      for (const r of roles) {
        const b = T.roles[r];
        const kind = r.replace(/^(left|right)/, '');
        const next = NEXT[kind] && r.replace(kind, NEXT[kind]);
        if (AIMED.test(r) && S.roles[next] && T.roles[next]) {
          const dir = wp(S.roles[next]).sub(wp(S.roles[r]));
          aimBone(tgt, r, dir.toArray());
        } else {
          const delta = wq(S.roles[r]).multiply(s0.get(r).clone().invert());
          setWorld(b, delta.multiply(t0.get(r).clone()));
        }
        if (r === 'hips') {
          const moved = wp(S.roles.hips)
            .sub(sHips0)
            .multiplyScalar(scale)
            .add(tHips0);
          const local = b.parent ? b.parent.worldToLocal(moved) : moved;
          b.position.copy(local);
          b.updateMatrixWorld(true);
        }
      }
      for (const r of roles)
        rec.get(r).push(...T.roles[r].quaternion.toArray());
      hipsPos.push(...T.roles.hips.position.toArray());
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(src);
    setPose(src, sRest);
    T.roles.hips.position.copy(tHipsAt);
    setPose(tgt, tRest);
  }
  const tracks = roles.map(
    (r) =>
      new QuaternionKeyframeTrack(
        `${T.roles[r].name}.quaternion`,
        at,
        rec.get(r),
      ),
  );
  tracks.push(
    new VectorKeyframeTrack(`${T.roles.hips.name}.position`, at, hipsPos),
  );
  return new AnimationClip(name, clip.duration, tracks);
}

/** `clip` as keys to edit: a key every `every` seconds (and at its end) on
    each bone and part it moves, linear between. */
export function keysFromClip(root, clip, every = 0.1) {
  const L = clip.duration;
  const at = [];
  for (let t = 0; t < L - 1e-6; t += every) at.push(r5(t));
  at.push(r5(L));
  const sk = skeletonOf(root);
  const byNode = new Map();
  for (const track of clip.tracks) {
    const { nodeName, propertyName } = parse(track);
    if (!byNode.has(nodeName)) byNode.set(nodeName, {});
    byNode.get(nodeName)[propertyName] = sampler(track);
  }
  const tracks = {};
  for (const [node, f] of byNode) {
    const bone = sk.byName.get(node);
    let part = null;
    if (!bone)
      root.traverse(
        (x) =>
          !part &&
          (x.uuid === node || x.name === node) &&
          x.userData?.fid &&
          (part = x),
      );
    const o = bone || part;
    if (!o) continue;
    const kind = bone ? 'bone' : 'part';
    const target = bone ? bone.name : part.userData.fid;
    const keys = at.map((t) => {
      const q = f.quaternion ? f.quaternion(t) : o.quaternion.toArray();
      const p = f.position ? f.position(t) : o.position.toArray();
      const s = f.scale ? f.scale(t) : o.scale.toArray();
      return {
        t,
        v: (kind === 'bone' ? [...q, ...p] : [...p, ...q, ...s]).map(r5),
        e: 'linear',
      };
    });
    tracks[trackId(kind, target)] = { kind, target, keys };
  }
  return { length: r5(L), tracks };
}

/** Bones posed as `clip` has them at time `t`, `fn` run on that pose, and
    the bones put back: what `fn` returns. */
export function atClipTime(root, clip, t, fn) {
  const rest = poseOf(root);
  const mixer = clip ? once(root, clip) : new AnimationMixer(root);
  if (clip) mixer.setTime(Math.min(t, clip.duration));
  root.updateMatrixWorld(true);
  try {
    return fn();
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    setPose(root, rest);
  }
}
