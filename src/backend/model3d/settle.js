import {
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  NumberKeyframeTrack,
  Quaternion,
  Vector3,
} from 'three';
import { bodyOf } from './overlaps.js';
import { skeletonOf } from './pose.js';

/* Cloth that hangs right when a character sits.

   Tripo's rig binds a tabard's, a robe's or a skirt's back to the legs, so
   when the hips bend far (a sit) the cloth is dragged forward under the
   thighs and pulled into strands where it's joined to the shins. At a few
   moments of such a clip the cloth hanging behind the legs is put with the
   hips (as far as the hips bend), then it and a band round it are let go to
   their edges' rest lengths (and two rings out, so a hem keeps its shape),
   fall a little, stay out of the other leg and above the floor. What moved
   is kept as blend shapes keyed into that clip, eased from one moment to
   the next. The rig's own weights don't change, so every other clip (a
   walk, a run) plays as Tripo made it. */

export const SETTLE_PREFIX = 'fil:settle ';
// Blend shapes this adds, by name (left out of the blend shapes people set).
export const settleShape = (name) => name.startsWith(SETTLE_PREFIX);

/** `fn` run with the cloth's shapes off (a clip turns them on as it plays):
    a save or a picture at rest shows the cloth as it hangs at rest, and the
    file's own weights stay 0. Put back after. */
export async function withoutSettle(root, fn) {
  const was = [];
  root?.traverse((o) => {
    if (!o.morphTargetDictionary || !o.morphTargetInfluences) return;
    for (const [name, i] of Object.entries(o.morphTargetDictionary))
      if (settleShape(name) && o.morphTargetInfluences[i]) {
        was.push([o, i, o.morphTargetInfluences[i]]);
        o.morphTargetInfluences[i] = 0;
      }
  });
  try {
    return await fn();
  } finally {
    for (const [o, i, x] of was) o.morphTargetInfluences[i] = x;
  }
}

const ease = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const closestT = (p, a, b) => {
  const ab = b.clone().sub(a);
  const l = ab.lengthSq();
  return l > 1e-12 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / l)) : 0;
};
// Bent this far at the hip (degrees, the thigh against the spine) the cloth
// starts going with the hips, and all of it by FLEX[1].
const FLEX = [35, 70];

/** What the settle works on, measured at rest, or null (no legs, or the
    mesh has blend shapes of its own): the welded mesh (points on top of
    each other as one), its edges, the cloth and its weights with the hips. */
