import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  FrontSide,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  NoColorSpace,
  PropertyBinding,
  SkinnedMesh,
  SRGBColorSpace,
  Triangle,
  Vector3,
} from 'three';
import { drawable, drawSmaller, isBitmap, listWords } from './budget.js';
import { videosOf } from './videoKinds.js';
import { websOf } from './webKinds.js';
import { statesOf } from './states.js';
import { timelinesOf } from './timeline.js';

/* Merge into one (Part tab: several parts picked, or Detail with nothing
   picked; Export › For a game engine; the agent's merge): parts joined
   into one mesh with one material, so a game engine draws them once. Their
   textures are packed into one atlas of each kind (colour, normal, metal
   and roughness with occlusion, glow), a part without a map getting a flat
   tile of its colour or values; its UVs go into its tile, with a margin of
   the texture around it so mipmaps don't bleed. A texture repeating across
   a part is drawn repeated in its tile when that's cheap; when it isn't (a
   MacBook's brushed aluminium, a tiled floor), that material is kept, and
   the parts that have it join one mesh of their own with their UVs.

   What can't join is left as it is, said why: rigged parts join only those
   on the same skeleton (into one skinned mesh; a part worn on a bone joins
   it, skinned to that bone), parts with blend shapes only those with the
   same shapes, see-through parts only each other; text, particles, videos,
   web pages, scatters, shaders, material layers, glass, and parts that move
   on their own (a motion, the timeline, states) stay apart. A shape's
   settings are baked in. */

export const ATLAS_SIZES = [1024, 2048, 4096];
/** The atlas size that suits a Stats target (look.js BUDGETS). */
export const atlasFor = (budget) =>
  ({ mobile: 1024, web: 2048, game: 4096, film: 4096 })[budget] || 2048;
// A part's texture may repeat this many times in its tile, at most.
export const REPEATS_MOST = 16;
// A flat tile's side, in pixels: its UVs all sit in its middle, so a GPU
// reads it at full size and nothing round it bleeds in.
const FLAT = 8;
const EPS = 1e-3;
const MAPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
];

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const pow2 = (v) => 2 ** Math.ceil(Math.log2(Math.max(1, v)));
const n = (v) => Math.round(v).toLocaleString('en-US');

/* What's merged. */

/** The meshes parts `ids` ('all': the whole model) are drawn with. */
function meshesUnder(root, ids) {
  const tops =
    ids === 'all' ? [root] : ids.map((id) => find(root, id)).filter(Boolean);
  const out = new Set();
  for (const t of tops)
    t.traverse((o) => {
      if (
        o.isMesh &&
        o.geometry?.attributes.position &&
        !o.userData?.helper &&
        !o.userData?.letterOf
      )
        out.add(o);
    });
  return [...out];
}
function find(root, id) {
  let hit = null;
  root.traverse((o) => {
    if (!hit && o.userData?.fid === id) hit = o;
  });
  return hit;
}
/** Whether `o` and everything above it (to `root`) is shown. */
function shown(o, root) {
  for (let x = o; x && x !== root; x = x.parent) if (!x.visible) return false;
  return true;
}
/** The nearest object above all of `list` (each its own if one). */
function commonParent(list, root) {
  if (!list.length) return root;
  const chain = (o) => {
    const out = [];
    for (let x = o.parent; x; x = x.parent) out.push(x);
    return out;
  };
  let common = chain(list[0]);
  for (const o of list.slice(1)) {
    const mine = new Set(chain(o));
    common = common.filter((x) => mine.has(x));
  }
  // (Never a bone: a mesh goes beside the skeleton, not in it.)
  return common.find((x) => !x.isBone) || root;
}
/** The bone a mesh hangs from (worn on it), or null. */
function boneAbove(o) {
  for (let x = o.parent; x; x = x.parent) if (x.isBone) return x;
  return null;
}
/** The top bone of `bone`'s skeleton. */
const armatureOf = (bone) => {
  let b = bone;
  while (b.parent?.isBone) b = b.parent;
  return b;
};
const materialsOf = (m) =>
  Array.isArray(m.material) ? m.material : [m.material];
const lit = (mat) => mat?.isMeshStandardMaterial;
const blends = (mat) => !!mat.transparent && !(mat.alphaTest > 0);

/** Why material `mat` can't go in an atlas, or null. */
function materialWhy(mat) {
  if (!mat) return 'it has no material';
  if (mat.isShaderMaterial) return 'it draws with a shader';
  if (!lit(mat))
    return mat.isMeshBasicMaterial
      ? 'it isn’t lit (it draws its colour flat)'
      : 'its material is of another kind';
  if (mat.transmission > 0) return 'it’s glass (light passes through it)';
  if (mat.sheen > 0) return 'it has a fabric sheen';
  if (mat.iridescence > 0) return 'it has an iridescent shimmer';
  for (const k of MAPS) {
    const t = mat[k];
    if (!t) continue;
    if (t.isVideoTexture || t.isCompressedTexture || t.isRenderTargetTexture)
      return t.isCompressedTexture
        ? 'its textures are compressed (KTX2)'
        : 'its texture is live';
    if (k !== 'aoMap' && t.channel)
      return 'its textures are laid out on a second UV set';
    const img = t.image;
    if (!img?.width || !img?.height) return 'its textures aren’t loaded';
  }
  return null;
}

/** What moves parts on their own, by part id and by node: { clips: Map of
    node name or uuid → clip name, keyed: Set of part ids → words }. */
function movers(root, anims) {
  const clips = new Map();
  for (const c of anims || [])
    for (const t of c.tracks || []) {
      const node = PropertyBinding.parseTrackName(t.name).nodeName;
      if (node && !clips.has(node)) clips.set(node, c.name);
    }
  const keyed = new Map();
  for (const [name, k] of Object.entries(root.userData?.fil?.keys || {}))
    for (const tr of Object.values(k?.tracks || {}))
      if (tr?.kind === 'part' && tr.target && !keyed.has(tr.target))
        keyed.set(tr.target, `it moves in ${name}`);
  for (const tl of timelinesOf(root))
    for (const tr of Object.values(tl.tracks || {}))
      if (
        tr?.target &&
        tr.kind !== 'light' &&
        tr.kind !== 'camera' &&
        tr.kind !== 'look' &&
        tr.kind !== 'motion' &&
        !keyed.has(tr.target)
      )
        keyed.set(tr.target, `it’s keyed on ${tl.name}`);
  for (const [id, list] of Object.entries(statesOf(root)))
    if (list?.length && !keyed.has(id)) keyed.set(id, 'it has states');
  return { clips, keyed };
}

/** Why mesh `m` stays apart, or null; `stop` is where looking up for what
    moves it ends (what's above everything merged moves the merge too). */
function meshWhy(m, root, stop, live) {
  const fil = root.userData?.fil || {};
  if (!shown(m, root)) return 'it’s hidden';
  if (m.isInstancedMesh) return 'it’s a scatter, drawn at once already';
  for (let x = m; x && x !== stop && x !== root; x = x.parent) {
    const id = x.userData?.fid;
    if (x.userData?.shape === 'text') return 'it’s text, kept as words';
    if (x.userData?.emitter) return 'it gives off particles';
    if (id && live.videos[id]) return 'it plays a video';
    if (id && live.webs[id]) return 'it shows a web page';
    if (id && fil.shaders?.[id]) return 'it has a shader';
    if (id && fil.matLayers?.[id]?.length) return 'it has material layers';
    if (id && live.moves.keyed.has(id)) return live.moves.keyed.get(id);
    if (!x.isBone) {
      const clip = live.moves.clips.get(x.name) || live.moves.clips.get(x.uuid);
      if (clip) return `it moves in ${clip}`;
    }
  }
  if (m.isSkinnedMesh && m.bindMode !== 'attached')
    return 'its skin is bound in a way that can’t be joined';
  for (const mat of materialsOf(m)) {
    const why = materialWhy(mat);
    if (why) return why;
  }
  return null;
}

/** The blend shapes of mesh `m`, by name in order, as a key ('' for none). */
function shapesKey(m) {
  const list = m.geometry.morphAttributes?.position;
  if (!list?.length) return '';
  const dict = m.morphTargetDictionary || {};
  const names = Object.entries(dict)
    .sort((a, b) => a[1] - b[1])
    .map(([k]) => k);
  return names.length === list.length
    ? names.join('\u0001')
    : `#${list.length}`;
}

/** The plan for merging parts `ids` ('all') of `root`: { groups, out,
    baked, before } — each group ({ key, label, meshes, skeleton, bones,
    blend, shapes }) becoming one mesh, `out` the parts left apart
    ({ id, name, why }), `baked` the shapes whose settings go. `name` names
    a part (scene.js displayName). */
