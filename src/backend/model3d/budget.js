import { Matrix4, Vector3 } from 'three';
import { boneRoles } from './bones.js';
import { BUDGETS } from './look.js';
import { simplifyGeometry } from './detail.js';
import { videosOf } from './videoKinds.js';
import { websOf } from './webKinds.js';

/* Fit for a target (Part › Stats' button, the agent's fit_budget): the
   whole model brought within a target's triangles and texture size
   (look.js BUDGETS) as one step. Its triangles are shared out over its
   meshes, the densest cut most and none to nothing (fitShares), each
   simplified as Detail does (detail.js: UVs, skin and blend shapes kept);
   a character's head keeps more than the rest, and its face more again. Its maps over the target's
   size are drawn again smaller, in place (shrinkMaps). */

// Fewest triangles a mesh is cut to (an eye, a button), or all it has.
export const FLOOR = 120;
// How many times as closely a character's head is kept as the rest of it,
// and how much its shading and UVs weigh as it's simplified (detail.js): tried
// on a game character at 20,000 triangles, front, side and close up.
export const HEAD_FOCUS = 3;
// And its face as many times again: the head's share takes in its hair, so at
// 20,000 triangles a character's jaw, nose and eyes went faceted. At 3 the face
// keeps 2,226 of its 5,270 triangles (1,306 with the head's alone), the jaw
// round again, the body about 10% fewer, not to be seen.
export const FACE_FOCUS = 3;
const SHADING = 0.5;

/** How `items` ({ tris, area, copies }: a mesh's triangles and surface,
    drawn `copies` times) share `budget` triangles drawn: each one's
    triangles to keep (of one copy). Half by its share of the triangles,
    half by its share of the surface, so the densest (many triangles on
    little surface) lose most; none goes under its floor (FLOOR, or all it
    has) or over what it has, and what one can't take goes to the others.
    Over budget even at their floors, each keeps its floor. */
export function fitShares(items, budget) {
  const drawn = items.map((x) => x.tris * (x.copies || 1));
  const total = drawn.reduce((s, v) => s + v, 0);
  if (total <= budget) return items.map((x) => x.tris);
  const areas = items.map((x) => Math.max(0, x.area || 0) * (x.copies || 1));
  const surface = areas.reduce((s, v) => s + v, 0);
  const weight = items.map(
    (_, i) =>
      0.5 * (drawn[i] / total) +
      (surface > 0 ? 0.5 * (areas[i] / surface) : 0.5 * (drawn[i] / total)),
  );
  const lo = items.map((x) => Math.min(x.tris, FLOOR) * (x.copies || 1));
  const out = new Array(items.length).fill(null);
  // Water-filled: those given more than they have are held at that first
  // (it frees triangles for the rest), then those given under their floor.
  for (let round = 0; round <= items.length; round++) {
    const free = items.map((_, i) => i).filter((i) => out[i] === null);
    if (!free.length) break;
    const left = budget - out.reduce((s, v) => s + (v ?? 0), 0);
    const W = free.reduce((s, i) => s + weight[i], 0);
    const give = (i) => (W > 0 ? (left * weight[i]) / W : left / free.length);
    const over = free.filter((i) => give(i) >= drawn[i]);
    const under = over.length ? [] : free.filter((i) => give(i) <= lo[i]);
    if (!over.length && !under.length) {
      for (const i of free) out[i] = give(i);
      break;
    }
    for (const i of over) out[i] = drawn[i];
    for (const i of under) out[i] = lo[i];
  }
  return items.map((x, i) =>
    Math.max(
      Math.min(x.tris, FLOOR),
      Math.min(x.tris, Math.round((out[i] ?? lo[i]) / (x.copies || 1))),
    ),
  );
}

/** A mesh's surface in the world (its geometry as placed). */
function areaOf(mesh) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  const ix = g.index;
  const n = ix ? ix.count : p.count;
  const e = mesh.matrixWorld.elements;
  // (Its scale, as the world measures it: lengths of the matrix's axes.)
  const sx = Math.hypot(e[0], e[1], e[2]);
  const sy = Math.hypot(e[4], e[5], e[6]);
  const sz = Math.hypot(e[8], e[9], e[10]);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let sum = 0;
  // (At most about 50,000 triangles measured: the rest in proportion.)
  const step = Math.max(1, Math.floor(n / 3 / 50000)) * 3;
  let seen = 0;
  for (let t = 0; t + 2 < n; t += step) {
    const [i, j, k] = ix
      ? [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)]
      : [t, t + 1, t + 2];
    a.fromBufferAttribute(p, i).multiply({ x: sx, y: sy, z: sz });
    b.fromBufferAttribute(p, j).multiply({ x: sx, y: sy, z: sz });
    c.fromBufferAttribute(p, k).multiply({ x: sx, y: sy, z: sz });
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
    seen++;
  }
  return seen ? (sum * (n / 3)) / seen : 0;
}

