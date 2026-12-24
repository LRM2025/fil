import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FloatType,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NeutralToneMapping,
  NoColorSpace,
  OrthographicCamera,
  PMREMGenerator,
  RedFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { worldGeometry } from './proc.js';
import { skeletonOf } from './pose.js';

/* Repaint (a paid run, server/model3dRepaint.js): the model's own textures
   painted in a style, keeping its shape, UVs, skeleton and motions. The
   editor bakes the model at rest, renders it from four sides a quarter turn
   apart (front, its right, back, its left) as one sheet (makeSheet), with
   a character's head close up from the front at its right end, Nano Banana
   restyles the sheet with every view kept in place, and paintBack projects
   the restyled views onto each texture through the UVs it already has:
   each texel takes the views that face it most, blended where they meet,
   those near an outline trusted less and the close-up more, and keeps its
   old colour where no view sees it. A new texture per old one, for the
   scene's tex op. */

// The sheet: Nano Banana's 21:9, four views across, on a plain grey it's
// told to keep.
export const SHEET = { width: 2688, height: 1152, background: '#808080' };
export const VIEWS = ['front', 'right', 'back', 'left'];
// The sides a texture is painted at, its own within these: a whole
// character often has one of 1024, too few texels for a face to hold what
// the close-up draws.
const TEXTURE_LEAST = 2048;
const TEXTURE_MOST = 4096;
// How much finer than the sheet each view's depth is measured: a face is
// only some 60 pixels across in the front view, too coarse to tell the
// skin under a nose from the nose.
const DEPTH_SCALE = 2;
// A face that small comes back soft, so a character's head (its skeleton's,
// bodyPartsOf's) is drawn again from the front at the sheet's right end, as
// large as the room beside the four views allows: when that's at least
// CLOSE_LEAST times their size, keeping them at CLOSE_KEEP of theirs or
// more. Where it sees the head it counts CLOSE_BOOST times what they do,
// fading to them over the outer CLOSE_FADE of its frame.
const CLOSE_LEAST = 2.5;
const CLOSE_KEEP = 0.85;
const CLOSE_BOOST = 24;
const CLOSE_FADE = 0.15;
// A texture shared by more of its surfaces than this (a palette, mirrored
// halves) can't hold a picture of each.
const OVERLAP_MOST = 0.3;

const visibleMeshes = (root) => {
  const out = [];
  const walk = (o) => {
    if (!o.visible || o.userData?.helper) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes.position)
      out.push(o);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
};
const materialsOf = (mesh) =>
  Array.isArray(mesh.material) ? mesh.material : [mesh.material];
/** Whether texture `t` can be painted: a picture we can read and redraw,
    on the model's first UVs. */
const paintableMap = (t) =>
  !!t &&
  !t.isCompressedTexture &&
  !t.isVideoTexture &&
  (t.channel || 0) === 0 &&
  t.image?.width > 0;

/** How much of texture `map` its triangles (`tris`: UV triangles,
    [u0,v0,u1,v1,u2,v2]) share: the share of covered cells (on a 256 grid,
    by their middles) that more than one covers. */
function overlapOf(tris) {
  const N = 256;
  const count = new Uint8Array(N * N);
  for (const [a, b, c, d, e, f] of tris) {
    const x0 = Math.max(0, Math.floor(Math.min(a, c, e) * N)),
      x1 = Math.min(N - 1, Math.ceil(Math.max(a, c, e) * N));
    const y0 = Math.max(0, Math.floor(Math.min(b, d, f) * N)),
      y1 = Math.min(N - 1, Math.ceil(Math.max(b, d, f) * N));
    const area = (c - a) * (f - b) - (e - a) * (d - b);
    if (Math.abs(area) < 1e-12) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) / N,
          py = (y + 0.5) / N;
        const w0 = ((c - px) * (f - py) - (e - px) * (d - py)) / area;
        const w1 = ((e - px) * (b - py) - (a - px) * (f - py)) / area;
        if (w0 < 0 || w1 < 0 || w0 + w1 > 1) continue;
        const k = y * N + x;
        if (count[k] < 255) count[k]++;
      }
  }
  let covered = 0,
    shared = 0;
  for (const n of count) if (n) (covered++, n > 1 && shared++);
  return covered ? shared / covered : 0;
}

/** What a repaint would paint on `root`: its textured meshes and their
    textures, or `why` it can't. { meshes, maps, why }. */
