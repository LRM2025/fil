import {
  BufferAttribute,
  Color,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PropertyBinding,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { clone as cloneDeep } from 'three/addons/utils/SkeletonUtils.js';
import { displayName, stacksOf, worldBox } from './scene.js';
import { mergeStep } from './merge.js';
import { EXPORTS } from './formats.js';
import {
  arScale,
  picturesFit,
  twoSidedOf,
  usdzFit,
  usdzMeshes,
} from './arFit.js';
import { camerasOf, ratioOf, verticalAngle } from './shots.js';
import { withoutSettle } from './settle.js';
import { withoutPartShaders } from './shaderLib.js';
import { stackBaseColor } from './layerKinds.js';

/* The model as a file to take elsewhere (the 3D editor's Export, the
   agent's export command), made in the browser from the scene as it is:
   - glb: the GLB as the editor saves it (textures up to 4096 px)
   - web: meshopt-compressed, for a page: its maps of 512 px and more as
     KTX2 (ktx2.js: compressed on the GPU too), up to 2048 px, the rest as
     WebP (where the browser writes WebP: not Safari)
   - game: no compression or quantization an engine might not read,
     textures up to 2048 px, animations resampled, a scatter's GPU
     instances as plain nodes (not every engine reads
     EXT_mesh_gpu_instancing; they still share one mesh)
   - ar: USDZ for AR Quick Look on iPhone and iPad, standing on the floor
     where it's put
   - print: a binary STL, Z up, `height` millimetres tall
   - obj: an OBJ with its MTL and base colour maps as PNG, zipped: the
     model as it stands, for any 3D tool (no skeleton or motions: FBX has
     them)
   - fbx: an FBX with its skeleton, skin and every motion, its pictures
     inside it (fbx.js), for Blender, Maya, 3ds Max, Unity or Unreal
   Its look (look.js) rides along in a GLB's extras, and its cameras
   (shots.js) as glTF cameras too, for a game engine or Blender to pick up
   (the editor's own saves keep them in the extras only); USDZ and STL
   have only the model. */

export { EXPORTS, PRINT_HEIGHTS } from './formats.js';

const MAPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
];
/** The scene as a GLB: what shows (hidden parts are left out), its motions,
    its pictures as JPEG where nothing shows through them, none larger than
    `maxTextureSize`. */
export async function exportGlb(
  root,
  animations = [],
  { maxTextureSize = 4096 } = {},
) {
  const kept = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material])
      for (const k of MAPS) {
        const t = m?.[k];
        if (!t?.isTexture) continue;
        kept.push([t, t.userData.mimeType]);
        const clear =
          k === 'alphaMap' ||
          t.userData.lossless ||
          (k === 'map' && (m.transparent || m.alphaTest > 0));
        t.userData.mimeType = clear ? 'image/png' : 'image/jpeg';
      }
  });
  try {
    // (A sit's cloth shapes off: the file's default is the cloth at rest.)
    // (Nor a part's shader: the file keeps its own material, the shader in its extras.)
    const exporter = new GLTFExporter();
    // (A file with KTX2 maps: drawn out of the GPU's form.)
    if (kept.some(([t]) => t.isCompressedTexture))
      exporter.setTextureUtils(
        await import('three/addons/utils/WebGLTextureUtils.js'),
      );
    return sparseTargets(
      await withoutSettle(root, () =>
        withoutPartShaders(root, () =>
          exporter.parseAsync(root, {
            binary: true,
            onlyVisible: true,
            animations,
            maxTextureSize,
          }),
        ),
      ),
    );
  } finally {
    for (const [t, m] of kept) t.userData.mimeType = m;
  }
}

/** Runs `fn` with each part wearing material layers showing, where its
    material has no picture of its own, the colour its stack mostly shows
    (layerKinds.js), for a file for other tools: layers exist only in Fil, and
    a pink knot shouldn't open white in Blender. Its roughness, metal and maps
    stay, and a textured part keeps its textures. The editor's own saves, and
    code's model, keep the material as it is (the layers draw over it). */