export function settleRig(root, o = {}) {
  const K = {
    cell: 0.006,
    skin: 0.012,
    core: 1.2,
    piece: 150,
    smooth: 4,
    ...o,
  };
  const body = bodyOf(root);
  if (!body) return null;
  let mesh = null;
  root.traverseVisible((m) => {
    if (
      mesh ||
      !m.isSkinnedMesh ||
      !m.geometry.attributes.skinIndex ||
      m.userData?.gear ||
      m.userData?.bends
    )
      return;
    mesh = m;
  });
  if (!mesh || !mesh.geometry.index) return null;
  const g = mesh.geometry;
  if (
    (g.morphAttributes.position || []).some(
      (_, i) => !settleShape(nameOf(mesh, i)),
    )
  )
    return null;
  const sk = skeletonOf(root);
  const R = sk.roles;
  const H = body.H;
  const J = (r) => R[r]?.getWorldPosition(new Vector3());
  if (!R.hips || !J('leftThigh') || !J('rightThigh')) return null;
  const N = g.attributes.position.count;
  const v = new Vector3();
  root.updateMatrixWorld(true);
  // At rest, with no blend shape on.
  const was = mesh.morphTargetInfluences?.slice();
  if (was) mesh.morphTargetInfluences.fill(0);
  const rest = new Float32Array(N * 3);
  for (let i = 0; i < N; i++)
    rest.set(
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(),
      i * 3,
    );
  if (was) mesh.morphTargetInfluences.splice(0, was.length, ...was);
  const q = 1e-5 * H;
  const key = new Map();
  const wid = new Int32Array(N);
  let W = 0;
  for (let i = 0; i < N; i++) {
    const k = `${Math.round(rest[i * 3] / q)},${Math.round(rest[i * 3 + 1] / q)},${Math.round(rest[i * 3 + 2] / q)}`;
    let id = key.get(k);
    if (id == null) key.set(k, (id = W++));
    wid[i] = id;
  }
  const first = new Int32Array(W).fill(-1);
  for (let i = 0; i < N; i++) if (first[wid[i]] < 0) first[wid[i]] = i;
  const RW = new Float32Array(W * 3);
  for (let i = 0; i < W; i++)
    RW.set(rest.subarray(first[i] * 3, first[i] * 3 + 3), i * 3);
  const idx = g.index.array;
  const sets = Array.from({ length: W }, () => new Set());
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = wid[idx[t + k]],
        b = wid[idx[t + ((k + 1) % 3)]];
      if (a !== b) (sets[a].add(b), sets[b].add(a));
    }
  const start = new Int32Array(W + 1);
  for (let i = 0; i < W; i++) start[i + 1] = start[i] + sets[i].size;
  const nb = new Int32Array(start[W]);
  for (let i = 0; i < W; i++) nb.set([...sets[i]], start[i]);

  // Each bone's role (a twist bone is its limb's), and each point's share
  // of a leg and of a foot.
  const byBone = new Map(Object.entries(R).map(([r, b]) => [b, r]));
  const roleOfBone = (b) => {
    for (let x = b; x?.isBone; x = x.parent)
      if (byBone.has(x)) return byBone.get(x);
    return null;
  };
  const role = mesh.skeleton.bones.map(roleOfBone);
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const legOf = new Float32Array(W);
  const footOf = new Float32Array(W);
  const ownLeg = new Uint8Array(W);
  for (let i = 0; i < W; i++)
    for (let k = 0; k < 4; k++) {
      const r = role[si.getComponent(first[i], k)] || '';
      const w = sw.getComponent(first[i], k);
      if (/Thigh$|Shin$/.test(r)) legOf[i] += w;
      if (/Foot$/.test(r)) footOf[i] += w;
      if (w > 0.15 && /^left(Thigh|Shin|Foot)$/.test(r)) ownLeg[i] |= 1;
      if (w > 0.15 && /^right(Thigh|Shin|Foot)$/.test(r)) ownLeg[i] |= 2;
    }
  const left =
    J('leftUpperArm') && J('rightUpperArm')
      ? J('leftUpperArm').sub(J('rightUpperArm'))
      : J('leftThigh').sub(J('rightThigh'));
  left.y = 0;
  const fwd = left
    .normalize()
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const legs = [];
  for (const s of ['left', 'right']) {
    const [a, k, f] = [J(`${s}Thigh`), J(`${s}Shin`), J(`${s}Foot`)];
    if (a && k && f)
      legs.push({
        side: s === 'left' ? 1 : 2,
        a,
        k,
        f,
        rt: body.radius[`${s}Thigh`] || 0.05 * H,
        rs: body.radius[`${s}Shin`] || 0.034 * H,
      });
  }

  // Cloth hangs behind something: looking forward from it, the first
  // surface past its own thickness is the outside of another (a calf, a
  // front flap), or nothing at all from behind the hips (a panel between the
  // legs). From a greave, a culet or the seat it's the inside of the same
  // solid. Only points outside the legs' slim cores (a tight boot behind a
  // robe is the leg), and only whole pieces (a spike on a boot looks out at
  // the boot too). Every look is the same way, so the triangles go in a
  // flat grid.
  const right = fwd
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const U = (i) =>
    RW[i * 3] * right.x + RW[i * 3 + 1] * right.y + RW[i * 3 + 2] * right.z;
  const D = (i) =>
    RW[i * 3] * fwd.x + RW[i * 3 + 1] * fwd.y + RW[i * 3 + 2] * fwd.z;
  const Y = (i) => RW[i * 3 + 1];
  const cell = K.cell * H;
  const grid = new Map();
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = wid[idx[t]],
      b = wid[idx[t + 1]],
      c = wid[idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    const e1 = [
      RW[b * 3] - RW[a * 3],
      RW[b * 3 + 1] - RW[a * 3 + 1],
      RW[b * 3 + 2] - RW[a * 3 + 2],
    ];
    const e2 = [
      RW[c * 3] - RW[a * 3],
      RW[c * 3 + 1] - RW[a * 3 + 1],
      RW[c * 3 + 2] - RW[a * 3 + 2],
    ];
    const facing =
      (e1[1] * e2[2] - e1[2] * e2[1]) * fwd.x +
      (e1[2] * e2[0] - e1[0] * e2[2]) * fwd.y +
      (e1[0] * e2[1] - e1[1] * e2[0]) * fwd.z;
    const tri = [U(a), Y(a), D(a), U(b), Y(b), D(b), U(c), Y(c), D(c), facing];
    const n = tris.push(tri) - 1;
    for (
      let gx = Math.floor(Math.min(tri[0], tri[3], tri[6]) / cell);
      gx <= Math.floor(Math.max(tri[0], tri[3], tri[6]) / cell);
      gx++
    )
      for (
        let gy = Math.floor(Math.min(tri[1], tri[4], tri[7]) / cell);
        gy <= Math.floor(Math.max(tri[1], tri[4], tri[7]) / cell);
        gy++
      ) {
        const k2 = gx * 100003 + gy;
        if (!grid.has(k2)) grid.set(k2, []);
        grid.get(k2).push(n);
      }
  }
  const hipY = J('hips').y;
  const hipD = J('hips').dot(fwd);
  const behind = new Uint8Array(W);
  const p = new Vector3();
  for (let i = 0; i < W; i++) {
    if (legOf[i] < 0.05 || footOf[i] > 0.2 || Y(i) > hipY) continue;
    p.fromArray(RW, i * 3);
    if (
      legs.some(
        (L) =>
          p.distanceTo(L.a.clone().lerp(L.k, closestT(p, L.a, L.k))) <
            L.rt * K.core ||
          p.distanceTo(L.k.clone().lerp(L.f, closestT(p, L.k, L.f))) <
            L.rs * K.core,
      )
    )
      continue;
    const u = U(i),
      y = Y(i),
      d0 = D(i);
    let best = Infinity,
      face = 0;
    for (const n of grid.get(
      Math.floor(u / cell) * 100003 + Math.floor(y / cell),
    ) || []) {
      const [ua, ya, da, ub, yb, db, uc, yc, dc, facing] = tris[n];
      const det = (yb - yc) * (ua - uc) + (uc - ub) * (ya - yc);
      if (Math.abs(det) < 1e-14) continue;
      const l1 = ((yb - yc) * (u - uc) + (uc - ub) * (y - yc)) / det;
      const l2 = ((yc - ya) * (u - uc) + (ua - uc) * (y - yc)) / det;
      if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
      const d = l1 * da + l2 * db + (1 - l1 - l2) * dc;
      if (d > d0 + K.skin * H && d < best) ((best = d), (face = facing));
    }
    if (
      (best < Infinity && face < 0) ||
      (best === Infinity && d0 < hipD - 0.02 * H)
    )
      behind[i] = 1;
  }
  const seen = new Int32Array(W).fill(-1);
  const sizes = [];
  for (let i = 0; i < W; i++) {
    if (!behind[i] || seen[i] >= 0) continue;
    const id = sizes.length;
    const stack = [i];
    seen[i] = id;
    let n = 0;
    while (stack.length) {
      const x = stack.pop();
      n++;
      for (let e = start[x]; e < start[x + 1]; e++)
        if (behind[nb[e]] && seen[nb[e]] < 0)
          ((seen[nb[e]] = id), stack.push(nb[e]));
    }
    sizes.push(n);
  }
  const total = sizes.reduce((a, b) => a + b, 0);
  let cloth = Float32Array.from(behind, (x, i) =>
    x && sizes[seen[i]] >= Math.max(K.piece, total * 0.02) ? 1 : 0,
  );
  // Eased over the mesh a little, so a ragged edge goes with its cloth.
  for (let it = 0; it < K.smooth; it++) {
    const b = new Float32Array(W);
    for (let i = 0; i < W; i++) {
      let s = cloth[i];
      for (let e = start[i]; e < start[i + 1]; e++) s += cloth[nb[e]];
      b[i] = s / (1 + start[i + 1] - start[i]);
    }
    cloth = b;
  }
  for (let i = 0; i < W; i++) if (footOf[i] > 0.2) cloth[i] = 0;
  if (!cloth.some((x) => x > 0.5)) return null;
  // The cloth's other weights: its legs' share put on the hips (written
  // through attributes: glTF may store weights as normalized integers).
  const hips = mesh.skeleton.bones.indexOf(R.hips);
  const alt = {
    index: new BufferAttribute(new Uint16Array(N * 4), 4),
    weight: new BufferAttribute(new Float32Array(N * 4), 4),
  };
  for (let i = 0; i < N; i++) {
    const w = new Map();
    for (let k = 0; k < 4; k++)
      if (sw.getComponent(i, k) > 0)
        w.set(
          si.getComponent(i, k),
          (w.get(si.getComponent(i, k)) || 0) + sw.getComponent(i, k),
        );
    const share = cloth[wid[i]];
    if (share > 1e-3 && hips >= 0) {
      let moved = 0;
      for (const [b, x] of w)
        if (/Thigh$|Shin$/.test(role[b] || '')) {
          w.set(b, x * (1 - share));
          moved += x * share;
        }
      if (moved > 0) w.set(hips, (w.get(hips) || 0) + moved);
    }
    const top = [...w]
      .filter(([, x]) => x > 1e-4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = top.reduce((s, [, x]) => s + x, 0) || 1;
    for (let k = 0; k < 4; k++) {
      alt.index.setComponent(i, k, top[k]?.[0] ?? 0);
      alt.weight.setComponent(i, k, top[k] ? top[k][1] / sum : 0);
    }
  }
  return {
    root,
    mesh,
    sk,
    H,
    N,
    W,
    wid,
    first,
    start,
    nb,
    RW,
    cloth,
    alt,
    legs,
    ownLeg,
    fwd,
    hipsRest: R.hips.getWorldQuaternion(new Quaternion()),
  };
}

