import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* What AR Quick Look asks of a USDZ, past what three's exporter writes
   (exports.js, Export › AR), as Apple's usdchecker --arkit reads it and
   "Adding visual effects in AR Quick Look and RealityKit" says: around 50
   meshes, each a draw call; no picture over 2048, six at most; below
   100,000 polygons. Its materials are USD's own, and three's exporter
   leaves out any mesh without a MeshStandardMaterial. It has no vertex
   colours, so they're made a picture. */

/** The size a model stands in a room at: AR takes a unit for a metre, so one
    made kilometres or millimetres across comes in about a person's height
    (its longest side 1.5 m); `size` [x, y, z], how much it's scaled. */
export function arScale(size) {
  const most = Math.max(...size);
  return most > 0 && (most > 12 || most < 0.04) ? 1.5 / most : 1;
}

// Apple's: more meshes than this, and those that share a material become one.
export const AR_MESHES = 50;
// Apple's: six pictures of 2048 px at most, as what memory holds of them.
const AR_TEXELS = 6 * 2048 * 2048;
const MAPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
];

// Three's exporter types two of a shader's inputs as tokens, where USD's
// shaders have a string and a float2 (usdchecker --arkit:
// ShaderSdrCompliance.MismatchedPropertyType, on every picture's readers),
// calls any map not marked as having no colour space sRGB (a KTX2 file's are
// marked linear: NormalMapTextureValidator.InvalidSourceColorSpace), and
// leaves normal maps 0 to 1 where USD asks of an 8 bit picture -1 to 1, which
// tilts every normal.
const usdaFit = (usd) =>
  usd
    .replace(/\btoken inputs:varname\b/g, 'string inputs:varname')
    .replace(/\btoken inputs:in\.connect\b/g, 'float2 inputs:in.connect')
    .replace(
      /(def Shader "Texture_\w+_(?:normal|roughness|metallic|occlusion|opacity|clearcoat|clearcoatRoughness)"[^}]*?token inputs:sourceColorSpace = )"sRGB"/g,
      '$1"raw"',
    )
    .replace(
      /(def Shader "Texture_\w+_normal"[\s\S]*?inputs:st\.connect[^\n]*\n)/g,
      '$1\t\t\tfloat4 inputs:scale = (2, 2, 2, 1)\n\t\t\tfloat4 inputs:bias = (-1, -1, -1, 0)\n',
    );

/** USDZ `bytes` as USD and AR Quick Look read them (usdaFit), with the meshes
    of geometry ids `twoSided` seen from behind too (three's exporter says USD
    can't, but a Mesh can say so): each file again stored on 64 bytes, its USD
    first, as a USDZ has them. */