/** Where a character's head is in skinned mesh `m`'s own points (its
    geometry's space): the points its head bone (or one under it: hair, a
    jaw) moves most, as { center, radius }; null without one, or when the
    head is most of the mesh (a head of its own). */
export function headOf(m) {
  const g = m.geometry;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const bones = m.skeleton?.bones;
  if (!m.isSkinnedMesh || !si || !sw || !bones?.length) return null;
  const head = boneRoles(
    bones.map((b) => b.name),
    bones,
  ).head;
  if (!head) return null;
  const isHead = bones.map((b) => {
    for (let x = b; x; x = x.parent) if (x.name === head) return true;
    return false;
  });
  const p = g.attributes.position;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let n = 0;
  for (let i = 0; i < p.count; i++) {
    for (let a = 0; a < 3; a++) {
      const v = p.getComponent(i, a);
      all[a] = Math.min(all[a], v);
      all[a + 3] = Math.max(all[a + 3], v);
    }
    let best = 0;
    let w = -1;
    for (let k = 0; k < 4; k++)
      if (sw.getComponent(i, k) > w)
        ((w = sw.getComponent(i, k)), (best = si.getComponent(i, k)));
    if (!isHead[best]) continue;
    n++;
    for (let a = 0; a < 3; a++) {
      const v = p.getComponent(i, a);
      lo[a] = Math.min(lo[a], v);
      hi[a] = Math.max(hi[a], v);
    }
  }
  if (n < 30 || n > p.count * 0.6) return null;
  const size = Math.max(...hi.map((v, a) => v - lo[a]));
  const whole = Math.max(all[3] - all[0], all[4] - all[1], all[5] - all[2]);
  if (!(size > 0) || size > whole * 0.6) return null;
  return { center: lo.map((v, a) => (v + hi[a]) / 2), radius: size / 2 };
}

/** Face `face` (bodyPartsOf's head, in the world: its eyes' and chin's
    heights, nose tip and width), looking along `facing` ([x, z]), as a
    place in skinned mesh `m`'s own points as its head bone carries them
    now: { center, radius }, from the brow to the chin, or null. */
export function faceIn(m, face, facing) {
  if (
    !face?.nose ||
    face.eyes === undefined ||
    face.chin === undefined ||
    !(face.faceWide > 0) ||
    !facing
  )
    return null;
  const bones = m.skeleton?.bones;
  if (!m.isSkinnedMesh || !bones?.length) return null;
  const head = boneRoles(
    bones.map((b) => b.name),
    bones,
  ).head;
  const i = bones.findIndex((b) => b.name === head);
  const tall = face.eyes - face.chin;
  if (i < 0 || !(tall > 0)) return null;
  // Its middle a third of the way from the eyes to the chin, a third of the
  // face's width behind the nose tip.
  const back = face.faceWide * 0.35;
  const at = new Vector3(
    face.nose[0] - facing[0] * back,
    face.eyes - tall * 0.3,
    face.nose[2] - facing[1] * back,
  );
  // (From the world back to its points, as the head bone moves them.)
  const T = new Matrix4()
    .multiplyMatrices(m.matrixWorld, m.bindMatrixInverse)
    .multiply(bones[i].matrixWorld)
    .multiply(m.skeleton.boneInverses[i])
    .multiply(m.bindMatrix)
    .invert();
  const k = new Vector3().setFromMatrixScale(T);
  return {
    center: at.applyMatrix4(T).toArray(),
    radius:
      Math.max(tall * 0.95, face.faceWide * 0.6) * Math.max(k.x, k.y, k.z),
  };
}

