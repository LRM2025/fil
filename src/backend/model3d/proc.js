import {
  AnimationClip,
  Box3,
  CanvasTexture,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  ObjectLoader,
  QuaternionKeyframeTrack,
  Quaternion,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bodyPartsOf, byId, ensureIds, worldBox } from './scene.js';
import { boneRoles, jointsOf, ROLES } from './bones.js';
import { baseOf, markGrown } from './regrow.js';
import {
  changedWords,
  isSeed,
  randomSeed,
  valuesOf,
} from './sourceSettings.js';

/* The 3D agent's code, made into changes (ModelEditor.jsx): each code
   command (server/model3dChat.js) runs in procWorker.js on what it needs of
   the scene, and what it sends back becomes the scene's own undoable ops
   (scene.js: model, geo, tex, split, clips), applied with the rest of the
   reply as one step. Nothing here runs the code itself. */

// Longest a command's code may run, in ms.
const LIMIT = 8000;
let worker = null;
let seq = 0;
const waiting = new Map();
function start() {
  worker = new Worker(new URL('./procWorker.js', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    waiting.delete(data.id);
    clearTimeout(w.timer);
    data.ok ? w.done(data.out) : w.fail(new Error(data.error));
  };
  worker.onerror = (e) => {
    for (const w of waiting.values())
      w.fail(new Error(e.message || 'The code couldn’t run.'));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
}
/** Runs `task` in the worker on `input` (its typed arrays handed over). */
function inWorker(task, input) {
  if (!worker) start();
  const id = ++seq;
  const moved = [];
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (ArrayBuffer.isView(v)) moved.push(v.buffer);
    else if (!Array.isArray(v) || v.some((x) => x && typeof x === 'object'))
      for (const x of Object.values(v)) walk(x);
  };
  walk(input);
  return new Promise((done, fail) => {
    const timer = setTimeout(() => {
      // Stuck (a loop that never ends): the worker goes, the next starts anew.
      waiting.delete(id);
      worker?.terminate();
      worker = null;
      for (const w of waiting.values())
        w.fail(new Error('Stopped with the code that took too long.'));
      waiting.clear();
      fail(
        new Error(
          `The code took longer than ${LIMIT / 1000} s and was stopped.`,
        ),
      );
    }, LIMIT);
    waiting.set(id, { done, fail, timer });
    worker.postMessage({ id, task, input }, [...new Set(moved)]);
  });
}

const boxArr = (b) => ({ min: b.min.toArray(), max: b.max.toArray() });
/** Where paint landed by side of the part's middle, when it's lopsided
    (eyes, boots and gloves come in pairs): ", 290 on its left (+x), 13 on
    its right (−x)". */
const pixels = (n) => `${n.toLocaleString('en')} pixel${n === 1 ? '' : 's'}`;
const sidesText = (sides) => {
  const [l, r] = sides || [0, 0];
  if (!l && !r) return '';
  return Math.min(l, r) < Math.max(l, r) * 0.6
    ? `, ${l.toLocaleString('en')} of them on its left (+x) and ${r.toLocaleString('en')} on its right (−x)`
    : '';
};
const meshesOf = (o) => {
  const out = [];
  o.traverse((x) => x.isMesh && x.visible !== false && out.push(x));
  return out;
};
/** Each point's own transform as drawn: for a skinned mesh, its bones'
    blend (as SkinnedMesh.applyBoneTransform makes it) then the mesh's;
    else the mesh's alone. `root` is brought up to date first. */
function pointMatrices(mesh) {
  const g = mesh.geometry;
  const count = g.attributes.position.count;
  if (!mesh.isSkinnedMesh || !mesh.skeleton || !g.attributes.skinIndex)
    return { count, at: () => mesh.matrixWorld };
  const sk = mesh.skeleton;
  const bones = sk.bones.map((b, i) =>
    new Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]),
  );
  const si = g.attributes.skinIndex,
    sw = g.attributes.skinWeight;
  const blend = new Matrix4();
  const out = new Matrix4();
  const e = blend.elements;
  return {
    count,
    at(i) {
      e.fill(0);
      for (let j = 0; j < 4; j++) {
        const w = sw.getComponent(i, j);
        if (!w) continue;
        const b = bones[si.getComponent(i, j)].elements;
        for (let k = 0; k < 16; k++) e[k] += w * b[k];
      }
      // bindMatrixInverse · Σ w B · bindMatrix, seen in the world.
      return out
        .copy(mesh.matrixWorld)
        .multiply(mesh.bindMatrixInverse)
        .multiply(blend)
        .multiply(mesh.bindMatrix);
    },
  };
}
/** A mesh's points and normals in the world, as drawn at rest, and the
    way back from the world to its own points (`back(i, v)`). */
