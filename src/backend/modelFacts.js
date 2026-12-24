// What a 3D model is made of, read from its glTF JSON alone (the full view
// reads the start of the file, never the whole model): the triangles it
// draws and its texture maps.

// Triangles per primitive by glTF mode: lists (4, the default), strips (5)
// and fans (6). Points and lines draw none.
const PER_MODE = {
  4: (n) => Math.floor(n / 3),
  5: (n) => Math.max(0, n - 2),
  6: (n) => Math.max(0, n - 2),
};

function meshTriangles(json, mesh) {
  let tris = 0;
  for (const p of mesh?.primitives || []) {
    const per = PER_MODE[p.mode ?? 4];
    const at = json.accessors?.[p.indices ?? p.attributes?.POSITION];
    if (per && at?.count) tris += per(at.count);
  }
  return tris;
}

// Material slots as they read: the core ones by name, an extension's from
// its key (clearcoatRoughnessTexture reads "Clearcoat roughness").
const SLOTS = {
  baseColorTexture: 'Color',
  metallicRoughnessTexture: 'Metal/rough',
  normalTexture: 'Normal',
  occlusionTexture: 'Occlusion',
  emissiveTexture: 'Emissive',
  diffuseTexture: 'Color',
  specularGlossinessTexture: 'Specular/gloss',
};
const ORDER = [
  'Color',
  'Normal',
  'Metal/rough',
  'Specular/gloss',
  'Occlusion',
  'Emissive',
];
const slotLabel = (key) =>
  SLOTS[key] ||
  key
    .replace(/Texture$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

/** The model's triangles, as drawn (a mesh placed twice counts twice), and
    its maps: how many images its materials use (`maps`) and the slots they
    fill (`slots`, "Color", "Normal", …). */
export function modelFacts(json) {
  // The scene shown, node by node, so instances count; a file without
  // scenes counts each mesh once.
  let triangles = 0;
  const scene = json.scenes?.[json.scene ?? 0];
  if (scene) {
    const seen = new Set();
    const walk = (i) => {
      const node = json.nodes?.[i];
      // A loop of children is a broken file; each node counts once.
      if (!node || seen.has(i)) return;
      seen.add(i);
      if (node.mesh != null) {
        const copies =
          json.accessors?.[
            node.extensions?.EXT_mesh_gpu_instancing?.attributes?.TRANSLATION
          ]?.count || 1;
        triangles += meshTriangles(json, json.meshes?.[node.mesh]) * copies;
      }
      for (const c of node.children || []) walk(c);
    };
    for (const i of scene.nodes || []) walk(i);
  } else {
    for (const m of json.meshes || []) triangles += meshTriangles(json, m);
  }

  // Each texture a material points to, by the image it shows (a texture's
  // own source, or its WebP, KTX2 or AVIF one): one image filling two slots
  // (occlusion packed with metal/rough) is one map.
  const images = new Set();
  const slots = [];
  const visit = (obj) => {
    for (const [key, v] of Object.entries(obj || {})) {
      if (!v || typeof v !== 'object') continue;
      if (key.endsWith('Texture') && Number.isInteger(v.index)) {
        const tex = json.textures?.[v.index];
        const src =
          tex?.source ??
          Object.values(tex?.extensions || {}).find((e) => e?.source != null)
            ?.source;
        images.add(src != null ? 'i' + src : 't' + v.index);
        const label = slotLabel(key);
        if (!slots.includes(label)) slots.push(label);
      } else visit(v);
    }
  };
  for (const m of json.materials || []) visit(m);
  // The usual order (color, normal, metal/rough…), then any others.
  const at = (l) => (ORDER.includes(l) ? ORDER.indexOf(l) : ORDER.length);
  slots.sort((a, b) => at(a) - at(b));
  return { triangles, maps: images.size, slots };
}

// A note's parts that the full view measures for itself: "9,838 tris",
// "481.8 KB", "3 maps".
const MEASURED =
  /^~?[\d.,]+\s*[km]?\s*(tris|triangles|faces|polys|polygons|verts|vertices|maps?|textures?|bytes|[kmg]i?b)$/i;

/** A node's note as the full view shows it under the file's facts: its
    parts ("[Tripo3D] · 9,838 tris · 3 maps · Reconstruction brief") less
    the counts and sizes the facts already give, unbracketed: "Tripo3D ·
    Reconstruction brief". Null when nothing is left. */
export function noteBesides(note) {
  const parts = String(note || '')
    .split(/\s+·\s+|\s*\n+\s*/)
    .map((p) => p.trim().replace(/^\[(.+)\]$/, '$1'))
    .filter((p) => p && !MEASURED.test(p));
  return parts.length ? parts.join(' · ') : null;
}