async function withStackColors(root, fn) {
  const stacks = stacksOf(root);
  const kept = [];
  const c = new Color();
  const linear = (hex) => c.set(hex).toArray();
  const walk = (o, st) => {
    if (o.userData?.helper) return;
    st = stacks[o.userData?.fid] || st;
    if (st && o.isMesh)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m?.color || m.map) continue;
        kept.push([m, m.color.clone()]);
        m.color.fromArray(stackBaseColor(st, m.color.toArray(), linear));
      }
    for (const x of o.children) walk(x, st);
  };
  walk(root, null);
  try {
    return await fn();
  } finally {
    for (const [m, was] of kept) m.color.copy(was);
  }
}

/** A GLB (ArrayBuffer) with its blend shapes stored sparse: three's exporter
    writes every point of every shape, though a shape (a sit's cloth,
    settle.js) moves only some, and a knight's four were 9 MB of zeros. Each
    target that moves under two thirds of its points keeps just those (glTF's
    sparse accessors); the rest of the file is copied as it was. */
export function sparseTargets(glb) {
  const view = new DataView(glb);
  if (view.getUint32(0, true) !== 0x46546c67) return glb;
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(
    new TextDecoder().decode(new Uint8Array(glb, 20, jsonLength)),
  );
  const binStart = 20 + jsonLength + 8;
  if (binStart > glb.byteLength) return glb;
  const bin = new Uint8Array(
    glb,
    binStart,
    view.getUint32(20 + jsonLength, true),
  );
  const targets = new Set();
  for (const m of json.meshes || [])
    for (const p of m.primitives || [])
      for (const t of p.targets || [])
        for (const a of Object.values(t)) targets.add(a);
  const parts = [];
  let changed = false;
  for (const a of targets) {
    const acc = json.accessors[a];
    if (
      !acc ||
      acc.sparse ||
      acc.componentType !== 5126 ||
      acc.type !== 'VEC3' ||
      acc.bufferView == null
    )
      continue;
    const bv = json.bufferViews[acc.bufferView];
    const stride = bv.byteStride || 12;
    const at = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const dv = new DataView(bin.buffer, bin.byteOffset + at);
    const rows = [];
    for (let i = 0; i < acc.count; i++)
      if (
        dv.getFloat32(i * stride, true) ||
        dv.getFloat32(i * stride + 4, true) ||
        dv.getFloat32(i * stride + 8, true)
      )
        rows.push(i);
    if (rows.length > (acc.count * 2) / 3) continue;
    const values = new Float32Array(rows.length * 3);
    rows.forEach((i, r) => {
      for (let c = 0; c < 3; c++)
        values[r * 3 + c] = dv.getFloat32(i * stride + c * 4, true);
    });
    delete acc.bufferView;
    delete acc.byteOffset;
    if (rows.length)
      acc.sparse = {
        count: rows.length,
        indices: {
          bufferView:
            -1 - parts.push(new Uint8Array(Uint32Array.from(rows).buffer)) + 1,
          componentType: 5125,
        },
        values: {
          bufferView: -1 - parts.push(new Uint8Array(values.buffer)) + 1,
        },
      };
    changed = true;
  }
  if (!changed) return glb;
  // The views still read, copied in order (each on four bytes), then the
  // sparse ones; every reference renumbered.
  const used = new Set();
  const refs = [];
  const ref = (o, k) =>
    o && o[k] != null && o[k] >= 0 && (used.add(o[k]), refs.push([o, k]));
  for (const acc of json.accessors || []) {
    ref(acc, 'bufferView');
    if (acc.sparse)
      for (const x of [acc.sparse.indices, acc.sparse.values])
        if (x.bufferView >= 0) ref(x, 'bufferView');
  }
  for (const img of json.images || []) ref(img, 'bufferView');
  const order = [...used].sort((a, b) => a - b);
  const views = [];
  const chunks = [];
  let length = 0;
  const put = (bytes, extra = {}) => {
    const gap = (4 - (length % 4)) % 4;
    if (gap) chunks.push(new Uint8Array(gap));
    views.push({
      buffer: 0,
      byteOffset: length + gap,
      byteLength: bytes.byteLength,
      ...extra,
    });
    chunks.push(bytes);
    length += gap + bytes.byteLength;
    return views.length - 1;
  };
  const renumber = new Map();
  for (const i of order) {
    const bv = json.bufferViews[i];
    const { buffer, byteOffset, byteLength, ...extra } = bv;
    renumber.set(
      i,
      put(bin.subarray(byteOffset || 0, (byteOffset || 0) + byteLength), extra),
    );
  }
  for (const [o, k] of refs) o[k] = renumber.get(o[k]);
  const sparse = parts.map((bytes) => put(bytes));
  for (const acc of json.accessors)
    if (acc.sparse)
      for (const x of [acc.sparse.indices, acc.sparse.values])
        if (x.bufferView < 0) x.bufferView = sparse[-1 - x.bufferView];
  json.bufferViews = views;
  json.buffers = [{ byteLength: length }];
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (text.length % 4)) % 4;
  const binPad = (4 - (length % 4)) % 4;
  const total = 12 + 8 + text.length + jsonPad + 8 + length + binPad;
  const out = new Uint8Array(total);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true);
  o.setUint32(4, 2, true);
  o.setUint32(8, total, true);
  o.setUint32(12, text.length + jsonPad, true);
  o.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + text.length + jsonPad);
  let p = 20 + text.length + jsonPad;
  o.setUint32(p, length + binPad, true);
  o.setUint32(p + 4, 0x004e4942, true);
  p += 8;
  for (const c of chunks) {
    out.set(c, p);
    p += c.byteLength;
  }
  return out.buffer;
}