const r3 = (v) => Math.round(v * 1000) / 1000;
/** Each point's role, as faceRoles has each face's. */
export function pointRoles(mesh) {
  const g = mesh.geometry;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  if (!mesh.isSkinnedMesh || !mesh.skeleton || !si || !sw) return null;
  const bones = mesh.skeleton.bones;
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const byName = new Map(
    Object.entries(roles).map(([r, n]) => [n, ROLES.indexOf(r) + 1]),
  );
  const of = bones.map((b) => {
    for (let x = b; x; x = x.parent)
      if (byName.has(x.name)) return byName.get(x.name);
    return 0;
  });
  const out = new Uint8Array(si.count);
  for (let i = 0; i < si.count; i++) {
    let best = 0,
      w = -1;
    for (let j = 0; j < 4; j++)
      if (sw.getComponent(i, j) > w)
        ((w = sw.getComponent(i, j)), (best = si.getComponent(i, j)));
    out[i] = of[best] || 0;
  }
  return out;
}
/** What each hand of `mesh`'s skeleton holds: points, in the world, on what's
    worn on its bone near it (a sword's grip), for curl to close the fingers
    round it at its own thickness rather than through it. Along its edges as
    well as at its corners, since a cylinder's sides have points only at
    its ends. */
export function heldPoints(mesh) {
  if (!mesh.isSkinnedMesh || !mesh.skeleton) return null;
  const bones = mesh.skeleton.bones;
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  mesh.geometry.computeBoundingBox();
  const near =
    mesh.geometry.boundingBox.getSize(new Vector3()).length() *
    mesh.matrixWorld.getMaxScaleOnAxis() *
    0.1;
  const out = {};
  const [a, b, c, at, hand] = [
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
  ];
  for (const role of ['leftHand', 'rightHand']) {
    const bone = bones.find((x) => x.name === roles[role]);
    if (!bone) continue;
    bone.getWorldPosition(hand);
    const pts = [];
    bone.traverse((o) => {
      if (
        !o.isMesh ||
        o.isSkinnedMesh ||
        !o.visible ||
        !o.geometry?.attributes.position
      )
        return;
      o.updateWorldMatrix(true, false);
      const p = o.geometry.attributes.position;
      const ix = o.geometry.index;
      const n = (ix ? ix.count : p.count) / 3;
      const corner = (k, v) =>
        v
          .fromBufferAttribute(p, ix ? ix.getX(k) : k)
          .applyMatrix4(o.matrixWorld);
      for (let f = 0; f < n && pts.length < 300000; f++) {
        corner(f * 3, a);
        corner(f * 3 + 1, b);
        corner(f * 3 + 2, c);
        if (
          Math.min(a.distanceTo(hand), b.distanceTo(hand), c.distanceTo(hand)) >
            near &&
          at.copy(a).add(b).add(c).divideScalar(3).distanceTo(hand) > near
        )
          continue;
        for (const [x, y] of [
          [a, b],
          [b, c],
          [c, a],
        ])
          for (let s = 0; s < 8; s++) {
            at.lerpVectors(x, y, s / 8);
            pts.push(at.x, at.y, at.z);
          }
      }
    });
    if (pts.length) out[role] = new Float32Array(pts);
  }
  return Object.keys(out).length ? out : null;
}
/** Each face's part of the body, for code that picks by it (f.bone): the
    role (bones.js) of the bone its corners move with most, or of the
    nearest one above it with a role (a hair bone is the head's, a finger
    the hand's); 0 for none, else 1 + its index in ROLES. Null for a mesh
    without a skeleton. */
export function faceRoles(mesh) {
  const g = mesh.geometry;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  if (!mesh.isSkinnedMesh || !mesh.skeleton || !si || !sw) return null;
  const bones = mesh.skeleton.bones;
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const byName = new Map(
    Object.entries(roles).map(([r, n]) => [n, ROLES.indexOf(r) + 1]),
  );
  const of = bones.map((b) => {
    for (let x = b; x; x = x.parent)
      if (byName.has(x.name)) return byName.get(x.name);
    return 0;
  });
  const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
  const out = new Uint8Array(n);
  const w = new Float32Array(bones.length);
  const touched = [];
  for (let f = 0; f < n; f++) {
    for (let k = 0; k < 3; k++) {
      const i = g.index ? g.index.getX(f * 3 + k) : f * 3 + k;
      for (let j = 0; j < 4; j++) {
        const b = si.getComponent(i, j);
        if (!w[b]) touched.push(b);
        w[b] += sw.getComponent(i, j);
      }
    }
    let best = -1;
    for (const b of touched) if (best < 0 || w[b] > w[best]) best = b;
    out[f] = best >= 0 ? of[best] : 0;
    for (const b of touched) w[b] = 0;
    touched.length = 0;
  }
  return out;
}

