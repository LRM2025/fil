/* Animated GLBs from Tripo. A retarget bakes only one motion into its file and
   doesn't always hold it in place, so the studio retargets each motion on its
   own, merges the clips onto the first file's skeleton, and pins the hips over
   the spot the model stands on. */
import { Matrix4, Quaternion, Vector3 } from 'three';

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export const GLB_MIME = 'model/gltf-binary';

/** A GLB model known by its bytes, as uploads are: a binary glTF 2.0 whose
    header says its own length (`total`, the whole file's, when only its
    start is at hand) and whose first chunk is its JSON. When that chunk is
    all here it must read as glTF 2. Null for anything else, whatever its
    name says. */
export function sniffGlb(body, { total } = {}) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) return null;
  const size = total || b.length;
  if (b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== size) return null;
  const len = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + len > size) return null;
  let json = null;
  if (20 + len <= b.length) {
    try {
      json = JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
    } catch {
      return null;
    }
    if (!/^2\./.test(String(json?.asset?.version || ''))) return null;
  }
  return {
    kind: '3d',
    mime: GLB_MIME,
    ext: 'glb',
    label: 'GLB',
    meshes: json ? (json.meshes || []).length : null,
  };
}

/** The JSON and binary chunks of a GLB. */
export function readGlb(body) {
  const b = Buffer.from(body);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC)
    throw new Error('This file is not a GLB model.');
  let json = null,
    bin = Buffer.alloc(0);
  for (let at = 12; at + 8 <= b.length; ) {
    const len = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const data = b.subarray(at + 8, at + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(data.toString('utf8'));
    else if (type === BIN_CHUNK && !bin.length) bin = data;
    at += 8 + len;
  }
  if (!json) throw new Error('This GLB has no scene.');
  return { json, bin };
}

export function writeGlb({ json, bin }) {
  const pad = (buf, fill) =>
    Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const body = pad(bin, 0);
  if (json.buffers?.[0]) json.buffers[0].byteLength = body.length;
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return [h, data];
  };
  const parts = [
    ...chunk(JSON_CHUNK, text),
    ...(body.length ? chunk(BIN_CHUNK, body) : []),
  ];
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + parts.reduce((n, p) => n + p.length, 0), 8);
  return Buffer.concat([head, ...parts]);
}

// An accessor's elements, tightly packed.
function accessorBytes({ json, bin }, index) {
  const a = json.accessors[index];
  const size = BYTES[a.componentType] * COMPONENTS[a.type];
  if (a.bufferView == null || a.sparse || !size)
    throw new Error('Tripo returned an animation this studio can’t merge.');
  const view = json.bufferViews[a.bufferView];
  const start = (view.byteOffset || 0) + (a.byteOffset || 0);
  const stride = view.byteStride || size;
  if (stride === size) return bin.subarray(start, start + size * a.count);
  const out = Buffer.alloc(size * a.count);
  for (let i = 0; i < a.count; i++)
    bin.copy(out, i * size, start + i * stride, start + i * stride + size);
  return out;
}

/** One model with every motion's clip: the first file's scene, with each
    file's first clip named after its motion, or with `all`, every clip each
    file has, under its own name. Clips find their bones by name. */
export function mergeClips(files, names = [], { all = false } = {}) {
  const [base] = files;
  const json = structuredClone(base.json);
  json.animations = [];
  json.buffers ??= [{ byteLength: 0 }];
  const chunks = [base.bin];
  let length = base.bin.length;
  const append = (data) => {
    const gap = (4 - (length % 4)) % 4;
    if (gap) chunks.push(Buffer.alloc(gap));
    json.bufferViews.push({
      buffer: 0,
      byteOffset: length + gap,
      byteLength: data.length,
    });
    chunks.push(data);
    length += gap + data.length;
    return json.bufferViews.length - 1;
  };
  const bone = new Map(json.nodes.map((n, i) => [n.name, i]));
  files.forEach((file, f) => {
    const clips = (file.json.animations || []).slice(0, all ? undefined : 1);
    const name = (clip) => (all ? clip.name : (names[f] ?? clip.name));
    if (f === 0) {
      for (const clip of clips)
        json.animations.push({ ...structuredClone(clip), name: name(clip) });
      return;
    }
    const copied = new Map();
    const copy = (index) => {
      if (!copied.has(index)) {
        const { bufferView, byteOffset, sparse, ...a } =
          file.json.accessors[index];
        json.accessors.push({
          ...a,
          bufferView: append(accessorBytes(file, index)),
        });
        copied.set(index, json.accessors.length - 1);
      }
      return copied.get(index);
    };
    for (const clip of clips) {
      const samplers = [];
      const channels = [];
      for (const ch of clip.channels) {
        const node = bone.get(file.json.nodes[ch.target.node]?.name);
        if (node == null) continue;
        const s = clip.samplers[ch.sampler];
        samplers.push({ ...s, input: copy(s.input), output: copy(s.output) });
        channels.push({
          ...ch,
          sampler: samplers.length - 1,
          target: { ...ch.target, node },
        });
      }
      if (channels.length)
        json.animations.push({ name: name(clip), samplers, channels });
    }
  });
  return { json, bin: Buffer.concat(chunks) };
}