/** `fn` run with the model's cameras put in as glTF cameras: where each
    is, looking where it looks, its lens's angle on its frame. */
async function withCameras(root, fn) {
  const cams = camerasOf(root).map((c) => {
    const ratio = ratioOf(c.frame);
    const cam = new PerspectiveCamera(
      verticalAngle(c.lens, ratio),
      ratio,
      0.01,
      1000,
    );
    cam.name = c.name;
    cam.position.fromArray(c.position);
    cam.lookAt(new Vector3(...c.target));
    return cam;
  });
  for (const c of cams) root.add(c);
  try {
    return await fn();
  } finally {
    for (const c of cams) root.remove(c);
  }
}

/** Whether this browser writes WebP pictures (Safari's canvas writes PNG
    instead). */
let webpOk = null;
export const writesWebp = () =>
  (webpOk ??=
    typeof document !== 'undefined' &&
    document
      .createElement('canvas')
      .toDataURL('image/webp')
      .startsWith('data:image/webp'));

/** Each of `doc`'s textures written again as WebP (lossy, 0.82: about a
    JPEG's look in a fraction of its bytes, its alpha kept), where that's
    the smaller; its pixels as they are (no colour conversion, not
    premultiplied: a normal map's numbers stay its own). How many were. */
async function webpTextures(doc, quality = 0.82) {
  let n = 0;
  for (const t of doc.getRoot().listTextures()) {
    const was = t.getImage();
    if (
      !was ||
      t.getMimeType() === 'image/webp' ||
      t.getMimeType() === 'image/ktx2'
    )
      continue;
    try {
      const bitmap = await createImageBitmap(
        new Blob([was], { type: t.getMimeType() }),
        { colorSpaceConversion: 'none', premultiplyAlpha: 'none' },
      );
      const c = document.createElement('canvas');
      c.width = bitmap.width;
      c.height = bitmap.height;
      c.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close?.();
      const blob = await new Promise((ok) =>
        c.toBlob(ok, 'image/webp', quality),
      );
      if (blob?.type !== 'image/webp' || blob.size >= was.byteLength) continue;
      t.setImage(new Uint8Array(await blob.arrayBuffer())).setMimeType(
        'image/webp',
      );
      if (t.getURI()) t.setURI(t.getURI().replace(/\.\w+$/, '.webp'));
      n++;
    } catch {
      /* this one stays as it was */
    }
  }
  return n;
}

