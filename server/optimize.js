import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  prune,
  weld,
  simplify,
  quantize,
  meshopt,
  textureCompress,
  compactPrimitive,
} from '@gltf-transform/functions';
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from 'meshoptimizer';
import sharp from 'sharp';

/* Tripo's meshes run past a million triangles (40 to 60 MB), most of it
   geometry the eye can't tell apart, while the surface detail lives in the
   textures and normal map. A generated model is stored as it came: that
   original is what downloads use. Should storage refuse a file that large,
   it's stored at the game standard of 150k triangles instead, with its
   textures as they are and no compression, so any 3D tool opens it.

   The studio shows a lighter view of it: at most 150k triangles, WebP
   textures up to 2048 px, quantized vertices and meshopt compression,
   under 3 MB. When it doesn't fit, it steps down to 100k triangles, then to
   1024 px textures. Rig and Animate give Tripo the same lean version.

   Tripo's material maps also mark skin, hair and cloth nearly as glossy as
   polished metal, which in a viewer's studio light reads as wet plastic.
   A view of a Tripo model (satin) keeps metal as it is and gives everything
   else at least a satin finish. */
export const VIEW_STEPS = [
  { triangles: 150000, texture: 2048 },
  { triangles: 100000, texture: 2048 },
  { triangles: 100000, texture: 1024 },
];
// Models up to this size are shown as they are; views stay under it.
export const VIEW_MIN_BYTES = 3 * 1024 * 1024;
// The most triangles a view has, and a model stored when its original
// can't be.
export const FILE_TRIANGLES = 150000;

// Below this metalness a surface counts as non-metal, and gets at least this
// roughness in a satin view.
const METAL = 0.5;
const MIN_ROUGH = 0.65;

/** Satin, in place, for raw metallic-roughness pixels (roughness in green,
    metalness in blue) of a material with factors `metal` and `rough`:
    non-metal texels lose their metalness and get at least MIN_ROUGH
    roughness. The factors are folded into the pixels, so the material's
    become 1. */
export function satinPixels(px, channels, { metal = 1, rough = 1 } = {}) {
  for (let i = 0; i < px.length; i += channels) {
    const m = (px[i + 2] / 255) * metal;
    const r = (px[i + 1] / 255) * rough;
    if (m < METAL) {
      px[i + 2] = 0;
      px[i + 1] = Math.round(Math.max(r, MIN_ROUGH) * 255);
    } else {
      px[i + 2] = Math.round(m * 255);
      px[i + 1] = Math.round(r * 255);
    }
  }
  return px;
}

/** A transform giving every non-metal surface a satin finish, with
    metallic-roughness textures resized to `size` on the way. */
const satin = (size) => async (doc) => {
  const uses = new Map();
  for (const m of doc.getRoot().listMaterials()) {
    const tex = m.getMetallicRoughnessTexture();
    if (!tex) {
      if (m.getMetallicFactor() < METAL) {
        m.setMetallicFactor(0);
        m.setRoughnessFactor(Math.max(m.getRoughnessFactor(), MIN_ROUGH));
      }
      continue;
    }
    uses.set(tex, [...(uses.get(tex) || []), m]);
  }
  for (const [tex, mats] of uses) {
    const metal = mats[0].getMetallicFactor();
    const rough = mats[0].getRoughnessFactor();
    // A map shared by materials that weigh it differently stays as it is.
    if (
      !mats.every(
        (m) =>
          m.getMetallicFactor() === metal && m.getRoughnessFactor() === rough,
      )
    )
      continue;
    const { data, info } = await sharp(Buffer.from(tex.getImage()))
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    satinPixels(data, info.channels, { metal, rough });
    tex
      .setImage(
        await sharp(data, { raw: info })
          .png({ compressionLevel: 1 })
          .toBuffer(),
      )
      .setMimeType('image/png');
    for (const m of mats) m.setMetallicFactor(1).setRoughnessFactor(1);
  }
};

let io;
async function ready() {
  await Promise.all([
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
    MeshoptSimplifier.ready,
  ]);
  io ||= new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
}
const triangles = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce(
      (n, p) =>
        n +
        (p.getIndices()?.getCount() ??
          p.getAttribute('POSITION')?.getCount() ??
          0) /
          3,
      0,
    );

// A mesh past HUGE triangles (Meshy's unsimplified ones reach millions) is
// first thinned to COARSE by meshoptimizer's sloppy pass, which clusters
// vertices in a fraction of the careful pass's time and memory; the careful
// pass then works from that. Simplifying 4.7M triangles took 10 s and 1 GB
// at once, 1.3 s this way.
const HUGE = 2000000,
  COARSE = 600000;
const coarsen = () => (doc) => {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const ind = prim.getIndices(),
        pos = prim.getAttribute('POSITION');
      if (
        !ind ||
        prim.getMode() !== 4 ||
        ind.getCount() / 3 <= HUGE ||
        !(pos?.getArray() instanceof Float32Array)
      )
        continue;
      const [kept] = MeshoptSimplifier.simplifySloppy(
        Uint32Array.from(ind.getArray()),
        pos.getArray(),
        3,
        null,
        COARSE * 3,
        1,
      );
      ind.setArray(kept);
      compactPrimitive(prim);
    }
};

/** One view of a GLB at a triangle and texture budget. */
async function viewAt(body, { triangles: most, texture }, { satin: matte }) {
  const doc = await io.readBinary(new Uint8Array(body));
  await doc.transform(coarsen());
  const tris = triangles(doc);
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    ...(tris > most
      ? [
          simplify({
            simplifier: MeshoptSimplifier,
            ratio: most / tris,
            error: 0.001,
          }),
        ]
      : []),
    ...(matte ? [satin(texture)] : []),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      resize: [texture, texture],
      quality: 88,
    }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  return Buffer.from(await io.writeBinary(doc));
}
/** A GLB's view version (bytes in, bytes out): the first budget that comes
    in under 3 MB, or the smallest. `satin` gives non-metal surfaces a satin
    finish, for Tripo's models. */
export async function viewModel(body, { satin: matte = false } = {}) {
  await ready();
  let view;
  for (const step of VIEW_STEPS) {
    view = await viewAt(body, step, { satin: matte });
    if (view.length < VIEW_MIN_BYTES) break;
  }
  return view;
}

/** Whether a GLB is shown as a view version: one over 3 MB or with more
    than FILE_TRIANGLES triangles. */
export async function needsView(body) {
  if (body.length > VIEW_MIN_BYTES) return true;
  await ready();
  return triangles(await io.readBinary(new Uint8Array(body))) > FILE_TRIANGLES;
}

/** A generated GLB as it is stored when storage refuses the original (bytes
    in, bytes out): simplified to FILE_TRIANGLES when it has more, and
    otherwise as it came. */
export async function fileModel(body) {
  await ready();
  const doc = await io.readBinary(new Uint8Array(body));
  if (triangles(doc) <= FILE_TRIANGLES) return body;
  await doc.transform(coarsen());
  const tris = triangles(doc);
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    simplify({
      simplifier: MeshoptSimplifier,
      ratio: FILE_TRIANGLES / tris,
      error: 0.001,
    }),
  );
  return Buffer.from(await io.writeBinary(doc));
}

/** The model Tripo is given to rig or animate: the view's budget (at most
    150k triangles, under 3 MB) without the satin finish, so the rigged
    result keeps the model's own materials. Tripo reads its compressed
    geometry and WebP textures. */
export const leanModel = (body) => viewModel(body);