export function paintableOf(root) {
  if (!root)
    return { meshes: [], maps: [], why: 'There’s no model to repaint.' };
  const meshes = visibleMeshes(root);
  const maps = new Map();
  for (const mesh of meshes) {
    const uv = mesh.geometry.attributes.uv;
    if (!uv) continue;
    for (const m of materialsOf(mesh)) {
      const t = m?.map;
      if (!paintableMap(t)) continue;
      const key = t.source || t;
      if (!maps.has(key)) maps.set(key, { map: t, meshes: new Set() });
      maps.get(key).meshes.add(mesh);
    }
  }
  if (!maps.size)
    return {
      meshes,
      maps: [],
      why: 'Its colours are plain, with no texture to paint: its Style shows it in the style, or Remake makes it again in it.',
    };
  // UV triangles of each texture, to see how much of it is shared.
  for (const entry of maps.values()) {
    const tris = [];
    for (const mesh of entry.meshes) {
      const g = mesh.geometry;
      const uv = g.attributes.uv;
      const n = g.index ? g.index.count : g.attributes.position.count;
      const at = (i) => (g.index ? g.index.getX(i) : i);
      for (let i = 0; i + 2 < n && tris.length < 400000; i += 3) {
        const [p, q, r] = [at(i), at(i + 1), at(i + 2)];
        tris.push([
          uv.getX(p),
          uv.getY(p),
          uv.getX(q),
          uv.getY(q),
          uv.getX(r),
          uv.getY(r),
        ]);
      }
    }
    entry.overlap = overlapOf(tris);
  }
  const list = [...maps.values()];
  if (list.every((e) => e.overlap > OVERLAP_MOST))
    return {
      meshes,
      maps: list,
      why: 'Its texture is shared across its surfaces (a palette or mirrored halves), so it can’t take a picture of each: its Style shows it in the style, or Remake makes it again in it.',
    };
  return {
    meshes,
    maps: list.filter((e) => e.overlap <= OVERLAP_MOST),
    why: null,
  };
}

/** Which way the model faces, on the ground, snapped to the nearest axis
    within 25°: for a skeleton, from its shoulders (its left to its right,
    turned a quarter) or, for an animal, from its hips to its head, or from
    its feet to its toes; else glTF's front (+z), as models Tripo makes
    stand (a rigged one may be turned, which its bones show). */
export function forwardOf(root) {
  const { list, roles } = skeletonOf(root);
  const at = (b) => b.getWorldPosition(new Vector3());
  const up = new Vector3(0, 1, 0);
  const flat = (v) => ((v.y = 0), v);
  let dir = new Vector3();
  const pair = (l, r) =>
    roles[l] &&
    roles[r] &&
    flat(new Vector3().crossVectors(at(roles[l]).sub(at(roles[r])), up));
  dir =
    pair('leftUpperArm', 'rightUpperArm') ||
    pair('leftShoulder', 'rightShoulder') ||
    pair('leftThigh', 'rightThigh') ||
    dir;
  if (dir.lengthSq() < 1e-10 && roles.head && roles.hips) {
    const d = flat(at(roles.head).sub(at(roles.hips)));
    const box = new Box3().setFromObject(root);
    if (d.length() > 0.15 * box.getSize(new Vector3()).length()) dir = d;
  }
  if (dir.lengthSq() < 1e-10) {
    for (const side of ['left', 'right', 'l_', 'r_', '_l', '_r']) {
      const foot = list.find(
        (x) =>
          new RegExp(side, 'i').test(x.name) &&
          /foot|ankle/i.test(x.name) &&
          !/toe/i.test(x.name),
      );
      const toe = list.find(
        (x) => new RegExp(side, 'i').test(x.name) && /toe/i.test(x.name),
      );
      if (foot && toe) dir.add(flat(at(toe).sub(at(foot))));
    }
  }
  if (dir.lengthSq() < 1e-10) return new Vector3(0, 0, 1);
  dir.normalize();
  const ax =
    Math.abs(dir.x) > Math.abs(dir.z)
      ? new Vector3(Math.sign(dir.x), 0, 0)
      : new Vector3(0, 0, Math.sign(dir.z));
  return dir.dot(ax) > Math.cos((25 * Math.PI) / 180) ? ax : dir;
}

/** The model at rest, in the world: each visible mesh's points, normals
    and UVs (skinned and morphed as it stands), its triangles, and which of
    them draw which material. */
export function bakeModel(root) {
  return visibleMeshes(root).map((mesh) => {
    const w = worldGeometry(mesh, root);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(w.pos, 3));
    g.setAttribute('normal', new BufferAttribute(w.nor, 3));
    if (w.uv) g.setAttribute('uv', new BufferAttribute(w.uv, 2));
    if (w.index) g.setIndex(new BufferAttribute(w.index, 1));
    for (const gr of mesh.geometry.groups)
      g.addGroup(gr.start, gr.count, gr.materialIndex);
    if (!mesh.geometry.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
    return { mesh, geometry: g, materials: materialsOf(mesh) };
  });
}
const drawn = (part, material) =>
  new Mesh(
    part.geometry,
    Array.isArray(part.mesh.material)
      ? part.materials.map(() => material)
      : material,
  );

/** The four views of `baked` (bakeModel's) facing `forward`, laid out on
    the sheet at one scale and baseline, then `head` (a box, { min, max },
    as bodyPartsOf gives it) close up from the front when it's worth it:
    each an orthographic camera and its rectangle on the sheet in pixels
    ({ x, y, w, h }, from the top left), the close-up marked `close`. */