/** A GLB run through glTF-Transform (loaded only when it's needed).
    `bare`: without the look, cameras and interactions in its extras (its
    code has them: codeGlb). */
async function transformGlb(bytes, preset, { bare = false } = {}) {
  const [
    { PropertyType, WebIO },
    { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRTextureBasisu },
    fn,
    { MeshoptEncoder },
  ] = await Promise.all([
    import('@gltf-transform/core'),
    import('@gltf-transform/extensions'),
    import('@gltf-transform/functions'),
    import('meshoptimizer'),
  ]);
  const lean = preset === 'code';
  await MeshoptEncoder.ready;
  const io = new WebIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.readBinary(new Uint8Array(bytes));
  // Each part's own material kept, though another's looks the same: its
  // video, its web page, a state's colour or glow are its alone. (So
  // quantizing's own clean-up, which merges them, is done here without.)
  // (Code's keeps its empty parts: an emitter is one, its particles run there.)
  const steps = [
    fn.dedup({
      propertyTypes: [
        PropertyType.ACCESSOR,
        PropertyType.MESH,
        PropertyType.TEXTURE,
        PropertyType.SKIN,
      ],
    }),
    fn.prune({ keepLeaves: preset === 'code' }),
  ];
  const tidy = [
    fn.prune({
      propertyTypes: [PropertyType.ACCESSOR, PropertyType.SKIN],
      keepAttributes: true,
      keepIndices: true,
      keepLeaves: true,
      keepSolidTextures: true,
    }),
    fn.dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.SKIN] }),
  ];
  if (preset === 'web')
    steps.push(
      fn.meshopt({ encoder: MeshoptEncoder, level: 'medium', cleanup: false }),
      ...tidy,
    );
  // Code's: compressed as the web's, but with its points left as they are,
  // so no part's place, turn or size changes (meshopt's quantizing moves
  // each mesh's into its node, and a state, which sets them, would undo it).
  const kept = /^(NORMAL|TANGENT|TEXCOORD|COLOR|JOINTS|WEIGHTS)(_\d+)?$/;
  if (lean)
    steps.push(
      fn.reorder({ encoder: MeshoptEncoder, target: 'size' }),
      fn.quantize({ pattern: kept, patternTargets: kept, cleanup: false }),
      ...tidy,
    );

  // Plain float points (no quantization), which every engine's importer
  // reads, and instances as nodes.
  if (preset === 'game')
    steps.push(fn.dequantize(), fn.resample(), fn.uninstance());
  await doc.transform(...steps);
  if (lean)
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({
        method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
      });
  if (preset === 'web' || lean) {
    // A page's maps as KTX2 (KHR_texture_basisu: compressed on the GPU,
    // ktx2.js), where they're large enough to be worth it; the rest as
    // WebP (EXT_texture_webp, which three reads), where the browser writes
    // it and it's the smaller.
    const made =
      typeof document === 'undefined'
        ? 0
        : await import('./ktx2.js')
            .then((m) => m.ktx2Textures(doc))
            .catch(() => 0);
    if (made) doc.createExtension(KHRTextureBasisu).setRequired(true);
    if (writesWebp() && (await webpTextures(doc)))
      doc.createExtension(EXTTextureWebP).setRequired(true);
  }
  if (bare)
    for (const p of [
      ...doc.getRoot().listScenes(),
      ...doc.getRoot().listNodes(),
    ]) {
      // (And what code or a page grew it from, which only the editor reads.)
      const { fil, build, built, grown, ...rest } = p.getExtras() || {};
      if ([fil, build, built, grown].some((v) => v !== undefined))
        p.setExtras(rest);
    }
  return io.writeBinary(doc);
}

/** The model its code loads (Export › Code, codeExport.js): a GLB for the
    web (compressed, its parts where they are; textures up to 2048 px,
    KTX2 where they're large)
    without the look, cameras and interactions its code has. With `part` (an object in it), that part
    alone: every mesh outside it left out, and the motions that move
    nothing of it. { bytes, clips (the motions' names) }. */