export function mergePlan(
  root,
  ids = 'all',
  { anims = [], name = (o) => o.name || 'Part' } = {},
) {
  root.updateMatrixWorld(true);
  const all = meshesUnder(root, ids);
  const stop = ids === 'all' ? root : commonParent(all, root);
  const live = {
    videos: videosOf(root),
    webs: websOf(root),
    moves: movers(root, anims),
  };
  const out = [];
  const left = (o, why) => {
    // Said once for each part (a part of several meshes, by its own name).
    let part = o;
    while (part.parent && part.parent !== root && !part.userData?.fid)
      part = part.parent;
    if (!out.some((x) => x.o === part && x.why === why))
      out.push({ o: part, id: part.userData?.fid, name: name(part), why });
  };
  const ok = [];
  for (const m of all) {
    const why = meshWhy(m, root, stop, live);
    if (why === 'it’s hidden' && ids === 'all') continue;
    if (why) left(m, why);
    else ok.push(m);
  }
  // Each skeleton (by its top bone) is a group of its own, with what's worn
  // on its bones; the rest is one group; then by blend shapes and by
  // whether it's see-through.
  const groups = new Map();
  for (const m of ok) {
    let arm = null;
    if (m.isSkinnedMesh && m.skeleton?.bones.length)
      arm = armatureOf(m.skeleton.bones[0]);
    else if (boneAbove(m)) arm = armatureOf(boneAbove(m));
    const blend = materialsOf(m).some(blends);
    if (blend && materialsOf(m).some((x) => !blends(x))) {
      left(m, 'it’s partly see-through');
      continue;
    }
    const key = [arm?.uuid || '', shapesKey(m), blend ? 'blend' : ''].join('|');
    const g = groups.get(key) || {
      key,
      arm,
      shapes: shapesKey(m),
      blend,
      meshes: [],
    };
    g.meshes.push(m);
    groups.set(key, g);
  }
  // A skeleton's group needs a skinned mesh to give its skin: parts worn on
  // bones with no skinned mesh beside them join the rest.
  for (const g of [...groups.values()]) {
    if (!g.arm || g.meshes.some((m) => m.isSkinnedMesh)) continue;
    groups.delete(g.key);
    const key = ['', g.shapes, g.blend ? 'blend' : ''].join('|');
    const into = groups.get(key) || {
      key,
      arm: null,
      shapes: g.shapes,
      blend: g.blend,
      meshes: [],
    };
    into.meshes.push(...g.meshes);
    groups.set(key, into);
  }
  const list = [];
  for (const g of groups.values()) {
    // A skinned group's bones: its first skinned mesh's, the others' found in it.
    if (g.arm) {
      const first = g.meshes.find((m) => m.isSkinnedMesh);
      g.skeleton = first.skeleton;
      g.first = first;
      const at = new Map(first.skeleton.bones.map((b, i) => [b, i]));
      g.meshes = g.meshes.filter((m) => {
        const bones = m.isSkinnedMesh ? m.skeleton.bones : [boneAbove(m)];
        if (bones.every((b) => at.has(b))) return true;
        left(m, 'it’s on bones the rest of the skeleton doesn’t have');
        return false;
      });
    }
    const materials = new Set(g.meshes.flatMap((m) => materialsOf(m)));
    // One mesh with one material already: nothing to do.
    if (g.meshes.length < 2 && materials.size < 2) continue;
    list.push(g);
  }
  // Parts with blend shapes unlike the rest, said so.
  const plain = list.find((g) => !g.shapes);
  for (const g of groups.values())
    if (g.shapes && g.meshes.length === 1 && plain && !list.includes(g)) {
      const k = g.meshes[0].geometry.morphAttributes.position.length;
      left(
        g.meshes[0],
        k === 1
          ? 'its blend shape isn’t on the other parts'
          : `its ${k} blend shapes aren’t on the other parts`,
      );
    }
  const baked = [];
  for (const g of list)
    for (const m of g.meshes)
      for (let x = m; x && x !== root; x = x.parent)
        if (
          x.userData?.shape &&
          x.userData.shape !== 'text' &&
          !baked.includes(name(x))
        )
          baked.push(name(x));
  const merged = list.reduce((s, g) => s + g.meshes.length, 0);
  return {
    groups: list,
    out: out.map(({ o, ...x }) => x),
    baked,
    merged,
    drawn: drawCalls(all.filter((m) => shown(m, root))),
  };
}
const drawCalls = (meshes) =>
  meshes.reduce(
    (s, m) =>
      s +
      (Array.isArray(m.material) ? Math.max(1, m.geometry.groups.length) : 1),
    0,
  );

/* Tiles. */

/** What a material's tile shows, made the same for materials alike (two
    parts both plain grey share one): its maps, values and alpha. */
function signature(mat) {
  for (const k of MAPS) if (mat[k]?.matrixAutoUpdate) mat[k].updateMatrix();
  const t = (x) =>
    x
      ? `${x.source.uuid}:${x.matrix.elements.map((v) => v.toFixed(5)).join(',')}:${x.wrapS},${x.wrapT}:${x.flipY ? 1 : 0}`
      : '';
  const c = (x) => (x ? x.getHexString() : '');
  return [
    c(mat.color),
    mat.roughness,
    mat.metalness,
    c(mat.emissive),
    mat.emissiveIntensity,
    mat.opacity,
    mat.transparent ? 1 : 0,
    mat.alphaTest,
    mat.aoMapIntensity,
    mat.normalScale?.toArray().join(','),
    mat.specularIntensity ?? 1,
    mat.clearcoat ?? 0,
    mat.clearcoatRoughness ?? 0,
    ...MAPS.map((k) => t(mat[k])),
  ].join('|');
}

/** Each piece of each mesh in `meshes` (a material's triangles) with the
    tile it goes in: [{ mesh, mat, start, count, tile }], a tile being
    { mat, flat, rect, need, repeats }, or `keep` (with `why`) when its
    texture can't be drawn into one: that material is kept as it is. */
function tilesOf(meshes) {
  const tiles = new Map();
  const pieces = [];
  for (const m of meshes) {
    const g = m.geometry;
    const index = g.index;
    const total = index ? index.count : g.attributes.position.count;
    const mats = materialsOf(m);
    const parts =
      Array.isArray(m.material) && g.groups.length
        ? g.groups.map((x) => ({
            start: x.start,
            count: Math.min(x.count, total - x.start),
            mat: mats[x.materialIndex],
          }))
        : [{ start: 0, count: total, mat: mats[0] }];
    for (const p of parts) {
      if (!p.mat || p.count <= 0) continue;
      const key = signature(p.mat);
      let tile = tiles.get(key);
      if (!tile) {
        // (Flat: no texture on its UVs. Occlusion on a second set is left off.)
        tile = {
          key,
          mat: p.mat,
          flat: !MAPS.some(
            (k) => p.mat[k] && !(k === 'aoMap' && p.mat[k].channel),
          ),
          rect: null,
        };
        tiles.set(key, tile);
      }
      // The UVs this piece uses.
      const uv = g.attributes.uv;
      if (!tile.flat && uv) {
        const r = tile.rect || [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = p.start; i < p.start + p.count; i++) {
          const v = index ? index.getX(i) : i;
          const u = uv.getX(v);
          const w = uv.getY(v);
          if (u < r[0]) r[0] = u;
          if (w < r[1]) r[1] = w;
          if (u > r[2]) r[2] = u;
          if (w > r[3]) r[3] = w;
        }
        tile.rect = r;
      } else if (!tile.flat && !uv) tile.flat = true;
      pieces.push({
        mesh: m,
        mat: p.mat,
        start: p.start,
        count: p.count,
        tile,
      });
    }
  }
  // Each textured tile: how its maps fall across the UVs used, and the
  // pixels that keeps them at the size they're drawn now (`need`).
  for (const tile of tiles.values()) {
    if (tile.flat) continue;
    const r = tile.rect;
    // (Exactly 0 to 1, or a hair past it, is the whole texture.)
    for (let i = 0; i < 4; i++) {
      const edge = i < 2 ? 0 : 1;
      if (Math.abs(r[i] - edge) < EPS) r[i] = edge;
    }
    if (r[2] - r[0] < 1e-6) r[2] = r[0] + 1e-6;
    if (r[3] - r[1] < 1e-6) r[3] = r[1] + 1e-6;
    let need = [16, 16];
    let sharpest = null;
    let repeats = 1;
    for (const k of MAPS) {
      const t = tile.mat[k];
      if (!t || (k === 'aoMap' && t.channel)) continue;
      if (t.matrixAutoUpdate) t.updateMatrix();
      const span = spanOf(t.matrix, r);
      for (const [lo, hi, wrap] of [
        [span[0], span[2], t.wrapS],
        [span[1], span[3], t.wrapT],
      ]) {
        const outside = lo < -EPS || hi > 1 + EPS;
        if (outside && wrap === ClampToEdgeWrapping)
          tile.why = 'its texture is stretched past its edge';
        if (outside && wrap === MirroredRepeatWrapping)
          tile.why = 'its texture repeats mirrored';
      }
      const times =
        Math.max(1, Math.ceil(span[2] - EPS) - Math.floor(span[0] + EPS)) *
        Math.max(1, Math.ceil(span[3] - EPS) - Math.floor(span[1] + EPS));
      repeats = Math.max(repeats, times);
      if (times > REPEATS_MOST)
        tile.why = `its texture repeats about ${Math.round(span[2] - span[0])} × ${Math.round(span[3] - span[1])} times across it, too many to draw into one tile`;
      const size = [
        t.image.width * (span[2] - span[0]),
        t.image.height * (span[3] - span[1]),
      ];
      if (size[0] * size[1] > need[0] * need[1]) [need, sharpest] = [size, t];
    }
    // On whole pixels of its sharpest texture when it's placed plainly (as
    // most are), so drawn at its size it's copied, not blurred by a shift of
    // a fraction of a pixel.
    if (sharpest && repeats === 1 && sharpest.matrix.equals(new Matrix3())) {
      const [W, H] = [sharpest.image.width, sharpest.image.height];
      [r[0], r[2]] = [
        Math.floor(r[0] * W + 1e-6) / W,
        Math.ceil(r[2] * W - 1e-6) / W,
      ];
      [r[1], r[3]] = [
        Math.floor(r[1] * H + 1e-6) / H,
        Math.ceil(r[3] * H - 1e-6) / H,
      ];
      need = [
        Math.max(1, Math.round((r[2] - r[0]) * W)),
        Math.max(1, Math.round((r[3] - r[1]) * H)),
      ];
    }
    tile.repeats = repeats;
    tile.need = need.map((v) =>
      Math.max(4, Math.min(8192, Math.ceil(v - 1e-6))),
    );
    tile.keep = !!tile.why;
  }
  return pieces;
}