export function worldGeometry(mesh, root) {
  (root || mesh).updateMatrixWorld(true);
  const g = mesh.geometry;
  const pos = new Float32Array(g.attributes.position.count * 3);
  const nor = new Float32Array(pos.length);
  const mats = pointMatrices(mesh);
  const nm = new Matrix3();
  const v = new Vector3();
  const a = g.attributes.position;
  const na = g.attributes.normal;
  for (let i = 0; i < a.count; i++) {
    const m = mats.at(i);
    v.fromBufferAttribute(a, i)
      .applyMatrix4(m)
      .toArray(pos, i * 3);
    if (na)
      v.fromBufferAttribute(na, i)
        .applyMatrix3(nm.getNormalMatrix(m))
        .normalize()
        .toArray(nor, i * 3);
  }
  // UVs as numbers, whatever they're stored as (a compressed model's are
  // normalized 16-bit integers, some interleaved).
  const ua = g.attributes.uv;
  let uv = null;
  if (ua) {
    uv = new Float32Array(ua.count * 2);
    for (let i = 0; i < ua.count; i++) {
      uv[i * 2] = ua.getX(i);
      uv[i * 2 + 1] = ua.getY(i);
    }
  }
  const inv = new Matrix4();
  return {
    pos,
    nor,
    index: g.index ? Uint32Array.from(g.index.array) : null,
    uv,
    back: (i, w) => w.applyMatrix4(inv.copy(mats.at(i)).invert()),
  };
}
/** The pixels of texture `t` (its picture drawn as it is), or null. */
export function pixelsOf(t) {
  const img = t?.image;
  if (!img || !(img.width > 0)) return null;
  const w = Math.min(4096, img.width),
    h = Math.min(4096, img.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  try {
    g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  } catch {
    return null;
  }
}
export const mapOf = (mesh) =>
  (Array.isArray(mesh.material)
    ? mesh.material.find((m) => m.map)?.map
    : mesh.material?.map) || null;

/** A character's main colours by part of its body, from its texture: for
    each role its faces move with (f.bone), up to four colours with the
    share of its surface each covers, largest first ({ head: [{ hex, share
    }], … }), so paint can name the colour it means (the hair's brown, not
    the skin's) rather than guess it from a picture. Texture pixels are read
    once each. */
const PIXELS = new WeakMap();
export function bodyColours(root) {
  const out = {};
  const sums = new Map();
  root.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const roles = faceRoles(mesh);
    const map = mapOf(mesh);
    const ua = mesh.geometry.attributes.uv;
    if (!roles || !map || !ua) return;
    const src = map.source || map;
    if (!PIXELS.has(src)) PIXELS.set(src, pixelsOf(map));
    const img = PIXELS.get(src);
    if (!img) return;
    const { pos, index } = worldGeometry(mesh, root);
    const at = (f, k) => (index ? index[f * 3 + k] : f * 3 + k);
    for (let f = 0; f < roles.length; f++) {
      if (!roles[f]) continue;
      const [a, b, c] = [at(f, 0), at(f, 1), at(f, 2)];
      // Its area, and its texture's colour at its middle.
      const ux = pos[b * 3] - pos[a * 3],
        uy = pos[b * 3 + 1] - pos[a * 3 + 1],
        uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const vx = pos[c * 3] - pos[a * 3],
        vy = pos[c * 3 + 1] - pos[a * 3 + 1],
        vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const area =
        Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      let u = (ua.getX(a) + ua.getX(b) + ua.getX(c)) / 3;
      let w = (ua.getY(a) + ua.getY(b) + ua.getY(c)) / 3;
      u -= Math.floor(u);
      w -= Math.floor(w);
      const x = Math.min(img.width - 1, Math.floor(u * img.width));
      const y = Math.min(
        img.height - 1,
        Math.floor((map.flipY ? 1 - w : w) * img.height),
      );
      const i = (y * img.width + x) * 4;
      const role = ROLES[roles[f] - 1];
      if (!sums.has(role)) sums.set(role, { total: 0, bins: new Map() });
      const r = sums.get(role);
      // Colours to 5 bits a channel, weighed by area.
      const bin =
        ((img.data[i] >> 3) << 10) |
        ((img.data[i + 1] >> 3) << 5) |
        (img.data[i + 2] >> 3);
      const k = r.bins.get(bin) || [0, 0, 0, 0];
      k[0] += area;
      k[1] += img.data[i] * area;
      k[2] += img.data[i + 1] * area;
      k[3] += img.data[i + 2] * area;
      r.bins.set(bin, k);
      r.total += area;
    }
  });
  for (const [role, { total, bins }] of sums) {
    if (!total) continue;
    // Bins gathered into colours: the biggest first takes those near it.
    const list = [...bins.values()].sort((p, q) => q[0] - p[0]);
    const groups = [];
    for (const [a, r, g, b] of list) {
      const c = [r / a, g / a, b / a];
      const near = groups.find(
        (x) =>
          Math.hypot(x.c[0] - c[0], x.c[1] - c[1], x.c[2] - c[2]) /
            (255 * Math.sqrt(3)) <
          0.1,
      );
      if (near) {
        near.c = near.c.map((v, j) => (v * near.a + c[j] * a) / (near.a + a));
        near.a += a;
      } else groups.push({ c, a });
    }
    out[role] = groups
      .sort((p, q) => q.a - p.a)
      .slice(0, 4)
      .filter((x) => x.a / total >= 0.04)
      .map((x) => ({
        hex:
          '#' +
          x.c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
        share: Math.round((100 * x.a) / total) / 100,
      }));
  }
  return out;
}

/** The middle of each eye on a character's face, from its texture: [[x, y,
    z] its left, [x, y, z] its right], or null. Where the face (`head`,
    bodyPartsOf's, with its eyes, chin, nose and faceWide) is painted much
    darker than its skin or in another hue (the pupil, the iris, the lashes)
    about the eyes' height on each side of the nose: glasses set from the
    face's width and the measured height can sit half a centimetre low. Sampled
    across each face, as an eye is a few texture pixels on a game character. */