export function layoutViews(baked, forward, head = null) {
  const up = new Vector3(0, 1, 0);
  const left = new Vector3().crossVectors(up, forward).normalize();
  // From the front, from its right, from behind, from its left.
  const dirs = [
    forward.clone(),
    left.clone().negate(),
    forward.clone().negate(),
    left.clone(),
  ];
  const pts = [];
  for (const b of baked) {
    const p = b.geometry.attributes.position;
    const step = Math.max(1, Math.floor(p.count / 30000));
    for (let i = 0; i < p.count; i += step)
      pts.push(new Vector3().fromBufferAttribute(p, i));
  }
  let ymin = Infinity,
    ymax = -Infinity;
  for (const v of pts)
    ((ymin = Math.min(ymin, v.y)), (ymax = Math.max(ymax, v.y)));
  const height = Math.max(1e-6, ymax - ymin);
  const centre = new Vector3();
  for (const v of pts) centre.add(v);
  centre.divideScalar(Math.max(1, pts.length));
  const radius = Math.max(height, ...pts.map((v) => v.distanceTo(centre)));
  // Each view's extent across (its own right, as it looks).
  const across = dirs.map((d) => {
    const right = new Vector3().crossVectors(up, d).negate();
    let lo = Infinity,
      hi = -Infinity;
    for (const v of pts) {
      const x = v.clone().sub(centre).dot(right);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    return { right, lo, hi };
  });
  const { width: W, height: H } = SHEET;
  const pad = 0.04 * height;
  let k = (H * 0.88) / (height + 2 * pad);
  const gap = W * 0.02;
  const spans = across.map((a) => a.hi - a.lo + 2 * pad);
  const span = spans.reduce((s, x) => s + x, 0);
  if (span * k + gap * 3 > W * 0.97) k *= (W * 0.97) / (span * k + gap * 3);
  // The head close up: its middle, its size across and up with a margin,
  // and its scale, all the room beside the four views.
  let close = null;
  if (head) {
    const box = new Box3(new Vector3(...head.min), new Vector3(...head.max));
    const mid = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const r = across[0].right;
    const half = (Math.abs(size.x * r.x) + Math.abs(size.z * r.z)) / 2;
    const m = 0.08 * Math.max(2 * half, size.y);
    const cw = 2 * half + 2 * m,
      ch = size.y + 2 * m;
    const kc = Math.min(k, (W * 0.97 - gap * 4) / (span + CLOSE_LEAST * cw));
    const most = (H * 0.88) / ch;
    if (kc >= CLOSE_KEEP * k && most >= CLOSE_LEAST * kc) {
      k = kc;
      close = {
        mid,
        cw,
        ch,
        k: Math.min(most, (W * 0.97 - gap * 4 - span * k) / cw),
      };
    }
  }
  const ws = spans.map((s) => s * k);
  let x =
    (W - (span * k + gap * 3 + (close ? gap + close.cw * close.k : 0))) / 2;
  const h = (height + 2 * pad) * k;
  const y = (H - h) / 2;
  const view = (name, d, mid, rect, k) => {
    // Its camera: looking along −d at `mid`.
    const halfW = rect.w / k / 2,
      halfH = rect.h / k / 2;
    const cam = new OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      radius * 0.01,
      radius * 6,
    );
    cam.position.copy(mid).addScaledVector(d, radius * 3);
    cam.up.copy(up);
    cam.lookAt(mid);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    return { name, camera: cam, rect, toward: d.clone().normalize() };
  };
  const views = dirs.map((d, i) => {
    const a = across[i];
    const rect = {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(ws[i]),
      h: Math.round(h),
    };
    x += ws[i] + gap;
    // The middle of its own extent.
    const mid = centre.clone().addScaledVector(a.right, (a.lo + a.hi) / 2);
    mid.y = (ymin + ymax) / 2;
    return view(VIEWS[i], d, mid, rect, k);
  });
  if (close) {
    const rect = {
      x: Math.round(x),
      y: Math.round((H - close.ch * close.k) / 2),
      w: Math.round(close.cw * close.k),
      h: Math.round(close.ch * close.k),
    };
    views.push({
      ...view('head', forward, close.mid, rect, close.k),
      close: true,
    });
  }
  return views;
}

let gl = null;
/** One renderer of its own, off the page (the view's keeps drawing). */
function rendererOf() {
  if (gl) return gl;
  gl = new WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
  });
  gl.setPixelRatio(1);
  gl.outputColorSpace = SRGBColorSpace;
  gl.toneMapping = NeutralToneMapping;
  return gl;
}

/** The sheet of `baked` seen from `views` (layoutViews'), lit evenly on
    the plain background: a PNG. */