/** Pieces `pieces` (tilesOf's) by the mesh they make: the atlas's (`kept`
    null), and one for each material that keeps its texture (`kept` that
    material), its parts joined with their UVs as they are. A mesh is made
    when it joins something (two parts; two materials into the atlas), when
    a part it takes some of goes into another, or (`rescue`, materials) to
    bring along a part lying flush on it: { made, taken: Set of meshes }. */
function bucketsOf(pieces, rescue) {
  const by = new Map();
  for (const p of pieces) {
    const k = p.tile.keep ? p.mat : null;
    if (!by.has(k)) by.set(k, { kept: k, pieces: [], meshes: new Set() });
    by.get(k).pieces.push(p);
    by.get(k).meshes.add(p.mesh);
  }
  const all = [...by.values()];
  const made = new Set(
    all.filter(
      (b) =>
        b.meshes.size > 1 ||
        (b.kept
          ? rescue.has(b.kept)
          : new Set(b.pieces.map((p) => p.mat)).size > 1),
    ),
  );
  // A part taken goes all of it, each of its pieces into its mesh.
  for (let grew = true; grew; ) {
    grew = false;
    const taken = new Set([...made].flatMap((b) => [...b.meshes]));
    for (const b of all)
      if (!made.has(b) && [...b.meshes].some((m) => taken.has(m))) {
        made.add(b);
        grew = true;
      }
  }
  return {
    made: [...made],
    taken: new Set([...made].flatMap((b) => [...b.meshes])),
    all,
  };
}
/** The box texture matrix `m` (three's Matrix3) takes UV box `r` to. */
function spanOf(m, r) {
  const e = m.elements;
  const xs = [];
  const ys = [];
  for (const [u, v] of [
    [r[0], r[1]],
    [r[2], r[1]],
    [r[0], r[3]],
    [r[2], r[3]],
  ]) {
    xs.push(e[0] * u + e[3] * v + e[6]);
    ys.push(e[1] * u + e[4] * v + e[7]);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The margin round a tile of `w` × `h` pixels its picture runs on into. */
const padFor = (w, h) =>
  Math.max(2, Math.min(16, Math.round(Math.min(w, h) / 32)));
/** Tiles `tiles` (a flat one's FLAT pixels; a textured one's `need`, the
    pixels it takes at its size) placed in a square atlas of at most `most`
    px a side, all made smaller alike until they fit (their texels stay as
    dense as one another's); the atlas is as small as holds them, a power of
    two. Each gets { x, y, w, h, pad }: its place, its margin inside it.
    Shelves, tallest first. */
export function layoutTiles(tiles, most) {
  const textured = tiles.filter((t) => t.need);
  const area = textured.reduce((s, t) => s + t.need[0] * t.need[1], 0);
  // At their size if that fits; else about as much as fills the atlas.
  let k = 1;
  const fits = () => {
    sized.forEach(place);
    let side = pow2(Math.max(...sized.map((x) => Math.max(x.w, x.h)), FLAT));
    const all = sized.reduce((s, x) => s + x.w * x.h, 0);
    while (side * side < all) side *= 2;
    for (; side <= most; side *= 2) {
      const at = shelves(sized, side);
      if (at) return { side, at };
    }
    return null;
  };
  const sized = tiles.map((t) => ({ t, s: 1 }));
  const place = (x) => {
    if (!x.t.need) return Object.assign(x, { w: FLAT, h: FLAT, pad: 0 });
    const w = Math.max(4, Math.round(x.t.need[0] * x.s));
    const h = Math.max(4, Math.round(x.t.need[1] * x.s));
    const pad = padFor(w, h);
    return Object.assign(x, { w: w + pad * 2, h: h + pad * 2, pad });
  };
  for (let round = 0; round < 60; round++) {
    for (const x of sized)
      x.s = x.t.need ? Math.min(k, (most - 32) / Math.max(...x.t.need)) : 1;
    const got = fits();
    if (got) {
      sized.forEach((x, i) =>
        Object.assign(x.t, {
          x: got.at[i][0],
          y: got.at[i][1],
          w: x.w,
          h: x.h,
          pad: x.pad,
        }),
      );
      return { size: got.side, shrunk: sized.some((x) => x.s < 1) };
    }
    // Smaller alike: first to about what fills the atlas, then a tenth at a time.
    k =
      round === 0 && area
        ? Math.min(0.95, Math.sqrt((most * most * 0.85) / area))
        : k * 0.9;
  }
  throw new Error('Too many parts for one atlas.');
}
function shelves(sized, side) {
  const order = sized
    .map((x, i) => i)
    .sort((a, b) => sized[b].h - sized[a].h || sized[b].w - sized[a].w);
  const at = new Array(sized.length);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const i of order) {
    const { w, h } = sized[i];
    if (x + w > side) {
      y += row;
      x = 0;
      row = 0;
    }
    if (y + h > side || w > side) return null;
    at[i] = [x, y];
    x += w;
    row = Math.max(row, h);
  }
  return at;
}

/* The atlases, drawn. */

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
/** Linear colour `c` scaled by `k`, as CSS (sRGB). */
const css = (c, k = 1) =>
  new Color(
    Math.min(1, c.r * k),
    Math.min(1, c.g * k),
    Math.min(1, c.b * k),
  ).getStyle();
/** A texture's picture as something a canvas pattern takes, made smaller
    first when it's drawn much smaller than it is (patterns don't smooth). */
function patternSource(img, scale) {
  let src = img;
  let w = img.width;
  let h = img.height;
  if (scale < 0.7) {
    const W = Math.max(1, Math.round(w * scale));
    const H = Math.max(1, Math.round(h * scale));
    src = drawSmaller(img, W, H) || img;
    if (src !== img) [w, h] = [W, H];
  } else if (!drawable(src)) {
    src = drawSmaller(img, w, h) || img;
  }
  return { src, w, h };
}
/** Texture `t` drawn over tile `tile`'s place on `g` (a 2D context) as it
    falls across the tile's UVs, its margin included: canvas pixels go to
    the part's UVs, through the texture's own transform, to its pixels. */
function paintMap(g, tile, t) {
  const r = tile.rect;
  const { x, y, w, h, pad } = tile;
  // Its UVs fill the tile inside its margin.
  const [ix, iy, iw, ih] = [x + pad, y + pad, w - pad * 2, h - pad * 2];
  const span = spanOf(t.matrix, r);
  const scale = Math.min(
    1,
    iw / (t.image.width * Math.max(1e-6, span[2] - span[0])),
    ih / (t.image.height * Math.max(1e-6, span[3] - span[1])),
  );
  const { src, w: W, h: H } = patternSource(t.image, scale);
  const flip = t.flipY && !isBitmap(t.image);
  // Canvas pixels → the part's UVs → the texture's UVs → its pixels.
  const du = r[2] - r[0];
  const dv = r[3] - r[1];
  const toUv = new Matrix3().set(
    du / iw,
    0,
    r[0] - (ix * du) / iw,
    0,
    dv / ih,
    r[1] - (iy * dv) / ih,
    0,
    0,
    1,
  );
  const toPx = flip
    ? new Matrix3().set(W, 0, 0, 0, -H, H, 0, 0, 1)
    : new Matrix3().set(W, 0, 0, 0, H, 0, 0, 0, 1);
  const a = toPx.multiply(t.matrix).multiply(toUv).invert().elements;
  const p = g.createPattern(src, 'repeat');
  p.setTransform(new DOMMatrix([a[0], a[1], a[3], a[4], a[6], a[7]]));
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.fillStyle = p;
  // A clamped texture's edge carries on into the margin; a repeating one
  // carries on as it repeats.
  const clamp =
    t.wrapS === ClampToEdgeWrapping || t.wrapT === ClampToEdgeWrapping;
  if (clamp) {
    g.beginPath();
    g.rect(x + pad, y + pad, w - pad * 2, h - pad * 2);
    g.clip();
  }
  g.fillRect(x, y, w, h);
  g.restore();
}
/** Tile `tile`'s place on `g` with its edge pixels pulled out into its
    margin (a clamped texture's, which mustn't wrap). */
function extrude(g, tile) {
  const { x, y, w, h, pad } = tile;
  if (!pad) return;
  const c = g.canvas;
  g.save();
  g.imageSmoothingEnabled = false;
  const ix = x + pad;
  const iy = y + pad;
  const iw = w - pad * 2;
  const ih = h - pad * 2;
  g.drawImage(c, ix, iy, iw, 1, ix, y, iw, pad);
  g.drawImage(c, ix, iy + ih - 1, iw, 1, ix, iy + ih, iw, pad);
  g.drawImage(c, ix, y, 1, h, x, y, pad, h);
  g.drawImage(c, ix + iw - 1, y, 1, h, ix + iw, y, pad, h);
  g.restore();
}
const clamped = (t) =>
  t.wrapS === ClampToEdgeWrapping || t.wrapT === ClampToEdgeWrapping;
/** Texture `t` (or null) painted over tile `tile` on `g`, read back as
    pixels: { data } of the tile's whole place, or null without one. */
function tilePixels(tile, t) {
  if (!t) return null;
  const c = canvasOf(tile.w, tile.h);
  const g = c.getContext('2d', { willReadFrequently: true });
  paintMap(g, { ...tile, x: 0, y: 0 }, t);
  if (clamped(t)) extrude(g, { ...tile, x: 0, y: 0 });
  return g.getImageData(0, 0, tile.w, tile.h).data;
}

/** The atlases for `tiles` (laid out, `size` px): { map, normal, orm,
    emissive, coat, specular } canvases (all but map only when some tile
    needs them) and the values the material takes with them. `alpha`:
    'blend', 'mask' or null. A clearcoat (its amount and roughness) and a
    specular strength other than 1 (a black screen's 0.12) are a tile's
    flat values on atlases of their own, so one material keeps each part's. */
export function drawAtlases(tiles, size, alpha) {
  const any = (fn) => tiles.some((x) => fn(x.mat));
  const needNormal = any((m) => m.normalMap);
  const needAo = any((m) => m.aoMap && !m.aoMap.channel);
  const values = new Set(
    tiles.map((x) => `${x.mat.roughness},${x.mat.metalness}`),
  );
  const needOrm =
    needAo || any((m) => m.roughnessMap || m.metalnessMap) || values.size > 1;
  const glowOf = (m) =>
    m.emissive
      ? Math.max(m.emissive.r, m.emissive.g, m.emissive.b) *
        (m.emissiveIntensity ?? 1)
      : 0;
  const glow = Math.max(
    0,
    ...tiles.map((x) =>
      x.mat.emissiveMap ? Math.max(glowOf(x.mat), 0) : glowOf(x.mat),
    ),
  );
  const out = { size, roughness: 1, metalness: 1, glow, ao: needAo };
  // Colour, and alpha with it.
  const base = canvasOf(size, size);
  const bg = base.getContext('2d', { willReadFrequently: !!alpha });
  for (const tile of tiles) {
    const m = tile.mat;
    bg.save();
    if (m.map && !tile.flat) {
      paintMap(bg, tile, m.map);
      if (clamped(m.map)) extrude(bg, tile);
      // Its colour over it; then, see-through or cut out, its own alpha
      // (times its opacity) back.
      if (m.color && m.color.getHex() !== 0xffffff) {
        bg.globalCompositeOperation = 'multiply';
        bg.fillStyle = css(m.color);
        bg.fillRect(tile.x, tile.y, tile.w, tile.h);
        if (alpha) {
          bg.globalCompositeOperation = 'destination-in';
          bg.globalAlpha = alpha === 'blend' ? m.opacity : 1;
          paintMap(bg, tile, m.map);
        }
      } else if (alpha === 'blend' && m.opacity < 1) {
        bg.globalCompositeOperation = 'destination-in';
        bg.fillStyle = `rgba(0,0,0,${m.opacity})`;
        bg.fillRect(tile.x, tile.y, tile.w, tile.h);
      }
    } else {
      bg.fillStyle = css(m.color || new Color(1, 1, 1));
      bg.globalAlpha = alpha === 'blend' ? m.opacity : 1;
      bg.fillRect(tile.x, tile.y, tile.w, tile.h);
    }
    bg.restore();
    // Solid, its texture's colours as they are, where they had some alpha
    // (a solid material shows them; a JPEG of them over black wouldn't).
    if (!alpha && m.map && !tile.flat) {
      const px = bg.getImageData(tile.x, tile.y, tile.w, tile.h);
      for (let i = 3; i < px.data.length; i += 4) px.data[i] = 255;
      bg.putImageData(px, tile.x, tile.y);
    }
    // A cut-out part's edge where it was (at 0.5 now); a solid part solid.
    if (alpha === 'mask') {
      const px = bg.getImageData(tile.x, tile.y, tile.w, tile.h);
      const d = px.data;
      const cut = m.alphaTest > 0 ? m.alphaTest : 0;
      for (let i = 3; i < d.length; i += 4) {
        if (!cut) d[i] = 255;
        else {
          const a = d[i] / 255;
          d[i] = Math.round(
            255 *
              (a < cut
                ? (0.5 * a) / cut
                : 0.5 + (0.5 * (a - cut)) / Math.max(1e-6, 1 - cut)),
          );
        }
      }
      bg.putImageData(px, tile.x, tile.y);
    }
  }
  out.map = base;
  if (needNormal) {
    const c = canvasOf(size, size);
    const g = c.getContext('2d', { willReadFrequently: true });
    for (const tile of tiles) {
      const m = tile.mat;
      if (!m.normalMap || tile.flat) {
        g.fillStyle = 'rgb(128,128,255)';
        g.fillRect(tile.x, tile.y, tile.w, tile.h);
        continue;
      }
      // Its strength drawn into it, as three reads it with its normalScale,
      // for the merged one's (1, -1): what a glTF's loader gives a mesh
      // without tangents, so it's the same once saved and opened again.
      const [sx, sy] = m.normalScale
        ? [m.normalScale.x, -m.normalScale.y]
        : [1, -1];
      const d = tilePixels(tile, m.normalMap);
      if (sx !== 1 || sy !== 1)
        for (let i = 0; i < d.length; i += 4) {
          const nx = ((d[i] / 255) * 2 - 1) * sx;
          const ny = ((d[i + 1] / 255) * 2 - 1) * sy;
          const nz = (d[i + 2] / 255) * 2 - 1;
          const l = Math.hypot(nx, ny, nz) || 1;
          d[i] = Math.round(((nx / l + 1) / 2) * 255);
          d[i + 1] = Math.round(((ny / l + 1) / 2) * 255);
          d[i + 2] = Math.round(((nz / l + 1) / 2) * 255);
          d[i + 3] = 255;
        }
      g.putImageData(new ImageData(d, tile.w, tile.h), tile.x, tile.y);
    }
    out.normal = c;
  }
  if (needOrm) {
    const c = canvasOf(size, size);
    const g = c.getContext('2d', { willReadFrequently: true });
    for (const tile of tiles) {
      const m = tile.mat;
      const ro = finite(m.roughness) ? m.roughness : 1;
      const me = finite(m.metalness) ? m.metalness : 0;
      if (tile.flat) {
        g.fillStyle = `rgb(255,${Math.round(ro * 255)},${Math.round(me * 255)})`;
        g.fillRect(tile.x, tile.y, tile.w, tile.h);
        continue;
      }
      const rough = tilePixels(tile, m.roughnessMap);
      const metal =
        m.metalnessMap === m.roughnessMap
          ? rough
          : tilePixels(tile, m.metalnessMap);
      const ao = m.aoMap && !m.aoMap.channel ? tilePixels(tile, m.aoMap) : null;
      const k = m.aoMapIntensity ?? 1;
      const d = new Uint8ClampedArray(tile.w * tile.h * 4);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = ao ? Math.round(255 * (1 + (ao[i] / 255 - 1) * k)) : 255;
        d[i + 1] = Math.round(ro * (rough ? rough[i + 1] : 255));
        d[i + 2] = Math.round(me * (metal ? metal[i + 2] : 255));
        d[i + 3] = 255;
      }
      g.putImageData(new ImageData(d, tile.w, tile.h), tile.x, tile.y);
    }
    out.orm = c;
  } else {
    out.roughness = tiles[0]?.mat.roughness ?? 1;
    out.metalness = tiles[0]?.mat.metalness ?? 0;
  }
  // Clearcoat: its amount red, its roughness green, as three reads them.
  if (any((m) => m.clearcoat > 0)) {
    const c = canvasOf(size, size);
    const g = c.getContext('2d');
    for (const tile of tiles) {
      const m = tile.mat;
      g.fillStyle = `rgb(${Math.round((m.clearcoat || 0) * 255)},${Math.round((m.clearcoatRoughness || 0) * 255)},0)`;
      g.fillRect(tile.x, tile.y, tile.w, tile.h);
    }
    out.coat = c;
  }
  // Specular strength, in alpha (white under it, so nothing is lost to it).
  if (any((m) => (m.specularIntensity ?? 1) !== 1)) {
    const c = canvasOf(size, size);
    const g = c.getContext('2d');
    for (const tile of tiles) {
      g.fillStyle = `rgba(255,255,255,${Math.min(1, Math.max(0, tile.mat.specularIntensity ?? 1))})`;
      g.fillRect(tile.x, tile.y, tile.w, tile.h);
    }
    out.specular = c;
  }
  if (glow > 0) {
    const c = canvasOf(size, size);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    for (const tile of tiles) {
      const m = tile.mat;
      const k = (m.emissiveIntensity ?? 1) / glow;
      const e = m.emissive || new Color(0, 0, 0);
      if (m.emissiveMap && !tile.flat) {
        // Read as three reads it: its colour alone, whatever its alpha (drawn
        // over black, a letter's soft edge would glow less than it did).
        const d = tilePixels(tile, m.emissiveMap);
        const f = new Color(
          Math.min(1, e.r * k),
          Math.min(1, e.g * k),
          Math.min(1, e.b * k),
        ).convertLinearToSRGB();
        const [fr, fg, fb] = [f.r, f.g, f.b];
        // (Where it was see-through its colour is lost to the canvas: grown
        // in from around it, so a glowing letter's edge glows as it did.)
        grow(d, tile.w, tile.h);
        for (let i = 0; i < d.length; i += 4) {
          d[i] = Math.round(d[i] * fr);
          d[i + 1] = Math.round(d[i + 1] * fg);
          d[i + 2] = Math.round(d[i + 2] * fb);
          d[i + 3] = 255;
        }
        g.putImageData(new ImageData(d, tile.w, tile.h), tile.x, tile.y);
      } else {
        g.fillStyle = css(e, k);
        g.fillRect(tile.x, tile.y, tile.w, tile.h);
      }
    }
    out.emissive = c;
  }
  return out;
}