export function eyesOf(root, head) {
  if (!head || head.eyes === undefined || !head.faceWide || !head.nose)
    return null;
  const [fx, fz] =
    { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[head.faces] ||
    (Array.isArray(head.faces) ? head.faces : [0, 1]);
  const [lx, lz] = [fz, -fx];
  const fw = head.faceWide;
  const tall = Math.max(
    head.eyes - (head.chin ?? head.eyes - fw * 0.6),
    fw * 0.3,
  );
  // Across the face from its middle line (the nose tip's), and how far
  // behind the tip.
  const near = (p) => {
    const dx = p[0] - head.nose[0],
      dz = p[2] - head.nose[2];
    const side = dx * lx + dz * lz;
    return Math.abs(p[1] - head.eyes) < tall * 0.32 &&
      Math.abs(side) > fw * 0.06 &&
      Math.abs(side) < fw * 0.42 &&
      dx * fx + dz * fz > -fw * 0.4
      ? side
      : null;
  };
  const samples = [];
  root.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const roles = faceRoles(mesh);
    const map = mapOf(mesh);
    const ua = mesh.geometry.attributes.uv;
    if (!roles || !map || !ua) return;
    const src = map.source || map;
    if (!PIXELS.has(src)) PIXELS.set(src, pixelsOf(map));
    const img = PIXELS.get(src);
    if (!img) return;
    const { pos, index } = worldGeometry(mesh, root);
    const at = (f, k) => (index ? index[f * 3 + k] : f * 3 + k);
    const want = ROLES.indexOf('head') + 1;
    const N = 8;
    for (let f = 0; f < roles.length; f++) {
      if (roles[f] !== want) continue;
      const [a, b, c] = [at(f, 0), at(f, 1), at(f, 2)];
      const mid = [0, 1, 2].map(
        (k) => (pos[a * 3 + k] + pos[b * 3 + k] + pos[c * 3 + k]) / 3,
      );
      if (near(mid) === null) continue;
      for (let i = 0; i <= N; i++)
        for (let j = 0; i + j <= N; j++) {
          const [wa, wb, wc] = [i / N, j / N, (N - i - j) / N];
          const p = [0, 1, 2].map(
            (k) =>
              pos[a * 3 + k] * wa + pos[b * 3 + k] * wb + pos[c * 3 + k] * wc,
          );
          const side = near(p);
          if (side === null) continue;
          let u = ua.getX(a) * wa + ua.getX(b) * wb + ua.getX(c) * wc;
          let w = ua.getY(a) * wa + ua.getY(b) * wb + ua.getY(c) * wc;
          u -= Math.floor(u);
          w -= Math.floor(w);
          const x = Math.min(img.width - 1, Math.floor(u * img.width));
          const y = Math.min(
            img.height - 1,
            Math.floor((map.flipY ? 1 - w : w) * img.height),
          );
          const q = (y * img.width + x) * 4;
          samples.push({
            p,
            side,
            c: [img.data[q], img.data[q + 1], img.data[q + 2]],
          });
        }
    }
  });
  if (samples.length < 40) return null;
  // On a grid across the face (2.5 mm cells for a face 12 cm wide), each
  // cell's colour. The skin is what's beside the nose below the eyes; an eye
  // is where it's darkest beside it (the pupil, the iris, the lashes), a
  // little either side of the nose and about its measured height: the
  // window stops short of the face's sides, where hair falls.
  const cell = fw * 0.02;
  const cells = new Map();
  for (const s of samples) {
    const k = `${Math.round(s.side / cell)},${Math.round((s.p[1] - head.eyes) / cell)}`;
    const c = cells.get(k) || {
      n: 0,
      c: [0, 0, 0],
      p: [0, 0, 0],
      side: Math.round(s.side / cell) * cell,
      up: Math.round((s.p[1] - head.eyes) / cell) * cell,
    };
    c.n++;
    for (let j = 0; j < 3; j++) ((c.c[j] += s.c[j]), (c.p[j] += s.p[j]));
    cells.set(k, c);
  }
  // Lightness, saturation and hue (degrees) of a colour.
  const hsl = ([r, g, b]) => {
    const [R, G, B] = [r / 255, g / 255, b / 255];
    const mx = Math.max(R, G, B),
      mn = Math.min(R, G, B),
      l = (mx + mn) / 2,
      d = mx - mn;
    const h = !d
      ? 0
      : mx === R
        ? ((G - B) / d + 6) % 6
        : mx === G
          ? (B - R) / d + 2
          : (R - G) / d + 4;
    return [l, d / Math.max(1e-6, 1 - Math.abs(2 * l - 1)), h * 60];
  };
  for (const c of cells.values()) {
    c.c = c.c.map((v) => v / c.n);
    c.p = c.p.map((v) => v / c.n);
    [c.l, c.s, c.h] = hsl(c.c);
  }
  const ref = [...cells.values()].filter(
    (c) =>
      Math.abs(c.side) >= fw * 0.06 &&
      Math.abs(c.side) <= fw * 0.16 &&
      c.up >= -fw * 0.22 &&
      c.up <= -fw * 0.05,
  );
  if (ref.length < 4) return null;
  const mid = (k) =>
    ref.map((c) => c[k]).sort((p, q) => p - q)[ref.length >> 1];
  const [skin, skinHue] = [mid('l'), mid('h')];
  // How eye-like a cell is: much darker than the skin (a pupil, lashes), or
  // of another hue (an iris: green, blue, violet beside pink skin).
  const eyeLike = (c) => {
    const hue = Math.min(
      Math.abs(c.h - skinHue),
      360 - Math.abs(c.h - skinHue),
    );
    return (
      Math.max(0, skin - c.l - 0.22) ** 2 +
      (c.s > 0.12 ? Math.max(0, (hue - 45) / 90) ** 2 * 0.3 : 0)
    );
  };
  const eyes = [1, -1].map((sgn) => {
    let [wsum, x, y, z] = [0, 0, 0, 0];
    for (const c of cells.values()) {
      if (
        Math.sign(c.side) !== sgn ||
        Math.abs(c.side) < fw * 0.09 ||
        Math.abs(c.side) > fw * 0.3 ||
        c.up < -fw * 0.04 ||
        c.up > fw * 0.13
      )
        continue;
      const w = eyeLike(c) * c.n;
      wsum += w;
      x += c.p[0] * w;
      y += c.p[1] * w;
      z += c.p[2] * w;
    }
    return wsum > 0 ? [x / wsum, y / wsum, z / wsum].map(r3) : null;
  });
  if (!eyes[0] || !eyes[1]) return null;
  // Both at about one height, about as far either side of the middle line,
  // or it found something else (a scar, a mark). Hair by an eye only pulls
  // it outward, so the nearer of the two is the truer: both sit that far
  // out, at their mean height and depth (a lock can pull one 6 mm out to its
  // corner).
  const off = (e) => (e[0] - head.nose[0]) * lx + (e[2] - head.nose[2]) * lz;
  const deep = (e) => (e[0] - head.nose[0]) * fx + (e[2] - head.nose[2]) * fz;
  const [a, b] = [off(eyes[0]), -off(eyes[1])];
  if (
    Math.abs(eyes[0][1] - eyes[1][1]) > fw * 0.06 ||
    Math.abs(a - b) > Math.max(a, b) * 0.45 ||
    Math.min(a, b) < fw * 0.08
  )
    return null;
  const [m, y, d] = [
    Math.min(a, b),
    (eyes[0][1] + eyes[1][1]) / 2,
    (deep(eyes[0]) + deep(eyes[1])) / 2,
  ];
  return [1, -1].map((sgn) =>
    [
      head.nose[0] + lx * sgn * m + fx * d,
      y,
      head.nose[2] + lz * sgn * m + fz * d,
    ].map(r3),
  );
}

