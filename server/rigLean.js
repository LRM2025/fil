import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, prune } from '@gltf-transform/functions';
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from 'meshoptimizer';
import { Matrix3, Matrix4, Vector3 } from 'three';
import sharp from 'sharp';
import { boneRoles } from '../src/backend/model3d/bones.js';

/* Tripo rigs the lighter copy Fil gives it (optimize.js leanModel: 150k
   triangles, 2K maps, slimmed evenly), so a rigged character's face drops
   from 118k triangles to 12k (faceted cheeks), its sabatons to 1,500 each,
   and every map to a quarter of its texels. Once it's rigged, Fil rebuilds
   it from the original it was made from: the same number of triangles,
   with a bigger share for the face, hands and feet, each region slimmed on
   its own with its border locked so they still meet; the rig's skin moved
   over from its four nearest points (its skeleton and motions as they
   were); and the original's 4K maps (faces and
   feet keep their detail, and the rig step leaves no pinholes). */

// Each region's share of the triangles, against its share of the original.
const WEIGHT = { body: 1, face: 2.5, head: 1.2, hand: 2, foot: 2.5 };
const NAMES = ['body', 'face', 'head', 'hand', 'foot'];
// Only an original with this many times the rigged model's triangles has
// detail to give back.
const GAIN = 1.5;
// The two shapes must line up this well, as a share of the height (the
// mean distance from the original to the rigged model, once both stand at
// the same size and the same way); a different model or pose doesn't.
const FIT = 0.006;
// The largest map side kept from the original.
const MAP = 4096;

let io;
async function ready() {
  await Promise.all([
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
    MeshoptSimplifier.ready,
  ]);
  io ||= new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
}
const read = async (body) => {
  const doc = await io.readBinary(new Uint8Array(body));
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  await doc.transform(dequantize());
  return doc;
};
const prims = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives());
const trianglesOf = (p) =>
  (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
const mat = (a) => new Matrix4().fromArray(Array.from(a));

// Points in the world, through matrix m.
function world(prim, m) {
  const p = prim.getAttribute('POSITION').getArray();
  const out = new Float32Array(p.length);
  const v = new Vector3();
  for (let i = 0; i < p.length; i += 3) {
    v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m);
    out[i] = v.x;
    out[i + 1] = v.y;
    out[i + 2] = v.z;
  }
  return out;
}
function frame(P) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let c = 0; c < 3; c++)
      ((lo[c] = Math.min(lo[c], P[i + c])),
        (hi[c] = Math.max(hi[c], P[i + c])));
  return {
    H: hi[1] - lo[1],
    cx: (lo[0] + hi[0]) / 2,
    cz: (lo[2] + hi[2]) / 2,
    floor: lo[1],
  };
}
// Nearest points on a grid of cells `cell` wide.
function grid(P, cell) {
  const map = new Map();
  const key = (x, y, z) =>
    (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096);
  for (let i = 0; i < P.length / 3; i++) {
    const k = key(
      Math.floor(P[i * 3] / cell),
      Math.floor(P[i * 3 + 1] / cell),
      Math.floor(P[i * 3 + 2] / cell),
    );
    let l = map.get(k);
    if (!l) map.set(k, (l = []));
    l.push(i);
  }
  return (x, y, z, k = 1, reach = 3) => {
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    for (let r = 0; r <= reach; r++) {
      const best = [];
      for (let a = cx - r; a <= cx + r; a++)
        for (let b = cy - r; b <= cy + r; b++)
          for (let c = cz - r; c <= cz + r; c++)
            for (const i of map.get(key(a, b, c)) || [])
              best.push([
                (P[i * 3] - x) ** 2 +
                  (P[i * 3 + 1] - y) ** 2 +
                  (P[i * 3 + 2] - z) ** 2,
                i,
              ]);
      if (best.length >= k || r === reach)
        return best.sort((p, q) => p[0] - q[0]).slice(0, k);
    }
    return [];
  };
}
// (x, z) turned a quarter `k` times about up.
const turned = (x, z, k) =>
  k === 0 ? [x, z] : k === 1 ? [-z, x] : k === 2 ? [-x, -z] : [z, -x];