/** Pixels `d` (`w` × `h`, RGBA) with the colour of each see-through one
    (alpha 0, its colour gone) taken from the ones round it, a few pixels
    out from what shows. */
function grow(d, w, h, passes = 6) {
  let empty = 0;
  for (let i = 3; i < d.length; i += 4) if (!d[i]) empty++;
  if (!empty || empty === w * h) return;
  const has = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) has[i] = d[i * 4 + 3] ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const now = has.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (has[i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let k = 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h || !has[Y * w + X]) continue;
          const j = (Y * w + X) * 4;
          r += d[j];
          g += d[j + 1];
          b += d[j + 2];
          k++;
        }
        if (!k) continue;
        d[i * 4] = r / k;
        d[i * 4 + 1] = g / k;
        d[i * 4 + 2] = b / k;
        now[i] = 1;
      }
    has.set(now);
  }
}

/** A texture of atlas canvas `c`, as a glTF's are (not flipped). */
function atlasTexture(c, color, mime) {
  const t = new CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.userData.mimeType = mime;
  t.needsUpdate = true;
  return t;
}

/* The mesh. */

/** Group `group`'s `pieces` as one geometry: positions where they are under
    `parent` (or, skinned, in the first's skin), normals, the atlas's UVs
    (`size`; a kept material's own, and its second set when a part has one),
    colours, skin and blend shapes when they have them. */