/** Where round lenses go on a face (`head`, bodyPartsOf's) with eyes
    `pupils` (eyesOf): { lens, lensAt }, lens their radius, a quarter of the
    distance between the pupils (said as a number, so it can't be read as
    half of it), and lensAt each lens's middle, [[x, y, z] its left, [x, y,
    z] its right]: on its eye from the front, and just clear of whatever of
    the face comes furthest forward between the eyes at their height (the
    bridge of the nose, the brows' inner ends), so the frame sits close to
    the face rather than floating off it or cutting into it. */
export function lensesOf(root, head, pupils) {
  const [a, b] = pupils;
  const lens = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 4;
  const [fx, fz] =
    { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[head.faces] ||
    (Array.isArray(head.faces) ? head.faces : [0, 1]);
  const [lx, lz] = [fz, -fx];
  const nose = head.nose || [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
  ];
  const deep = (p) => (p[0] - nose[0]) * fx + (p[2] - nose[2]) * fz;
  const side = (p) => (p[0] - nose[0]) * lx + (p[2] - nose[2]) * lz;
  // Between the eyes' middles: the bridge of the nose and the brows' inner
  // ends; further out a lock of hair can come forward of the face.
  const wide = Math.max(Math.abs(side(a)), Math.abs(side(b)));
  const y = (a[1] + b[1]) / 2;
  let front = Math.max(deep(a), deep(b));
  const want = ROLES.indexOf('head') + 1;
  root.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    const roles = mesh.isSkinnedMesh && pointRoles(mesh);
    if (!roles) return;
    const { pos } = worldGeometry(mesh, root);
    for (let i = 0; i < roles.length; i++) {
      if (roles[i] !== want) continue;
      const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
      if (Math.abs(p[1] - y) <= lens * 0.8 && Math.abs(side(p)) <= wide)
        front = Math.max(front, deep(p));
    }
  });
  const plane = front + lens * 0.2;
  return {
    lens: r3(lens),
    lensAt: pupils.map((e) =>
      [e[0] + fx * (plane - deep(e)), e[1], e[2] + fz * (plane - deep(e))].map(
        r3,
      ),
    ),
  };
}

/** The parts a command names: the whole model for "all" or none. */
function partsFor(root, part) {
  if (!part || part === 'all') return [root];
  const o = byId(root, part);
  if (!o) throw new Error(`There's no part ${part}.`);
  return [o];
}

/** Each code command as ops: { ops, models: [[key, value]], notes } where
    notes say what failed (for the reply and the agent's next look). */
