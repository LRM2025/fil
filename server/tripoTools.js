import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, prune } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readGlb } from './glb.js';
import { libraryFile, rejected, tripo } from './tripo.js';
import { startRun } from './model3d.js';
import { STORE_MAX } from './jobs.js';
import { boneRoles } from '../src/backend/model3d/bones.js';
import { RUN_GLB_MAX, UPSCALE_VIEWS } from '../src/backend/model3d/runs.js';

/* Tripo's tools on a canvas node (Split into parts, Retexture, Retopology,
   Upscale textures, Convert to FBX): the file on the wired node is what's
   sent. The 3D editor prepares these in the browser, where the scene is
   drawn (ModelEditor.jsx startRun); a node has no scene, and an agent's run
   has no browser, so here the server prepares the same things from the
   file, just before the run goes:

   part.glb  the editor's staticCopy: every mesh in the world as it stands,
             a skinned one in its saved pose, with no skeleton or motions,
             its pictures as JPEG or PNG (or the file whole, skeleton too,
             for an FBX: Tripo's convert keeps it), in the run's own folder.
   views     an upscale's four renders, drawn here rather than by WebGL:
             base colour under an even light, on the editor's grey.

   What saved scenes hold beyond meshes (a saved file has no hidden parts:
   exportGlb leaves them out) goes as it does from the editor. */

const JPEG = 'image/jpeg';
const PNG = 'image/png';
// The most a picture sent to Tripo is on its long side, as exportGlb's.
const PICTURE_MOST = 4096;
// Formats the editor's own exporter never writes: re-written for Tripo.
const PACKED = [
  'EXT_meshopt_compression',
  'KHR_mesh_quantization',
  'EXT_texture_webp',
  'KHR_draco_mesh_compression',
  'KHR_texture_basisu',
];

let io;
async function reader() {
  await MeshoptDecoder.ready;
  io ||= new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io;
}

/** 4 × 4 column matrices (glTF's), `a` then `b`, as a × b. */
function times(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
const point = (m, x, y, z) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];
const toward = (m, x, y, z) => [
  m[0] * x + m[4] * y + m[8] * z,
  m[1] * x + m[5] * y + m[9] * z,
  m[2] * x + m[6] * y + m[10] * z,
];

/** The doc's scene, or none. */
const sceneOf = (doc) =>
  doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0] || null;

/** The way a rigged model faces, from its arms as they stand: [x, 0, z]
    along an axis when it's within 25° of one (as repaint.js forwardOf), or
    null with no arms to read. */
function armsForward(doc) {
  const joints = doc
    .getRoot()
    .listSkins()
    .flatMap((s) => s.listJoints());
  if (!joints.length) return null;
  const roles = boneRoles([...new Set(joints.map((j) => j.getName()))]);
  const at = (role) => {
    const j = roles[role] && joints.find((x) => x.getName() === roles[role]);
    return j ? j.getWorldTranslation() : null;
  };
  const pair = [
    ['leftUpperArm', 'rightUpperArm'],
    ['leftShoulder', 'rightShoulder'],
    ['leftThigh', 'rightThigh'],
  ]
    .map(([l, r]) => [at(l), at(r)])
    .find(([l, r]) => l && r);
  if (!pair) return null;
  const [l, r] = pair;
  // (left − right) × up, flat.
  const dx = -(l[2] - r[2]);
  const dz = l[0] - r[0];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return null;
  const f = [dx / len, 0, dz / len];
  const ax =
    Math.abs(f[0]) > Math.abs(f[2])
      ? [Math.sign(f[0]), 0, 0]
      : [0, 0, Math.sign(f[2])];
  return f[0] * ax[0] + f[2] * ax[2] > Math.cos((25 * Math.PI) / 180) ? ax : f;
}

/** Every triangle mesh in `doc`'s scene baked in the world as it stands,
    each its own node at the origin; skeletons, motions, shapes and the rest
    gone (the editor's staticCopy). In place. */