// The maps a material can have, and what each is called in words.
const MAP_WORDS = {
  map: 'colour',
  normalMap: 'normal',
  roughnessMap: 'roughness',
  metalnessMap: 'metal',
  aoMap: 'occlusion',
  emissiveMap: 'glow',
  alphaMap: 'see-through',
  bumpMap: 'bump',
  clearcoatMap: 'clearcoat',
  clearcoatNormalMap: 'clearcoat normal',
  clearcoatRoughnessMap: 'clearcoat roughness',
  sheenColorMap: 'sheen',
  sheenRoughnessMap: 'sheen roughness',
  transmissionMap: 'transmission',
  specularColorMap: 'specular colour',
  specularIntensityMap: 'specular',
  iridescenceMap: 'iridescence',
  iridescenceThicknessMap: 'iridescence thickness',
  anisotropyMap: 'anisotropy',
  thicknessMap: 'thickness',
  displacementMap: 'height',
  lightMap: 'light',
};
// Each target in a sentence ("fitted for a web page").
const FOR_WORDS = {
  mobile: 'a mobile game',
  web: 'a web page',
  game: 'PC or console',
  film: 'film and renders',
};

/** A list said as words: "a, b and c". */
export const listWords = (list) =>
  list.length < 2
    ? list.join('')
    : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
const n = (v) => Math.round(v).toLocaleString('en-US');

/** The meshes a fit or a merge works on: drawn, not the editor's helpers,
    not a text's letters while its animation plays. */
export function meshesOf(root) {
  const out = [];
  root.traverseVisible((o) => {
    if (
      o.isMesh &&
      o.geometry?.attributes.position &&
      !o.userData?.helper &&
      !o.userData?.letterOf
    )
      out.push(o);
  });
  return out;
}

/** What each texture of the model is, by its picture (source): the
    textures using it, where (map kinds), and its size. Parts showing a
    video or a web page draw those live, so theirs are left out. */
function picturesOf(root) {
  const live = new Set([
    ...Object.keys(videosOf(root)),
    ...Object.keys(websOf(root)),
  ]);
  const out = new Map();
  const walk = (o, skip) => {
    if (o.userData?.helper) return;
    skip = skip || live.has(o.userData?.fid);
    if (o.isMesh && !skip)
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        for (const [k, word] of Object.entries(MAP_WORDS)) {
          const t = m?.[k];
          if (!t?.isTexture || t.isVideoTexture || t.isRenderTargetTexture)
            continue;
          const src = t.source;
          const e = out.get(src) || {
            source: src,
            textures: new Set(),
            words: new Set(),
          };
          e.textures.add(t);
          e.words.add(word);
          out.set(src, e);
        }
    for (const c of o.children) walk(c, skip);
  };
  walk(root, false);
  return [...out.values()];
}

/** Whether `img` is a picture of browser kind `kind` (none outside one). */
const isKind = (img, kind) =>
  typeof globalThis[kind] === 'function' && img instanceof globalThis[kind];
/** A picture decoded as an ImageBitmap: drawn as stored, its flipY ignored. */
export const isBitmap = (img) => isKind(img, 'ImageBitmap');
/** Whether a canvas can draw `img` as it is. */
export const drawable = (img) =>
  [
    'ImageBitmap',
    'HTMLImageElement',
    'HTMLCanvasElement',
    'OffscreenCanvas',
  ].some((k) => isKind(img, k));

/** Picture `img` (`w` × `h`) drawn at `W` × `H` on a canvas, halving as
    it goes so a large step down stays smooth; `flip` upside down. Raw
    8-bit RGBA data is put on a canvas first. Null when it can't be drawn. */
export function drawSmaller(img, W, H, { flip = false } = {}) {
  if (typeof document === 'undefined') return null;
  let src = img;
  let w = img?.width;
  let h = img?.height;
  if (!w || !h) return null;
  if (!drawable(img)) {
    const d = img.data;
    if (
      !(d instanceof Uint8Array || d instanceof Uint8ClampedArray) ||
      d.length !== w * h * 4
    )
      return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(
      new ImageData(
        new Uint8ClampedArray(d.buffer, d.byteOffset, d.length),
        w,
        h,
      ),
      0,
      0,
    );
    src = c;
  }
  for (;;) {
    const nw = Math.max(W, Math.ceil(w / 2));
    const nh = Math.max(H, Math.ceil(h / 2));
    const last = nw === W && nh === H;
    const c = document.createElement('canvas');
    c.width = nw;
    c.height = nh;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    if (last && flip) {
      g.translate(0, nh);
      g.scale(1, -1);
    }
    g.drawImage(src, 0, 0, w, h, 0, 0, nw, nh);
    if (last) return c;
    src = c;
    w = nw;
    h = nh;
  }
}

/** Every picture of the model larger than `most` px on a side drawn again
    to fit in `most` (halved until it does, so a power of two stays one), in
    place: each texture using it keeps its colour space, flipY, wrapping and
    filters, and every material sees it smaller. A compressed (KTX2) or
    other picture that can't be drawn stays as it is, said so. Returns
    { undo, redo, shrunk: [{ words, from, to }], kept: [{ words, size, why }] }
    (`undo` and `redo` null when nothing shrank). */
