import {
  AnimationClip,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NearestFilter,
  Quaternion,
  QuaternionKeyframeTrack,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chartUvs, grabScene, packCharts } from './pageGrab.js';
import { ensureIds, worldBox } from './scene.js';
import { MAX_LIGHTS, normalLook } from './look.js';
import { lensOf, normalCamera } from './shots.js';
import { exportGlb } from './exports.js';
import { baseOf, markGrown } from './regrow.js';
import { settingsOf, valuesOf } from './sourceSettings.js';

/* Open in 3D editor: a Three.js scene a page draws (a Code node's
   "Three.js scene", or any page with one) made a 3D model of named parts
   the 3D editor opens. pageGrab.js reads the scene in the page's frame;
   this makes what it read a model: its groups and meshes as parts, named
   by what the page's code called them (`const pot = new THREE.Mesh(…)` is
   Pot; one made in a loop, Leaf 1, Leaf 2…), materials and pictures, a
   surface drawn by a shader of the page's own as the picture baked from it,
   copies (an InstancedMesh) as one part, a big flat floor under it all as
   the look's ground, its lights, environment, tone, exposure and
   background as the look (look.js), its camera as a camera (shots.js), and
   what its loop moves as a motion that plays from the start, over and over.
   Saved as a GLB, it's a model like any other, that knows where it came
   from (fil.source: the page, its settings, each part as grown), so Scene ›
   Source can grow it again (regrow.js). */

/** The capture, as source to run in the page's frame (design/bridge.js
    'run3'): a function of the bridge's scene and the options. */
export const grabCode = () =>
  `(t, o) => (${grabScene})(t, o, ${chartUvs}, ${packCharts})`;

// Names that say nothing of what a thing is.
const GENERIC = new Set(
  'mesh m obj object object3d o group g grp node n child c item it el e x y z result res out ret tmp temp part instance inst clone copy self root scene thing shape geo geometry mat material light l cam camera a b d i j k p q r s t u v w h base entity target container wrapper holder pivot'.split(
    ' ',
  ),
);
// What a shape is, by its kind, for a part the page didn't name.
const GEO_WORDS = {
  BoxGeometry: 'Box',
  RoundedBoxGeometry: 'Box',
  SphereGeometry: 'Ball',
  CylinderGeometry: 'Cylinder',
  ConeGeometry: 'Cone',
  TorusGeometry: 'Ring',
  TorusKnotGeometry: 'Knot',
  RingGeometry: 'Ring',
  PlaneGeometry: 'Plane',
  CircleGeometry: 'Disc',
  LatheGeometry: 'Turned shape',
  TubeGeometry: 'Tube',
  ExtrudeGeometry: 'Shape',
  ShapeGeometry: 'Shape',
  CapsuleGeometry: 'Capsule',
  IcosahedronGeometry: 'Gem',
  OctahedronGeometry: 'Gem',
  DodecahedronGeometry: 'Gem',
  TetrahedronGeometry: 'Gem',
  PolyhedronGeometry: 'Gem',
  TextGeometry: 'Text',
};

/** The name a line of code gave what it made at column `col` (1-based):
    `const pot = new THREE.Mesh(` → pot; `this.lid = …`, `{ lid: … }` →
    lid; '' when it named nothing. */