export async function compileCode(cmd, { root, anims, key, height }) {
  const all = boxArr(worldBox(root));
  // Where a character's bones are (its head, its hands), and the boxes of
  // its head, hands and feet, for code that picks or places by them.
  const joints = jointsOf(root);
  const body = Object.keys(joints).length ? bodyPartsOf(root) : {};
  // With each part's main colours, as the scene shows them.
  if (Object.keys(joints).length) {
    try {
      for (const [role, list] of Object.entries(bodyColours(root)))
        if (list.length) body[role] = { ...(body[role] || {}), colours: list };
      const pupils = body.head && eyesOf(root, body.head);
      if (pupils)
        Object.assign(body.head, {
          pupils,
          ...lensesOf(root, body.head, pupils),
        });
    } catch {
      // Measured help, never in the way of the code.
    }
  }
  const ops = [];
  const models = [];
  // What it did, in numbers, for the agent's next look, and where (a
  // paint's faces: [x0, y0, z0, x1, y1, z1] in the world).
  const facts = [];
  let region = null;
  switch (cmd.do) {
    case 'build': {
      // A part made by code, given again (its settings changed, the dice,
      // or new code): built again in place, what was changed by hand on its
      // pieces kept (regrow.js rebuildStep).
      const again =
        cmd.part && cmd.part !== 'all' ? byId(root, cmd.part) : null;
      const was = again?.userData?.build || null;
      if (cmd.part && !cmd.code && !was)
        throw new Error(
          `${again ? again.name || cmd.part : cmd.part} wasn’t made by code, so there’s no code to build it again from.`,
        );
      const code = cmd.code || was.code;
      let values = { ...(was?.values || {}), ...(cmd.values || {}) };
      if (cmd.reseed && was) {
        const k = Object.keys(was.settings || {}).find((x) =>
          isSeed(x, was.settings[x]),
        );
        if (k)
          values = { ...values, [k]: randomSeed(was.settings[k], values[k]) };
      }
      const out = await inWorker('build', { code, all, joints, body, values });
      const obj = tidy(new ObjectLoader().parse(ownPixels(out.json)));
      obj.name = (was ? again.name : cmd.name) || obj.name || 'Made by code';
      obj.userData.code = true;
      obj.traverse((x) => {
        if (x.isMesh) {
          x.castShadow = true;
          x.receiveShadow = true;
        }
      });
      // What it's built from, kept on it (glTF extras) to build again.
      markGrown(obj, 'built');
      const build = {
        code,
        settings: out.settings,
        values: valuesOf(out.settings, values),
        base: baseOf(obj, 'built'),
      };
      if (!was && cmd.ask) build.ask = String(cmd.ask).slice(0, 400);
      else if (was?.ask) build.ask = was.ask;
      obj.userData.build = build;
      let tris = 0;
      obj.traverse(
        (x) =>
          x.isMesh &&
          (tris +=
            (x.geometry.index
              ? x.geometry.index.count
              : x.geometry.attributes.position.count) / 3),
      );
      const n = Object.keys(out.settings).length;
      facts.push(
        `${obj.name}: ${was ? 'built again' : 'built'}, ${Math.round(tris).toLocaleString('en')} triangles${
          n
            ? `, ${n} setting${n === 1 ? '' : 's'} (${
                changedWords(out.settings, build.values, was?.values || {}) ||
                Object.values(out.settings)
                  .map((x) => x.label)
                  .join(', ')
              })`
            : ''
        }`,
      );
      models.push([key, was ? { obj, build } : obj]);
      if (was) {
        ops.push({ t: 'rebuild', id: again.userData.fid, key });
        break;
      }
      ops.push({
        t: 'model',
        key,
        name: obj.name,
        ...(cmd.into ? { into: cmd.into } : {}),
        ...(cmd.on ? { on: cmd.on } : {}),
        ...(cmd.at
          ? { p: cmd.at, ...(cmd.centre ? { centre: true } : {}) }
          : {}),
        ...(cmd.height ? { height: cmd.height } : {}),
      });
      break;
    }
    case 'shape': {
      for (const [n, mesh] of partsFor(root, cmd.part)
        .flatMap(meshesOf)
        .entries()) {
        const { pos, nor, back } = worldGeometry(mesh, root);
        // Kept to count what moved: the points sent go to the worker.
        const was = pos.slice();
        const moved = await inWorker('shape', {
          code: cmd.code,
          pos,
          nor,
          box: boxArr(new Box3().setFromArray(pos)),
          all,
          joints,
          body,
          pointRoles: pointRoles(mesh),
          roleNames: ROLES,
          held: heldPoints(mesh),
        });
        const g = mesh.geometry.clone();
        const a = g.attributes.position;
        const v = new Vector3();
        for (let i = 0; i < a.count; i++) {
          back(i, v.fromArray(moved, i * 3));
          if (!Number.isFinite(v.x + v.y + v.z))
            throw new Error(
              'its numbers came out not-a-number: its points can’t be put back on the model. Check what each is read from.',
            );
          a.setXYZ(i, v.x, v.y, v.z);
        }
        a.needsUpdate = true;
        g.computeVertexNormals();
        g.computeBoundingBox();
        g.computeBoundingSphere();
        let movedCount = 0;
        for (let i = 0; i < was.length; i += 3)
          if (
            Math.abs(moved[i] - was[i]) +
              Math.abs(moved[i + 1] - was[i + 1]) +
              Math.abs(moved[i + 2] - was[i + 2]) >
            1e-9
          )
            movedCount++;
        facts.push(
          `${cmd.name || 'Shape'}: ${movedCount.toLocaleString('en')} of ${(was.length / 3).toLocaleString('en')} points moved`,
        );
        models.push([`${key}:${n}`, g]);
        ops.push({ t: 'geo', id: mesh.userData.fid, key: `${key}:${n}` });
      }
      break;
    }
    case 'paint':
    case 'part': {
      let any = false;
      const fail = [];
      for (const [n, mesh] of partsFor(root, cmd.part)
        .flatMap(meshesOf)
        .entries()) {
        const { pos, index, uv } = worldGeometry(mesh, root);
        const map = mapOf(mesh);
        const image = map && uv ? pixelsOf(map) : null;
        const input = {
          code: cmd.code,
          pos,
          index,
          uv,
          image: image && {
            width: image.width,
            height: image.height,
            data: image.data,
          },
          flipY: !!map?.flipY,
          box: boxArr(new Box3().setFromArray(pos)),
          all,
          joints,
          body,
          roles: faceRoles(mesh),
          roleNames: ROLES,
        };
        let out;
        try {
          out = await inWorker(cmd.do, input);
        } catch (e) {
          // Code that takes nothing from one mesh may take from the next.
          if (/coloured no faces/.test(e.message)) continue;
          fail.push(e.message);
          continue;
        }
        if (cmd.do === 'part') {
          const faces = [];
          for (let f = 0; f < out.length; f++) if (out[f]) faces.push(f);
          if (!faces.length || faces.length === out.length) continue;
          ops.push({
            t: 'split',
            id: mesh.userData.fid,
            faces,
            name: cmd.name || 'Part',
          });
          facts.push(
            `${cmd.name || 'Part'}: ${faces.length.toLocaleString('en')} of ${out.length.toLocaleString('en')} faces taken`,
          );
          any = true;
        } else {
          let made;
          if (out.image) {
            const c = document.createElement('canvas');
            c.width = out.image.width;
            c.height = out.image.height;
            c.getContext('2d').putImageData(
              new ImageData(out.image.data, out.image.width, out.image.height),
              0,
              0,
            );
            const t = map.clone();
            t.source = new CanvasTexture(c).source;
            t.needsUpdate = true;
            made = { map: t };
            facts.push(
              `${cmd.name || 'Paint'}: ${out.painted.toLocaleString('en')} pixels recoloured (${((100 * out.painted) / (out.image.width * out.image.height)).toFixed(1)}% of its texture), on ${out.faces.toLocaleString('en')} faces${sidesText(out.sides)}` +
                (out.filled
                  ? `; ${pixels(out.filled)} of small gaps filled`
                  : '') +
                (out.unfilled
                  ? `; ${pixels(out.unfilled)} of gaps left as they were, unlike what was painted (an eye or skin, say)`
                  : '') +
                (out.runs
                  ? `; the colours you painted go on past your edge: ${out.runs.faces.toLocaleString('en')} more faces of them touch it${out.runs.bones.length ? `, on ${out.runs.bones.join(', ')}` : ''}, from y ${r3(out.runs.low)} to ${r3(out.runs.high)}: if they're the same thing, paint them too`
                  : ''),
            );
          } else {
            made = { colors: out.colors };
            facts.push(
              `${cmd.name || 'Paint'}: ${out.faces.toLocaleString('en')} faces coloured${sidesText(out.sides)}`,
            );
          }
          models.push([`${key}:${n}`, made]);
          ops.push({ t: 'tex', id: mesh.userData.fid, key: `${key}:${n}` });
          if (out.region?.every(Number.isFinite))
            region = region
              ? region.map((v, i) =>
                  i < 3
                    ? Math.min(v, out.region[i])
                    : Math.max(v, out.region[i]),
                )
              : out.region;
          any = true;
        }
      }
      if (!any)
        throw new Error(
          fail[0] ||
            (cmd.do === 'part'
              ? 'The code took no faces, or all of them.'
              : 'The code coloured no faces.'),
        );
      break;
    }
    case 'animate': {
      const { targets, roles } = targetsOf(root);
      const seconds = Math.min(20, Math.max(0.5, cmd.seconds || 2));
      const out = await inWorker('animate', {
        code: cmd.code,
        targets,
        roles,
        seconds,
        fps: 30,
        height: height || worldBox(root).getSize(new Vector3()).y || 1,
      });
      const tracks = out.tracks.map((t) =>
        t.path === 'quaternion'
          ? new QuaternionKeyframeTrack(
              `${t.node}.quaternion`,
              t.times,
              t.values,
            )
          : new VectorKeyframeTrack(`${t.node}.${t.path}`, t.times, t.values),
      );
      const clip = new AnimationClip(cmd.name || 'Motion', seconds, tracks);
      facts.push(
        `${clip.name}: a ${seconds} s motion moving ${new Set(out.tracks.map((t) => t.node)).size} bones or parts`,
      );
      models.push([key, [clip]]);
      ops.push({ t: 'clips', key });
      break;
    }
    default:
      throw new Error(`Unknown code command ${cmd.do}.`);
  }
  return { ops, models, facts, region };
}