const nameOf = (mesh, i) =>
  Object.entries(mesh.morphTargetDictionary || {}).find(
    ([, k]) => k === i,
  )?.[0] || '';

// How far the hips bend now: the less bent thigh against the spine (0
// standing, about 90 sitting; a stride bends one at a time).
function flexOf(S) {
  const R = S.sk.roles;
  const J = (r) => R[r]?.getWorldPosition(new Vector3());
  const up =
    J('chest') && J('hips')
      ? J('chest').sub(J('hips')).normalize()
      : new Vector3(0, 1, 0);
  // (Signed: a thigh swung back, behind the hips, is bent less than none.)
  const facing = S.fwd
    .clone()
    .applyQuaternion(
      R.hips
        .getWorldQuaternion(new Quaternion())
        .multiply(S.hipsRest.clone().invert()),
    )
    .setY(0)
    .normalize();
  let least = Infinity;
  for (const s of ['left', 'right']) {
    const a = J(`${s}Thigh`),
      k = J(`${s}Shin`);
    if (!a || !k) continue;
    const d = k.sub(a).normalize();
    least = Math.min(
      least,
      (Math.sign(d.dot(facing)) || 1) * (180 - (d.angleTo(up) * 180) / Math.PI),
    );
  }
  return least === Infinity ? 0 : least;
}