export async function codeGlb(
  root,
  animations = [],
  { part = null, atRest = (fn) => fn() } = {},
) {
  const hidden = [];
  const clips = clipsFor(root, animations, part);
  if (part && part !== root)
    root.traverse((o) => {
      // (A mesh it's inside stays, or it would go with it.)
      if (
        o.isMesh &&
        o.visible &&
        !within(o, part) &&
        !within(part.parent, o)
      ) {
        o.visible = false;
        hidden.push(o);
      }
    });
  try {
    const bytes = await atRest(() =>
      exportGlb(root, clips, { maxTextureSize: 2048 }),
    );
    return {
      bytes: new Uint8Array(await transformGlb(bytes, 'code', { bare: true })),
      clips: clips.map((c) => c.name),
    };
  } finally {
    for (const o of hidden) o.visible = true;
  }
}
// Whether `o` is `top` or inside it.
const within = (o, top) => {
  for (let x = o; x; x = x.parent) if (x === top) return true;
  return false;
};
/** The motions of `animations` that move part `part` (anything of it, or
    a bone its skinned meshes follow); all of them for the whole model. */
export function clipsFor(root, animations = [], part = null) {
  if (!part || part === root) return animations;
  const mine = new Set();
  part.traverse((o) => {
    mine.add(o);
    if (o.isSkinnedMesh) for (const b of o.skeleton?.bones || []) mine.add(b);
  });
  return animations.filter((c) =>
    c.tracks.some((t) => {
      const { nodeName } = PropertyBinding.parseTrackName(t.name);
      const o =
        root.getObjectByName(nodeName) ||
        root.getObjectByProperty('uuid', nodeName);
      return !!o && mine.has(o);
    }),
  );
}

/** A copy of what shows, its points where they're drawn (posed, in the
    world) and its normals turned with them, for formats without skins. */
function bakedCopy(root) {
  const out = new Group();
  root.updateWorldMatrix(true, true);
  const v = new Vector3();
  const zero = new Vector3();
  const nm = new Matrix3();
  const at = new Matrix4();
  root.traverseVisible((m) => {
    if (!m.isMesh) return;
    // A scatter's mesh: each of its copies, where its matrix puts it.
    for (let c = 0; c < (m.isInstancedMesh ? m.count : 1); c++) {
      if (m.isInstancedMesh) {
        m.getMatrixAt(c, at);
        at.premultiply(m.matrixWorld);
      } else at.copy(m.matrixWorld);
      const g = m.geometry.clone();
      for (const k of ['skinIndex', 'skinWeight']) g.deleteAttribute(k);
      for (const k of Object.keys(g.morphAttributes))
        delete g.morphAttributes[k];
      const pos = m.geometry.attributes.position;
      const flat = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        (m.isInstancedMesh
          ? v.fromBufferAttribute(pos, i)
          : m.getVertexPosition(i, v)
        )
          .applyMatrix4(at)
          .toArray(flat, i * 3);
      }
      g.setAttribute('position', new BufferAttribute(flat, 3));
      const nor = m.geometry.attributes.normal;
      if (nor) {
        nm.getNormalMatrix(at);
        const n = new Float32Array(nor.count * 3);
        for (let i = 0; i < nor.count; i++) {
          v.set(nor.getX(i), nor.getY(i), nor.getZ(i));
          // A skinned mesh's normal turns with its bones, as its point moves.
          if (m.isSkinnedMesh) {
            m.applyBoneTransform(i, zero.set(0, 0, 0));
            m.applyBoneTransform(i, v).sub(zero);
          }
          v.applyMatrix3(nm)
            .normalize()
            .toArray(n, i * 3);
        }
        g.setAttribute('normal', new BufferAttribute(n, 3));
      }
      // Mirrored, its triangles face the other way once it's baked.
      if (at.determinant() < 0) {
        const ids = g.index
          ? g.index.array.slice()
          : Uint32Array.from({ length: pos.count }, (_, i) => i);
        for (let i = 0; i + 2 < ids.length; i += 3)
          [ids[i + 1], ids[i + 2]] = [ids[i + 2], ids[i + 1]];
        g.setIndex(new BufferAttribute(ids, 1));
      }
      const copy = new Mesh(g, m.material);
      copy.name = m.name;
      out.add(copy);
    }
  });
  return out;
}