/** Turns the whole scene a quarter turn about the up axis: `1` turns a model
    facing +Z (glTF's front) to face +X (Tripo's front), `-1` turns it back.
    Tripo rigs a character as if it faced +X, so a model it didn't make is
    turned before rigging and its results are turned back. */
export function quarterTurn(glb, dir) {
  const { json } = glb;
  const scene = json.scenes?.[json.scene ?? 0];
  if (!scene) return glb;
  json.nodes ??= [];
  json.nodes.push({
    name: 'Facing',
    rotation: [0, dir * Math.SQRT1_2, 0, Math.SQRT1_2],
    children: scene.nodes || [],
  });
  scene.nodes = [json.nodes.length - 1];
  return glb;
}

// Each node's rest transform in world space.
function restWorld(json) {
  const parent = [];
  json.nodes.forEach((n, i) => n.children?.forEach((c) => (parent[c] = i)));
  const local = (n) =>
    n.matrix
      ? new Matrix4().fromArray(n.matrix)
      : new Matrix4().compose(
          new Vector3(...(n.translation || [0, 0, 0])),
          new Quaternion(...(n.rotation || [0, 0, 0, 1])),
          new Vector3(...(n.scale || [1, 1, 1])),
        );
  const world = [];
  const of = (i) =>
    i == null
      ? new Matrix4()
      : (world[i] ??= of(parent[i]).clone().multiply(local(json.nodes[i])));
  return { parent, of };
}

const floats = (glb, index) => {
  const a = glb.json.accessors[index];
  const view = glb.json.bufferViews[a.bufferView];
  if (
    a.componentType !== 5126 ||
    (view.byteStride && view.byteStride !== 4 * COMPONENTS[a.type])
  )
    return null;
  const at = glb.bin.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0);
  return new Float32Array(
    glb.bin.buffer.slice(at, at + 4 * COMPONENTS[a.type] * a.count),
  );
};

/** Holds every clip in place: the bone that travels furthest across the floor
    (the hips) loses its drift and starting offset, keeping its bob and sway. */
export function inPlace(glb) {
  const { json } = glb;
  const { parent, of } = restWorld(json);
  for (const clip of json.animations || []) {
    let best = null;
    for (const ch of clip.channels) {
      const s = clip.samplers[ch.sampler];
      if (ch.target.path !== 'translation' || s.interpolation === 'CUBICSPLINE')
        continue;
      const times = floats(glb, s.input);
      const keys = floats(glb, s.output);
      if (!times || !keys || times.length < 2) continue;
      const P = of(parent[ch.target.node]);
      const rest = new Vector3(
        ...(json.nodes[ch.target.node].translation || [0, 0, 0]),
      ).applyMatrix4(P);
      const world = [];
      let reach = 0;
      for (let i = 0; i < times.length; i++) {
        const w = new Vector3(keys[i * 3], keys[i * 3 + 1], keys[i * 3 + 2])
          .applyMatrix4(P)
          .sub(rest);
        reach = Math.max(reach, Math.hypot(w.x, w.z));
        world.push(w);
      }
      if (reach > 0.01 && (!best || reach > best.reach))
        best = { reach, s, times, keys, P, rest, world };
    }
    if (!best) continue;
    const { s, times, keys, P, rest, world } = best;
    const inv = P.clone().invert();
    const t0 = times[0];
    const span = times[times.length - 1] - t0 || 1;
    const [first, last] = [world[0], world[world.length - 1]];
    world.forEach((w, i) => {
      const k = (times[i] - t0) / span;
      const p = new Vector3(
        w.x - (first.x + (last.x - first.x) * k),
        w.y,
        w.z - (first.z + (last.z - first.z) * k),
      )
        .add(rest)
        .applyMatrix4(inv);
      keys.set([p.x, p.y, p.z], i * 3);
    });
    const a = json.accessors[s.output];
    const view = json.bufferViews[a.bufferView];
    Buffer.from(keys.buffer).copy(
      glb.bin,
      (view.byteOffset || 0) + (a.byteOffset || 0),
    );
    // The bounds no longer match the keys.
    delete a.min;
    delete a.max;
  }
  return glb;
}