/** Rigged model `rigged` (GLB bytes, one skinned mesh) rebuilt from
    `original` (the unrigged GLB it was made from): { body, kept } (`kept`:
    each region's triangles, the original's and now), or null when there's
    nothing to gain or it can't be done (a model of several parts, an
    original no more detailed than the rig, a rig not bound as it stands,
    shapes that don't line up). Nothing else in the rigged file changes. */
export async function rigLean(rigged, original) {
  await ready();
  const anim = await read(rigged);
  const ultra = await read(original);
  const skins = anim.getRoot().listSkins();
  const [A] = prims(anim);
  const [U] = prims(ultra);
  if (
    skins.length !== 1 ||
    prims(anim).length !== 1 ||
    prims(ultra).length !== 1 ||
    !A.getAttribute('JOINTS_0') ||
    U.getAttribute('JOINTS_0')
  )
    return null;
  if (U.getMode() !== 4 || !U.getIndices() || !U.getAttribute('TEXCOORD_0'))
    return null;
  const total = trianglesOf(A);
  if (trianglesOf(U) < total * GAIN) return null;

  // The rigged points at rest: every joint's world × inverse bind is one
  // matrix when the rig stands as it was bound.
  const skin = skins[0];
  const joints = skin.listJoints();
  const ibm = skin.getInverseBindMatrices()?.getArray();
  if (!ibm) return null;
  const restOf = (k) =>
    mat(joints[k].getWorldMatrix()).multiply(
      mat(ibm.subarray(k * 16, k * 16 + 16)),
    );
  const M0 = restOf(0);
  for (let k = 1; k < joints.length; k++) {
    const e = restOf(k).elements;
    if (
      e.some(
        (x, i) =>
          Math.abs(x - M0.elements[i]) >
          1e-3 * Math.max(1, Math.abs(M0.elements[i])),
      )
    )
      return null;
  }
  const PA = world(A, M0);
  const node = ultra
    .getRoot()
    .listNodes()
    .find((n) => n.getMesh());
  const PU = world(U, mat(node.getWorldMatrix()));
  const NA = PA.length / 3,
    NU = PU.length / 3;
  const FA = frame(PA),
    FU = frame(PU);
  const near = grid(PA, FA.H * 0.01);

  // The original standing as the rigged model does: the same height, feet
  // on the same floor, turned the way that fits best.
  const toAnim = (i, k) => {
    const [tx, tz] = turned(
      (PU[i * 3] - FU.cx) / FU.H,
      (PU[i * 3 + 2] - FU.cz) / FU.H,
      k,
    );
    return [
      tx * FA.H + FA.cx,
      ((PU[i * 3 + 1] - FU.floor) / FU.H) * FA.H + FA.floor,
      tz * FA.H + FA.cz,
    ];
  };
  let turn = 0,
    fit = Infinity;
  const step = Math.max(1, Math.floor(NU / 1500));
  for (let k = 0; k < 4; k++) {
    let s = 0,
      n = 0;
    for (let i = 0; i < NU; i += step) {
      const hit = near(...toAnim(i, k), 1, 3)[0];
      s += Math.min(hit ? Math.sqrt(hit[0]) : FA.H * 0.05, FA.H * 0.05);
      n++;
    }
    if (s / n < fit) ((fit = s / n), (turn = k));
  }
  if (fit / FA.H > FIT) return null;
  const PM = new Float32Array(NU * 3);
  for (let i = 0; i < NU; i++) PM.set(toAnim(i, turn), i * 3);

  // Regions on the rigged model, by each point's strongest joint's role
  // (bones.js, any rig's names): the head's front half is the face.
  const parentOf = new Map();
  for (const n of anim.getRoot().listNodes())
    for (const c of n.listChildren()) parentOf.set(c, n);
  const bones = new Map();
  const boneOf = (n) => {
    if (!bones.has(n)) {
      const p = parentOf.get(n);
      bones.set(n, {
        name: n.getName(),
        isBone: joints.includes(n),
        parent: p && joints.includes(p) ? boneOf(p) : null,
      });
    }
    return bones.get(n);
  };
  const roles = boneRoles(
    joints.map((j) => j.getName()),
    joints.map(boneOf),
  );
  const at = (r) =>
    roles[r] &&
    joints.find((j) => j.getName() === roles[r])?.getWorldTranslation();
  if (!at('head') || !at('leftUpperArm') || !at('rightUpperArm')) return null;
  const roleOfJoint = joints.map((j) => {
    for (let n = j; n && joints.includes(n); n = parentOf.get(n)) {
      const r = Object.keys(roles).find((k) => roles[k] === n.getName());
      if (r) return r;
    }
    return null;
  });
  const head = at('head');
  const left = new Vector3(...at('leftUpperArm'))
    .sub(new Vector3(...at('rightUpperArm')))
    .setY(0)
    .normalize();
  const fwd = left
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const JA = A.getAttribute('JOINTS_0').getArray(),
    WA = A.getAttribute('WEIGHTS_0').getArray();
  const LA = new Uint8Array(NA);
  for (let i = 0; i < NA; i++) {
    let best = 0,
      w = -1;
    for (let k = 0; k < 4; k++)
      if (WA[i * 4 + k] > w) ((w = WA[i * 4 + k]), (best = JA[i * 4 + k]));
    const r = roleOfJoint[best];
    LA[i] =
      r === 'head'
        ? (PA[i * 3] - head[0]) * fwd.x + (PA[i * 3 + 2] - head[2]) * fwd.z > 0
          ? 1
          : 2
        : r === 'leftHand' || r === 'rightHand'
          ? 3
          : r === 'leftFoot' || r === 'rightFoot'
            ? 4
            : 0;
  }
  const LU = new Uint8Array(NU);
  for (let i = 0; i < NU; i++) {
    const hit = near(PM[i * 3], PM[i * 3 + 1], PM[i * 3 + 2], 1, 3)[0];
    LU[i] = hit ? LA[hit[1]] : 0;
  }

  // Each region's triangles and budget: its share, weighted, never more
  // than it has; each slimmed on its own, its border locked.
  const IU = U.getIndices().getArray();
  const byRegion = NAMES.map(() => []);
  for (let t = 0; t < IU.length; t += 3) {
    const a = LU[IU[t]],
      b = LU[IU[t + 1]],
      c = LU[IU[t + 2]];
    byRegion[a === b || a === c ? a : b === c ? b : a].push(
      IU[t],
      IU[t + 1],
      IU[t + 2],
    );
  }
  const have = byRegion.map((l) => l.length / 3);
  const budget = NAMES.map(() => 0);
  let left_ = total;
  let open = NAMES.map((_, k) => k).filter((k) => have[k] > 0);
  while (open.length) {
    const weight = open.reduce((s, k) => s + have[k] * WEIGHT[NAMES[k]], 0);
    const capped = open.filter(
      (k) => (left_ * have[k] * WEIGHT[NAMES[k]]) / weight >= have[k],
    );
    if (!capped.length) {
      for (const k of open)
        budget[k] = Math.floor((left_ * have[k] * WEIGHT[NAMES[k]]) / weight);
      break;
    }
    for (const k of capped) ((budget[k] = have[k]), (left_ -= have[k]));
    open = open.filter((k) => !capped.includes(k));
  }
  const parts = byRegion.map((l, k) => {
    if (!l.length) return new Uint32Array(0);
    const idx = Uint32Array.from(l);
    return budget[k] >= have[k]
      ? idx
      : MeshoptSimplifier.simplify(idx, PM, 3, budget[k] * 3, 0.02, [
          'LockBorder',
        ])[0];
  });
  const all = new Uint32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) (all.set(p, o), (o += p.length));
  const remap = new Int32Array(NU).fill(-1);
  let n = 0;
  for (const i of all) if (remap[i] < 0) remap[i] = n++;
  const index = Uint32Array.from(all, (i) => remap[i]);
  const keep = new Uint32Array(n);
  for (let i = 0; i < NU; i++) if (remap[i] >= 0) keep[remap[i]] = i;

  // Its points in the rigged mesh's own space, normals turned the same
  // way, the original's UVs, and the rig's skin from the four nearest.
  const inv = M0.clone().invert();
  const turnN = new Matrix3().getNormalMatrix(inv);
  const UN = U.getAttribute('NORMAL')?.getArray();
  const UV = U.getAttribute('TEXCOORD_0').getArray();
  const pos = new Float32Array(n * 3),
    nor = UN ? new Float32Array(n * 3) : null,
    uv = new Float32Array(n * 2),
    jo = new Uint16Array(n * 4),
    we = new Float32Array(n * 4);
  const v = new Vector3();
  for (let j = 0; j < n; j++) {
    const i = keep[j];
    v.set(PM[i * 3], PM[i * 3 + 1], PM[i * 3 + 2]).applyMatrix4(inv);
    pos.set([v.x, v.y, v.z], j * 3);
    if (nor) {
      const [tx, tz] = turned(UN[i * 3], UN[i * 3 + 2], turn);
      v.set(tx, UN[i * 3 + 1], tz)
        .applyMatrix3(turnN)
        .normalize();
      nor.set([v.x, v.y, v.z], j * 3);
    }
    uv[j * 2] = UV[i * 2];
    uv[j * 2 + 1] = UV[i * 2 + 1];
    const acc = new Map();
    for (const [d, a] of near(PM[i * 3], PM[i * 3 + 1], PM[i * 3 + 2], 4, 4)) {
      const f = 1 / (Math.sqrt(d) + FA.H * 1e-4);
      for (let k = 0; k < 4; k++)
        if (WA[a * 4 + k] > 0)
          acc.set(
            JA[a * 4 + k],
            (acc.get(JA[a * 4 + k]) || 0) + WA[a * 4 + k] * f,
          );
    }
    const top = [...acc].sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = top.reduce((s, [, x]) => s + x, 0) || 1;
    top.forEach(
      ([jj, x], k) => ((jo[j * 4 + k] = jj), (we[j * 4 + k] = x / sum)),
    );
  }

  const buffer = anim.getRoot().listBuffers()[0];
  const acc = (type, array) =>
    anim.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  A.setIndices(acc('SCALAR', index));
  A.setAttribute('POSITION', acc('VEC3', pos));
  if (nor) A.setAttribute('NORMAL', acc('VEC3', nor));
  A.setAttribute('TEXCOORD_0', acc('VEC2', uv));
  A.setAttribute('JOINTS_0', acc('VEC4', jo));
  A.setAttribute('WEIGHTS_0', acc('VEC4', we));
  for (const sem of A.listSemantics())
    if (
      !['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].includes(
        sem,
      )
    )
      A.setAttribute(sem, null);
  for (const t of A.listTargets()) A.removeTarget(t);
  // The original's maps, up to 4K, on the rigged model's material.
  const ma = A.getMaterial(),
    mo = U.getMaterial();
  if (ma && mo)
    for (const get of [
      'getBaseColorTexture',
      'getNormalTexture',
      'getMetallicRoughnessTexture',
      'getOcclusionTexture',
      'getEmissiveTexture',
    ]) {
      const from = mo[get]();
      if (!from?.getImage()) continue;
      const img = await sharp(Buffer.from(from.getImage()), {
        limitInputPixels: false,
      })
        .resize(MAP, MAP, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: get === 'getNormalTexture' ? 95 : 92, effort: 4 })
        .toBuffer();
      const to = ma[get]() || anim.createTexture();
      to.setImage(new Uint8Array(img)).setMimeType('image/webp');
      const set = get.replace('get', 'set');
      if (!ma[get]()) ma[set](to);
    }
  if (ma && mo)
    ma.setMetallicFactor(mo.getMetallicFactor())
      .setRoughnessFactor(mo.getRoughnessFactor())
      .setBaseColorFactor(mo.getBaseColorFactor());
  // (Only what's unused: a full prune decodes every map to look for solid
  // colours, 1.5 GB for three 4K maps.)
  await anim.transform(
    prune({
      propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE],
      keepSolidTextures: true,
    }),
  );
  const kept = Object.fromEntries(
    NAMES.map((name, k) => [name, [have[k], parts[k].length / 3]]),
  );
  return { body: Buffer.from(await io.writeBinary(anim)), kept };
}