export function nameAt(lines, line, col) {
  const s = lines[line - 1];
  if (typeof s !== 'string') return '';
  // Up to the call (`new THREE.Mesh(`, `THREE.Mesh(`, `mesh(`).
  const before = s
    .slice(0, Math.max(0, col - 1))
    .replace(/(?:\bnew\s+)?(?:[\w$]+\s*\.\s*)*$/, '');
  const m =
    /(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*[=:]\s*(?:new\s+)?$/.exec(before) ||
    /\.([A-Za-z_$][\w$]*)\s*=\s*$/.exec(before);
  return m && !/[=!<>]$/.test(before.trimEnd().slice(0, -1)) ? m[1] : '';
}
/** A code name as words: potMesh → Pot, leftArm → Left arm, LEAF_2 → Leaf 2. */
export function wordsOf(v) {
  let s = String(v || '').replace(/^[_$]+|[_$]+$/g, '');
  s = s.replace(/_?(mesh|group|grp|obj|object3d|object|node)$/i, '') || s;
  const w = s
    .replace(/[_$]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return w ? w[0].toUpperCase() + w.slice(1) : '';
}
/** What the page's code called a thing made where `from` says
    ([[line, col]], innermost first: a helper's generic `mesh` gives way to
    its caller's `pot`), in words, or ''. */
export function codeName(from, lines) {
  for (const [line, col] of from || []) {
    const v = nameAt(lines, line, col);
    if (v && !GENERIC.has(v.toLowerCase())) return wordsOf(v);
  }
  return '';
}
/** Each node's part name: its own name, else what the code called it,
    else what it is; a name given more than once numbered in turn. */
export function partNames(nodes, geos, lines) {
  const raw = nodes.map((n) => {
    if (n.name && n.name.trim()) return { name: n.name.trim().slice(0, 60) };
    const said = codeName(n.from, lines);
    if (said) return { name: said };
    if (n.type === 'group') return { name: 'Group' };
    const word = GEO_WORDS[geos[n.geo]?.kind] || 'Part';
    return { name: n.type === 'inst' ? `${word} copies` : word };
  });
  const count = new Map();
  for (const r of raw) count.set(r.name, (count.get(r.name) || 0) + 1);
  const seen = new Map();
  return raw.map((r) => {
    if (count.get(r.name) < 2) return r.name;
    const k = (seen.get(r.name) || 0) + 1;
    seen.set(r.name, k);
    return `${r.name} ${k}`;
  });
}

const hexOf = (n) =>
  '#' + ((Number(n) >>> 0) & 0xffffff).toString(16).padStart(6, '0');
const DEG = 180 / Math.PI;
const round = (v, k = 1000) => Math.round(v * k) / k;
const LIGHT_WORDS = {
  DirectionalLight: 'Sun',
  HemisphereLight: 'Sky light',
  AmbientLight: 'Ambient',
  PointLight: 'Point',
  SpotLight: 'Spot',
  RectAreaLight: 'Panel',
};
// three's tone mappings by number, as the look's.
const TONE_OF = {
  0: 'none',
  1: 'none',
  2: 'neutral',
  3: 'filmic',
  4: 'aces',
  5: 'neutral',
  6: 'agx',
  7: 'neutral',
};

/** A page's light as the look's: a sun from where it shines, a hemisphere
    or ambient light as a fill, a point or spot placed around the model's
    middle `c` (radius `r`) as bright where it lands. */
export function lookLight(l, c, r, name) {
  const base = {
    name: name || LIGHT_WORDS[l.type] || 'Light',
    color: hexOf(l.color),
    on: l.on !== false,
  };
  if (l.type === 'HemisphereLight' || l.type === 'AmbientLight')
    return {
      ...base,
      kind: 'fill',
      ground: hexOf(
        l.type === 'AmbientLight' ? l.color : (l.ground ?? 0x444450),
      ),
      strength: round(l.intensity, 100),
    };
  const sun = l.type === 'DirectionalLight';
  const d = sun
    ? l.p.map((v, i) => v - (l.target?.[i] ?? 0))
    : l.p.map((v, i) => v - c[i]);
  const len = Math.hypot(...d) || 1;
  const out = {
    ...base,
    kind: sun ? 'sun' : l.type === 'SpotLight' ? 'spot' : 'point',
    around: Math.round(Math.atan2(d[0], d[2]) * DEG),
    height: Math.round(Math.asin(Math.max(-1, Math.min(1, d[1] / len))) * DEG),
    shadow: !!l.cast,
  };
  if (sun) return { ...out, strength: round(l.intensity, 100) };
  // (The editor sets a near light's intensity to strength × its distance².)
  Object.assign(out, {
    distance: round(Math.min(12, Math.max(0.5, len / (r || 1))), 100),
    strength: round(l.intensity / (len * len), 100),
  });
  if (l.type === 'SpotLight')
    Object.assign(out, {
      angle: Math.round((l.angle ?? 0.5) * DEG),
      softness: round(l.penumbra ?? 0.3, 100),
    });
  return out;
}

/** The look for what was read: its lights (the brightest eight), sky
    (a page's environment is a room's light, as Studio's is), tone and
    exposure, background colour and ground. */
export function lookFromGrab(g, { centre, radius, ground, lines = [] }) {
  const lit = [...g.lights]
    .filter((l) => l.intensity > 0)
    .sort(
      (a, b) =>
        (b.type === 'DirectionalLight') - (a.type === 'DirectionalLight') ||
        b.intensity - a.intensity,
    );
  const lights = lit
    .slice(0, MAX_LIGHTS)
    .map((l) =>
      lookLight(l, centre, radius, l.name || codeName(l.from, lines)),
    );
  const bg =
    typeof g.scene.background === 'number'
      ? g.scene.background
      : g.renderer.clearAlpha > 0 && g.renderer.clear != null
        ? g.renderer.clear
        : null;
  return normalLook({
    lighting: 'custom',
    sky: g.scene.environment ? 'studio' : 'none',
    skyStrength: g.scene.environment ? round(g.scene.envIntensity, 100) : 1,
    exposure: g.renderer.exposure ?? 1,
    tone: TONE_OF[g.renderer.tone] || 'neutral',
    background:
      bg == null ? { kind: 'none' } : { kind: 'color', color: hexOf(bg) },
    floor: { shadow: !ground && lights.some((l) => l.shadow) },
    backdrop: ground
      ? {
          kind: 'ground',
          color: ground.color,
          material:
            ground.rough > 0.75
              ? 'matte'
              : ground.rough > 0.3
                ? 'satin'
                : 'glossy',
          size: ground.size,
          fade: g.scene.fog ? 0.75 : 0.5,
        }
      : { kind: 'none' },
    lights,
  });
}

/** The motion read over `seconds` + `fade`, as a loop `seconds` long: its
    first `fade` blended from the moment a loop later, so its end runs into
    its start. `values` frames of `stride` numbers (place, turn as a
    quaternion at 3–6, size). */
export function loopTrack(
  values,
  { stride = 10, fps, seconds, fade, quat = 3 },
) {
  const n = Math.round(seconds * fps);
  const f = Math.min(n, Math.round(fade * fps));
  const out = new Float32Array((n + 1) * stride);
  for (let i = 0; i <= n; i++) {
    const w = i < f ? 0.5 - 0.5 * Math.cos((Math.PI * i) / f) : 1;
    const a = (i + n) * stride,
      b = i * stride;
    const dot =
      values[a + quat] * values[b + quat] +
      values[a + quat + 1] * values[b + quat + 1] +
      values[a + quat + 2] * values[b + quat + 2] +
      values[a + quat + 3] * values[b + quat + 3];
    for (let j = 0; j < stride; j++) {
      const flip = dot < 0 && j >= quat && j < quat + 4 ? -1 : 1;
      out[i * stride + j] =
        w < 1
          ? values[a + j] * flip * (1 - w) + values[b + j] * w
          : values[b + j];
    }
    let l = 0;
    for (let j = quat; j < quat + 4; j++) l += out[i * stride + j] ** 2;
    l = Math.sqrt(l) || 1;
    for (let j = quat; j < quat + 4; j++) out[i * stride + j] /= l;
  }
  return out;
}

/** Parts' names in a few words: Leaf 1–14, Pot, or Lid and 3 more. */
export function namesWord(names) {
  if (!names.length) return 'a surface';
  if (names.length === 1) return names[0];
  const m = names.map((n) => /^(.*\S)\s+(\d+)$/.exec(n));
  if (m.every((x) => x && x[1] === m[0][1])) {
    const nums = m.map((x) => +x[2]).sort((a, b) => a - b);
    if (nums.every((v, i) => !i || v === nums[i - 1] + 1))
      return `${m[0][1]} ${nums[0]}–${nums.at(-1)}`;
  }
  return `${names[0]} and ${names.length - 1} more`;
}
/** What came over and what didn't, for the new model's note. */
export function grabNote(facts, from) {
  const said = [
    `Opened from ${from ? `the Three.js scene “${from}”` : 'a Three.js scene'}: ${facts.parts} part${facts.parts === 1 ? '' : 's'}`,
  ];
  for (const b of facts.baked || [])
    said.push(`what its own shader draws on ${b} baked into a picture`);
  if (facts.motion)
    said.push(`what it moves as the motion Loop (${facts.motion} s)`);
  if (facts.settings)
    said.push(
      `its ${facts.settings === 1 ? 'setting' : `${facts.settings} settings`} in Scene › Source, to grow it again`,
    );
  const left = [];
  const L = facts.left || {};
  if (L.points)
    left.push(`${L.points} point cloud${L.points === 1 ? '' : 's'}`);
  if (L.lines) left.push(`${L.lines} line${L.lines === 1 ? '' : 's'}`);
  if (L.sprites) left.push(`${L.sprites} sprite${L.sprites === 1 ? '' : 's'}`);
  if (L.shaders)
    left.push(
      `${L.shaders} shader surface${L.shaders === 1 ? '' : 's'} (as plain colour)`,
    );
  if (L.pictures)
    left.push(`${L.pictures} picture${L.pictures === 1 ? '' : 's'}`);
  if (L.fog) left.push('fog');
  if (L.background) left.push('its background picture');
  if (L.lights)
    left.push(`${L.lights} light${L.lights === 1 ? '' : 's'} past eight`);
  if (L.copies)
    left.push(
      `${L.copies} set${L.copies === 1 ? '' : 's'} of copies too large`,
    );
  return (
    said.join(', ') +
    '.' +
    (left.length ? ` Not brought over: ${left.join(', ')}.` : '')
  );
}

async function textureOf(r) {
  if (!r?.png) return null;
  const url = URL.createObjectURL(new Blob([r.png], { type: 'image/png' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const t = new Texture(img);
    t.flipY = r.flipY;
    t.wrapS = r.wrapS;
    t.wrapT = r.wrapT;
    t.repeat.fromArray(r.repeat);
    t.offset.fromArray(r.offset);
    t.rotation = r.rotation;
    t.center.fromArray(r.center);
    if (r.srgb) t.colorSpace = SRGBColorSpace;
    if (r.nearest) t.magFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const MAPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
];
/** A page's material as one a GLB keeps: standard (or physical, or plain
    unlit), from Phong's shininess a roughness. */
function materialOf(r, tex) {
  const Kind =
    r.type === 'MeshPhysicalMaterial'
      ? MeshPhysicalMaterial
      : r.type === 'MeshBasicMaterial'
        ? MeshBasicMaterial
        : MeshStandardMaterial;
  const m = new Kind();
  m.name = r.name || '';
  if (r.color != null) m.color.setHex(r.color);
  if (m.emissive && r.emissive != null) m.emissive.setHex(r.emissive);
  for (const k of [
    'opacity',
    'alphaTest',
    'side',
    'transparent',
    'vertexColors',
    'wireframe',
    'depthWrite',
    'toneMapped',
  ])
    if (r[k] !== undefined) m[k] = r[k];
  if (Kind !== MeshBasicMaterial) {
    for (const k of [
      'roughness',
      'metalness',
      'emissiveIntensity',
      'envMapIntensity',
      'aoMapIntensity',
      'flatShading',
    ])
      if (r[k] !== undefined) m[k] = r[k];
    if (r.type === 'MeshPhongMaterial')
      m.roughness = Math.min(
        1,
        Math.max(0.05, Math.sqrt(2 / ((r.shininess ?? 30) + 2))),
      );
    else if (r.type === 'MeshLambertMaterial') m.roughness = 0.9;
    else if (r.type === 'MeshToonMaterial') m.roughness = 0.8;
    if (r.normalScale) m.normalScale.fromArray(r.normalScale);
  }
  if (Kind === MeshPhysicalMaterial)
    for (const k of [
      'transmission',
      'thickness',
      'ior',
      'clearcoat',
      'clearcoatRoughness',
      'sheen',
      'sheenRoughness',
      'iridescence',
    ])
      if (r[k] !== undefined) m[k] = r[k];
  if (Kind === MeshPhysicalMaterial && r.sheenColor != null)
    m.sheenColor.setHex(r.sheenColor);
  for (const k of MAPS) {
    const t = tex[r.maps?.[k]];
    if (t && k in m) m[k] = t;
  }
  return m;
}
/** A surface baked from its shader: the picture is its colour (and what it
    cuts away), on what the material otherwise was. */
function bakedMaterialOf(r, b, t) {
  const Kind = b.unlit
    ? MeshBasicMaterial
    : r.type === 'MeshPhysicalMaterial'
      ? MeshPhysicalMaterial
      : MeshStandardMaterial;
  const m = new Kind({ map: t });
  m.name = r.name || '';
  m.side = r.side ?? 0;
  if (b.transparent) {
    m.transparent = true;
    m.opacity = 1;
  } else if (b.cut) m.alphaTest = 0.5;
  if (!b.unlit) {
    for (const k of [
      'roughness',
      'metalness',
      'emissiveIntensity',
      'envMapIntensity',
    ])
      if (r[k] !== undefined) m[k] = r[k];
    if (r.emissive != null) m.emissive.setHex(r.emissive);
  }
  return m;
}
function geometryOf(g, colours) {
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(g.position.a, g.position.k));
  if (g.normal)
    out.setAttribute('normal', new BufferAttribute(g.normal.a, g.normal.k));
  if (g.uv) out.setAttribute('uv', new BufferAttribute(g.uv.a, 2));
  if (colours && g.color)
    out.setAttribute('color', new BufferAttribute(g.color.a, g.color.k));
  // (Faces of under 65,536 points kept as 16-bit numbers: half the file.)
  if (g.index)
    out.setIndex(
      new BufferAttribute(
        g.position.a.length / g.position.k < 65535
          ? Uint16Array.from(g.index)
          : g.index,
        1,
      ),
    );
  for (const x of g.groups || []) out.addGroup(x.start, x.count, x.m);
  if (!g.normal) out.computeVertexNormals();
  return out;
}
// Copies past this many points in all stay out (a field of grass).
const COPIES_MOST = 1500000;

/** What `g` (pageGrab.js) read, as a model: { root (a Scene, its look,
    camera and motion in its extras), animations, facts }. `html`: the page
    as the frame had it, for the names its code gave and its settings;
    `asset`: the page's file, which Regrow runs again. */
export async function sceneFromGrab(
  g,
  { html = '', name = '', asset = null } = {},
) {
  const lines = String(html).split('\n');
  const left = { ...(g.left || {}) };
  if (g.scene.fog) left.fog = 1;
  if (g.scene.background === 'texture') left.background = 1;
  if (g.lights.filter((l) => l.intensity > 0).length > MAX_LIGHTS)
    left.lights = g.lights.length - MAX_LIGHTS;
  const tex = await Promise.all(g.texs.map(textureOf));
  const bakedOf = new Map();
  for (const b of g.baked) bakedOf.set(b.mat, b);
  const mats = g.mats.map((r) =>
    bakedOf.has(r.id) && tex[bakedOf.get(r.id).tex]
      ? bakedMaterialOf(r, bakedOf.get(r.id), tex[bakedOf.get(r.id).tex])
      : materialOf(r, tex),
  );
  // A baked surface's shapes, in its new UVs, by node.
  const shapeOf = new Map();
  for (const b of g.baked)
    for (const s of b.shapes) for (const id of s.nodes) shapeOf.set(id, s);
  const geoCache = new Map();
  const names = partNames(g.nodes, g.geos, lines);
  const root = new Scene();
  root.name = name || g.title || 'Scene';
  const objs = [];
  for (const n of g.nodes) {
    const parent = n.parent < 0 ? root : objs[n.parent];
    let o;
    if (n.type === 'group') o = new Group();
    else {
      const matList = Array.isArray(n.mat)
        ? n.mat.map((i) => mats[i] || new MeshStandardMaterial())
        : mats[n.mat] || new MeshStandardMaterial();
      const colours = [].concat(matList).some((m) => m.vertexColors);
      const shape = shapeOf.get(n.id);
      let geo;
      if (shape) geo = geometryOf(shape, false);
      else if (g.geos[n.geo]) {
        const key = n.geo + (colours ? ':c' : '');
        geo = geoCache.get(key);
        if (!geo) geoCache.set(key, (geo = geometryOf(g.geos[n.geo], colours)));
      }
      if (!geo) {
        objs.push(null);
        continue;
      }
      if (n.type === 'inst') {
        // Copies as one part: each copy's shape where it stands.
        const pts = geo.attributes.position.count * n.count;
        if (pts > COPIES_MOST || !n.count) {
          left.copies = (left.copies || 0) + 1;
          objs.push(null);
          continue;
        }
        const list = [];
        const mx = new Matrix4();
        for (let i = 0; i < n.count; i++) {
          const c = geo.clone();
          c.applyMatrix4(mx.fromArray(n.matrices, i * 16));
          if (n.colors) {
            const k = c.attributes.position.count;
            const col = new Float32Array(k * 3);
            for (let v = 0; v < k; v++)
              col.set(n.colors.subarray(i * 3, i * 3 + 3), v * 3);
            c.setAttribute('color', new BufferAttribute(col, 3));
          }
          list.push(c);
        }
        geo = mergeGeometries(list, false) || geo;
        for (const c of list) c.dispose();
        if (n.colors && !Array.isArray(matList)) {
          const m = matList.clone();
          m.vertexColors = true;
          o = new Mesh(geo, m);
        }
      }
      o ||= new Mesh(geo, matList);
      o.castShadow = n.cast;
      o.receiveShadow = n.receive;
    }
    o.name = names[n.id];
    o.position.fromArray(n.p);
    o.quaternion.fromArray(n.q);
    o.scale.fromArray(n.s);
    o.visible = n.visible;
    (parent || root).add(o);
    objs.push(o);
  }

  /* A big flat floor under everything: the look's ground, not a part. */
  root.updateMatrixWorld(true);
  let ground = null;
  const meshes = objs.filter((o) => o?.isMesh && o.visible);
  for (const m of meshes) {
    if (m.children.length || m.material?.map || Array.isArray(m.material))
      continue;
    const box = worldBox(m);
    const size = box.getSize(new Vector3());
    const across = Math.max(size.x, size.z);
    if (size.y > across * 0.02) continue;
    const rest = new Vector3();
    const others = meshes
      .filter((x) => x !== m)
      .reduce((b, x) => b.union(worldBox(x)), worldBox(new Group()));
    if (others.isEmpty()) continue;
    others.getSize(rest);
    if (
      across < 2.5 * Math.max(rest.x, rest.z) ||
      box.max.y > others.min.y + rest.y * 0.05
    )
      continue;
    const r = Math.max(1e-3, rest.length() / 2);
    ground = {
      color: '#' + m.material.color.getHexString(),
      rough: m.material.roughness ?? 0.9,
      size: Math.round(Math.min(8, Math.max(3, across / 2 / r)) * 10) / 10,
    };
    m.removeFromParent();
    m.geometry.dispose();
    objs[objs.indexOf(m)] = null;
    break;
  }
  const box = worldBox(root);
  const centre = box.isEmpty()
    ? [0, 0, 0]
    : box.getCenter(new Vector3()).toArray();
  const radius = box.isEmpty()
    ? 1
    : Math.max(1e-3, box.getSize(new Vector3()).length() / 2);

  const fil = { look: lookFromGrab(g, { centre, radius, ground, lines }) };
  /* Its camera. */
  if (g.camera) {
    const p = new Vector3().fromArray(g.camera.p);
    const dir = new Vector3(0, 0, -1).applyQuaternion(
      new Quaternion().fromArray(g.camera.q),
    );
    const along = Math.max(
      new Vector3().fromArray(centre).sub(p).dot(dir),
      radius * 0.5,
    );
    const target = p.clone().addScaledVector(dir, along);
    fil.cameras = [
      normalCamera(
        {
          name: 'Its view',
          position: p.toArray().map((v) => round(v)),
          target: target.toArray().map((v) => round(v)),
          lens: lensOf(g.camera.fov),
          frame: '16:9',
        },
        'c1',
      ),
    ];
  }

  /* What its loop moves, as a motion played from the start. */
  const animations = [];
  let motion = 0;
  if (g.motion) {
    const { fps, seconds, fade } = g.motion;
    const times = Float32Array.from(
      { length: Math.round(seconds * fps) + 1 },
      (_, i) => i / fps,
    );
    const tracks = [];
    for (const tr of g.motion.tracks) {
      const o = objs[tr.node];
      if (!o) continue;
      const v = loopTrack(tr.values, { fps, seconds, fade });
      const pick = (from, k) => {
        const out = new Float32Array(times.length * k);
        for (let i = 0; i < times.length; i++)
          for (let j = 0; j < k; j++) out[i * k + j] = v[i * 10 + from + j];
        return out;
      };
      const varies = (from, k) => {
        for (let i = 1; i < times.length; i++)
          for (let j = 0; j < k; j++)
            if (Math.abs(v[i * 10 + from + j] - v[from + j]) > 1e-5)
              return true;
        return false;
      };
      if (varies(0, 3))
        tracks.push(
          new VectorKeyframeTrack(`${o.uuid}.position`, times, pick(0, 3)),
        );
      if (varies(3, 4))
        tracks.push(
          new QuaternionKeyframeTrack(
            `${o.uuid}.quaternion`,
            times,
            pick(3, 4),
          ),
        );
      if (varies(7, 3))
        tracks.push(
          new VectorKeyframeTrack(`${o.uuid}.scale`, times, pick(7, 3)),
        );
    }
    if (tracks.length) {
      animations.push(new AnimationClip('Loop', seconds, tracks));
      fil.events = [
        {
          id: 'e1',
          on: 'start',
          actions: [{ do: 'clip', name: 'Loop', loop: true }],
        },
      ];
      motion = seconds;
    }
  }
  // Where it came from, and each part as grown (Regrow, regrow.js).
  markGrown(root);
  const settings = settingsOf(html);
  if (asset)
    fil.source = {
      kind: 'three',
      asset,
      name: name || g.title || '',
      settings,
      values: valuesOf(settings),
      base: baseOf(root),
    };
  root.userData.fil = fil;
  ensureIds(root);
  let parts = 0;
  root.traverse((o) => o !== root && o.isMesh && parts++);
  // Each baked surface, by the parts that wear it.
  const baked = g.baked.map((b) =>
    namesWord(b.shapes.flatMap((x) => x.nodes).map((id) => names[id])),
  );
  return {
    root,
    animations,
    facts: {
      parts,
      baked,
      motion,
      left,
      settings: Object.keys(settings).length,
    },
  };
}

/** What `g` read, as a GLB file named `name`, and its note. */
export async function grabFile(g, { html, name, asset = null }) {
  const { root, animations, facts } = await sceneFromGrab(g, {
    html,
    name,
    asset,
  });
  try {
    const glb = await exportGlb(root, animations);
    const base =
      String(name || root.name || 'Scene')
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 80) || 'Scene';
    return {
      file: new File([glb], `${base}.glb`, { type: 'model/gltf-binary' }),
      note: grabNote(facts, name),
      facts,
    };
  } finally {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [].concat(o.material)) {
        for (const k of MAPS) m[k]?.dispose?.();
        m.dispose();
      }
    });
  }
}