function mergedGeometry(group, pieces, size, parent) {
  const skinned = !!group.arm;
  const first = group.first;
  const boneAt = skinned
    ? new Map(group.skeleton.bones.map((b, i) => [b, i]))
    : null;
  const toParent = new Matrix4().copy(parent.matrixWorld).invert();
  const unbind = skinned ? new Matrix4().copy(first.bindMatrix).invert() : null;
  const colours = pieces.some(
    (p) => p.mat.vertexColors && p.mesh.geometry.attributes.color,
  );
  const colourSize = pieces.some(
    (p) =>
      p.mat.vertexColors && p.mesh.geometry.attributes.color?.itemSize === 4,
  )
    ? 4
    : 3;
  const shapes = group.shapes
    ? group.meshes[0].geometry.morphAttributes.position.length
    : 0;
  const shapeNormals =
    shapes &&
    group.meshes.every(
      (m) => m.geometry.morphAttributes.normal?.length === shapes,
    );
  const relative = shapes
    ? group.meshes[0].geometry.morphTargetsRelative
    : false;
  const second = pieces.some(
    (p) => p.tile.keep && p.mesh.geometry.attributes.uv1,
  );
  const P = [];
  const N = [];
  const UV = [];
  const UV1 = [];
  const C = [];
  const SI = [];
  const SW = [];
  const MP = Array.from({ length: shapes }, () => []);
  const MN = Array.from({ length: shapeNormals ? shapes : 0 }, () => []);
  const I = [];
  const v = new Vector3();
  const nv = new Vector3();
  for (const mesh of group.meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    let nor = g.attributes.normal;
    if (!nor) {
      g.computeVertexNormals();
      nor = g.attributes.normal;
    }
    // Where its points go.
    let T;
    let bone = 0;
    // (Skinned on a bind of its own unlike the first's: point by point.)
    let byPoint = null;
    if (!skinned)
      T = new Matrix4().multiplyMatrices(toParent, mesh.matrixWorld);
    else if (mesh.isSkinnedMesh) {
      const shift = skinShift(group.skeleton, mesh.skeleton, boneAt);
      T = new Matrix4()
        .multiplyMatrices(unbind, shift || new Matrix4())
        .multiply(mesh.bindMatrix);
      if (!shift) byPoint = pointMover(group.skeleton, mesh, boneAt, unbind);
    } else {
      // Worn on a bone: in the skin as that bone carries it now.
      const b = boneAbove(mesh);
      bone = boneAt.get(b);
      const carry = new Matrix4().multiplyMatrices(
        b.matrixWorld,
        group.skeleton.boneInverses[bone],
      );
      T = new Matrix4()
        .multiplyMatrices(unbind, carry.invert())
        .multiply(mesh.matrixWorld);
    }
    const NM = new Matrix3().getNormalMatrix(T);
    const L = new Matrix3().setFromMatrix4(T);
    const mirrored = T.determinant() < 0;
    const boneMap =
      skinned && mesh.isSkinnedMesh
        ? mesh.skeleton.bones.map((b) => boneAt.get(b))
        : null;
    // Its blend shapes in the first's order.
    const order = shapes
      ? Object.entries(group.meshes[0].morphTargetDictionary || {})
          .sort((a, b) => a[1] - b[1])
          .map(([k]) => mesh.morphTargetDictionary?.[k])
      : [];
    const index = g.index;
    for (const p of pieces) {
      if (p.mesh !== mesh) continue;
      const t = p.tile;
      const remap = new Map();
      const uv = g.attributes.uv;
      const uv1 = g.attributes.uv1;
      const col = colours && p.mat.vertexColors ? g.attributes.color : null;
      const r = t.rect;
      const inner = [
        t.x + t.pad,
        t.y + t.pad,
        t.w - t.pad * 2,
        t.h - t.pad * 2,
      ];
      const add = (src) => {
        let at = remap.get(src);
        if (at !== undefined) return at;
        at = P.length / 3;
        remap.set(src, at);
        const moved = byPoint ? byPoint(src) : null;
        v.fromBufferAttribute(pos, src).applyMatrix4(moved ? moved.m : T);
        P.push(v.x, v.y, v.z);
        nv.fromBufferAttribute(nor, src)
          .applyMatrix3(moved ? moved.n : NM)
          .normalize();
        N.push(nv.x, nv.y, nv.z);
        if (t.keep) UV.push(uv ? uv.getX(src) : 0, uv ? uv.getY(src) : 0);
        else if (t.flat || !uv)
          UV.push((t.x + t.w / 2) / size, (t.y + t.h / 2) / size);
        else {
          const u = Math.min(
            1,
            Math.max(0, (uv.getX(src) - r[0]) / (r[2] - r[0])),
          );
          const w = Math.min(
            1,
            Math.max(0, (uv.getY(src) - r[1]) / (r[3] - r[1])),
          );
          UV.push(
            (inner[0] + u * inner[2]) / size,
            (inner[1] + w * inner[3]) / size,
          );
        }
        if (second) UV1.push(uv1 ? uv1.getX(src) : 0, uv1 ? uv1.getY(src) : 0);
        if (colours) {
          if (col)
            for (let k = 0; k < colourSize; k++)
              C.push(k < col.itemSize ? col.getComponent(src, k) : 1);
          else for (let k = 0; k < colourSize; k++) C.push(1);
        }
        if (skinned) {
          if (boneMap) {
            const si = g.attributes.skinIndex;
            const sw = g.attributes.skinWeight;
            for (let k = 0; k < 4; k++) {
              SI.push(boneMap[si.getComponent(src, k)] ?? 0);
              SW.push(sw.getComponent(src, k));
            }
          } else {
            SI.push(bone, 0, 0, 0);
            SW.push(1, 0, 0, 0);
          }
        }
        for (let s = 0; s < shapes; s++) {
          const a = g.morphAttributes.position[order[s]];
          v.fromBufferAttribute(a, src);
          if (relative) v.applyMatrix3(L);
          else v.applyMatrix4(T);
          MP[s].push(v.x, v.y, v.z);
          if (shapeNormals) {
            nv.fromBufferAttribute(g.morphAttributes.normal[order[s]], src);
            if (relative) nv.applyMatrix3(NM);
            else nv.applyMatrix3(NM).normalize();
            MN[s].push(nv.x, nv.y, nv.z);
          }
        }
        return at;
      };
      for (let i = p.start; i + 2 < p.start + p.count; i += 3) {
        const a = add(index ? index.getX(i) : i);
        const b = add(index ? index.getX(i + 1) : i + 1);
        const c = add(index ? index.getX(i + 2) : i + 2);
        if (mirrored) I.push(a, c, b);
        else I.push(a, b, c);
      }
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  out.setAttribute('uv', new BufferAttribute(new Float32Array(UV), 2));
  if (second)
    out.setAttribute('uv1', new BufferAttribute(new Float32Array(UV1), 2));
  if (colours)
    out.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(C), colourSize),
    );
  if (skinned) {
    out.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(SI), 4));
    out.setAttribute(
      'skinWeight',
      new BufferAttribute(new Float32Array(SW), 4),
    );
  }
  if (shapes) {
    out.morphAttributes.position = MP.map(
      (a) => new BufferAttribute(new Float32Array(a), 3),
    );
    if (shapeNormals)
      out.morphAttributes.normal = MN.map(
        (a) => new BufferAttribute(new Float32Array(a), 3),
      );
    out.morphTargetsRelative = relative;
  }
  out.setIndex(
    new BufferAttribute(
      P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I),
      1,
    ),
  );
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** How skin `mine` (its bones all in `first`'s, found by `at`) sits in
    skin `first`: the one matrix X each of its binds is the first's times
    (the same skin, moved), or null when they don't agree. */
function skinShift(first, mine, at) {
  if (first === mine) return new Matrix4();
  let X = null;
  const x = new Matrix4();
  for (let i = 0; i < mine.bones.length; i++) {
    x.copy(first.boneInverses[at.get(mine.bones[i])])
      .invert()
      .multiply(mine.boneInverses[i]);
    if (!X) X = x.clone();
    else if (
      !x.elements.every(
        (v, k) => Math.abs(v - X.elements[k]) < 1e-4 * Math.max(1, Math.abs(v)),
      )
    )
      return null;
  }
  return X;
}
/** Point by point, skinned mesh `mesh`'s points in skin `first`'s bind
    (`unbind` its bind matrix's inverse): each moved by its bones as the
    skeleton stands now, then back through the first's, so it's where it was
    now and moves with the same bones. Returns (point) → { m, n }. */
function pointMover(first, mesh, at, unbind) {
  const skin = mesh.skeleton;
  const mine = skin.bones.map((b, i) =>
    new Matrix4().multiplyMatrices(b.matrixWorld, skin.boneInverses[i]),
  );
  const theirs = skin.bones.map((b) =>
    new Matrix4().multiplyMatrices(
      b.matrixWorld,
      first.boneInverses[at.get(b)],
    ),
  );
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  const a = new Matrix4();
  const b = new Matrix4();
  const add = (into, m, w) => {
    for (let k = 0; k < 16; k++) into.elements[k] += m.elements[k] * w;
  };
  return (i) => {
    a.elements.fill(0);
    b.elements.fill(0);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (!w) continue;
      const j = si.getComponent(i, k);
      add(a, mine[j], w);
      add(b, theirs[j], w);
      sum += w;
    }
    if (!sum) return null;
    const m = new Matrix4()
      .multiplyMatrices(unbind, b.invert())
      .multiply(a)
      .multiply(mesh.bindMatrix);
    return { m, n: new Matrix3().getNormalMatrix(m) };
  };
}