function bakeStatic(doc) {
  const root = doc.getRoot();
  const scene = sceneOf(doc);
  if (!scene) return 0;
  const nodes = [];
  scene.traverse((n) => n.getMesh() && nodes.push(n));
  const fresh = doc.createScene(scene.getName());
  let count = 0;
  const buffer = root.listBuffers()[0] || doc.createBuffer();
  for (const node of nodes) {
    const mesh = node.getMesh();
    const world = node.getWorldMatrix();
    const skin = node.getSkin();
    const bones = skin
      ? (() => {
          const ibm = skin.getInverseBindMatrices();
          return skin
            .listJoints()
            .map((j, i) =>
              times(
                j.getWorldMatrix(),
                ibm
                  ? ibm.getElement(i, new Array(16))
                  : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
              ),
            );
        })()
      : null;
    const weights = node.getWeights().length
      ? node.getWeights()
      : mesh.getWeights();
    const baked = doc.createMesh(mesh.getName());
    for (const p of mesh.listPrimitives()) {
      // (Only surfaces: as the editor's, which takes its meshes.)
      if (p.getMode() !== 4) continue;
      const pos = p.getAttribute('POSITION');
      const norm = p.getAttribute('NORMAL');
      if (!pos) continue;
      const n = pos.getCount();
      const flat = new Float32Array(n * 3);
      const flatN = norm ? new Float32Array(n * 3) : null;
      const sets = skin
        ? p
            .listSemantics()
            .filter((s) => /^JOINTS_/.test(s))
            .map((s) => [
              p.getAttribute(s),
              p.getAttribute(s.replace('JOINTS', 'WEIGHTS')),
            ])
            .filter(([, w]) => w)
        : [];
      const targets = p
        .listTargets()
        .map((t, k) => [t.getAttribute('POSITION'), weights[k] || 0])
        .filter(([a, w]) => a && w);
      const v = [0, 0, 0];
      const nv = [0, 0, 0];
      const d = [0, 0, 0];
      const ji = [0, 0, 0, 0];
      const jw = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        for (const [a, w] of targets) {
          a.getElement(i, d);
          v[0] += d[0] * w;
          v[1] += d[1] * w;
          v[2] += d[2] * w;
        }
        if (norm) norm.getElement(i, nv);
        let ox = 0,
          oy = 0,
          oz = 0,
          nx = 0,
          ny = 0,
          nz = 0,
          total = 0;
        for (const [ja, wa] of sets) {
          ja.getElement(i, ji);
          wa.getElement(i, jw);
          for (let k = 0; k < 4; k++) {
            const w = jw[k];
            if (!w) continue;
            const m = bones[ji[k]];
            if (!m) continue;
            const q = point(m, v[0], v[1], v[2]);
            ox += q[0] * w;
            oy += q[1] * w;
            oz += q[2] * w;
            if (norm) {
              const r = toward(m, nv[0], nv[1], nv[2]);
              nx += r[0] * w;
              ny += r[1] * w;
              nz += r[2] * w;
            }
            total += w;
          }
        }
        if (total > 0) {
          flat[i * 3] = ox / total;
          flat[i * 3 + 1] = oy / total;
          flat[i * 3 + 2] = oz / total;
        } else {
          const q = point(world, v[0], v[1], v[2]);
          flat[i * 3] = q[0];
          flat[i * 3 + 1] = q[1];
          flat[i * 3 + 2] = q[2];
          if (norm) [nx, ny, nz] = toward(world, nv[0], nv[1], nv[2]);
        }
        if (norm) {
          const len = Math.hypot(nx, ny, nz) || 1;
          flatN[i * 3] = nx / len;
          flatN[i * 3 + 1] = ny / len;
          flatN[i * 3 + 2] = nz / len;
        }
      }
      const out = doc
        .createPrimitive()
        .setMaterial(p.getMaterial())
        .setIndices(p.getIndices());
      out.setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(flat).setBuffer(buffer),
      );
      if (flatN)
        out.setAttribute(
          'NORMAL',
          doc
            .createAccessor()
            .setType('VEC3')
            .setArray(flatN)
            .setBuffer(buffer),
        );
      for (const s of p.listSemantics())
        if (/^(TEXCOORD|COLOR)_/.test(s))
          out.setAttribute(s, p.getAttribute(s));
      baked.addPrimitive(out);
    }
    if (!baked.listPrimitives().length) {
      baked.dispose();
      continue;
    }
    fresh.addChild(
      doc.createNode(node.getName() || mesh.getName()).setMesh(baked),
    );
    count++;
  }
  for (const a of root.listAnimations()) a.dispose();
  for (const s of root.listSkins()) s.dispose();
  for (const n of root.listNodes())
    if (!n.getMesh() || !fresh.listChildren().includes(n)) n.dispose();
  for (const s of root.listScenes()) if (s !== fresh) s.dispose();
  root.setDefaultScene(fresh);
  return count;
}

