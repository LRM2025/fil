import { Euler, Matrix4, PropertyBinding, Quaternion, Vector3 } from 'three';

/* The scene as an FBX, made here rather than by Tripo (whose converter
   leaves a sent model's motions out): binary FBX 7.4, as Blender's own
   exporter writes it, so Blender, Maya, 3ds Max, Unity, Unreal and Mixamo
   read it. In it:
   - every part that shows, in its place in the hierarchy (bones as
     LimbNodes, meshes, the rest as Nulls), in metres with Y up
   - meshes with their normals, UVs and materials (colour, opacity,
     emission, roughness and metalness as FBX's classic material says
     them, which Blender reads back as they were: colours linear, as
     Blender writes them), and their colour, normal and emission maps
     inside the file
   - skinned meshes with their skin (a cluster per bone with its weights
     and bind matrices) and a bind pose
   - every motion as a take (an animation stack), each bone's or part's
     moves sampled at 30 frames a second
   Blend shapes and cameras aren't in it yet. Pure but for `image` (a
   texture's picture as file bytes, the browser's) and `deflate` (zlib, to
   pack long arrays), so tests read what it writes. */

const KTIME = 46186158000;
export const FBX_FPS = 30;
const SEP = '\x00\x01';
const enc = new TextEncoder();
const bytesOf = (a) => Uint8Array.from(a);
const HEAD = bytesOf([...enc.encode('Kaydara FBX Binary  '), 0x00, 0x1a, 0x00]);
// The ids Blender writes, which Autodesk's SDK reads the file by.
const FILE_ID = bytesOf([
  0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2, 0xbf, 0xc8, 0xb0, 0x2a, 0xa9,
  0x2b, 0xfc, 0xf1,
]);
const FOOT_ID = bytesOf([
  0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c,
  0xf7, 0x26, 0x7e,
]);
const FOOT_END = bytesOf([
  0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75,
  0x8f, 0x29, 0x0b,
]);
const TIME_ID = '1970-01-01 10:00:00:000';
const ALWAYS_SENTINEL = new Set(['AnimationStack', 'AnimationLayer']);
// Arrays longer than this many bytes are packed (zlib).
const PACK_FROM = 256;

/* ---------- the file's records ---------- */

const I = (v) => ({ t: 'I', v });
const D = (v) => ({ t: 'D', v });
const L = (v) => ({ t: 'L', v: BigInt(v) });
const C = (v) => ({ t: 'C', v: v ? 1 : 0 });
const S = (v) => ({ t: 'S', v: enc.encode(String(v)) });
const R = (v) => ({ t: 'R', v });
const ints = (v) => ({
  t: 'i',
  v: v instanceof Int32Array ? v : Int32Array.from(v),
});
const doubles = (v) => ({
  t: 'd',
  v: v instanceof Float64Array ? v : Float64Array.from(v),
});
const floats = (v) => ({
  t: 'f',
  v: v instanceof Float32Array ? v : Float32Array.from(v),
});
const longs = (v) => ({
  t: 'l',
  v: v instanceof BigInt64Array ? v : BigInt64Array.from(v, BigInt),
});
const N = (name, props = [], kids = []) => ({
  name,
  props,
  kids: kids.filter(Boolean),
});
const P = (name, type, sub, flags, ...vals) =>
  N('P', [S(name), S(type), S(sub), S(flags), ...vals]);
const OO = (child, parent) => N('C', [S('OO'), L(child), L(parent)]);
const OP = (child, parent, prop) =>
  N('C', [S('OP'), L(child), L(parent), S(prop)]);
const matrix = (m) => doubles(m.elements);

const propSize = (p) =>
  p.t === 'C'
    ? 2
    : p.t === 'Y'
      ? 3
      : p.t === 'I' || p.t === 'F'
        ? 5
        : p.t === 'D' || p.t === 'L'
          ? 9
          : p.t === 'S' || p.t === 'R'
            ? 5 + p.v.length
            : 13 + (p.z ? p.z.length : p.v.byteLength);

/** Each record's size in bytes (`size`), its children's first: as the
    file has them, a list of children ends in an empty record, and so does
    a record with neither values nor children that isn't its list's last. */
function measure(n, last) {
  n.nameBytes = enc.encode(n.name);
  let s = 13 + n.nameBytes.length;
  for (const p of n.props) s += propSize(p);
  n.sentinel =
    n.kids.length > 0 ||
    (!n.props.length && !last) ||
    ALWAYS_SENTINEL.has(n.name);
  n.kids.forEach((k, i) => (s += measure(k, i === n.kids.length - 1)));
  if (n.sentinel) s += 13;
  return (n.size = s);
}