/** What code sent back (three's JSON) as it is, once its pictures are all
    pixels of its own: one by its address would be fetched by Fil's window,
    a way out the worker itself doesn't have. */
export function ownPixels(json) {
  if (
    (json?.images || []).some((i) =>
      [i?.url].flat().some((u) => typeof u === 'string'),
    )
  )
    throw new Error(
      'Code can’t load a picture from an address: draw it as pixels (a DataTexture), or use colours.',
    );
  return json;
}

/** What code built, with the pieces it didn't name merged by material
    into one mesh each, under the piece (or the whole) they belong to: a
    table of forty boxes is a few parts in Layers, while a piece the code
    named (a door, the blades) stays its own, to move or animate alone. */
export function tidy(root) {
  root.updateMatrixWorld(true);
  const kept = [root];
  root.traverse((o) => o !== root && o.name?.trim() && kept.push(o));
  const isKept = new Set(kept);
  const owner = (o) => {
    let p = o.parent;
    while (p && !isKept.has(p)) p = p.parent;
    return p || root;
  };
  // (The whole comes back as it stands: `return turn(sword, 90, 0, 0)` turns
  // it, so its own place and turn go into its pieces.)
  const inv = (k) =>
    k === root ? new Matrix4() : new Matrix4().copy(k.matrixWorld).invert();
  // Each named piece where it is, seen from the piece it belongs to.
  const place = new Map(
    kept.slice(1).map((x) => [x, inv(owner(x)).multiply(x.matrixWorld)]),
  );
  const pieces = new Map(kept.map((k) => [k, new Map()]));
  const meshes = [];
  root.traverse((o) => o.isMesh && meshes.push(o));
  for (const m of meshes) {
    if (isKept.has(m)) {
      // A named mesh keeps its own surface, its children merged beside it.
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const g =
        m === root
          ? m.geometry.clone().applyMatrix4(root.matrixWorld)
          : m.geometry.clone();
      const list = pieces.get(m);
      if (!list.has(mat)) list.set(mat, []);
      list.get(mat).push(g);
      continue;
    }
    const k = owner(m);
    const g = m.geometry.clone().applyMatrix4(inv(k).multiply(m.matrixWorld));
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const list = pieces.get(k);
    if (!list.has(mat)) list.set(mat, []);
    list.get(mat).push(g);
  }
  const merge = (geos) => {
    const plain = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const names = Object.keys(plain[0].attributes).filter((n) =>
      plain.every((g) => g.attributes[n]),
    );
    for (const g of plain)
      for (const n of Object.keys(g.attributes))
        if (!names.includes(n)) g.deleteAttribute(n);
    for (const g of plain) g.morphAttributes = {};
    return plain.length === 1 ? plain[0] : mergeGeometries(plain, false);
  };
  const rebuilt = new Map();
  for (const k of kept) {
    const g = new Group();
    g.name = k === root ? root.name : k.name;
    if (k !== root) {
      place.get(k).decompose(g.position, g.quaternion, g.scale);
      g.userData = { ...k.userData };
    }
    const list = [...pieces.get(k)];
    list.forEach(([mat, geos], i) => {
      const merged = merge(geos);
      if (!merged) return;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, mat);
      mesh.name =
        list.length > 1 ? `${g.name || 'Piece'} ${i + 1}` : g.name || 'Piece';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    });
    rebuilt.set(k, g);
  }
  for (const k of kept.slice(1)) rebuilt.get(owner(k)).add(rebuilt.get(k));
  const out = rebuilt.get(root);
  // One mesh and nothing named: the mesh itself.
  return out.children.length === 1 && out.children[0].isMesh
    ? Object.assign(out.children[0], { name: out.name })
    : out;
}