/** `o` standing on the floor at the world's middle, as AR puts it where it's
    asked to, at a size it can stand in a room at (arScale). */
function onFloor(o) {
  const box = worldBox(o);
  if (box.isEmpty()) return o;
  const k = arScale(box.getSize(new Vector3()).toArray());
  const c = box.getCenter(new Vector3());
  o.scale.multiplyScalar(k);
  o.position.set(
    o.position.x - c.x * k,
    o.position.y - box.min.y * k,
    o.position.z - c.z * k,
  );
  o.updateMatrixWorld(true);
  return o;
}
/** `copy` (bakedCopy's, through usdzMeshes) as a USDZ for AR Quick Look: its
    bytes, its pictures none over `maxTextureSize`. */
async function usdzOf(copy, maxTextureSize = 2048) {
  const { USDZExporter } =
    await import('three/addons/exporters/USDZExporter.js');
  const exporter = new USDZExporter();
  // (A file with KTX2 maps: drawn out of the GPU's form.)
  if (typeof document !== 'undefined')
    exporter.setTextureUtils(
      await import('three/addons/utils/WebGLTextureUtils.js'),
    );
  return usdzFit(
    await exporter.parseAsync(copy, {
      quickLookCompatible: true,
      maxTextureSize,
    }),
    { twoSided: twoSidedOf(copy) },
  );
}

const AR_MAPS = [2048, 1024, 512];

/** Model `root` (with `animations`) as preset `preset`'s file: { blob,
    filename }. `height`: a print's height in millimetres. `atRest` runs a
    function with the model at rest (the viewport's), so a playing clip
    doesn't pose it. `merged` (for a game engine): its parts merged into one
    mesh over an atlas (merge.js) in the file only, the model as it was. */