/** The material of a merged group: one, over the atlases `a`. */
function mergedMaterial(group, pieces, a) {
  const mats = [...new Set(pieces.map((p) => p.mat))];
  const mask = !group.blend && mats.some((m) => m.alphaTest > 0);
  const Kind =
    a.coat || a.specular ? MeshPhysicalMaterial : MeshStandardMaterial;
  const m = new Kind({
    name: 'Merged',
    color: 0xffffff,
    map: atlasTexture(
      a.map,
      true,
      group.blend || mask ? 'image/png' : 'image/jpeg',
    ),
    roughness: a.orm ? 1 : a.roughness,
    metalness: a.orm ? 1 : a.metalness,
    side: mats.some((x) => x.side === DoubleSide) ? DoubleSide : FrontSide,
    vertexColors: pieces.some(
      (p) => p.mat.vertexColors && p.mesh.geometry.attributes.color,
    ),
    transparent: group.blend,
    depthWrite: !group.blend || mats.every((x) => x.depthWrite !== false),
    alphaTest: mask ? 0.5 : 0,
  });
  if (a.normal) {
    m.normalMap = atlasTexture(a.normal, false, 'image/jpeg');
    m.normalScale.set(1, -1);
  }
  if (a.orm) {
    const orm = atlasTexture(a.orm, false, 'image/jpeg');
    m.roughnessMap = orm;
    m.metalnessMap = orm;
    if (a.ao) m.aoMap = orm;
  }
  if (a.coat) {
    const coat = atlasTexture(a.coat, false, 'image/jpeg');
    m.clearcoat = 1;
    m.clearcoatRoughness = 1;
    m.clearcoatMap = coat;
    m.clearcoatRoughnessMap = coat;
  }
  if (a.specular) {
    m.specularIntensity = 1;
    m.specularIntensityMap = atlasTexture(a.specular, false, 'image/png');
  }
  if (a.emissive) {
    m.emissiveMap = atlasTexture(a.emissive, true, 'image/jpeg');
    m.emissive = new Color(1, 1, 1);
    m.emissiveIntensity = a.glow;
  }
  m.envMapIntensity =
    mats.reduce((s, x) => s + (x.envMapIntensity ?? 1), 0) / mats.length;
  return m;
}

/* What joins, settled. */

// How near a part may lie on one that stays apart (a share of the model's
// size) before it stays apart too.
const FLUSH = 2e-4;
/** Of meshes `cands`, those lying flush on one of `apart` over most of their
    points (a logo on a lid, a label on a can), each with the one it lies on.
    Two surfaces in one place show whichever is drawn last, and a merged mesh
    is drawn in another order than its parts were: the MacBook's logo, hidden
    a hundredth of a millimetre inside its lid, showed through it in specks.
    A solid part is drawn before every see-through one, merged or not, so it
    isn't looked for on one (keys on a backlight); nor is a pair `skip(c, o)`
    says (`apart` may hold `cands`). A see-through part still is: merged, it's
    drawn among the others by where the merged mesh is, not where it is. */
function flushOn(cands, apart, root, skip = () => false) {
  const out = new Map();
  const solid = apart.filter((m) => !m.isSkinnedMesh && !m.isInstancedMesh);
  if (!solid.length || !cands.length) return out;
  const size = new Box3().setFromObject(root).getSize(new Vector3()).length();
  const eps = Math.max(1e-6, size * FLUSH);
  const boxes = solid.map((m) =>
    new Box3().setFromObject(m).expandByScalar(eps),
  );
  const seen = (m) => materialsOf(m).some(blends);
  // Each one's points, and the parts it could lie on: those whose box holds
  // most of them (only their triangles are looked through).
  const looks = [];
  const wanted = new Set();
  for (const c of cands) {
    if (c.isSkinnedMesh || c.isInstancedMesh) continue;
    const pos = c.geometry.attributes.position;
    const k = Math.min(32, pos.count);
    const points = Array.from({ length: k }, (_, s) =>
      new Vector3()
        .fromBufferAttribute(pos, Math.floor((s * pos.count) / k))
        .applyMatrix4(c.matrixWorld),
    );
    const on = new Set();
    solid.forEach((m, i) => {
      if (skip(c, m) || (!seen(c) && seen(m))) return;
      let inside = 0;
      for (const p of points) if (boxes[i].containsPoint(p)) inside++;
      if (inside >= k * 0.6) on.add(i);
    });
    for (const i of on) wanted.add(i);
    if (on.size) looks.push({ c, k, points, on });
  }
  if (!looks.length) return out;
  const grid = triangleGrid(
    solid.map((m, i) => (wanted.has(i) ? m : null)),
    Math.max(eps * 8, size / 48),
    eps,
  );
  const q = new Vector3();
  const tri = new Triangle();
  for (const { c, k, points, on: may } of looks) {
    const hits = new Map();
    let misses = 0;
    for (let s = 0; s < k && misses <= k * 0.4; s++) {
      const p = points[s];
      let on = -1;
      for (const t of grid.near(p)) {
        if (!may.has(grid.owner[t])) continue;
        const o = t * 9;
        const v = grid.tris;
        tri.a.set(v[o], v[o + 1], v[o + 2]);
        tri.b.set(v[o + 3], v[o + 4], v[o + 5]);
        tri.c.set(v[o + 6], v[o + 7], v[o + 8]);
        if (tri.closestPointToPoint(p, q).distanceTo(p) <= eps) {
          on = grid.owner[t];
          break;
        }
      }
      if (on < 0) misses++;
      else hits.set(on, (hits.get(on) || 0) + 1);
    }
    for (const [i, h] of hits)
      if (h >= k * 0.6) {
        out.set(c, solid[i]);
        break;
      }
  }
  return out;
}
/** The world triangles of meshes `list` (null: none) in cubes of side `cell`
    (each in those its box, `pad` wider, meets), to find the ones near a
    point: { tris (9 numbers each), owner (its mesh's index), near(p) → indices }. */