export async function sheetOf(baked, views) {
  const r = rendererOf();
  const { width: W, height: H, background } = SHEET;
  r.setSize(W, H, false);
  const scene = new Scene();
  const pmrem = new PMREMGenerator(r);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.75;
  scene.add(new HemisphereLight(0xffffff, 0x8a8a90, 0.6));
  const key = new DirectionalLight(0xffffff, 1.1);
  scene.add(key, key.target);
  for (const b of baked)
    scene.add(
      new Mesh(
        b.geometry,
        Array.isArray(b.mesh.material) ? b.materials : b.materials[0],
      ),
    );
  r.setClearColor(new Color(background), 1);
  r.setScissorTest(true);
  r.autoClear = false;
  r.setScissor(0, 0, W, H);
  r.setViewport(0, 0, W, H);
  r.clear();
  for (const v of views) {
    const { x, y, w, h } = v.rect;
    // A key from over its left shoulder as it looks: shape without deep
    // shade (on a close-up, from where it is on the front view).
    const lit = v.close ? views[0].camera : v.camera;
    key.position
      .copy(v.camera.position)
      .add(new Vector3(0, lit.top * 2, 0))
      .addScaledVector(
        new Vector3().crossVectors(v.toward, new Vector3(0, 1, 0)),
        lit.right,
      );
    key.target.position.copy(v.camera.position).addScaledVector(v.toward, -1);
    r.setScissor(x, H - y - h, w, h);
    r.setViewport(x, H - y - h, w, h);
    r.render(scene, v.camera);
  }
  r.setScissorTest(false);
  r.autoClear = true;
  const blob = await new Promise((ok) => r.domElement.toBlob(ok, 'image/png'));
  // Where the model is in each view of it, to match against what comes back.
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(r.domElement, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  const boxes = figureBoxes(
    px,
    W,
    H,
    views.map((v) => v.rect),
  );
  // And the close-up as it looks, to find it in what comes back.
  const close = views.find((v) => v.close);
  scene.environment.dispose();
  pmrem.dispose();
  room.traverse((o) => (o.geometry?.dispose(), o.material?.dispose?.()));
  if (!blob) throw new Error('The model couldn’t be drawn for the repaint.');
  return { blob, boxes, close: close ? greyOf(px, W, close.rect) : null };
}

/** The magic brush's area on `baked` (bakeModel's): `painted`, the faces
    painted on each mesh ([{ mesh, faces }], the viewport's), as a 0–1
    weight on each point, 1 at every point of a painted face, so the area
    fades out over the next face round it. Every baked part gets one (none
    painted: all 0). Returns how many faces were marked. */
export function maskModel(baked, painted) {
  let n = 0;
  for (const b of baked) {
    const g = b.geometry;
    const w = new Float32Array(g.attributes.position.count);
    const hit = painted.find((p) => p.mesh === b.mesh);
    if (hit) {
      const at = (i) => (g.index ? g.index.getX(i) : i);
      for (const f of hit.faces) {
        if (
          f * 3 + 2 >=
          (g.index ? g.index.count : g.attributes.position.count)
        )
          continue;
        for (let k = 0; k < 3; k++) w[at(f * 3 + k)] = 1;
        n++;
      }
    }
    g.setAttribute('mask', new BufferAttribute(w, 1));
  }
  return n;
}

const MASK = new ShaderMaterial({
  side: DoubleSide,
  vertexShader:
    'attribute float mask; varying float vMask; void main() { vMask = mask; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader:
    'varying float vMask; void main() { gl_FragColor = vec4(vec3(step(0.5, vMask)), 1.0); }',
});
/** The magic brush's second picture: the sheet of `baked` (maskModel'd)
    from `views`, its area white and the rest, the model and the background,
    black: a PNG. */
export async function maskSheetOf(baked, views) {
  const r = rendererOf();
  const { width: W, height: H } = SHEET;
  r.setSize(W, H, false);
  const scene = new Scene();
  for (const b of baked) scene.add(drawn(b, MASK));
  r.setClearColor(0x000000, 1);
  r.setScissorTest(true);
  r.autoClear = false;
  r.setScissor(0, 0, W, H);
  r.setViewport(0, 0, W, H);
  r.clear();
  for (const v of views) {
    const { x, y, w, h } = v.rect;
    r.setScissor(x, H - y - h, w, h);
    r.setViewport(x, H - y - h, w, h);
    r.render(scene, v.camera);
  }
  r.setScissorTest(false);
  r.autoClear = true;
  const blob = await new Promise((ok) => r.domElement.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The painted area couldn’t be drawn.');
  return blob;
}

const SOLID = new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide });
/** The sheet of `baked` from `views`, the model white on black: its outline
    in each view (Part › Concept compares it with a concept's): a PNG. */