export async function usdzFit(bytes, { twoSided = [] } = {}) {
  const { strFromU8, strToU8, unzipSync, zipSync } =
    await import('three/addons/libs/fflate.module.js');
  const files = unzipSync(bytes);
  const usd = strFromU8(files['model.usda'] || new Uint8Array());
  const now = usdaFit(usd);
  let changed = now !== usd;
  for (const id of twoSided) {
    const name = `geometries/Geometry_${id}.usda`;
    if (!files[name]) continue;
    files[name] = strToU8(
      strFromU8(files[name]).replace(
        /(def Mesh "Geometry"\s*\{)/,
        '$1\n\t\tuniform bool doubleSided = 1',
      ),
    );
    changed = true;
  }
  if (!changed) return bytes;
  files['model.usda'] = strToU8(now);
  let at = 0;
  for (const name of Object.keys(files)) {
    const file = files[name];
    at += 34 + name.length;
    if ((at & 63) !== 4)
      files[name] = [
        file,
        { extra: { 12345: new Uint8Array(64 - (at & 63)) } },
      ];
    at = file.length;
  }
  return zipSync(files, { level: 0 });
}

const hasColours = (o) =>
  o.isMesh &&
  o.geometry?.attributes.color &&
  [].concat(o.material).some((m) => m?.vertexColors);
// A mesh whose UVs a picture reads: they stay.
const hasPictures = (o) =>
  [].concat(o.material).some((m) => MAPS.some((k) => m?.[k]));

/** The vertex colours of what's under `root` as one small picture of flat
    colours each mesh's UVs point into, as AR Quick Look doesn't read them
    (they come out white) and Scene Viewer's spec refuses them. A triangle
    whose corners differ takes their average, so a gradient comes out in
    facets as fine as its triangles. A mesh with a picture of its own keeps
    that, tinted by its average. Its meshes get their own geometry and
    materials; the ones they had are left as they were. */
export function flatColours(root) {
  const meshes = [];
  root.traverse((o) => hasColours(o) && meshes.push(o));
  if (!meshes.length) return root;
  const slots = new Map();
  const c = new Color();
  const five = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31);
  const slotOf = (r, g, b) => {
    // (As the picture has it, sRGB, five bits a channel: 32,768 colours at
    // most, so it's small.)
    c.setRGB(r, g, b).convertLinearToSRGB();
    const key = (five(c.r) << 10) | (five(c.g) << 5) | five(c.b);
    if (!slots.has(key)) slots.set(key, slots.size);
    return slots.get(key);
  };
  const remade = [];
  const made = new Map();
  for (const o of meshes) {
    const g = o.geometry;
    if (hasPictures(o) || made.has(g)) continue;
    const col = g.attributes.color;
    const index = g.index
      ? Array.from(g.index.array)
      : Array.from({ length: g.attributes.position.count }, (_, i) => i);
    const seen = new Map();
    const from = [];
    const uvOf = [];
    const out = new Uint32Array(index.length);
    const corner = [0, 0, 0];
    for (let t = 0; t + 2 < index.length; t += 3) {
      corner.fill(0);
      for (let k = 0; k < 3; k++) {
        corner[0] += col.getX(index[t + k]) / 3;
        corner[1] += col.getY(index[t + k]) / 3;
        corner[2] += col.getZ(index[t + k]) / 3;
      }
      const slot = slotOf(...corner);
      for (let k = 0; k < 3; k++) {
        const v = index[t + k];
        const key = v * 32768 + slot;
        if (!seen.has(key)) {
          seen.set(key, from.length);
          from.push(v);
          uvOf.push(slot);
        }
        out[t + k] = seen.get(key);
      }
    }
    const next = new BufferGeometry();
    const copied = (a) => {
      const array = new a.array.constructor(from.length * a.itemSize);
      for (let i = 0; i < from.length; i++)
        for (let c = 0; c < a.itemSize; c++)
          array[i * a.itemSize + c] = a.array[from[i] * a.itemSize + c];
      return new BufferAttribute(array, a.itemSize, a.normalized);
    };
    for (const [k, a] of Object.entries(g.attributes))
      if (k !== 'color' && k !== 'uv')
        next.setAttribute(
          k,
          a.isInterleavedBufferAttribute ? copied(a.clone()) : copied(a),
        );
    for (const [k, list] of Object.entries(g.morphAttributes))
      next.morphAttributes[k] = list.map(copied);
    next.morphTargetsRelative = g.morphTargetsRelative;
    next.setIndex(new BufferAttribute(out, 1));
    for (const part of g.groups)
      next.addGroup(part.start, part.count, part.materialIndex);
    next.name = g.name;
    remade.push([next, uvOf]);
    made.set(g, next);
  }
  // The picture: a texel a colour, its UVs on each texel's middle (with no
  // change across a triangle, it's read from the full size picture alone).
  let map = null;
  if (slots.size) {
    const side = Math.max(1, Math.ceil(Math.sqrt(slots.size)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const x = canvas.getContext('2d');
    for (const [key, slot] of slots) {
      x.fillStyle = `rgb(${[(key >> 10) & 31, (key >> 5) & 31, key & 31].map((v) => Math.round((v / 31) * 255)).join(',')})`;
      x.fillRect(slot % side, Math.floor(slot / side), 1, 1);
    }
    map = new CanvasTexture(canvas);
    map.flipY = false;
    map.colorSpace = SRGBColorSpace;
    // (Kept exact: a JPEG would bleed one colour into the next: exports.js exportGlb.)
    map.userData.lossless = true;
    for (const [next, uvOf] of remade) {
      const uv = new Float32Array(uvOf.length * 2);
      uvOf.forEach((slot, i) => {
        uv[i * 2] = ((slot % side) + 0.5) / side;
        uv[i * 2 + 1] = (Math.floor(slot / side) + 0.5) / side;
      });
      next.setAttribute('uv', new BufferAttribute(uv, 2));
    }
  }
  const mats = new Map();
  for (const o of meshes) {
    const g = o.geometry;
    let tint = null;
    if (hasPictures(o)) {
      const col = g.attributes.color;
      tint = [0, 0, 0];
      for (let i = 0; i < col.count; i++) {
        tint[0] += col.getX(i) / col.count;
        tint[1] += col.getY(i) / col.count;
        tint[2] += col.getZ(i) / col.count;
      }
      const plain = g.clone();
      plain.deleteAttribute('color');
      o.geometry = plain;
    } else o.geometry = made.get(g);
    const change = (m) => {
      if (!m?.vertexColors) return m;
      const key = `${m.uuid}:${tint || ''}`;
      if (!mats.has(key)) {
        const next = m.clone();
        next.vertexColors = false;
        if (tint) next.color.multiply(new Color().setRGB(...tint));
        else next.map = map;
        next.needsUpdate = true;
        mats.set(key, next);
      }
      return mats.get(key);
    };
    o.material = Array.isArray(o.material)
      ? o.material.map(change)
      : change(o.material);
  }
  return root;
}

// What of a material carries over to the standard one USDZ takes.
const CARRIED = [
  'color',
  'map',
  'normalMap',
  'normalScale',
  'aoMap',
  'aoMapIntensity',
  'emissive',
  'emissiveMap',
  'emissiveIntensity',
  'alphaMap',
  'alphaTest',
  'transparent',
  'opacity',
  'side',
  'roughness',
  'metalness',
  'roughnessMap',
  'metalnessMap',
];
const standards = new WeakMap();
/** Material `m` as a MeshStandardMaterial, all three's USDZ exporter writes.
    A plain one, which shows its colour whatever the light, as a glow. */
function standardOf(m) {
  if (m.isMeshStandardMaterial) return m;
  if (standards.has(m)) return standards.get(m);
  const out = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  out.name = m.name;
  for (const k of CARRIED) {
    if (m[k] === undefined || m[k] === null) continue;
    if (m[k]?.isColor || m[k]?.isVector2) out[k].copy(m[k]);
    else out[k] = m[k];
  }
  if (m.isMeshBasicMaterial) {
    out.emissive.copy(m.color);
    out.emissiveMap = m.map;
    out.color.setRGB(0, 0, 0);
  }
  standards.set(m, out);
  return out;
}

/** Mesh `m` of several materials as a mesh for each, by its groups. */
function splitByMaterial(m) {
  const g = m.geometry;
  const whole = g.index
    ? g.index.array
    : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i);
  const groups = g.groups.length
    ? g.groups
    : [{ start: 0, count: whole.length, materialIndex: 0 }];
  return groups
    .filter((part) => m.material[part.materialIndex])
    .map((part) => {
      const piece = new BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes))
        piece.setAttribute(k, a);
      piece.setIndex(
        new BufferAttribute(
          Uint32Array.from(
            whole.subarray(
              part.start,
              part.start + Math.min(part.count, whole.length - part.start),
            ),
          ),
          1,
        ),
      );
      const out = new Mesh(piece, m.material[part.materialIndex]);
      out.name = m.name;
      return out;
    });
}