/** The settled positions at the pose the character holds now: { P (world,
    a welded point each), own (the rig's, a vertex each), free (what moved) }. */
export function settleNow(S, o = {}) {
  const K = {
    bad: 0.3,
    rings: 4,
    band: 6,
    iters: 300,
    fall: 0.0006,
    bend: 0.5,
    core: 0.9,
    ...o,
  };
  const { mesh, N, W, wid, first, start, nb, RW, H } = S;
  const g = mesh.geometry;
  const v = new Vector3();
  S.root.updateMatrixWorld(true);
  const own = new Float32Array(N * 3);
  for (let i = 0; i < N; i++)
    own.set(
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(),
      i * 3,
    );
  // The floor the character stands on at rest (a little above it, so the
  // cloth stays out of it between the moments the shapes are keyed at).
  let floor = Infinity;
  for (let i = 0; i < W; i++) floor = Math.min(floor, RW[i * 3 + 1]);
  floor += 0.02 * H;
  const lift = ease(flexOf(S), FLEX[0], FLEX[1]);
  const P = new Float32Array(W * 3);
  for (let i = 0; i < W; i++)
    P.set(own.subarray(first[i] * 3, first[i] * 3 + 3), i * 3);
  const free = new Uint8Array(W);
  if (lift <= 0) return { P, own, free };
  // The cloth with the hips, as far as they bend.
  const keep = [g.attributes.skinIndex, g.attributes.skinWeight];
  g.attributes.skinIndex = S.alt.index;
  g.attributes.skinWeight = S.alt.weight;
  try {
    for (let i = 0; i < W; i++) {
      if (S.cloth[i] < 1e-3) continue;
      mesh.getVertexPosition(first[i], v).applyMatrix4(mesh.matrixWorld);
      for (let k = 0; k < 3; k++)
        P[i * 3 + k] += (v.getComponent(k) - P[i * 3 + k]) * lift;
    }
  } finally {
    g.attributes.skinIndex = keep[0];
    g.attributes.skinWeight = keep[1];
  }
  const d3 = (A, a, B, b) =>
    Math.hypot(
      A[a * 3] - B[b * 3],
      A[a * 3 + 1] - B[b * 3 + 1],
      A[a * 3 + 2] - B[b * 3 + 2],
    );
  // Let go: the cloth that moved and, in a band round it, what stretches
  // where it's joined to what didn't. Elsewhere the rig's shape stays (a
  // robe lying on the lap is left on it).
  const moved = (i) => S.cloth[i] * lift > 0.02;
  let near = Uint8Array.from({ length: W }, (_, i) => (moved(i) ? 1 : 0));
  for (let r = 0; r < K.band; r++) {
    const nx = near.slice();
    for (let i = 0; i < W; i++)
      if (near[i]) for (let e = start[i]; e < start[i + 1]; e++) nx[nb[e]] = 1;
    near = nx;
  }
  for (let i = 0; i < W; i++) {
    if (!near[i]) continue;
    if (moved(i)) {
      free[i] = 1;
      continue;
    }
    for (let e = start[i]; e < start[i + 1]; e++) {
      const r = d3(RW, i, RW, nb[e]);
      if (r > 1e-7 && Math.abs(d3(P, i, P, nb[e]) / r - 1) > K.bad) {
        free[i] = 1;
        break;
      }
    }
  }
  for (let r = 0; r < K.rings; r++) {
    const nx = free.slice();
    for (let i = 0; i < W; i++)
      if (free[i])
        for (let e = start[i]; e < start[i + 1]; e++)
          if (near[nb[e]]) nx[nb[e]] = 1;
    free.set(nx);
  }
  // Each freed point keeps its edges' rest lengths, and (more loosely) those
  // two rings out.
  const E = [];
  for (let i = 0; i < W; i++) {
    if (!free[i]) continue;
    for (let e = start[i]; e < start[i + 1]; e++) {
      const j = nb[e];
      if (j > i || !free[j]) E.push(i, j, d3(RW, i, RW, j), 1);
    }
    if (K.bend > 0) {
      const two = new Set();
      for (let e = start[i]; e < start[i + 1]; e++)
        for (let e2 = start[nb[e]]; e2 < start[nb[e] + 1]; e2++)
          two.add(nb[e2]);
      two.delete(i);
      for (let e = start[i]; e < start[i + 1]; e++) two.delete(nb[e]);
      for (const k of two)
        if (k > i || !free[k]) E.push(i, k, d3(RW, i, RW, k), K.bend);
    }
  }
  const Ef = Float32Array.from(E);
  const R = S.sk.roles;
  const J = (r) => R[r]?.getWorldPosition(new Vector3());
  const caps = S.legs.flatMap((l) => {
    const s = l.side === 1 ? 'left' : 'right';
    return [
      { side: l.side, a: J(`${s}Thigh`), b: J(`${s}Shin`), r: l.rt * K.core },
      { side: l.side, a: J(`${s}Shin`), b: J(`${s}Foot`), r: l.rs * K.core },
    ];
  });
  const list = [];
  for (let i = 0; i < W; i++) if (free[i]) list.push(i);
  const dx = new Float32Array(W * 3);
  const cnt = new Float32Array(W);
  const a3 = new Vector3();
  const c3 = new Vector3();
  for (let it = 0; it < K.iters; it++) {
    dx.fill(0);
    cnt.fill(0);
    for (let e = 0; e < Ef.length; e += 4) {
      const i = Ef[e],
        j = Ef[e + 1],
        r = Ef[e + 2],
        s = Ef[e + 3];
      const x = P[j * 3] - P[i * 3],
        y = P[j * 3 + 1] - P[i * 3 + 1],
        z = P[j * 3 + 2] - P[i * 3 + 2];
      const L = Math.hypot(x, y, z) || 1e-9;
      const k = ((L - r) / L) * 0.5 * s;
      if (free[i]) {
        const w = free[j] ? 1 : 2;
        dx[i * 3] += x * k * w;
        dx[i * 3 + 1] += y * k * w;
        dx[i * 3 + 2] += z * k * w;
        cnt[i] += s;
      }
      if (free[j]) {
        const w = free[i] ? 1 : 2;
        dx[j * 3] -= x * k * w;
        dx[j * 3 + 1] -= y * k * w;
        dx[j * 3 + 2] -= z * k * w;
        cnt[j] += s;
      }
    }
    for (const i of list) {
      if (cnt[i])
        for (let k = 0; k < 3; k++)
          P[i * 3 + k] += (dx[i * 3 + k] / cnt[i]) * 1.6;
      if (S.cloth[i] > 0.5) P[i * 3 + 1] -= K.fall * H * lift;
      a3.fromArray(P, i * 3);
      for (const cp of caps) {
        if (S.ownLeg[i] & cp.side) continue;
        c3.copy(cp.a).lerp(cp.b, closestT(a3, cp.a, cp.b));
        const d = a3.distanceTo(c3);
        if (d < cp.r && d > 1e-9)
          a3.sub(c3)
            .multiplyScalar(cp.r / d)
            .add(c3);
      }
      P[i * 3] = a3.x;
      P[i * 3 + 1] = Math.max(a3.y, floor);
      P[i * 3 + 2] = a3.z;
    }
  }
  return { P, own, free };
}