export async function exportFor(
  preset,
  {
    root,
    animations = [],
    name = 'Model',
    height = 100,
    atRest = (fn) => fn(),
    merged = false,
    facing = null,
  },
) {
  const spec = EXPORTS[preset];
  if (!spec || !root) throw new Error('That export isn’t one there is.');
  const base =
    String(name)
      .replace(/\.glb$/i, '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim() || 'Model';
  const filename = `${base}${spec.suffix ? ` (${spec.suffix})` : ''}.${spec.ext}`;
  if (preset === 'game' && merged) {
    // A copy of it, merged (its meshes and materials shared until merged),
    // made and written at rest.
    const bytes = await atRest(() =>
      withStackColors(root, () => {
        const copy = cloneDeep(root);
        try {
          mergeStep(copy, 'all', {
            size: 2048,
            anims: animations,
            name: displayName,
            title: base,
          });
        } catch (e) {
          // (Nothing to merge: the file as it is.)
          if (!e.op) throw e;
        }
        return withCameras(copy, () =>
          exportGlb(copy, animations, { maxTextureSize: 2048 }),
        );
      }),
    );
    return {
      blob: new Blob([await transformGlb(bytes, preset)], {
        type: 'model/gltf-binary',
      }),
      filename: `${base} (game, merged).glb`,
    };
  }
  if (preset === 'glb' || preset === 'web' || preset === 'game') {
    const bytes = await atRest(() =>
      withStackColors(root, () =>
        withCameras(root, () =>
          exportGlb(root, animations, {
            maxTextureSize: preset === 'glb' ? 4096 : 2048,
          }),
        ),
      ),
    );
    const out = preset === 'glb' ? bytes : await transformGlb(bytes, preset);
    return { blob: new Blob([out], { type: 'model/gltf-binary' }), filename };
  }
  if (preset === 'ar') {
    // (Written while it wears them: the copy shares its materials.)
    const bytes = await atRest(() =>
      withStackColors(root, () =>
        withoutPartShaders(root, () => {
          const fit = usdzMeshes(onFloor(bakedCopy(root)));
          return usdzOf(fit, picturesFit(fit, AR_MAPS)[0]);
        }),
      ),
    );
    return {
      blob: new Blob([bytes], { type: 'model/vnd.usdz+zip' }),
      filename,
    };
  }
  if (preset === 'vrm') {
    // A copy, T-posed and standing on the origin facing +z (vrm.js), at rest.
    const { vrmFile } = await import('./vrm.js');
    const made = await atRest(() =>
      withStackColors(root, () =>
        withoutSettle(root, () =>
          withoutPartShaders(root, () =>
            vrmFile(root, {
              name: base,
              facing,
              exportGlb: (copy) =>
                exportGlb(copy, [], { maxTextureSize: 2048 }),
            }),
          ),
        ),
      ),
    );
    return {
      blob: new Blob([made.bytes], { type: 'model/gltf-binary' }),
      filename,
      vrm: {
        height: made.height,
        scaled: made.scaled,
        bones: made.bones.length,
        expressions: made.expressions,
        swings: made.swings,
      },
    };
  }
  if (preset === 'fbx') {
    const { fbxFile } = await import('./fbx.js');
    const bytes = await atRest(() =>
      withStackColors(root, () =>
        withoutSettle(root, () =>
          withoutPartShaders(root, () =>
            fbxFile(root, animations, { image: textureFile, name: base }),
          ),
        ),
      ),
    );
    return {
      blob: new Blob([bytes], { type: 'application/octet-stream' }),
      filename,
    };
  }
  if (preset === 'obj') {
    const copy = await atRest(() =>
      withStackColors(root, () =>
        withoutPartShaders(root, () => bakedCopy(root)),
      ),
    );
    const files = await objFiles(copy, base);
    const { zipFiles } = await import('../designSystem.js');
    return {
      blob: new Blob([zipFiles(files)], { type: 'application/zip' }),
      filename,
    };
  }
  // Print: Z up as slicers have it, standing on the bed, `height` mm tall.
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const copy = await atRest(() =>
    withoutPartShaders(root, () => bakedCopy(root)),
  );
  const box = worldBox(copy);
  const tall = Math.max(box.max.y - box.min.y, 1e-6);
  const mm = Math.min(2000, Math.max(5, Number(height) || 100));
  const k = mm / tall;
  const centre = box.getCenter(new Vector3());
  const stand = new Group();
  stand.add(copy);
  copy.position.set(-centre.x, -box.min.y, -centre.z);
  stand.scale.setScalar(k);
  stand.rotation.x = Math.PI / 2;
  stand.updateMatrixWorld(true);
  const view = new STLExporter().parse(stand, { binary: true });
  return {
    blob: new Blob([view.buffer || view], { type: 'model/stl' }),
    filename: filename.replace(/\.stl$/, ` ${mm} mm.stl`),
  };
}

/** The files of an OBJ of `copy` (bakedCopy's: meshes in the world),
    named `base`: { '<base>.obj', '<base>.mtl', 'textures/<n>.png' }. Each
    material once, its colour, opacity and base colour map; each mesh's
    groups use their own. A glTF texture's rows run from the top, so its
    UVs are turned up the way OBJ has them. `png` draws a texture's picture
    as PNG bytes (a canvas, here). */
export async function objFiles(copy, base, png = texturePng) {
  const mats = new Map();
  const files = {};
  const lines = [`# ${base}, from Fil's 3D editor`, `mtllib ${base}.mtl`];
  const mtl = [`# ${base}, from Fil's 3D editor`];
  const safe = (s) =>
    String(s || '')
      .replace(/[^\w-]+/g, '_')
      .slice(0, 40);
  const nameOf = async (m) => {
    if (mats.has(m)) return mats.get(m);
    const name = `m${mats.size}${m?.name ? `_${safe(m.name)}` : ''}`;
    mats.set(m, name);
    const c = m?.color
      ? m.color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace)
      : null;
    mtl.push(
      '',
      `newmtl ${name}`,
      `Kd ${c ? [c.r, c.g, c.b].map((x) => x.toFixed(4)).join(' ') : '0.8 0.8 0.8'}`,
      'Ka 0 0 0',
      'Ks 0.04 0.04 0.04',
      `d ${m?.opacity ?? 1}`,
    );
    const t = m?.map;
    const bytes = t?.image ? await png(t).catch(() => null) : null;
    if (bytes) {
      const file = `textures/${mats.size - 1}.png`;
      files[file] = bytes;
      mtl.push(`map_Kd ${file}`);
    }
    return name;
  };
  let v0 = 1;
  let n = 0;
  const meshes = [];
  copy.traverse(
    (o) => o.isMesh && o.geometry?.attributes.position && meshes.push(o),
  );
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // UVs up, as OBJ has them, when its map's rows run from the top.
    const flip = list.some((m) => m?.map && m.map.flipY === false);
    lines.push(`o ${safe(mesh.name) || `part_${++n}`}`);
    for (let i = 0; i < pos.count; i++)
      lines.push(`v ${pos.getX(i)} ${pos.getY(i)} ${pos.getZ(i)}`);
    if (uv)
      for (let i = 0; i < uv.count; i++)
        lines.push(`vt ${uv.getX(i)} ${flip ? 1 - uv.getY(i) : uv.getY(i)}`);
    if (nor)
      for (let i = 0; i < nor.count; i++)
        lines.push(`vn ${nor.getX(i)} ${nor.getY(i)} ${nor.getZ(i)}`);
    const count = g.index ? g.index.count : pos.count;
    const at = (i) => (g.index ? g.index.getX(i) : i);
    const groups = g.groups.length
      ? g.groups
      : [{ start: 0, count, materialIndex: 0 }];
    for (const gr of groups) {
      lines.push(`usemtl ${await nameOf(list[gr.materialIndex] || list[0])}`);
      for (
        let i = gr.start;
        i + 2 < Math.min(count, gr.start + gr.count);
        i += 3
      ) {
        const f = [at(i), at(i + 1), at(i + 2)].map((k) => {
          const x = k + v0;
          return uv && nor
            ? `${x}/${x}/${x}`
            : uv
              ? `${x}/${x}`
              : nor
                ? `${x}//${x}`
                : `${x}`;
        });
        lines.push(`f ${f.join(' ')}`);
      }
    }
    v0 += pos.count;
  }
  files[`${base}.obj`] = lines.join('\n') + '\n';
  files[`${base}.mtl`] = mtl.join('\n') + '\n';
  return files;
}
/** Texture `t`'s picture as PNG bytes, as it's stored (its rows from the top). */
async function texturePng(t) {
  const img = t.image;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Texture `t`'s picture as a file for an FBX's `slot`: { bytes, ext }, a
    PNG where any of it shows through or it's a normal map (kept exact),
    else a JPEG; for metalness or roughness, grey from glTF's blue or green
    times material `m`'s own; at most `most` pixels across; null for a
    picture it can't draw. */
export async function textureFile(
  t,
  slot = 'DiffuseColor',
  m = null,
  most = 4096,
) {
  const img = t?.image;
  const w = img?.width || img?.videoWidth;
  const h = img?.height || img?.videoHeight;
  if (!w || !h || typeof document === 'undefined') return null;
  const k = Math.min(1, most / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  try {
    g.drawImage(img, 0, 0, c.width, c.height);
  } catch {
    return null;
  }
  const grey =
    slot === 'ReflectionFactor'
      ? [2, m?.metalness ?? 1]
      : slot === 'ShininessExponent'
        ? [1, m?.roughness ?? 1]
        : null;
  if (grey) {
    const d = g.getImageData(0, 0, c.width, c.height);
    const [ch, k] = grey;
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.round(d.data[i + ch] * k);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
  }
  let clear = slot === 'NormalMap';
  if (!clear && !grey) {
    const px = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < px.length; i += 4 * 61)
      if (px[i] < 255) ((clear = true), (i = px.length));
  }
  const blob = await new Promise((ok) =>
    c.toBlob(ok, clear ? 'image/png' : 'image/jpeg', 0.92),
  );
  return blob
    ? {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        ext: clear ? 'png' : 'jpg',
      }
    : null;
}

/** Saves `blob` to the computer as `filename`. */
export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