export function shrinkMaps(root, most) {
  const shrunk = [];
  const kept = [];
  const swaps = [];
  for (const e of picturesOf(root)) {
    const img = e.source.data;
    const w = img?.width || 0;
    const h = img?.height || 0;
    if (Math.max(w, h) <= most) continue;
    const words = [...e.words];
    const any = [...e.textures][0];
    if (any.isCompressedTexture || any.isCompressedArrayTexture) {
      kept.push({ words, size: Math.max(w, h), why: 'compressed' });
      continue;
    }
    let k = 1;
    while (Math.max(w, h) / k > most) k *= 2;
    const W = Math.max(1, Math.round(w / k));
    const H = Math.max(1, Math.round(h / k));
    // (A picture decoded as an ImageBitmap is drawn as it's stored, its
    // flipY ignored; a canvas isn't, so it's drawn turned to look the same.)
    const flip = isBitmap(img) && any.flipY;
    const c = drawSmaller(img, W, H, { flip });
    if (!c) {
      kept.push({
        words,
        size: Math.max(w, h),
        why: typeof document === 'undefined' ? 'unseen' : 'odd',
      });
      continue;
    }
    swaps.push({
      source: e.source,
      textures: [...e.textures],
      was: img,
      now: c,
    });
    shrunk.push({ words, from: Math.max(w, h), to: Math.max(W, H) });
  }
  // (A texture's GPU copy is made for its size: let go first, so it's made
  // again at the new one.)
  const put = (k) => {
    for (const s of swaps) {
      for (const t of s.textures) t.dispose();
      s.source.data = s[k];
      for (const t of s.textures) t.needsUpdate = true;
    }
  };
  put('now');
  return {
    undo: swaps.length ? () => put('was') : null,
    redo: swaps.length ? () => put('now') : null,
    shrunk,
    kept,
  };
}

/** The maps that shrank and those that couldn't, in words. */
export function mapWords({ shrunk, kept }) {
  const out = [];
  // Grouped by the sizes they went from and to.
  const by = new Map();
  for (const s of shrunk) {
    const k = `${s.from}→${s.to}`;
    const e = by.get(k) || { ...s, words: new Set() };
    for (const w of s.words) e.words.add(w);
    by.set(k, e);
  }
  for (const e of by.values()) {
    const words = [...e.words];
    out.push(
      `its ${listWords(words)} map${words.length > 1 || shrunk.length > 1 ? 's' : ''} ${n(e.from)} → ${n(e.to)} px`,
    );
  }
  const compressed = kept.filter((x) => x.why === 'compressed');
  if (compressed.length)
    out.push(
      `${compressed.length === 1 ? 'a compressed (KTX2) texture stays' : `${compressed.length} compressed (KTX2) textures stay`} as ${compressed.length === 1 ? 'it is' : 'they are'}: Export › For the web makes them smaller`,
    );
  const odd = kept.filter((x) => x.why === 'odd');
  if (odd.length)
    out.push(
      `${odd.length === 1 ? 'a texture that isn’t a plain picture stays' : `${odd.length} textures that aren’t plain pictures stay`} as ${odd.length === 1 ? 'it was' : 'they were'}`,
    );
  return out;
}

/** Where a model with `stats` (scene.js statsOf) stands against target
    `key`, in words, for the agent's scene. */
export function budgetWords(stats, key) {
  const b = BUDGETS[key];
  if (!b) return '';
  const tris =
    stats.triangles > b.triangles
      ? `${n(stats.triangles)} of ${n(b.triangles)} triangles, ${n(stats.triangles - b.triangles)} over`
      : `${n(stats.triangles)} of ${n(b.triangles)} triangles`;
  const tex = stats.textures
    ? stats.maxTexture > b.texture
      ? `, its largest texture ${n(stats.maxTexture)} of ${n(b.texture)} px`
      : `, textures within ${n(b.texture)} px`
    : '';
  const over = stats.triangles > b.triangles || stats.maxTexture > b.texture;
  return `${b.label}: ${tris}${tex}; ${over ? 'over the guide (fit_budget brings it within)' : 'within the guide'}`;
}

/** Triangles drawn by `meshes`, a scatter's every copy counted. */
const drawnBy = (meshes) =>
  meshes.reduce(
    (s, m) =>
      s +
      ((m.geometry.index
        ? m.geometry.index.count
        : m.geometry.attributes.position.count) /
        3) *
        (m.isInstancedMesh ? m.count : 1),
    0,
  );