/** What a motion can pose: the skeleton's bones (by name, and by role:
    hips, leftThigh…) and the model's parts (by id), each with its rest
    (local rotation, position, scale) and its parent's rotation and scale
    in the world, all as the character stands at rest. */
export function targetsOf(root) {
  root.updateWorldMatrix(true, true);
  const targets = [];
  const q = new Quaternion(),
    s = new Vector3(),
    p = new Vector3();
  const add = (o, extra) => {
    const parent = o.parent;
    if (parent) parent.matrixWorld.decompose(p, q, s);
    else (q.identity(), s.set(1, 1, 1));
    targets.push({
      ...extra,
      q: o.quaternion.toArray(),
      p: o.position.toArray(),
      s: o.scale.toArray(),
      parentQ: q.toArray(),
      parentS: (s.x + s.y + s.z) / 3,
    });
  };
  const bones = [];
  root.traverse((o) => o.isBone && bones.push(o));
  const roles = boneRoles(
    bones.map((b) => b.name),
    bones,
  );
  const sides = new Map(
    Object.entries(roles).map(([role, name]) => [
      name,
      /^left/.test(role) ? 'left' : /^right/.test(role) ? 'right' : '',
    ]),
  );
  // Which way each bone points at rest, in the world: to its child (the
  // one furthest down its chain), else as its parent does.
  const at = (o) => o.getWorldPosition(new Vector3());
  const dirOf = (b) => {
    const kids = b.children.filter((c) => c.isBone);
    const kid = kids.sort(
      (x, y) => at(y).distanceTo(at(b)) - at(x).distanceTo(at(b)),
    )[0];
    if (kid && at(kid).distanceTo(at(b)) > 1e-6)
      return at(kid).sub(at(b)).normalize();
    return b.parent?.isBone ? dirOf(b.parent) : new Vector3(0, 1, 0);
  };
  const seen = new Set();
  for (const b of bones) {
    if (seen.has(b.name)) continue;
    seen.add(b.name);
    add(b, {
      name: b.name,
      track: b.name,
      dir: dirOf(b).toArray(),
      side: sides.get(b.name) || '',
    });
  }
  ensureIds(root);
  root.traverse((o) => {
    if (o === root || o.isBone || !o.userData?.fid) return;
    if (!o.isMesh && !o.isGroup && !o.isObject3D) return;
    add(o, {
      id: o.userData.fid,
      name: o.userData.fid,
      track: o.uuid,
      dir: [0, 1, 0],
    });
  });
  return { targets, roles };
}