// A vertex's skin matrix now (world), as the shader blends it.
function skinMatrix(mesh, i, out, tmp) {
  const { skinIndex: si, skinWeight: sw } = mesh.geometry.attributes;
  out.elements.fill(0);
  const { bones, boneInverses } = mesh.skeleton;
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(i, k);
    if (!w) continue;
    const b = si.getComponent(i, k);
    tmp.multiplyMatrices(bones[b].matrixWorld, boneInverses[b]);
    for (let e = 0; e < 16; e++) out.elements[e] += tmp.elements[e] * w;
  }
  return out
    .premultiply(mesh.bindMatrixInverse)
    .multiply(mesh.bindMatrix)
    .premultiply(mesh.matrixWorld);
}

/** Does clip `clip` hold the hips bent far (a sit, a crouch, a kneel) for
    most of its length? A run bends them only at each stride, and its cloth
    is left as Tripo made it: shapes eased across a stride would blend
    unlike poses. */
export function bendsFar(S, clip, mixer, most = 0.5) {
  const act = mixer.clipAction(clip);
  act.reset().play();
  const n = 24;
  let bent = 0;
  for (let k = 0; k < n; k++) {
    mixer.setTime((clip.duration * (k + 0.5)) / n);
    S.root.updateMatrixWorld(true);
    if (flexOf(S) >= FLEX[0]) bent++;
  }
  act.stop();
  return bent / n >= most;
}

