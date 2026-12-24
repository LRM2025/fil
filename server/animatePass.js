import { Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readGlb, writeGlb } from './glb.js';
import { motionPass } from '../src/backend/model3d/motionPass.js';
import { settleShape } from '../src/backend/model3d/settle.js';

/* The motion pass (src/backend/model3d/motionPass.js) on what Tripo's
   Animate delivers, before it's stored: the shoes made one piece, a leg
   keyed apart from the other, hands out of the body and legs, the body out
   of the floor, on every clip, and the cloth of a sit hanging from the seat
   (blend shapes keyed into that clip). The editor's Fix runs the same pass;
   this way a character arrives with it done. */

const PATH = {
  quaternion: 'rotation',
  position: 'translation',
  scale: 'scale',
};
let io;
const same = (a, b) =>
  a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-6);

/** A rigged, animated GLB (bytes) with the motion pass done: { body, done }
    (`done`: { feet, legs, clips, shapes } it changed, or null when it had nothing
    to change, or no skeleton or clips, in which case `body` is as given).
    three reads the model without its pictures (there's nothing to decode
    them with here); the changed skin and clips are written into the file
    itself, so its pictures, materials and everything else stay as they
    are. */
export async function passModel(body) {
  const glb = readGlb(body);
  if (!glb.json.skins?.length || !glb.json.animations?.length)
    return { body, done: null };
  const bare = structuredClone(glb.json);
  delete bare.images;
  delete bare.textures;
  for (const m of bare.materials || []) {
    if (m.pbrMetallicRoughness) {
      delete m.pbrMetallicRoughness.baseColorTexture;
      delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    }
    for (const k of ['normalTexture', 'occlusionTexture', 'emissiveTexture'])
      delete m[k];
    delete m.extensions;
  }
  delete bare.extensionsUsed;
  delete bare.extensionsRequired;
  const bytes = writeGlb({ json: bare, bin: glb.bin });
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
  const root = new Group();
  root.add(gltf.scene);
  root.updateMatrixWorld(true);
  const before = gltf.animations;
  const { clips, feet, legs, shapes } = motionPass(root, before);
  const changed = clips.map((c, i) => c !== before[i]);
  if (!feet && !shapes && !changed.some(Boolean)) return { body, done: null };

  const json = structuredClone(glb.json);
  json.buffers ??= [{ byteLength: 0 }];
  const chunks = [glb.bin];
  let length = glb.bin.length;
  const view = (array) => {
    const data = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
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
  const accessor = (array, type, extra = {}) => {
    view(array);
    json.accessors.push({
      bufferView: json.bufferViews.length - 1,
      componentType: array instanceof Uint16Array ? 5123 : 5126,
      count: array.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type],
      type,
      ...extra,
    });
    return json.accessors.length - 1;
  };
  const assoc = gltf.parser.associations;
  // The shoes' new skin, on the primitive each mesh came from.
  if (feet)
    root.traverse((m) => {
      const at = m.isSkinnedMesh && assoc.get(m);
      if (!at || at.meshes == null || at.primitives == null) return;
      const { skinIndex, skinWeight } = m.geometry.attributes;
      const joints = new Uint16Array(skinIndex.count * 4);
      const weights = new Float32Array(skinWeight.count * 4);
      for (let i = 0; i < skinIndex.count; i++)
        for (let k = 0; k < 4; k++) {
          joints[i * 4 + k] = skinIndex.getComponent(i, k);
          weights[i * 4 + k] = skinWeight.getComponent(i, k);
        }
      const prim = json.meshes[at.meshes].primitives[at.primitives];
      prim.attributes.JOINTS_0 = accessor(joints, 'VEC4');
      prim.attributes.WEIGHTS_0 = accessor(weights, 'VEC4');
      // Marked done, as the editor marks it, so it isn't done twice.
      if (at.nodes != null)
        json.nodes[at.nodes].extras = {
          ...(json.nodes[at.nodes].extras || {}),
          shoesHeld: true,
        };
    });
  // Each changed clip's new tracks, as samplers on the bones they move.
  clips.forEach((clip, i) => {
    if (!changed[i]) return;
    const anim = json.animations[i];
    const old = new Map(before[i].tracks.map((t) => [t.name, t]));
    for (const track of clip.tracks) {
      const was = old.get(track.name);
      if (was && same(was.times, track.times) && same(was.values, track.values))
        continue;
      const [nodeName, prop] = [
        track.name.slice(0, track.name.lastIndexOf('.')),
        track.name.slice(track.name.lastIndexOf('.') + 1),
      ];
      const node = assoc.get(gltf.scene.getObjectByName(nodeName))?.nodes;
      if (node == null || !PATH[prop]) continue;
      const times = Float32Array.from(track.times);
      const input = accessor(times, 'SCALAR', {
        min: [times[0]],
        max: [times[times.length - 1]],
      });
      const output = accessor(
        Float32Array.from(track.values),
        prop === 'quaternion' ? 'VEC4' : 'VEC3',
      );
      const sampler = { input, output, interpolation: 'LINEAR' };
      const ch = anim.channels.find(
        (c) => c.target.node === node && c.target.path === PATH[prop],
      );
      // Its own sampler rewritten (the old keys then go unused), unless
      // another channel shares it.
      if (
        ch &&
        anim.channels.filter((c) => c.sampler === ch.sampler).length === 1
      )
        anim.samplers[ch.sampler] = sampler;
      else {
        anim.samplers.push(sampler);
        if (ch) ch.sampler = anim.samplers.length - 1;
        else
          anim.channels.push({
            sampler: anim.samplers.length - 1,
            target: { node, path: PATH[prop] },
          });
      }
    }
  });
  // The cloth's blend shapes (settle.js): each a sparse target (only the
  // points it moves) on the primitive, named, and keyed into its clip as
  // the node's weights. A file passed before has its own replaced.
  if (shapes)
    root.traverse((m) => {
      const names = Object.entries(m.morphTargetDictionary || {})
        .sort((a, b) => a[1] - b[1])
        .map(([n]) => n);
      if (!m.isSkinnedMesh || !names.some(settleShape)) return;
      const at = assoc.get(m);
      const node = at?.nodes ?? assoc.get(m.parent)?.nodes;
      if (at?.meshes == null || at.primitives == null || node == null) return;
      const prim = json.meshes[at.meshes].primitives[at.primitives];
      const g = m.geometry;
      prim.targets = names.map((name, k) => {
        if (!settleShape(name) && prim.targets?.[k]) return prim.targets[k];
        const target = {};
        for (const [attr, key] of [
          ['position', 'POSITION'],
          ['normal', 'NORMAL'],
        ]) {
          const a = g.morphAttributes[attr]?.[k];
          if (!a) continue;
          const rows = [];
          for (let i = 0; i < a.count; i++)
            if (a.getX(i) || a.getY(i) || a.getZ(i)) rows.push(i);
          const values = new Float32Array(rows.length * 3);
          const min = [0, 0, 0],
            max = [0, 0, 0];
          rows.forEach((i, r) => {
            for (let c = 0; c < 3; c++) {
              const x = a.getComponent(i, c);
              values[r * 3 + c] = x;
              min[c] = Math.min(min[c], x);
              max[c] = Math.max(max[c], x);
            }
          });
          json.accessors.push({
            componentType: 5126,
            count: a.count,
            type: 'VEC3',
            ...(key === 'POSITION' ? { min, max } : {}),
            ...(rows.length
              ? {
                  sparse: {
                    count: rows.length,
                    indices: {
                      bufferView: view(Uint32Array.from(rows)),
                      componentType: 5125,
                    },
                    values: { bufferView: view(values) },
                  },
                }
              : {}),
          });
          target[key] = json.accessors.length - 1;
        }
        return target;
      });
      const mesh = json.meshes[at.meshes];
      mesh.extras = { ...(mesh.extras || {}), targetNames: names };
      mesh.weights = names.map(() => 0);
      clips.forEach((clip, i) => {
        const tracks = clip.tracks.filter(
          (t) =>
            t.name.includes('.morphTargetInfluences[') &&
            settleShape(t.name.slice(t.name.indexOf('[') + 1, -1)),
        );
        if (!tracks.length) return;
        const times = Float32Array.from(tracks[0].times);
        const out = new Float32Array(times.length * names.length);
        for (const t of tracks) {
          const k = names.indexOf(t.name.slice(t.name.indexOf('[') + 1, -1));
          if (k >= 0)
            times.forEach((_, j) => (out[j * names.length + k] = t.values[j]));
        }
        const anim = json.animations[i];
        const sampler = {
          input: accessor(times, 'SCALAR', {
            min: [times[0]],
            max: [times[times.length - 1]],
          }),
          output: accessor(out, 'SCALAR'),
          interpolation: 'LINEAR',
        };
        const ch = anim.channels.find(
          (c) => c.target.node === node && c.target.path === 'weights',
        );
        if (ch) anim.samplers[ch.sampler] = sampler;
        else
          anim.channels.push({
            sampler: anim.samplers.push(sampler) - 1,
            target: { node, path: 'weights' },
          });
      });
    });
  const done = {
    feet,
    legs: Object.values(legs).reduce((n, x) => n + x, 0),
    clips: clips.filter((_, i) => changed[i]).map((c) => c.name),
    shapes,
  };
  // What the new skin and samplers replaced, dropped.
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  io ||= new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
  const doc = await io.readBinary(
    new Uint8Array(writeGlb({ json, bin: Buffer.concat(chunks) })),
  );
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  await doc.transform(prune({ propertyTypes: [PropertyType.ACCESSOR] }));
  return { body: Buffer.from(await io.writeBinary(doc)), done };
}