function triangleGrid(list, cell, pad) {
  const tris = [];
  const owner = [];
  const cells = new Map();
  const v = new Vector3();
  const key = (x, y, z) => `${x},${y},${z}`;
  list.forEach((m, mi) => {
    if (!m) return;
    const pos = m.geometry.attributes.position;
    const ix = m.geometry.index;
    const n = ix ? ix.count : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const at = tris.length;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, ix ? ix.getX(t + k) : t + k).applyMatrix4(
          m.matrixWorld,
        );
        tris.push(v.x, v.y, v.z);
      }
      const id = owner.push(mi) - 1;
      const lo = [0, 1, 2].map((a) =>
        Math.floor(
          (Math.min(tris[at + a], tris[at + 3 + a], tris[at + 6 + a]) - pad) /
            cell,
        ),
      );
      const hi = [0, 1, 2].map((a) =>
        Math.floor(
          (Math.max(tris[at + a], tris[at + 3 + a], tris[at + 6 + a]) + pad) /
            cell,
        ),
      );
      // (A triangle across most of the model's box isn't looked for: it'd fill the grid.)
      if (
        (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) >
        20000
      )
        continue;
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            const k = key(x, y, z);
            const list = cells.get(k);
            if (list) list.push(id);
            else cells.set(k, [id]);
          }
    }
  });
  return {
    tris,
    owner,
    near: (p) =>
      cells.get(
        key(
          Math.floor(p.x / cell),
          Math.floor(p.y / cell),
          Math.floor(p.z / cell),
        ),
      ) || [],
  };
}

/** Where the atlas's material goes among the kept ones (`made`, bucketsOf's)
    so parts lying flush on one another (`pairs`, each part → the one it lies
    on, in another of these meshes) are drawn in the order they were: three
    draws solid meshes by material, in the order the materials were made, and
    two surfaces in one place show whichever is drawn last. The kept ones are
    made in the order they were among themselves, so only the atlas's can turn
    a pair round: { at (0, before them all), flipped: the parts it still does }. */
function drawOrder(made, pairs) {
  const kept = made.filter((b) => b.kept).sort((a, b) => a.kept.id - b.kept.id);
  const atlas = made.find((b) => !b.kept);
  const bucket = new Map();
  const pieces = new Map();
  for (const b of made)
    for (const p of b.pieces) {
      bucket.set(p, b);
      if (!pieces.has(p.mesh)) pieces.set(p.mesh, []);
      pieces.get(p.mesh).push(p);
    }
  const flipped = (at) => {
    const rank = new Map(kept.map((b, i) => [b, i < at ? i : i + 1]));
    if (atlas) rank.set(atlas, at);
    return [...pairs]
      .filter(([m, on]) =>
        pieces.get(m).some((a) =>
          pieces.get(on).some((b) => {
            const [x, y] = [bucket.get(a), bucket.get(b)];
            return (
              x !== y &&
              Math.sign(a.mat.id - b.mat.id) !==
                Math.sign(rank.get(x) - rank.get(y))
            );
          }),
        ),
      )
      .map(([m]) => m);
  };
  let best = { at: 0, flipped: flipped(0) };
  for (let at = 1; atlas && at <= kept.length && best.flipped.length; at++) {
    const f = flipped(at);
    if (f.length < best.flipped.length) best = { at, flipped: f };
  }
  return best;
}

/** Plan `plan`'s groups as they'll merge: each one's meshes (bucketsOf),
    with what lies flush on a part that stays apart left apart too, unless
    that part keeps its material and can be made anew with it, and what
    would be drawn the other way round on a part in another mesh (again, as
    each one left changes the rest): { built: [{ group, made, at }], out }. */
function settle(root, plan, name) {
  const out = [...plan.out];
  const groups = plan.groups.map((g) => ({
    ...g,
    meshes: [...g.meshes],
    rescue: new Set(),
    never: new Set(),
  }));
  const leave = (m, why) => {
    out.push({ id: m.userData?.fid, name: name(m), why });
    for (const g of groups) g.meshes = g.meshes.filter((x) => x !== m);
  };
  for (let round = 0; round < 8; round++) {
    let changed = false;
    const built = groups.map((group) => ({
      group,
      at: 0,
      ...bucketsOf(tilesOf(group.meshes), group.rescue),
    }));
    const taken = new Set(built.flatMap((b) => [...b.taken]));
    const apart = meshesUnder(root, 'all').filter(
      (m) => shown(m, root) && !taken.has(m),
    );
    for (const [m, on] of flushOn([...taken], apart, root)) {
      // On a part of its group that keeps its material with none to share
      // it: that's made anew too, so this one can come along.
      const { group, all } = built.find((b) => b.taken.has(m));
      const mats = all.filter(
        (b) => b.kept && b.meshes.has(on) && !group.never.has(b.kept),
      );
      if (mats.length) for (const b of mats) group.rescue.add(b.kept);
      else leave(m, `it lies flush on ${name(on)}, which stays apart`);
      changed = true;
    }
    if (changed) continue;
    for (const b of built) {
      if (b.made.length < 2) continue;
      // (A part wholly in one mesh with the one it lies on is drawn with it.)
      const only = new Map();
      for (const x of b.made)
        for (const m of x.meshes) only.set(m, only.has(m) ? null : x);
      const mine = [...b.taken];
      const pairs = flushOn(
        mine,
        mine,
        root,
        (c, o) => c === o || (!!only.get(c) && only.get(c) === only.get(o)),
      );
      const order = drawOrder(b.made, pairs);
      b.at = order.at;
      // A material made anew for parts that can't come along after all
      // stays as it was (and they're said to lie on it next round).
      const undone = [];
      for (const k of b.group.rescue) {
        const x = b.made.find((y) => y.kept === k);
        if (
          x &&
          x.meshes.size === 1 &&
          ![...pairs].some(
            ([m, on]) => x.meshes.has(on) && !order.flipped.includes(m),
          )
        ) {
          b.group.rescue.delete(k);
          b.group.never.add(k);
          undone.push(x);
          changed = true;
        }
      }
      for (const m of order.flipped) {
        if (undone.some((x) => x.meshes.has(pairs.get(m)))) continue;
        leave(
          m,
          `it lies flush on ${name(pairs.get(m))}, and merged they’d be drawn the other way round`,
        );
        changed = true;
      }
    }
    if (changed) continue;
    const ready = [];
    for (const b of built) {
      for (const m of b.group.meshes) {
        const kept =
          !b.taken.has(m) && b.all.find((x) => x.kept && x.meshes.has(m));
        if (kept)
          out.push({
            id: m.userData?.fid,
            name: name(m),
            why: `${kept.pieces.find((p) => p.mesh === m).tile.why}, and no other part merging has its material`,
          });
      }
      b.group.meshes = b.group.meshes.filter((m) => b.taken.has(m));
      // A skinned group needs the mesh that gives its skin.
      if (b.made.length && (!b.group.arm || b.taken.has(b.group.first)))
        ready.push(b);
    }
    return { built: ready, out };
  }
  return { built: [], out };
}

/* As a step. */

/** `o` back under `parent`, at `at` among its children. */
function insertAt(parent, o, at) {
  parent.add(o);
  const kids = parent.children;
  kids.splice(kids.indexOf(o), 1);
  kids.splice(Math.min(at, kids.length), 0, o);
}

/** Parts `ids` ('all') of `root` merged, each group into one mesh with an
    atlas of at most `size` px: { undo, redo, ids, fact }. `anims`: the
    model's motions (what moves a part keeps it apart); `name`: scene.js
    displayName; `title`: the model's; `ensureIds` names the new meshes. Throws (with `op`) when
    nothing can be merged, saying why. */