/** Clip `clip` with its cloth settled at `keys` moments (shares of its
    length) as blend shapes keyed into a new copy of it: { clip, shapes }
    (`shapes`: how many it holds; 0, and the clip as it was, when nothing
    needed moving). A clip settled before has its shapes replaced. */
export function settleClip(
  S,
  clip,
  { keys = [0.15, 0.5, 0.85], mixer = new AnimationMixer(S.root), ...o } = {},
) {
  const { mesh, N, W, wid } = S;
  const g = mesh.geometry;
  const mine = `${SETTLE_PREFIX}${clip.name} `;
  // Played without its old shapes, all of them off.
  const bare = clip.clone();
  bare.tracks = clip.tracks.filter(
    (t) => !t.name.includes('morphTargetInfluences'),
  );
  const was = mesh.morphTargetInfluences?.slice();
  if (was) mesh.morphTargetInfluences.fill(0);
  const m4 = new Matrix4(),
    t4 = new Matrix4(),
    m3 = new Matrix3(),
    v = new Vector3(),
    n = new Vector3();
  const act = mixer.clipAction(bare);
  act.reset().play();
  // The shape at one moment: the settled positions taken back through the
  // skin (blend shapes act before it), with their normals.
  const shapeAt = (share) => {
    mixer.setTime(clip.duration * share);
    S.root.updateMatrixWorld(true);
    const { P, own, free } = settleNow(S, o);
    if (!free.some(Boolean)) return null;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++)
      pos.set(P.subarray(wid[i] * 3, wid[i] * 3 + 3), i * 3);
    const tmp = new BufferGeometry();
    tmp.setAttribute('position', new BufferAttribute(pos, 3));
    tmp.setIndex(g.index);
    tmp.computeVertexNormals();
    const dp = new Float32Array(N * 3);
    const dn = new Float32Array(N * 3);
    const nB = g.attributes.normal;
    let moved = 0;
    for (let i = 0; i < N; i++) {
      if (!free[wid[i]]) continue;
      const dx = pos[i * 3] - own[i * 3],
        dy = pos[i * 3 + 1] - own[i * 3 + 1],
        dz = pos[i * 3 + 2] - own[i * 3 + 2];
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-5 * S.H) continue;
      moved++;
      m3.setFromMatrix4(skinMatrix(mesh, i, m4, t4)).invert();
      dp.set(v.set(dx, dy, dz).applyMatrix3(m3).toArray(), i * 3);
      if (nB) {
        n.fromBufferAttribute(tmp.attributes.normal, i)
          .applyMatrix3(m3)
          .normalize();
        dn.set([n.x - nB.getX(i), n.y - nB.getY(i), n.z - nB.getZ(i)], i * 3);
      }
    }
    tmp.dispose();
    return moved ? { share, dp, dn, pos, own } : null;
  };
  // How far, halfway between two shapes, their blend is from the cloth
  // settled there (a share of the height).
  const offBetween = (a, b, at) => {
    let most = 0;
    for (let i = 0; i < N; i++) {
      const x = (a.dp[i * 3] + b.dp[i * 3]) / 2,
        y = (a.dp[i * 3 + 1] + b.dp[i * 3 + 1]) / 2,
        z = (a.dp[i * 3 + 2] + b.dp[i * 3 + 2]) / 2;
      if (!x && !y && !z) continue;
      m3.setFromMatrix4(skinMatrix(mesh, i, m4, t4));
      v.set(x, y, z).applyMatrix3(m3);
      const ex = at.own[i * 3] + v.x - at.pos[i * 3],
        ey = at.own[i * 3 + 1] + v.y - at.pos[i * 3 + 1],
        ez = at.own[i * 3 + 2] + v.z - at.pos[i * 3 + 2];
      most = Math.max(most, Math.hypot(ex, ey, ez));
    }
    return most / S.H;
  };
  let shapes = [];
  try {
    shapes = keys.map(shapeAt).filter(Boolean);
    // Where the pose changes a lot between two moments (a lean), a blend of
    // their shapes drifts (into the floor, say): a moment added between
    // them, where it does.
    const more = [];
    for (let k = 1; k < shapes.length; k++) {
      const mid = shapeAt((shapes[k - 1].share + shapes[k].share) / 2);
      if (mid && offBetween(shapes[k - 1], shapes[k], mid) > 0.015)
        more.push(mid);
    }
    shapes = [...shapes, ...more].sort((x, y) => x.share - y.share);
  } finally {
    act.stop();
    mixer.uncacheAction(bare);
    if (was) mesh.morphTargetInfluences.splice(0, was.length, ...was);
    S.root.updateMatrixWorld(true);
  }
  const out = clip.clone();
  out.tracks = clip.tracks.filter(
    (t) => !t.name.includes(`morphTargetInfluences[${mine}`),
  );
  if (!shapes.length) return { clip: out, shapes: 0 };
  // The shapes on the mesh: the clip's own replaced, or added after the rest.
  g.morphAttributes.position ??= [];
  if (g.attributes.normal) g.morphAttributes.normal ??= [];
  g.morphTargetsRelative = true;
  mesh.morphTargetDictionary ??= {};
  mesh.morphTargetInfluences ??= [];
  const names = shapes.map((s) => `${mine}${Math.round(s.share * 100)}`);
  shapes.forEach((s, k) => {
    let at = mesh.morphTargetDictionary[names[k]];
    if (at == null) {
      at = g.morphAttributes.position.length;
      mesh.morphTargetDictionary[names[k]] = at;
      mesh.morphTargetInfluences[at] = 0;
    }
    g.morphAttributes.position[at] = new BufferAttribute(s.dp, 3);
    if (g.attributes.normal)
      g.morphAttributes.normal[at] = new BufferAttribute(s.dn, 3);
  });
  for (const m of [mesh.material].flat()) if (m) m.needsUpdate = true;
  // Keyed: each shape whole at its moment, eased into the next.
  mesh.name ||= 'Body';
  const times = [
    0,
    ...shapes.map((s) => s.share * clip.duration),
    clip.duration,
  ];
  const last = shapes.length - 1;
  for (let k = 0; k <= last; k++) {
    const at = times.map((_, j) =>
      j === 0
        ? +(k === 0)
        : j === times.length - 1
          ? +(k === last)
          : +(j - 1 === k),
    );
    out.tracks.push(
      new NumberKeyframeTrack(
        `${mesh.name}.morphTargetInfluences[${names[k]}]`,
        times,
        at,
      ),
    );
  }
  return { clip: out, shapes: shapes.length };
}