/** Model `root` fitted for target `key` (BUDGETS): its meshes simplified to
    share the target's triangles (a character's head kept HEAD_FOCUS times
    as closely, its face FACE_FOCUS times as closely again: `face()` gives
    bodyPartsOf's head and `facing()` the way it looks, asked for only when
    there's a head), its maps over the target's size shrunk. Needs detail.js
    ready. Returns { undo, redo, fact, before, after, shrunk, kept, head,
    face }; it throws when it's within the target already. */
export function fitStep(
  root,
  key,
  { face = () => null, facing = () => null } = {},
) {
  const b = BUDGETS[key];
  if (!b)
    throw Object.assign(
      new Error(
        `There's no target ${key}: ${Object.keys(BUDGETS).join(', ')}.`,
      ),
      { op: true },
    );
  root.updateMatrixWorld(true);
  const meshes = meshesOf(root).filter((m) => !m.userData?.emitter);
  const before = Math.round(drawnBy(meshes));
  // One item for each geometry (linked copies share theirs).
  const byGeo = new Map();
  for (const m of meshes) {
    const e = byGeo.get(m.geometry) || {
      geometry: m.geometry,
      mesh: m,
      copies: 0,
    };
    e.copies += m.isInstancedMesh ? m.count : 1;
    byGeo.set(m.geometry, e);
  }
  const items = [...byGeo.values()].map((e) => ({
    ...e,
    tris: Math.round(
      (e.geometry.index
        ? e.geometry.index.count
        : e.geometry.attributes.position.count) / 3,
    ),
    area: areaOf(e.mesh),
  }));
  const changes = [];
  let head = false;
  let faced = false;
  let seen = null;
  if (before > b.triangles) {
    const keep = fitShares(items, b.triangles);
    items.forEach((it, i) => {
      if (keep[i] >= it.tris) return;
      const focus = headOf(it.mesh);
      if (focus) head = true;
      seen ||= focus ? { face: face(), facing: facing() } : null;
      const onFace = focus && faceIn(it.mesh, seen.face, seen.facing);
      if (onFace) faced = true;
      const focuses = focus && [
        { ...focus, scale: HEAD_FOCUS },
        ...(onFace ? [{ ...onFace, scale: FACE_FOCUS }] : []),
      ];
      changes.push({
        geometry: it.geometry,
        now: simplifyGeometry(it.geometry, {
          target: keep[i],
          shading: SHADING,
          focus: focuses,
        }),
      });
    });
  }
  const swapped = new Map(changes.map((c) => [c.geometry, c.now]));
  const users = meshes
    .filter((m) => swapped.has(m.geometry))
    .map((m) => [m, m.geometry, swapped.get(m.geometry)]);
  const putGeo = (i) => {
    for (const u of users) u[0].geometry = u[i];
  };
  putGeo(2);
  const after = Math.round(drawnBy(meshes));
  const maps = shrinkMaps(root, b.texture);
  if (!users.length && !maps.redo) {
    putGeo(1);
    const kept = mapWords({ shrunk: [], kept: maps.kept });
    throw Object.assign(
      new Error(
        `It's within the budget for ${FOR_WORDS[key]} already (${n(before)} of ${n(b.triangles)} triangles${kept.length ? `; ${kept.join('; ')}` : ''}).`,
      ),
      { op: true },
    );
  }
  const said = [];
  if (users.length)
    said.push(
      `${n(before)} → ${n(after)} triangles${head ? `, its head${faced ? ', and its face most,' : ''} kept in more detail than the rest` : ''}`,
    );
  else
    said.push(
      `its ${n(before)} triangles were within ${n(b.triangles)} already`,
    );
  said.push(...mapWords(maps));
  if (!maps.shrunk.length && !maps.kept.length)
    said.push(`its textures were within ${n(b.texture)} px already`);
  if (after > b.triangles * 1.02)
    said.push(
      `still ${n(after - b.triangles)} triangles over: its smallest parts keep at least ${FLOOR} triangles each`,
    );
  else if (users.length && after < before * 0.2)
    said.push('a cut this deep shows its facets close up');
  return {
    undo: () => {
      putGeo(1);
      maps.undo?.();
    },
    redo: () => {
      putGeo(2);
      maps.redo?.();
    },
    fact: `Fitted for ${FOR_WORDS[key]}: ${said.join('; ')}`,
    before,
    after,
    shrunk: maps.shrunk,
    kept: maps.kept,
    head,
    face: faced,
  };
}