/** Meshes of `list` that can be one: the same material and the same kind of
    points. Those over AR_MESHES are merged, the most numerous first. */
function fewerMeshes(list) {
  if (list.length <= AR_MESHES) return list;
  const sets = new Map();
  for (const m of list) {
    const g = m.geometry;
    const kind = Object.entries(g.attributes)
      .map(
        ([k, a]) =>
          `${k}:${a.array.constructor.name}:${a.itemSize}:${a.normalized}`,
      )
      .sort()
      .join();
    const key = `${m.material.uuid}|${!!g.index}|${kind}`;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(m);
  }
  const out = [];
  for (const set of [...sets.values()].sort((a, b) => b.length - a.length)) {
    const merged =
      set.length > 1
        ? mergeGeometries(
            set.map((m) => m.geometry),
            false,
          )
        : null;
    if (!merged) {
      out.push(...set);
      continue;
    }
    const one = new Mesh(merged, set[0].material);
    one.name = set[0].name;
    out.push(one);
  }
  return out;
}

/** `copy` (a Group of baked meshes, exports.js bakedCopy) as three's USDZ
    exporter and AR Quick Look can have it: every mesh with one standard
    material, normals of its own (without them USD draws it black), and no
    more of them than Apple asks. */
export function usdzMeshes(copy) {
  flatColours(copy);
  let list = copy.children.flatMap((m) =>
    Array.isArray(m.material) ? splitByMaterial(m) : [m],
  );
  for (const m of list) {
    m.material = standardOf(m.material);
    if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
  }
  list = fewerMeshes(list);
  copy.clear();
  for (const m of list) copy.add(m);
  copy.updateMatrixWorld(true);
  return copy;
}

/** The geometries of `copy` (usdzMeshes's) whose material shows both sides. */
export const twoSidedOf = (copy) =>
  copy.children
    .filter((m) => m.material.side === DoubleSide)
    .map((m) => m.geometry.id);

/** The sizes of `sizes` (largest first) a USDZ of `copy` can have its
    pictures at, by Apple's six pictures of 2048 px: the rest of the list from
    the first that fits what memory holds of them, or the last alone. */
export function picturesFit(copy, sizes) {
  const images = new Set();
  copy.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material))
      for (const k of MAPS) if (m?.[k]?.image) images.add(m[k].image);
  });
  const texels = (most) => {
    let n = 0;
    for (const im of images) {
      const k = Math.min(1, most / Math.max(im.width || 1, im.height || 1));
      n += (im.width || 1) * k * (im.height || 1) * k;
    }
    return n;
  };
  const from = sizes.findIndex((most) => texels(most) <= AR_TEXELS);
  return from < 0 ? sizes.slice(-1) : sizes.slice(from);
}