/** Every clip in `clips` that bends the hips far, settled (settleClip):
    { clips, shapes } (`shapes`: how many it added), the clips as they were
    when the character has no cloth to settle. */
export function settleClips(root, clips) {
  const S = settleRig(root);
  if (!S) return { clips, shapes: 0 };
  const mixer = new AnimationMixer(root);
  let shapes = 0;
  const out = clips.map((c) => {
    if (!bendsFar(S, c, mixer)) return c;
    const r = settleClip(S, c, { mixer });
    shapes += r.shapes;
    return r.clip;
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  root.updateMatrixWorld(true);
  return { clips: out, shapes };
}

/** settleClips as one step to undo (the shapes it adds or replaces, and
    the clips it keys): { clips, shapes, undo, redo }. */
export function settleStep(root, clips) {
  const meshes = [];
  root.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  const snap = () =>
    meshes.map((m) => ({
      position: m.geometry.morphAttributes.position?.slice(),
      normal: m.geometry.morphAttributes.normal?.slice(),
      relative: m.geometry.morphTargetsRelative,
      dict: m.morphTargetDictionary && { ...m.morphTargetDictionary },
      infl: m.morphTargetInfluences?.slice(),
    }));
  const put = (s) =>
    meshes.forEach((m, k) => {
      const x = s[k];
      for (const key of ['position', 'normal']) {
        if (x[key]) m.geometry.morphAttributes[key] = x[key].slice();
        else delete m.geometry.morphAttributes[key];
      }
      m.geometry.morphTargetsRelative = x.relative;
      m.morphTargetDictionary = x.dict && { ...x.dict };
      m.morphTargetInfluences = x.infl?.slice();
      for (const mat of [m.material].flat()) if (mat) mat.needsUpdate = true;
    });
  const before = snap();
  const r = settleClips(root, clips);
  const after = snap();
  return { ...r, undo: () => put(before), redo: () => put(after) };
}