/** The records `top` as an FBX file's bytes. */
export function encodeFbx(top, version = 7400) {
  let body = 0;
  top.forEach((n, i) => (body += measure(n, i === top.length - 1)));
  const before = HEAD.length + 4 + body + 13 + FOOT_ID.length + 4;
  const pad = ((before + 15) & ~15) - before || 16;
  const out = new Uint8Array(before + pad + 4 + 120 + FOOT_END.length);
  const dv = new DataView(out.buffer);
  let o = 0;
  const put = (b) => {
    out.set(b, o);
    o += b.length;
  };
  const u32 = (v) => (dv.setUint32(o, v, true), (o += 4));
  const write = (n) => {
    const end = o + n.size;
    u32(end);
    u32(n.props.length);
    u32(n.props.reduce((a, p) => a + propSize(p), 0));
    out[o++] = n.nameBytes.length;
    put(n.nameBytes);
    for (const p of n.props) {
      out[o++] = p.t.charCodeAt(0);
      if (p.t === 'C') out[o++] = p.v;
      else if (p.t === 'I') (dv.setInt32(o, p.v, true), (o += 4));
      else if (p.t === 'D') (dv.setFloat64(o, p.v, true), (o += 8));
      else if (p.t === 'L') (dv.setBigInt64(o, p.v, true), (o += 8));
      else if (p.t === 'S' || p.t === 'R') (u32(p.v.length), put(p.v));
      else {
        u32(p.v.length);
        u32(p.z ? 1 : 0);
        const raw =
          p.z || new Uint8Array(p.v.buffer, p.v.byteOffset, p.v.byteLength);
        u32(raw.length);
        put(raw);
      }
    }
    for (const k of n.kids) write(k);
    if (n.sentinel) o += 13;
    if (o !== end)
      throw new Error(
        `The FBX's ${n.name} record came out ${o - end} bytes off.`,
      );
  };
  put(HEAD);
  u32(version);
  for (const n of top) write(n);
  o += 13;
  put(FOOT_ID);
  o += 4 + pad;
  u32(version);
  o += 120;
  put(FOOT_END);
  return out;
}

/** Packs `top`'s long arrays with `deflate` (bytes → zlib bytes). */
async function pack(top, deflate) {
  if (!deflate) return;
  const jobs = [];
  const walk = (n) => {
    for (const p of n.props)
      if ('ifdl'.includes(p.t) && p.v.byteLength > PACK_FROM)
        jobs.push(
          Promise.resolve(
            deflate(new Uint8Array(p.v.buffer, p.v.byteOffset, p.v.byteLength)),
          ).then((z) => {
            if (z && z.length < p.v.byteLength) p.z = z;
          }),
        );
    n.kids.forEach(walk);
  };
  top.forEach(walk);
  await Promise.all(jobs);
}