/** Its pictures as the editor's exporter sends them: JPEG, or PNG where
    something shows through, none larger than PICTURE_MOST. In place. */
async function plainPictures(doc) {
  for (const tex of doc.getRoot().listTextures()) {
    const mime = tex.getMimeType();
    const size = tex.getSize();
    if (
      [JPEG, PNG].includes(mime) &&
      size &&
      Math.max(size[0], size[1]) <= PICTURE_MOST
    )
      continue;
    const clear = tex
      .listParents()
      .some(
        (m) =>
          m.propertyType === 'Material' &&
          m.getBaseColorTexture() === tex &&
          m.getAlphaMode() !== 'OPAQUE',
      );
    const shrunk = sharp(Buffer.from(tex.getImage())).resize(
      PICTURE_MOST,
      PICTURE_MOST,
      { fit: 'inside', withoutEnlargement: true },
    );
    tex
      .setImage(
        new Uint8Array(
          await (
            clear
              ? shrunk.png({ compressionLevel: 6 })
              : shrunk.flatten({ background: '#ffffff' }).jpeg({ quality: 90 })
          ).toBuffer(),
        ),
      )
      .setMimeType(clear ? PNG : JPEG);
    tex.setURI('');
  }
}

/** Whether `json` (a GLB's) can go to Tripo as it is, skeleton or not. */
const plainFile = (json, rigged) =>
  !(json.extensionsUsed || []).some((e) => PACKED.includes(e)) &&
  (rigged ||
    !(
      json.skins?.length ||
      json.animations?.length ||
      (json.meshes || []).some((m) =>
        m.primitives.some((p) => p.targets?.length),
      )
    ));

/** A GLB file (bytes) made ready for Tripo: `rigged` keeps its skeleton
    (an FBX's), else it's baked as it stands. Returns { body, doc } (`doc`
    the model as it's sent, read, when `views` asks for it to be drawn) and
    `forward`, the way it faces when its arms say. Refused, status 400, when
    it can't be read or has no surface to work on. */
export async function toolModel(file, { rigged = false, views = false } = {}) {
  let json;
  try {
    ({ json } = readGlb(file));
  } catch (e) {
    throw rejected(e.message);
  }
  const clean = plainFile(json, rigged);
  if (clean && !views) return { body: file, doc: null, forward: null };
  const glb = await reader();
  let doc;
  try {
    doc = (await glb.readBinary(new Uint8Array(file))).setLogger(
      new Logger(Logger.Verbosity.SILENT),
    );
  } catch {
    throw rejected('This model could not be prepared for Tripo.');
  }
  const forward = armsForward(doc);
  try {
    await doc.transform(dequantize());
    if (!rigged && !bakeStatic(doc))
      throw rejected('This file has no surface for Tripo to work on.');
    await plainPictures(doc);
    for (const e of doc.getRoot().listExtensionsUsed())
      if (PACKED.includes(e.extensionName)) e.dispose();
    await doc.transform(prune({ keepAttributes: true }));
    return {
      body: clean ? file : Buffer.from(await glb.writeBinary(doc)),
      doc,
      forward,
    };
  } catch (e) {
    if (e.status) throw e;
    throw rejected('This model could not be prepared for Tripo.');
  }
}

/** What `doc` looks like from its front, left, back and right, as an
    upscale sends: PNGs (Tripo matches its new textures to them), each as
    tall as the editor's sheet, on its grey. `forward` is the way it faces. */