export async function shapeSheetOf(baked, views) {
  const r = rendererOf();
  const { width: W, height: H } = SHEET;
  r.setSize(W, H, false);
  const scene = new Scene();
  for (const b of baked) scene.add(drawn(b, SOLID));
  r.setClearColor(0x000000, 1);
  r.setScissorTest(true);
  r.autoClear = false;
  r.setScissor(0, 0, W, H);
  r.setViewport(0, 0, W, H);
  r.clear();
  for (const v of views) {
    const { x, y, w, h } = v.rect;
    r.setScissor(x, H - y - h, w, h);
    r.setViewport(x, H - y - h, w, h);
    r.render(scene, v.camera);
  }
  r.setScissorTest(false);
  r.autoClear = true;
  const blob = await new Promise((ok) => r.domElement.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The model’s outline couldn’t be drawn.');
  return blob;
}

const DEPTH = new ShaderMaterial({
  side: DoubleSide,
  vertexShader:
    'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader:
    'void main() { gl_FragColor = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0); }',
});
/** How far each point of the sheet is from its view (1 where the model
    isn't), laid out as the sheet, DEPTH_SCALE times finer: a render target. */
function depthSheet(r, baked, views) {
  const k = DEPTH_SCALE;
  const W = SHEET.width * k,
    H = SHEET.height * k;
  const rt = new WebGLRenderTarget(W, H, {
    type: FloatType,
    format: RedFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: true,
  });
  const scene = new Scene();
  for (const b of baked) scene.add(drawn(b, DEPTH));
  r.setRenderTarget(rt);
  r.setClearColor(0xffffff, 1);
  r.clear();
  for (const v of views) {
    const [x, y, w, h] = [
      v.rect.x * k,
      v.rect.y * k,
      v.rect.w * k,
      v.rect.h * k,
    ];
    rt.viewport.set(x, H - y - h, w, h);
    rt.scissor.set(x, H - y - h, w, h);
    rt.scissorTest = true;
    r.setRenderTarget(rt);
    r.render(scene, v.camera);
  }
  rt.scissorTest = false;
  rt.viewport.set(0, 0, W, H);
  r.setRenderTarget(null);
  return rt;
}

/** Where the model is in each view of a picture `px` (RGBA, `pw` × `ph`) of
    the sheet, its views at `rects` scaled to it: the box of what isn't its
    plain background, judged against the colour round each view's edge.
    { x, y, w, h } in its pixels, or null. */
export function figureBoxes(px, pw, ph, rects) {
  const sx = pw / SHEET.width,
    sy = ph / SHEET.height;
  return rects.map((rc) => {
    const x0 = Math.max(0, Math.floor(rc.x * sx)),
      y0 = Math.max(0, Math.floor(rc.y * sy));
    const x1 = Math.min(pw - 1, Math.ceil((rc.x + rc.w) * sx)),
      y1 = Math.min(ph - 1, Math.ceil((rc.y + rc.h) * sy));
    // The background: the middle colour of the view's border.
    const edge = [];
    for (let x = x0; x <= x1; x += 2) edge.push(y0 * pw + x, y1 * pw + x);
    for (let y = y0; y <= y1; y += 2) edge.push(y * pw + x0, y * pw + x1);
    const mid = (k) => {
      const v = edge.map((i) => px[i * 4 + k]).sort((a, b) => a - b);
      return v[v.length >> 1];
    };
    const bg = [mid(0), mid(1), mid(2)];
    const rows = new Uint32Array(y1 - y0 + 1),
      cols = new Uint32Array(x1 - x0 + 1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = (y * pw + x) * 4;
        const d =
          Math.abs(px[i] - bg[0]) +
          Math.abs(px[i + 1] - bg[1]) +
          Math.abs(px[i + 2] - bg[2]);
        if (d > 54) {
          rows[y - y0]++;
          cols[x - x0]++;
        }
      }
    // A row or column with a few stray pixels isn't the figure.
    const least = 2;
    const first = (a) => a.findIndex((n) => n > least);
    const last = (a) =>
      a.length - 1 - [...a].reverse().findIndex((n) => n > least);
    const top = first(rows),
      lft = first(cols);
    if (top < 0 || lft < 0) return null;
    return {
      x: x0 + lft,
      y: y0 + top,
      w: last(cols) - lft + 1,
      h: last(rows) - top + 1,
    };
  });
}

/** Where each view of the sent sheet lands in the restyled picture: for
    view i, out = (a·sx + b, c·sy + d) in the picture's 0–1 from its top
    left, `sx`, `sy` the sheet's. Scaled with the picture, then moved and
    sized to fit the figure it drew there when that agrees (within 15%). */
export function fitsOf(sent, got, pw, ph) {
  const { width: W, height: H } = SHEET;
  return sent.map((s, i) => {
    const g = got[i];
    const base = [1, 0, 1, 0];
    if (!s || !g) return base;
    // Both as fractions of their own pictures.
    const sh = s.h / H,
      gh = g.h / ph;
    const k = gh / sh;
    if (!(k > 0.85 && k < 1.15)) return base;
    const scx = (s.x + s.w / 2) / W,
      gcx = (g.x + g.w / 2) / pw;
    const scy = (s.y + s.h / 2) / H,
      gcy = (g.y + g.h / 2) / ph;
    if (Math.abs(gcx - scx) > 0.04 || Math.abs(gcy - scy) > 0.08) return base;
    // Across, kept in proportion: the picture may not be quite 21:9.
    const kx = k * (W / H) * (ph / pw);
    return [kx, gcx - kx * scx, k, gcy - k * scy];
  });
}

/** The grey levels of rectangle `r` of RGBA pixels `px`, `pw` wide. */
export function greyOf(px, pw, r) {
  const out = new Float32Array(r.w * r.h);
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const i = ((r.y + y) * pw + r.x + x) * 4;
      out[y * r.w + x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
  return out;
}
/** Grey levels `g` (`w` × `h`) at a `k`th of the size, as how sharply
    they change at each point: { e, w, h }. */
function edgesOf(g, w, h, k) {
  const W = Math.floor(w / k),
    H = Math.floor(h / k);
  const s = new Float32Array(W * H);
  for (let y = 0; y < H * k; y++)
    for (let x = 0; x < W * k; x++)
      s[Math.floor(y / k) * W + Math.floor(x / k)] += g[y * w + x];
  const e = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      e[i] = Math.hypot(s[i + 1] - s[i - 1], s[i + W] - s[i - W]);
    }
  return { e, w: W, h: H };
}
/** How alike edges `a` and `b` (edgesOf's, one size) are, b's taken at
    mid + (p − mid)·s + (dx, dy) for a's p: every `step`th point of a's
    middle (all but CLOSE_FADE of each side), those nearer its centre (a
    close-up's face) counting more. −1 to 1. */
function alike(a, b, s, dx, dy, step) {
  const { w, h } = a;
  const ae = a.e,
    be = b.e;
  const mx = w / 2,
    my = h / 2;
  const x0 = Math.round(w * CLOSE_FADE),
    y0 = Math.round(h * CLOSE_FADE);
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let y = y0; y < h - y0; y += step) {
    const Y = (my + (y - my) * s + dy + 0.5) | 0;
    if (Y < 0 || Y >= h) continue;
    const v = (y - my) / (my - y0);
    for (let x = x0; x < w - x0; x += step) {
      const X = (mx + (x - mx) * s + dx + 0.5) | 0;
      if (X < 0 || X >= w) continue;
      const u = (x - mx) / (mx - x0);
      const k = (1 - u * u) * (1 - v * v);
      const p = ae[y * w + x],
        q = be[Y * w + X];
      ab += k * p * q;
      aa += k * p * p;
      bb += k * q * q;
    }
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}
/** Where a close-up (`sent`, its grey levels on the sheet, `w` × `h`) was
    drawn in what came back (`got`, the picture's grey levels there, drawn
    at the sheet's size): its edges matched over shifts and sizes of up to
    6%, coarse to fine. { s, dx, dy }: the picture's point for the sheet's
    p is mid + (p − mid)·s + (dx, dy), in the sheet's pixels; null when
    nothing matches well. A close-up is cut off by its frame, so the box
    of what's drawn (figureBoxes) says little of where it went, and Nano
    Banana moves a face it draws large more than the views of the whole
    model. */
export function closeMatch(sent, got, w, h) {
  let best = null;
  for (const [k, step] of [
    [8, 1],
    [2, 2],
    [1, 2],
  ]) {
    const [a, b] = [edgesOf(sent, w, h, k), edgesOf(got, w, h, k)];
    // The whole reach at first, then round the last level's best.
    const reach = best
      ? k === 1
        ? 2
        : 5
      : Math.ceil((0.06 * Math.max(w, h)) / k);
    const sizes = best
      ? (k === 1 ? [-2, -1, 0, 1, 2] : [-3, -2, -1, 0, 1, 2, 3]).map(
          (n) => best.s + (n * k) / 400,
        )
      : Array.from({ length: 13 }, (_, n) => 0.94 + n / 100);
    // (Where two match alike, as sizes too near to tell apart coarsely
    // do, the one nearer its own size.)
    sizes.sort((a, b) => Math.abs(a - 1) - Math.abs(b - 1));
    const cx = best ? Math.round((best.dx * best.k) / k) : 0,
      cy = best ? Math.round((best.dy * best.k) / k) : 0;
    let top = { c: -1 };
    for (const s of sizes)
      for (let dy = cy - reach; dy <= cy + reach; dy++)
        for (let dx = cx - reach; dx <= cx + reach; dx++) {
          const c = alike(a, b, s, dx, dy, step);
          if (c > top.c) top = { c, s, dx, dy, k };
        }
    best = top;
  }
  return best.c > 0.2 ? { s: best.s, dx: best.dx, dy: best.dy } : null;
}

const PAINT_VERTEX = /* glsl */ `
uniform mat3 uvTransform;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
#ifdef MASKED
attribute float mask;
varying float vMask;
#endif
void main() {
  vUv = (uvTransform * vec3(uv, 1.0)).xy;
  vWorld = position;
  vNormal = normal;
#ifdef MASKED
  vMask = mask;
#endif
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;
const PAINT_FRAGMENT = /* glsl */ `
uniform sampler2D tMap;
uniform sampler2D tSheet;
uniform sampler2D tDepth;
uniform bool mapLinear;
uniform mat4 vp[VIEWS];
uniform vec3 toward[VIEWS];
uniform vec4 rect[VIEWS];
uniform vec4 fit[VIEWS];
// A close-up's: how much more it counts, and the share of its frame that
// fades over (0 for the views of the whole model).
uniform vec2 trust[VIEWS];
uniform float bias;
uniform vec2 px;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
#ifdef MASKED
varying float vMask;
#endif
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec4 seen(mat4 m, vec3 d, vec4 r, vec4 f, vec2 tr, vec3 n) {
  vec4 c = m * vec4(vWorld, 1.0);
  vec3 ndc = c.xyz / c.w;
  if (abs(ndc.x) > 1.0 || abs(ndc.y) > 1.0) return vec4(0.0);
  vec2 q = ndc.xy * 0.5 + 0.5;
  vec2 s = vec2(r.x + q.x * r.z, r.y + (1.0 - q.y) * r.w);
  vec2 at = vec2(s.x, 1.0 - s.y);
  float here = ndc.z * 0.5 + 0.5;
  // Seen when it's no deeper than the nearest surface there, give or take:
  // the farthest of the four depths round it (of the model), so a point by
  // a step in depth (under a nose) isn't hidden by its neighbour.
  float near = 0.0;
  bool any = false;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(k == 0 || k == 2 ? -0.5 : 0.5, k < 2 ? -0.5 : 0.5) * px;
    float e = texture2D(tDepth, at + o).r;
    if (e < 0.9999) {
      near = max(near, e);
      any = true;
    }
  }
  if (!any || here > near + bias) return vec4(0.0);
  float dm = texture2D(tDepth, at).r;
  // The view facing it most counts almost alone: two blend only near the
  // middle between them, so one view's drawing doesn't ghost into another's.
  float w = pow(smoothstep(0.08, 0.92, dot(n, d)), 7.0);
  // Near its outline in this view (beside nothing, or a step in depth):
  // the restyled edge is the least sure.
  float edge = 1.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = k == 0 ? vec2(px.x, 0.0) : k == 1 ? vec2(-px.x, 0.0) : k == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y);
    float e = texture2D(tDepth, at + o * 5.0).r;
    if (e >= 0.9999 || abs(e - dm) > bias * 6.0) edge = 0.15;
  }
  w *= edge;
  // A close-up's finer drawing over theirs, but toward its frame's edges,
  // where what it sees meets what they do, less and less.
  if (tr.y > 0.0) {
    vec2 e = min(q, 1.0 - q);
    w *= pow(tr.x + 1.0, smoothstep(0.0, tr.y, min(e.x, e.y))) - 1.0;
  }
  vec2 t = vec2(f.x * s.x + f.y, f.z * s.y + f.w);
  return vec4(texture2D(tSheet, t).rgb * w, w);
}
void main() {
  vec3 n = normalize(vNormal);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < VIEWS; i++) sum += seen(vp[i], toward[i], rect[i], fit[i], trust[i], n);
  vec4 old = texture2D(tMap, vUv);
  vec3 was = mapLinear ? toSrgb(old.rgb) : old.rgb;
  vec3 now = sum.a > 1e-4 ? sum.rgb / sum.a : was;
  // The magic brush paints its area alone, softly to its edge.