/** zlib in the browser (CompressionStream's 'deflate' is zlib's format). */
export async function browserDeflate(bytes) {
  if (typeof CompressionStream !== 'function') return null;
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ---------- the scene ---------- */

const deg = (r) => (r * 180) / Math.PI;
const clean = (s, fallback) =>
  String(s || fallback)
    .replace(/[\x00\x01]/g, '_')
    .slice(0, 200) || fallback;
// A material's pictures, by the FBX property each goes on (Blender reads
// ReflectionFactor's as metalness and ShininessExponent's as roughness:
// glTF's metal-rough picture, grey from its blue and green).
const MAP_SLOTS = [
  ['map', 'DiffuseColor'],
  ['normalMap', 'NormalMap'],
  ['emissiveMap', 'EmissiveColor'],
  ['metalnessMap', 'ReflectionFactor'],
  ['roughnessMap', 'ShininessExponent'],
];

/** `q` as FBX's XYZ rotation (each axis in turn: three's 'ZYX'), in
    degrees, as near `prev` as it can be (a turn's other way of writing it,
    and whole turns), so a motion's curves don't jump. */
function eulerNear(q, prev, e = new Euler()) {
  e.setFromQuaternion(q, 'ZYX');
  const a = [deg(e.x), deg(e.y), deg(e.z)];
  if (!prev) return a;
  const b = [a[0] + 180, 180 - a[1], a[2] + 180];
  const near = (v) =>
    v.map((x, i) => x - 360 * Math.round((x - prev[i]) / 360));
  const [na, nb] = [near(a), near(b)];
  const off = (v) => v.reduce((s, x, i) => s + Math.abs(x - prev[i]), 0);
  return off(nb) < off(na) ? nb : na;
}

/** Model `root` (an Object3D or a Scene) with `animations` (three's
    clips) as an FBX file's bytes. `image(texture, slot, material)` gives
    a texture's picture as { bytes, ext } (or null to leave it out), `slot`
    its use (DiffuseColor, NormalMap, EmissiveColor, or ReflectionFactor
    and ShininessExponent: grey metalness and roughness); `deflate` packs
    long arrays (null leaves them as they are). */
export async function fbxFile(
  root,
  animations = [],
  {
    image = null,
    deflate = browserDeflate,
    name = 'Model',
    creator = "Fil's 3D editor",
    now = new Date(),
  } = {},
) {
  root.updateMatrixWorld(true);
  let next = 1000000;
  const id = () => next++;
  const objects = [];
  const conns = [];
  const models = new Map();
  const meshes = [];
  const add = (o, parent, kind, local = null) => {
    const mid = id();
    const p = new Vector3();
    const q = new Quaternion();
    const s = new Vector3();
    if (local) local.decompose(p, q, s);
    else (p.copy(o.position), q.copy(o.quaternion), s.copy(o.scale));
    const r = eulerNear(q, null);
    objects.push(
      N(
        'Model',
        [L(mid), S(clean(o.name, kind) + SEP + 'Model'), S(kind)],
        [
          N('Version', [I(232)]),
          N(
            'Properties70',
            [],
            [
              P(
                'Lcl Translation',
                'Lcl Translation',
                '',
                'A',
                D(p.x),
                D(p.y),
                D(p.z),
              ),
              P(
                'Lcl Rotation',
                'Lcl Rotation',
                '',
                'A',
                D(r[0]),
                D(r[1]),
                D(r[2]),
              ),
              P('Lcl Scaling', 'Lcl Scaling', '', 'A', D(s.x), D(s.y), D(s.z)),
              P('DefaultAttributeIndex', 'int', 'Integer', '', I(0)),
              P('InheritType', 'enum', '', '', I(1)),
            ],
          ),
          N('Shading', [C(true)]),
          N('Culling', [S('CullingOff')]),
        ],
      ),
    );
    conns.push(OO(mid, parent));
    if (kind === 'LimbNode') {
      const aid = id();
      objects.push(
        N(
          'NodeAttribute',
          [L(aid), S(SEP + 'NodeAttribute'), S('LimbNode')],
          [
            N('Properties70', [], [P('Size', 'double', 'Number', '', D(1))]),
            N('TypeFlags', [S('Skeleton')]),
          ],
        ),
      );
      conns.push(OO(aid, mid));
    }
    return mid;
  };
  const visit = (o, parent) => {
    if (o.visible === false || o.isLight || o.isCamera) return;
    if (o.isInstancedMesh) {
      // A scatter: a Null holding a mesh for each of its copies, one geometry.
      const mid = add(o, parent, 'Null');
      models.set(o, mid);
      const m = new Matrix4();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        meshes.push([
          o,
          add({ name: `${o.name || 'Copy'} ${i + 1}` }, mid, 'Mesh', m.clone()),
        ]);
      }
    } else {
      const kind = o.isBone
        ? 'LimbNode'
        : o.isMesh && o.geometry?.attributes?.position
          ? 'Mesh'
          : 'Null';
      const mid = add(o, parent, kind);
      models.set(o, mid);
      if (kind === 'Mesh') meshes.push([o, mid]);
    }
    for (const c of o.children) visit(c, models.get(o));
  };
  if (root.isScene) for (const c of root.children) visit(c, 0);
  else visit(root, 0);

  /* Materials and their pictures, each once. */
  const mats = new Map();
  const pics = new Map();
  const picture = async (t, label, slot, m) => {
    const key = [
      t.uuid || t.name,
      slot,
      slot === 'ReflectionFactor'
        ? m?.metalness
        : slot === 'ShininessExponent'
          ? m?.roughness
          : '',
    ].join('|');
    if (pics.has(key)) return pics.get(key);
    const got = image
      ? await Promise.resolve(image(t, slot, m)).catch(() => null)
      : null;
    let tid = null;
    if (got?.bytes?.length) {
      const base = clean(
        slot === 'ReflectionFactor' || slot === 'ShininessExponent'
          ? label
          : t.name || label,
        'texture',
      );
      const file = `${base}.${got.ext || 'png'}`;
      const vid = id();
      tid = id();
      objects.push(
        N(
          'Video',
          [L(vid), S(base + SEP + 'Video'), S('Clip')],
          [
            N('Type', [S('Clip')]),
            N(
              'Properties70',
              [],
              [
                P('Path', 'KString', 'XRefUrl', '', S(file)),
                P('RelPath', 'KString', 'XRefUrl', '', S(file)),
              ],
            ),
            N('UseMipMap', [I(0)]),
            N('Filename', [S(file)]),
            N('RelativeFilename', [S(file)]),
            N('Content', [R(got.bytes)]),
          ],
        ),
        N(
          'Texture',
          [L(tid), S(base + SEP + 'Texture'), S('')],
          [
            N('Type', [S('TextureVideoClip')]),
            N('Version', [I(202)]),
            N('TextureName', [S(base + SEP + 'Texture')]),
            N('Properties70', [], [P('UseMaterial', 'bool', '', '', I(1))]),
            N('Media', [S(base + SEP + 'Video')]),
            N('FileName', [S(file)]),
            N('RelativeFilename', [S(file)]),
            N('ModelUVTranslation', [D(0), D(0)]),
            N('ModelUVScaling', [D(1), D(1)]),
            N('Texture_Alpha_Source', [S('None')]),
            N('Cropping', [I(0), I(0), I(0), I(0)]),
          ],
        ),
      );
      conns.push(OO(vid, tid));
    }
    pics.set(key, tid);
    return tid;
  };
  const material = async (m) => {
    if (mats.has(m)) return mats.get(m);
    const mid = id();
    mats.set(m, mid);
    const c = m?.color || { r: 0.8, g: 0.8, b: 0.8 };
    const e = m?.emissive || { r: 0, g: 0, b: 0 };
    const opacity = m?.transparent || m?.opacity < 1 ? (m.opacity ?? 1) : 1;
    const rough = m?.roughness ?? 0.5;
    const shine = (10 * (1 - rough)) ** 2;
    objects.push(
      N(
        'Material',
        [L(mid), S(clean(m?.name, 'Material') + SEP + 'Material'), S('')],
        [
          N('Version', [I(102)]),
          N('ShadingModel', [S('Phong')]),
          N('MultiLayer', [I(0)]),
          N(
            'Properties70',
            [],
            [
              P('DiffuseColor', 'Color', '', 'A', D(c.r), D(c.g), D(c.b)),
              P('DiffuseFactor', 'Number', '', 'A', D(1)),
              P('EmissiveColor', 'Color', '', 'A', D(e.r), D(e.g), D(e.b)),
              P(
                'EmissiveFactor',
                'Number',
                '',
                'A',
                D(m?.emissiveIntensity ?? 1),
              ),
              P('AmbientColor', 'Color', '', 'A', D(0), D(0), D(0)),
              P('SpecularColor', 'Color', '', 'A', D(1), D(1), D(1)),
              // Blender reads twice this as Principled's specular (0.5, its own).
              P('SpecularFactor', 'Number', '', 'A', D(0.25)),
              P('Shininess', 'double', 'Number', '', D(shine)),
              P('ShininessExponent', 'Number', '', 'A', D(shine)),
              P('ReflectionFactor', 'Number', '', 'A', D(m?.metalness ?? 0)),
              P('TransparencyFactor', 'Number', '', 'A', D(1 - opacity)),
              P('Opacity', 'double', 'Number', '', D(opacity)),
            ],
          ),
        ],
      ),
    );
    for (const [k, slot] of MAP_SLOTS) {
      const t = m?.[k];
      if (!t?.isTexture) continue;
      const tid = await picture(
        t,
        `${clean(m?.name, 'Material')} ${slot}`,
        slot,
        m,
      );
      if (tid) conns.push(OP(tid, mid, slot));
    }
    return mid;
  };

  /* Each mesh's geometry (shared by a scatter's copies), skin and pose. */
  const geoms = new Map();
  const pose = new Map();
  for (const [mesh, mid] of meshes) {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const used = [...new Set(list.filter(Boolean))];
    for (const m of used) conns.push(OO(await material(m), mid));
    if (geoms.has(mesh)) {
      conns.push(OO(geoms.get(mesh), mid));
      continue;
    }
    const gid = id();
    geoms.set(mesh, gid);
    conns.push(OO(gid, mid));
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const verts = new Float64Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++)
      ((verts[3 * i] = pos.getX(i)),
        (verts[3 * i + 1] = pos.getY(i)),
        (verts[3 * i + 2] = pos.getZ(i)));
    const count = g.index ? g.index.count : pos.count;
    const at = (i) => (g.index ? g.index.getX(i) : i);
    const groups = g.groups.length
      ? g.groups
      : [{ start: 0, count, materialIndex: 0 }];
    const tri = [];
    const triMat = [];
    for (const gr of groups) {
      const which = Math.max(
        0,
        used.indexOf(list[gr.materialIndex] || list[0]),
      );
      for (
        let i = gr.start;
        i + 2 < Math.min(count, gr.start + gr.count);
        i += 3
      )
        (tri.push(at(i), at(i + 1), at(i + 2)), triMat.push(which));
    }
    const pvi = Int32Array.from(tri, (v, i) => (i % 3 === 2 ? -v - 1 : v));
    // A glTF picture's rows run from the top: FBX's UVs go up.
    const flip = list.some(
      (m) =>
        m && MAP_SLOTS.some(([k]) => m[k]?.isTexture && m[k].flipY === false),
    );
    const layers = [];
    const kids = [
      N('Properties70'),
      N('GeometryVersion', [I(124)]),
      N('Vertices', [doubles(verts)]),
      N('PolygonVertexIndex', [ints(pvi)]),
    ];
    if (nor) {
      const n = new Float64Array(tri.length * 3);
      tri.forEach(
        (v, i) => (
          (n[3 * i] = nor.getX(v)),
          (n[3 * i + 1] = nor.getY(v)),
          (n[3 * i + 2] = nor.getZ(v))
        ),
      );
      kids.push(
        N(
          'LayerElementNormal',
          [I(0)],
          [
            N('Version', [I(101)]),
            N('Name', [S('')]),
            N('MappingInformationType', [S('ByPolygonVertex')]),
            N('ReferenceInformationType', [S('Direct')]),
            N('Normals', [doubles(n)]),
          ],
        ),
      );
      layers.push('LayerElementNormal');
    }
    if (uv) {
      const u = new Float64Array(uv.count * 2);
      for (let i = 0; i < uv.count; i++)
        ((u[2 * i] = uv.getX(i)),
          (u[2 * i + 1] = flip ? 1 - uv.getY(i) : uv.getY(i)));
      kids.push(
        N(
          'LayerElementUV',
          [I(0)],
          [
            N('Version', [I(101)]),
            N('Name', [S('UVMap')]),
            N('MappingInformationType', [S('ByPolygonVertex')]),
            N('ReferenceInformationType', [S('IndexToDirect')]),
            N('UV', [doubles(u)]),
            N('UVIndex', [ints(tri)]),
          ],
        ),
      );
      layers.push('LayerElementUV');
    }
    const same = used.length <= 1;
    kids.push(
      N(
        'LayerElementMaterial',
        [I(0)],
        [
          N('Version', [I(101)]),
          N('Name', [S('')]),
          N('MappingInformationType', [S(same ? 'AllSame' : 'ByPolygon')]),
          N('ReferenceInformationType', [S('IndexToDirect')]),
          N('Materials', [ints(same ? [0] : triMat)]),
        ],
      ),
    );
    layers.push('LayerElementMaterial');
    kids.push(
      N(
        'Layer',
        [I(0)],
        [
          N('Version', [I(100)]),
          ...layers.map((t) =>
            N('LayerElement', [], [N('Type', [S(t)]), N('TypedIndex', [I(0)])]),
          ),
        ],
      ),
    );
    objects.push(
      N(
        'Geometry',
        [L(gid), S(clean(mesh.name, 'Mesh') + SEP + 'Geometry'), S('Mesh')],
        kids,
      ),
    );

    if (
      mesh.isSkinnedMesh &&
      mesh.skeleton &&
      g.attributes.skinIndex &&
      g.attributes.skinWeight
    ) {
      const skin = id();
      objects.push(
        N(
          'Deformer',
          [L(skin), S(clean(mesh.name, 'Mesh') + SEP + 'Deformer'), S('Skin')],
          [N('Version', [I(101)]), N('Link_DeformAcuracy', [D(50)])],
        ),
      );
      conns.push(OO(skin, gid));
      const { bones, boneInverses } = mesh.skeleton;
      const si = g.attributes.skinIndex;
      const sw = g.attributes.skinWeight;
      const each = bones.map(() => ({ at: [], w: [] }));
      for (let v = 0; v < pos.count; v++)
        for (let k = 0; k < si.itemSize; k++) {
          const w = sw.getComponent(v, k);
          const b = si.getComponent(v, k);
          if (w > 0 && each[b]) (each[b].at.push(v), each[b].w.push(w));
        }
      // Where the mesh was bound, carried to where it is now: three keeps
      // the bind matrices in the world as it was then (the editor has
      // moved the model since, centring it), FBX in the scene as it is.
      const moved = mesh.matrixWorld
        .clone()
        .multiply(mesh.bindMatrix.clone().invert());
      // And set where its root bone stands now: any one matrix before all
      // of a skin's bind matrices (the bones' and the mesh's) skins it the
      // same, and a skeleton bound at another scale (KayKit's at 2.18)
      // would otherwise come into Blender, which takes a bone's rest from
      // its bind matrix without its scale, shrunk and out of place.
      const top = bones.findIndex((b) => !b.parent?.isBone && models.has(b));
      const align =
        top < 0
          ? new Matrix4()
          : bones[top].matrixWorld
              .clone()
              .multiply(boneInverses[top])
              .multiply(moved.clone().invert());
      const bound = align.clone().multiply(mesh.matrixWorld);
      // The skeleton's holder (its root bone's parent) where it is: Blender
      // takes it as where the armature was at binding, and otherwise
      // reads a holder inside another part (KayKit's Rig in its Knight) as
      // if at the scene's origin.
      const holder =
        top < 0
          ? new Matrix4()
          : bones[top].parent?.matrixWorld.clone() || new Matrix4();
      bones.forEach((bone, b) => {
        const bm = models.get(bone);
        if (bm == null) return;
        // The bone where it was bound (three's inverse, inverted), now.
        const link = align
          .clone()
          .multiply(moved)
          .multiply(boneInverses[b].clone().invert());
        if (!pose.has(bm)) pose.set(bm, link);
        if (!each[b].at.length) return;
        const cid = id();
        objects.push(
          N(
            'Deformer',
            [
              L(cid),
              S(clean(bone.name, 'Bone') + SEP + 'SubDeformer'),
              S('Cluster'),
            ],
            [
              N('Version', [I(100)]),
              N('UserData', [S(''), S('')]),
              N('Indexes', [ints(each[b].at)]),
              N('Weights', [doubles(each[b].w)]),
              N('Transform', [matrix(link.clone().invert().multiply(bound))]),
              N('TransformLink', [matrix(link)]),
              N('TransformAssociateModel', [matrix(holder)]),
            ],
          ),
        );
        conns.push(OO(cid, skin), OO(bm, cid));
      });
      pose.set(mid, bound);
    }
  }
  if (pose.size) {
    const pid = id();
    objects.push(
      N(
        'Pose',
        [L(pid), S(SEP + 'Pose'), S('BindPose')],
        [
          N('Type', [S('BindPose')]),
          N('Version', [I(100)]),
          N('NbPoseNodes', [I(pose.size)]),
          ...[...pose].map(([node, m]) =>
            N('PoseNode', [], [N('Node', [L(node)]), N('Matrix', [matrix(m)])]),
          ),
        ],
      ),
    );
  }

  /* Its motions: a take each, sampled at FBX_FPS. */
  const takes = [];
  let stop = 0;
  const seen = new Set();
  const e = new Euler();
  const q = new Quaternion();
  for (const clip of animations) {
    const byNode = new Map();
    for (const track of clip.tracks) {
      const parsed = PropertyBinding.parseTrackName(track.name);
      const node = PropertyBinding.findNode(root, parsed.nodeName);
      const ch = { position: 'T', quaternion: 'R', scale: 'S' }[
        parsed.propertyName
      ];
      if (!ch || !node || !models.has(node)) continue;
      if (!byNode.has(node)) byNode.set(node, {});
      byNode.get(node)[ch] = track;
    }
    if (!byNode.size) continue;
    let take = clean(clip.name, 'Take');
    for (let n = 2; seen.has(take); n++)
      take = `${clean(clip.name, 'Take')} ${n}`;
    seen.add(take);
    const frames = Math.max(
      1,
      Math.round(Math.max(0, clip.duration) * FBX_FPS),
    );
    const end = Math.round((frames / FBX_FPS) * KTIME);
    stop = Math.max(stop, end);
    const sid = id();
    const lid = id();
    objects.push(
      N(
        'AnimationStack',
        [L(sid), S(take + SEP + 'AnimStack'), S('')],
        [
          N(
            'Properties70',
            [],
            [
              P('LocalStart', 'KTime', 'Time', '', L(0)),
              P('LocalStop', 'KTime', 'Time', '', L(end)),
              P('ReferenceStart', 'KTime', 'Time', '', L(0)),
              P('ReferenceStop', 'KTime', 'Time', '', L(end)),
            ],
          ),
        ],
      ),
      N('AnimationLayer', [L(lid), S('BaseLayer' + SEP + 'AnimLayer'), S('')]),
    );
    conns.push(OO(lid, sid));
    takes.push(
      N(
        'Take',
        [S(take)],
        [
          N('FileName', [S(`${take}.tak`)]),
          N('LocalTime', [L(0), L(end)]),
          N('ReferenceTime', [L(0), L(end)]),
        ],
      ),
    );
    const times = Array.from({ length: frames + 1 }, (_, f) =>
      Math.min(clip.duration, f / FBX_FPS),
    );
    for (const [node, chans] of byNode) {
      for (const [ch, track] of Object.entries(chans)) {
        const interp = track.createInterpolant();
        const axes = [
          new Float32Array(times.length),
          new Float32Array(times.length),
          new Float32Array(times.length),
        ];
        let prev = null;
        times.forEach((t, f) => {
          const v = interp.evaluate(t);
          const xyz =
            ch === 'R'
              ? (prev = eulerNear(q.fromArray(v).normalize(), prev, e))
              : [v[0], v[1], v[2]];
          for (let a = 0; a < 3; a++) axes[a][f] = xyz[a];
        });
        const cn = id();
        objects.push(
          N(
            'AnimationCurveNode',
            [L(cn), S(ch + SEP + 'AnimCurveNode'), S('')],
            [
              N(
                'Properties70',
                [],
                ['X', 'Y', 'Z'].map((a, i) =>
                  P(`d|${a}`, 'Number', '', 'A', D(axes[i][0])),
                ),
              ),
            ],
          ),
        );
        conns.push(
          OO(cn, lid),
          OP(
            cn,
            models.get(node),
            { T: 'Lcl Translation', R: 'Lcl Rotation', S: 'Lcl Scaling' }[ch],
          ),
        );
        // A move that doesn't move is one key; a channel's three curves
        // share their keys (some readers take the first's for all three).
        const still = axes.every((vals) =>
          vals.every((x) => Math.abs(x - vals[0]) < 1e-6),
        );
        const n = still ? 1 : times.length;
        axes.forEach((vals, i) => {
          const cid = id();
          objects.push(
            N(
              'AnimationCurve',
              [L(cid), S(SEP + 'AnimCurve'), S('')],
              [
                N('Default', [D(vals[0])]),
                N('KeyVer', [I(4008)]),
                N('KeyTime', [
                  longs(
                    times
                      .slice(0, n)
                      .map((t, f) => Math.round((f / FBX_FPS) * KTIME)),
                  ),
                ]),
                N('KeyValueFloat', [floats(still ? vals.slice(0, 1) : vals)]),
                // Linear keys, as Blender writes them.
                N('KeyAttrFlags', [ints([24836])]),
                N('KeyAttrDataFloat', [
                  floats([0, 0, 9.419963346924634e-30, 0]),
                ]),
                N('KeyAttrRefCount', [ints([n])]),
              ],
            ),
          );
          conns.push(OP(cid, cn, `d|${'XYZ'[i]}`));
        });
      }
    }
  }

  /* The file around them. */
  const counts = {};
  for (const n of objects) counts[n.name] = (counts[n.name] || 0) + 1;
  const total = 1 + objects.length;
  const file = `${clean(name, 'Model')}.fbx`;
  const top = [
    N(
      'FBXHeaderExtension',
      [],
      [
        N('FBXHeaderVersion', [I(1003)]),
        N('FBXVersion', [I(7400)]),
        N('EncryptionType', [I(0)]),
        N(
          'CreationTimeStamp',
          [],
          [
            N('Version', [I(1000)]),
            N('Year', [I(now.getUTCFullYear())]),
            N('Month', [I(now.getUTCMonth() + 1)]),
            N('Day', [I(now.getUTCDate())]),
            N('Hour', [I(now.getUTCHours())]),
            N('Minute', [I(now.getUTCMinutes())]),
            N('Second', [I(now.getUTCSeconds())]),
            N('Millisecond', [I(now.getUTCMilliseconds())]),
          ],
        ),
        N('Creator', [S(creator)]),
        N(
          'SceneInfo',
          [S('GlobalInfo' + SEP + 'SceneInfo'), S('UserData')],
          [
            N('Type', [S('UserData')]),
            N('Version', [I(100)]),
            N(
              'MetaData',
              [],
              [
                N('Version', [I(100)]),
                N('Title', [S(clean(name, 'Model'))]),
                N('Subject', [S('')]),
                N('Author', [S('')]),
                N('Keywords', [S('')]),
                N('Revision', [S('')]),
                N('Comment', [S('')]),
              ],
            ),
            N(
              'Properties70',
              [],
              [
                P('DocumentUrl', 'KString', 'Url', '', S(file)),
                P('SrcDocumentUrl', 'KString', 'Url', '', S(file)),
                P('Original', 'Compound', '', ''),
                P('Original|ApplicationVendor', 'KString', '', '', S('Fil')),
                P('Original|ApplicationName', 'KString', '', '', S(creator)),
                P('Original|ApplicationVersion', 'KString', '', '', S('1')),
                P('Original|FileName', 'KString', '', '', S(file)),
              ],
            ),
          ],
        ),
      ],
    ),
    N('FileId', [R(FILE_ID)]),
    N('CreationTime', [S(TIME_ID)]),
    N('Creator', [S(creator)]),
    N(
      'GlobalSettings',
      [],
      [
        N('Version', [I(1000)]),
        N(
          'Properties70',
          [],
          [
            P('UpAxis', 'int', 'Integer', '', I(1)),
            P('UpAxisSign', 'int', 'Integer', '', I(1)),
            P('FrontAxis', 'int', 'Integer', '', I(2)),
            P('FrontAxisSign', 'int', 'Integer', '', I(1)),
            P('CoordAxis', 'int', 'Integer', '', I(0)),
            P('CoordAxisSign', 'int', 'Integer', '', I(1)),
            P('OriginalUpAxis', 'int', 'Integer', '', I(1)),
            P('OriginalUpAxisSign', 'int', 'Integer', '', I(1)),
            // Metres: an FBX unit is this many centimetres.
            P('UnitScaleFactor', 'double', 'Number', '', D(100)),
            P('OriginalUnitScaleFactor', 'double', 'Number', '', D(100)),
            P('AmbientColor', 'ColorRGB', 'Color', '', D(0), D(0), D(0)),
            P('DefaultCamera', 'KString', '', '', S('Producer Perspective')),
            P('TimeMode', 'enum', '', '', I(6)),
            P('TimeProtocol', 'enum', '', '', I(2)),
            P('SnapOnFrameMode', 'enum', '', '', I(0)),
            P('TimeSpanStart', 'KTime', 'Time', '', L(0)),
            P('TimeSpanStop', 'KTime', 'Time', '', L(stop || KTIME)),
            P('CustomFrameRate', 'double', 'Number', '', D(FBX_FPS)),
            P('CurrentTimeMarker', 'int', 'Integer', '', I(-1)),
          ],
        ),
      ],
    ),
    N(
      'Documents',
      [],
      [
        N('Count', [I(1)]),
        N(
          'Document',
          [L(id()), S('Scene'), S('Scene')],
          [
            N(
              'Properties70',
              [],
              [
                P('SourceObject', 'object', '', ''),
                P(
                  'ActiveAnimStackName',
                  'KString',
                  '',
                  '',
                  S(
                    takes[0]
                      ? new TextDecoder().decode(takes[0].props[0].v)
                      : '',
                  ),
                ),
              ],
            ),
            N('RootNode', [L(0)]),
          ],
        ),
      ],
    ),
    N('References'),
    N(
      'Definitions',
      [],
      [
        N('Version', [I(100)]),
        N('Count', [I(total)]),
        N('ObjectType', [S('GlobalSettings')], [N('Count', [I(1)])]),
        ...Object.entries(counts).map(([type, n]) =>
          N('ObjectType', [S(type)], [N('Count', [I(n)])]),
        ),
      ],
    ),
    N('Objects', [], objects),
    N('Connections', [], conns),
    N('Takes', [], [N('Current', [S('')]), ...takes]),
  ];
  await pack(top, deflate);
  return encodeFbx(top);
}