export async function modelViews(
  doc,
  forward = [0, 0, 1],
  { height = 1152, background = [128, 128, 128] } = {},
) {
  // Twice over, then halved, for its edges.
  const SS = 2;
  const meshes = [];
  const pictures = new Map();
  const picture = async (tex) => {
    if (!tex) return null;
    if (!pictures.has(tex))
      pictures.set(
        tex,
        await sharp(Buffer.from(tex.getImage()))
          .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true })
          .catch(() => null),
      );
    return pictures.get(tex);
  };
  let ymin = Infinity,
    ymax = -Infinity;
  const scene = sceneOf(doc);
  const list = [];
  scene?.traverse((n) => n.getMesh() && list.push(n));
  const pts = [];
  for (const node of list)
    for (const p of node.getMesh().listPrimitives()) {
      if (p.getMode() !== 4 || !p.getAttribute('POSITION')) continue;
      const mat = p.getMaterial();
      const info = mat?.getBaseColorTextureInfo();
      const uv = p.getAttribute(`TEXCOORD_${info?.getTexCoord() || 0}`);
      const pos = p.getAttribute('POSITION').getArray();
      const m = node.getWorldMatrix();
      const n = pos.length / 3;
      const world = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const q = point(m, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        world.set(q, i * 3);
        if (q[1] < ymin) ymin = q[1];
        if (q[1] > ymax) ymax = q[1];
        if (i % Math.max(1, Math.floor(n / 30000)) === 0) pts.push(q);
      }
      meshes.push({
        pos: world,
        norm: p.getAttribute('NORMAL')?.getArray() || null,
        uv: uv?.getArray() || null,
        index: p.getIndices()?.getArray() || null,
        color: mat?.getBaseColorFactor() || [1, 1, 1, 1],
        map: await picture(mat?.getBaseColorTexture()),
        cut: mat?.getAlphaMode() === 'OPAQUE' ? 0 : 0.5,
      });
    }
  if (!meshes.length || !(ymax > ymin))
    throw rejected('This file has no surface for Tripo to work on.');
  const span = ymax - ymin;
  const pad = 0.04 * span;
  const k = (height * 0.88 * SS) / (span + 2 * pad);
  const f = [forward[0], 0, forward[2]];
  const left = [f[2], 0, -f[0]]; // up × forward
  const dirs = {
    front: f,
    left,
    back: [-f[0], 0, -f[2]],
    right: [-left[0], 0, -left[2]],
  };
  const out = [];
  for (const name of UPSCALE_VIEWS) {
    const d = dirs[name];
    // Its right on the picture, looking along −d with up up: (−d) × up.
    const sx = [d[2], 0, -d[0]];
    let lo = Infinity,
      hi = -Infinity;
    for (const q of pts) {
      const x = q[0] * sx[0] + q[2] * sx[2];
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    const W = Math.max(2, Math.min(4096, Math.ceil((hi - lo + 2 * pad) * k)));
    const H = Math.ceil(height * SS);
    const depth = new Float32Array(W * H).fill(-Infinity);
    const rgb = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) rgb.set(background, i * 3);
    const top = ((span + 2 * pad) * k + H) / 2 - pad * k;
    const light = [
      d[0] * 0.75 + sx[0] * -0.35,
      0.56,
      d[2] * 0.75 + sx[2] * -0.35,
    ];
    for (const m of meshes) {
      const count = m.index ? m.index.length : m.pos.length / 3;
      for (let t = 0; t + 2 < count; t += 3) {
        const a = m.index ? m.index[t] : t,
          b = m.index ? m.index[t + 1] : t + 1,
          c = m.index ? m.index[t + 2] : t + 2;
        const ax =
            (m.pos[a * 3] * sx[0] + m.pos[a * 3 + 2] * sx[2] - lo + pad) * k,
          ay = top - (m.pos[a * 3 + 1] - ymin + pad) * k,
          bx = (m.pos[b * 3] * sx[0] + m.pos[b * 3 + 2] * sx[2] - lo + pad) * k,
          by = top - (m.pos[b * 3 + 1] - ymin + pad) * k,
          cx = (m.pos[c * 3] * sx[0] + m.pos[c * 3 + 2] * sx[2] - lo + pad) * k,
          cy = top - (m.pos[c * 3 + 1] - ymin + pad) * k;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (!area) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
          x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))),
          y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
          y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
        const az = m.pos[a * 3] * d[0] + m.pos[a * 3 + 2] * d[2],
          bz = m.pos[b * 3] * d[0] + m.pos[b * 3 + 2] * d[2],
          cz = m.pos[c * 3] * d[0] + m.pos[c * 3 + 2] * d[2];
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5,
              py = y + 0.5;
            const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
            const v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            const w = 1 - u - v;
            if (u < 0 || v < 0 || w < 0) continue;
            const z = u * az + v * bz + w * cz;
            const at = y * W + x;
            if (z <= depth[at]) continue;
            let r = m.color[0] * 255,
              g = m.color[1] * 255,
              bl = m.color[2] * 255,
              al = m.color[3];
            if (m.map && m.uv) {
              const tu = u * m.uv[a * 2] + v * m.uv[b * 2] + w * m.uv[c * 2];
              const tv =
                u * m.uv[a * 2 + 1] + v * m.uv[b * 2 + 1] + w * m.uv[c * 2 + 1];
              const iw = m.map.info.width,
                ih = m.map.info.height;
              const sxp = Math.min(
                iw - 1,
                Math.floor((tu - Math.floor(tu)) * iw),
              );
              const syp = Math.min(
                ih - 1,
                Math.floor((tv - Math.floor(tv)) * ih),
              );
              const o = (syp * iw + sxp) * 4;
              r *= m.map.data[o] / 255;
              g *= m.map.data[o + 1] / 255;
              bl *= m.map.data[o + 2] / 255;
              al *= m.map.data[o + 3] / 255;
            }
            if (al < m.cut) continue;
            let shade = 1;
            if (m.norm) {
              const nx =
                  u * m.norm[a * 3] + v * m.norm[b * 3] + w * m.norm[c * 3],
                ny =
                  u * m.norm[a * 3 + 1] +
                  v * m.norm[b * 3 + 1] +
                  w * m.norm[c * 3 + 1],
                nz =
                  u * m.norm[a * 3 + 2] +
                  v * m.norm[b * 3 + 2] +
                  w * m.norm[c * 3 + 2];
              const len = Math.hypot(nx, ny, nz) || 1;
              // An even light, with a little shape from over its shoulder.
              shade =
                0.82 +
                0.28 *
                  Math.max(
                    0,
                    (nx * light[0] + ny * light[1] + nz * light[2]) / len,
                  );
            }
            depth[at] = z;
            rgb[at * 3] = Math.min(255, r * shade);
            rgb[at * 3 + 1] = Math.min(255, g * shade);
            rgb[at * 3 + 2] = Math.min(255, bl * shade);
          }
      }
    }
    out.push(
      await sharp(Buffer.from(rgb.buffer), {
        raw: { width: W, height: H, channels: 3 },
      })
        .resize(Math.round(W / SS), Math.round(H / SS))
        .png({ compressionLevel: 6 })
        .toBuffer(),
    );
  }
  return out;
}

/** Sends tool run `run` (generationInput's): its file read from the
    library, prepared, put in the run's own folder (`stash`) and handed to
    Tripo as the editor's run hands it (startRun). Returns Tripo's task. */
export async function toolSubmit(run, { stash, send = tripo }) {
  const { url, kind, prompt, quad, faces, quality, preset, front } = run.input;
  const file = await libraryFile(url, RUN_GLB_MAX, 'model');
  const made = await toolModel(file, {
    rigged: kind === 'fbx',
    views: kind === 'upscale',
  });
  if (made.body.length > STORE_MAX)
    throw rejected('This model is too large to send to Tripo.');
  const input = await stash('part.glb', made.body, 'glb');
  const views =
    kind === 'upscale'
      ? await Promise.all(
          (
            await modelViews(
              made.doc,
              made.forward || (front ? [1, 0, 0] : [0, 0, 1]),
            )
          ).map((png, i) => stash(`view-${UPSCALE_VIEWS[i]}.png`, png, 'png')),
        )
      : undefined;
  // (Each is a link already: nothing to sign.)
  return startRun(
    { kind, prompt, input, quad, faces, quality, views, preset },
    async (x) => x,
    send,
  );
}