#ifdef MASKED
  float m = smoothstep(0.0, 1.0, vMask);
#else
  float m = 1.0;
#endif
  gl_FragColor = vec4(mix(was, now, smoothstep(0.0, 0.08, sum.a) * m), 1.0);
}`;
const COPY = (map, linear) =>
  new ShaderMaterial({
    uniforms: { tMap: { value: map }, mapLinear: { value: linear } },
    vertexShader:
      'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader:
      'uniform sampler2D tMap; uniform bool mapLinear; varying vec2 vUv; vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); } void main() { vec4 c = texture2D(tMap, vUv); gl_FragColor = vec4(mapLinear ? toSrgb(c.rgb) : c.rgb, c.a); }',
  });

/** Texture `map` painted from the restyled sheet (`sheet`, a Texture) for
    `parts` (bakeModel's meshes that draw it): a new texture like it, or
    null when nothing of it was seen. */
function paintMap(r, map, parts, { views, depth, sheet, fits, radius }) {
  const img = map.image;
  const side = Math.max(img.width, img.height);
  const scale = Math.min(TEXTURE_MOST, Math.max(TEXTURE_LEAST, side)) / side;
  const w = Math.max(1, Math.round(img.width * scale)),
    h = Math.max(1, Math.round(img.height * scale));
  const linear = map.colorSpace === SRGBColorSpace;
  const target = () =>
    new WebGLRenderTarget(w, h, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
  const was = target(),
    now = target();
  // Its old colours, as they are.
  const copy = COPY(map, linear);
  const quad = new FullScreenQuad(copy);
  r.setRenderTarget(was);
  r.setClearColor(0x000000, 0);
  r.clear();
  quad.render(r);
  // Each of its triangles, laid out by its UVs, painted from the views.
  const { width: W, height: H } = SHEET;
  map.updateMatrix();
  const paint = new ShaderMaterial({
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    defines: {
      VIEWS: views.length,
      ...(parts.some((p) => p.geometry.attributes.mask) ? { MASKED: '' } : {}),
    },
    uniforms: {
      tMap: { value: map },
      tSheet: { value: sheet },
      tDepth: { value: depth.texture },
      mapLinear: { value: linear },
      uvTransform: { value: map.matrix.clone() },
      vp: {
        value: views.map((v) =>
          v.camera.projectionMatrix
            .clone()
            .multiply(v.camera.matrixWorldInverse),
        ),
      },
      toward: { value: views.map((v) => v.toward) },
      rect: {
        value: views.map(
          (v) =>
            new Vector4(v.rect.x / W, v.rect.y / H, v.rect.w / W, v.rect.h / H),
        ),
      },
      fit: { value: fits.map((f) => new Vector4(...f)) },
      trust: {
        value: views.map((v) =>
          v.close ? new Vector2(CLOSE_BOOST, CLOSE_FADE) : new Vector2(1, 0),
        ),
      },
      bias: {
        value: (radius * 0.015) / (views[0].camera.far - views[0].camera.near),
      },
      px: { value: new Vector2(1 / (W * DEPTH_SCALE), 1 / (H * DEPTH_SCALE)) },
    },
    vertexShader: PAINT_VERTEX,
    fragmentShader: PAINT_FRAGMENT,
  });
  const hidden = new MeshBasicMaterial({ visible: false });
  const scene = new Scene();
  for (const part of parts) {
    const mats = part.materials.map((m) =>
      (m.map?.source || m.map) === (map.source || map) ? paint : hidden,
    );
    const mesh = new Mesh(
      part.geometry,
      Array.isArray(part.mesh.material) ? mats : mats[0],
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  r.setRenderTarget(now);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(scene, views[0].camera);
  r.setRenderTarget(null);
  const old = new Uint8Array(w * h * 4),
    out = new Uint8Array(w * h * 4);
  r.readRenderTargetPixels(was, 0, 0, w, h, old);
  r.readRenderTargetPixels(now, 0, 0, w, h, out);
  was.dispose();
  now.dispose();
  copy.dispose();
  quad.dispose();
  paint.dispose();
  hidden.dispose();
  // Painted texels spread a few into the gaps between islands, so its
  // edges don't take the old colours when it's drawn smaller.
  const done = new Uint8Array(w * h);
  let painted = 0;
  for (let i = 0; i < w * h; i++)
    if (out[i * 4 + 3]) ((done[i] = 1), painted++);
  if (!painted) return null;
  for (let pass = 0; pass < 6; pass++) {
    const add = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (done[i]) continue;
        let n = 0,
          rr = 0,
          gg = 0,
          bb = 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const j = Y * w + X;
          if (done[j] !== 1) continue;
          rr += out[j * 4];
          gg += out[j * 4 + 1];
          bb += out[j * 4 + 2];
          n++;
        }
        if (n) add.push([i, rr / n, gg / n, bb / n]);
      }
    for (const [i, a, b, c] of add) {
      out[i * 4] = a;
      out[i * 4 + 1] = b;
      out[i * 4 + 2] = c;
      done[i] = 2;
    }
    for (const [i] of add) done[i] = 1;
  }
  // Read back from the bottom row up: as the texture's rows go (glTF's
  // are top first, flipY false).
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const data = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const row = map.flipY ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        o = (row * w + x) * 4;
      const fresh = done[y * w + x];
      data.data[o] = fresh ? out[i] : old[i];
      data.data[o + 1] = fresh ? out[i + 1] : old[i + 1];
      data.data[o + 2] = fresh ? out[i + 2] : old[i + 2];
      // Its own see-through, kept.
      data.data[o + 3] = old[i + 3];
    }
  }
  canvas.getContext('2d').putImageData(data, 0, 0);
  const t = map.clone();
  t.source = new CanvasTexture(canvas).source;
  t.needsUpdate = true;
  return { texture: t, share: painted / (w * h) };
}

/** The restyled sheet (`picture`, an image or ImageBitmap) painted back
    onto the textures of `baked` (bakeModel's, as when the sheet was made,
    with `views`): [{ map (the old texture), texture (the new) }]. */
export function paintBack({ baked, views, maps, boxes: sent, close, picture }) {
  const r = rendererOf();
  const depth = depthSheet(r, baked, views);
  // Where the figure is in each view of what came back, against the sheet's.
  const pw = picture.width,
    ph = picture.height;
  const c = document.createElement('canvas');
  c.width = pw;
  c.height = ph;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(picture, 0, 0);
  const got = figureBoxes(
    g.getImageData(0, 0, pw, ph).data,
    pw,
    ph,
    views.map((v) => v.rect),
  );
  const fits = fitsOf(sent, got, pw, ph);
  // The close-up, found by what it shows.
  const at = views.findIndex((v) => v.close);
  if (at >= 0 && close) {
    const { width: W, height: H } = SHEET;
    const r = views[at].rect;
    const cc = document.createElement('canvas');
    cc.width = r.w;
    cc.height = r.h;
    const cg = cc.getContext('2d', { willReadFrequently: true });
    cg.drawImage(
      picture,
      (r.x * pw) / W,
      (r.y * ph) / H,
      (r.w * pw) / W,
      (r.h * ph) / H,
      0,
      0,
      r.w,
      r.h,
    );
    const m = closeMatch(
      close,
      greyOf(cg.getImageData(0, 0, r.w, r.h).data, r.w, {
        x: 0,
        y: 0,
        w: r.w,
        h: r.h,
      }),
      r.w,
      r.h,
    );
    if (m)
      fits[at] = [
        m.s,
        ((r.x + r.w / 2) * (1 - m.s) + m.dx) / W,
        m.s,
        ((r.y + r.h / 2) * (1 - m.s) + m.dy) / H,
      ];
  }
  const sheet = new Texture(c);
  sheet.flipY = false;
  sheet.colorSpace = NoColorSpace;
  sheet.generateMipmaps = false;
  sheet.minFilter = sheet.magFilter = LinearFilter;
  sheet.needsUpdate = true;
  const box = baked.reduce(
    (b, p) => b.union(p.geometry.boundingBox),
    baked[0].geometry.boundingBox.clone(),
  );
  const radius = box.getSize(new Vector3()).length() / 2;
  const out = [];
  for (const entry of maps) {
    const parts = baked.filter(
      (b) => entry.meshes.has(b.mesh) && b.geometry.attributes.uv,
    );
    if (!parts.length) continue;
    const made = paintMap(r, entry.map, parts, {
      views,
      depth,
      sheet,
      fits,
      radius,
    });
    if (made) out.push({ map: entry.map, meshes: [...entry.meshes], ...made });
  }
  depth.dispose();
  sheet.dispose();
  return { painted: out, fits, sent, got };
}