export function mergeStep(
  root,
  ids,
  {
    size = 2048,
    anims = [],
    name = (o) => o.name,
    title = 'Model',
    ensureIds = () => {},
  } = {},
) {
  if (typeof document === 'undefined')
    throw Object.assign(new Error('Merging draws its atlas in a browser.'), {
      op: true,
    });
  const most = ATLAS_SIZES.includes(size) ? size : 2048;
  const plan = mergePlan(root, ids, { anims, name });
  const before = drawCalls(
    meshesUnder(root, 'all').filter((m) => shown(m, root)),
  );
  const made = [];
  const { built, out } = settle(root, plan, name);
  const taken = new Set();
  for (const { group, made: meshes, at } of built) {
    const parent = group.arm
      ? group.first.parent
      : commonParent(group.meshes, root);
    // Made in the order they're to be drawn (drawOrder): the kept materials
    // as they were among themselves, the atlas's at `at`.
    const order = meshes
      .filter((b) => b.kept)
      .sort((a, b) => a.kept.id - b.kept.id);
    const atlasOne = meshes.find((b) => !b.kept);
    if (atlasOne) order.splice(at, 0, atlasOne);
    for (const b of order) {
      let side = 0;
      let shrunk = false;
      let tiles = [];
      let atlas = null;
      let material;
      if (b.kept) material = b.kept.clone();
      else {
        tiles = [...new Set(b.pieces.map((p) => p.tile))];
        ({ size: side, shrunk } = layoutTiles(tiles, most));
        atlas = drawAtlases(
          tiles,
          side,
          group.blend
            ? 'blend'
            : b.pieces.some((p) => p.mat.alphaTest > 0)
              ? 'mask'
              : null,
        );
        material = mergedMaterial(group, b.pieces, atlas);
      }
      const geometry = mergedGeometry(group, b.pieces, side, parent);
      let mesh;
      if (group.arm) {
        mesh = new SkinnedMesh(geometry, material);
        mesh.position.copy(group.first.position);
        mesh.quaternion.copy(group.first.quaternion);
        mesh.scale.copy(group.first.scale);
        mesh.bind(group.skeleton, group.first.bindMatrix);
      } else mesh = new Mesh(geometry, material);
      if (group.shapes) {
        const src = group.meshes[0];
        mesh.morphTargetDictionary = { ...src.morphTargetDictionary };
        mesh.morphTargetInfluences = [...(src.morphTargetInfluences || [])];
      }
      const parts = [...b.meshes];
      mesh.castShadow = parts.some((m) => m.castShadow);
      mesh.receiveShadow = parts.some((m) => m.receiveShadow);
      const names = parts.map((m) => name(m));
      // (The model's name when it's all of it; a kept material's, or its biggest part's.)
      const tris = new Map();
      for (const p of b.pieces)
        tris.set(p.mesh, (tris.get(p.mesh) || 0) + p.count);
      const biggest = [...tris].sort((x, y) => y[1] - x[1])[0][0];
      const label = b.kept
        ? b.kept.name || name(biggest)
        : ids === 'all' ||
            group.meshes.length ===
              meshesUnder(root, 'all').filter((m) => shown(m, root)).length
          ? title
          : names[0];
      mesh.name = `${label} merged${group.blend ? ', see-through' : ''}`.slice(
        0,
        60,
      );
      mesh.userData.merged = {
        of: [...new Set(names)].slice(0, 20),
        ...(b.kept ? { kept: true } : { atlas: side }),
      };
      made.push({ mesh, parent, group, bucket: b, side, shrunk, tiles, atlas });
    }
    for (const m of group.meshes) taken.add(m);
  }
  if (!made.length) {
    const why = out.length
      ? `: ${out
          .slice(0, 4)
          .map((x) => `${x.name} stays apart, ${x.why}`)
          .join('; ')}`
      : '';
    throw Object.assign(
      new Error(
        `There's nothing to merge${why || ' (it’s one mesh with one material already)'}.`,
      ),
      { op: true },
    );
  }
  // Out with the parts merged (what hangs from one that isn't merged stays
  // where it is in the world), in with the merged.
  const gone = [...taken].map((o) => ({
    o,
    parent: o.parent,
    at: o.parent.children.indexOf(o),
    kids: o.children.filter((c) => !taken.has(c)),
  }));
  // (And the groups that held nothing else, so the file keeps no empty ones.)
  let emptied = null;
  const put = () => {
    for (const x of made) x.parent.add(x.mesh);
    for (const g of gone) {
      for (const c of g.kids) g.parent.attach(c);
      g.parent.remove(g.o);
    }
    if (!emptied) {
      emptied = [];
      for (const g of gone)
        for (
          let p = g.parent;
          p && p !== root && !p.isBone && !p.children.length && p.parent;
        ) {
          const up = p.parent;
          emptied.push({ o: p, parent: up, at: up.children.indexOf(p) });
          up.remove(p);
          p = up;
        }
    } else for (const e of emptied) e.parent.remove(e.o);
  };
  for (const x of made) x.parent.add(x.mesh);
  ensureIds(root);
  put();
  // Said: what was merged into what, the atlas, and what stays apart.
  const words = made.map((x) => {
    const k = x.bucket.meshes.size;
    const head = `${k} part${k === 1 ? '' : 's'} into ${x.mesh.name} (${x.mesh.userData.fid}${x.group.arm ? ', skinned' : ''}${x.group.shapes ? `, its ${x.group.meshes[0].geometry.morphAttributes.position.length} blend shapes kept` : ''})`;
    if (x.bucket.kept)
      return `${head}: ${k === 1 ? 'its' : 'their'} own material kept, its texture repeating across ${k === 1 ? 'it' : 'them'}`;
    const kinds = [
      'colour',
      x.atlas.normal && 'normal',
      x.atlas.orm &&
        (x.atlas.ao ? 'occlusion, roughness and metal' : 'roughness and metal'),
      x.atlas.emissive && 'glow',
      x.atlas.coat && 'clearcoat',
      x.atlas.specular && 'specular',
    ].filter(Boolean);
    const flat = x.tiles.every((t) => t.flat);
    return `${head}: one material, a ${n(x.side)} px atlas of ${listWords(kinds)}${flat ? ' (flat colours: none of them has a texture)' : ''}${x.shrunk ? `, its textures smaller to fit ${n(most)} px` : ''}`;
  });
  const drawnAfter = drawCalls(
    meshesUnder(root, 'all').filter((m) => shown(m, root)),
  );
  const said = [
    `Merged ${words.join('; ')}; draw calls ${n(before)} → ${n(drawnAfter)}`,
  ];
  if (plan.baked.length)
    said.push(
      `${listWords(plan.baked.slice(0, 6))}'s shape settings are baked in`,
    );
  if (out.length)
    said.push(
      `apart: ${out
        .slice(0, 8)
        .map((x) => `${x.name}${x.id ? ` (${x.id})` : ''}, ${x.why}`)
        .join('; ')}${out.length > 8 ? `; and ${out.length - 8} more` : ''}`,
    );
  if (
    made.some(
      (x) =>
        !x.bucket.kept && x.bucket.pieces.some((p) => p.mat.aoMap?.channel),
    )
  )
    said.push('its baked shadows on a second UV set are left off');
  return {
    undo: () => {
      for (const x of made) x.parent.remove(x.mesh);
      for (const e of [...emptied].reverse()) insertAt(e.parent, e.o, e.at);
      for (const g of [...gone].sort((a, b) => a.at - b.at)) {
        g.parent.add(g.o);
        const kids = g.parent.children;
        kids.splice(kids.indexOf(g.o), 1);
        kids.splice(Math.min(g.at, kids.length), 0, g.o);
        for (const c of g.kids) g.o.attach(c);
      }
    },
    redo: put,
    ids: made.map((x) => x.mesh.userData.fid),
    fact: said.join('; '),
    out,
  };
}

/** What merging parts `ids` would do, for the panel and the agent's scene:
    { merged, groups, kept, out, baked, see, drawn, after } (`groups`: the
    meshes made, `kept` of them keeping their material; `after`: the draw
    calls left, about; `see`: whether see-through parts make a mesh of their
    own). */
export function mergePreview(
  root,
  ids,
  { anims = [], name = (o) => o.name || 'Part' } = {},
) {
  if (!root) return null;
  const plan = mergePlan(root, ids, { anims, name });
  const { built, out } = settle(root, plan, name);
  let merged = 0;
  let calls = 0;
  let groups = 0;
  let kept = 0;
  let see = false;
  for (const { group, made } of built) {
    merged += group.meshes.length;
    calls += drawCalls(group.meshes);
    groups += made.length;
    kept += made.filter((b) => b.kept).length;
    see ||= group.blend;
  }
  const drawn = drawCalls(
    meshesUnder(root, 'all').filter((m) => shown(m, root)),
  );
  return {
    merged,
    groups,
    kept,
    out,
    baked: plan.baked,
    see,
    drawn,
    after: drawn - calls + groups,
  };
}

/** What a merge would do (mergePreview's), in words. */
export function mergeWords(p) {
  const apart = p.out.length
    ? ` Apart: ${p.out
        .slice(0, 3)
        .map((x) => `${x.name}, ${x.why}`)
        .join(
          '; ',
        )}${p.out.length > 3 ? `; and ${p.out.length - 3} more` : ''}.`
    : '';
  if (!p.merged)
    return `Nothing here to merge${p.out.length ? '.' : ': it’s one mesh with one material already.'}${apart}`;
  const why = [
    p.kept &&
      (p.kept === 1
        ? 'one keeps its own material, its texture repeating across it'
        : `${p.kept} keep their own materials, their textures repeating across them`),
    p.see && 'see-through parts make one of their own',
  ].filter(Boolean);
  const into =
    p.groups === 1
      ? 'one mesh'
      : `${p.groups} meshes${why.length ? ` (${why.join('; ')})` : ''}`;
  const baked = p.baked.length
    ? ` ${listWords(p.baked.slice(0, 4))}${p.baked.length > 4 ? ' and more' : ''}: shape settings baked in.`
    : '';
  return `${p.merged} parts into ${into}, ${n(p.drawn)} draw calls down to about ${n(p.after)}.${apart}${baked}`;
}
