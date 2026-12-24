import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  FloatType,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  RGBAFormat,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import {
  allPick,
  convertPick,
  editArgs,
  editGeometry,
  linkedPick,
  pointsOf,
  rimEdges,
  skinMatrix,
  toRanges,
  topologyOf,
} from './meshEdit.js';

/* The viewport's Edit tool (viewport.js, ModelEditor.jsx): one mesh part's
   points drawn as dots, its edges as lines and its picked faces tinted, the
   picked ones in the accent colour; a click picks a point, an edge or a face
   (Shift adds or takes away), B then a drag picks those in a box, through the
   model with X-ray; the gizmo moves, turns and sizes what's picked about its
   middle (Shift: in steps); and extrude, inset and bevel shown as the mouse
   moves, a number typed for an exact one, kept with a click or Enter.

   A rigged part, or one with blend shapes, is edited as it stands: its
   points drawn and picked where its bones and shapes put them, a move turned
   back into its own space by the bones there. Every change goes to the
   editor as a scene op (meshEdit.js's `mesh`), made there as one step to
   undo. */

const MOVED = 4;
// How near the pointer a point or an edge is picked, in pixels.
const NEAR_POINT = 14;
const NEAR_EDGE = 9;
const NEAR_FACE = 22;
// Above this many triangles, extrude, inset and bevel show the shape alone as they're dragged.
const LINES_WHILE_DRAGGING = 6000;

/** A round dot for the points, as a texture. */
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(16, 16, 13, 0, Math.PI * 2);
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/** Material `m` drawn a hair toward the camera: dots and lines on a surface
    show over it, not half in it. */
function nearer(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nmvPosition.xyz *= 0.996;\ngl_Position = projectionMatrix * mvPosition;',
    );
  };
  return m;
}

export function createMeshEdit({
  scene,
  camera,
  renderer,
  canvas,
  host,
  gizmo,
  pivot,
  overlay,
  accent,
  frameBox,
  on = {},
}) {
  let mesh = null;
  let T = null;
  let shownGeometry = null;
  let mode = 'face';
  let pick = new Set();
  let xray = false;
  let kind = 'translate';
  let armed = false;
  let nextPick = null;
  const group = new Group();
  group.matrixAutoUpdate = false;
  group.userData.helper = true;
  group.renderOrder = 13;
  const dot = dotTexture();
  const box = document.createElement('div');
  box.className = 'm3-boxsel';
  box.hidden = true;
  host.appendChild(box);

  /* What's drawn over the part. */
  const clear = () => {
    for (const c of [...group.children]) {
      group.remove(c);
      c.geometry.dispose();
      c.material.dispose();
    }
  };
  const colours = () => {
    const on = accent();
    const off = new Color(0x111114);
    return { on, off };
  };
  /** Picked as faces (whole faces covered, in any mode), points and edges. */
  const asFaces = () => (T ? convertPick(T, mode, [...pick], 'face') : []);
  const asPoints = () => (T ? pointsOf(T, mode, [...pick]) : []);
  const asEdges = () => (T ? convertPick(T, mode, [...pick], 'edge') : []);
  // (Faces picked bevel round their outline, edges and points what's picked.)
  const toBevel = () =>
    !T ? [] : mode === 'face' ? rimEdges(T, [...pick]) : asEdges();
  /* Where its points are as it's drawn: a rigged part's bent by its bones, a
     part with blend shapes as they're set; worked out once a shape. */
  let posed = null;
  const bent = () =>
    !!mesh &&
    (mesh.isSkinnedMesh || (mesh.morphTargetInfluences || []).some((v) => v));
  function shown() {
    if (!bent()) return { geometry: mesh.geometry, P: T.P };
    if (posed?.src === mesh.geometry) return posed;
    const g = mesh.geometry;
    const n = g.attributes.position.count;
    const at = new Float32Array(n * 3);
    const v = new Vector3();
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, v);
      at[i * 3] = v.x;
      at[i * 3 + 1] = v.y;
      at[i * 3 + 2] = v.z;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(at, 3));
    if (g.index) geometry.setIndex(g.index);
    const P = new Float64Array(T.np * 3);
    const seen = new Uint8Array(T.np);
    for (let i = 0; i < n; i++) {
      const p = T.pointOf[i];
      if (seen[p]) continue;
      seen[p] = 1;
      P[p * 3] = at[i * 3];
      P[p * 3 + 1] = at[i * 3 + 1];
      P[p * 3 + 2] = at[i * 3 + 2];
    }
    posed?.geometry.dispose();
    posed = { src: g, geometry, P };
    return posed;
  }
  /** The overlay at points `P` (where they're drawn, or as they're being moved). */
  function draw(P = T && shown().P, topo = T) {
    clear();
    if (!mesh || !topo) return;
    const { on: hot, off } = colours();
    const nE = topo.edges.length / 2;
    const pickedEdges = topo === T ? new Set(asEdges()) : new Set();
    const ep = new Float32Array(nE * 6);
    const ec = new Float32Array(nE * 6);
    for (let e = 0; e < nE; e++) {
      const c = pickedEdges.has(e) ? hot : off;
      for (let k = 0; k < 2; k++) {
        const p = topo.edges[e * 2 + k];
        ep.set([P[p * 3], P[p * 3 + 1], P[p * 3 + 2]], e * 6 + k * 3);
        ec.set([c.r, c.g, c.b], e * 6 + k * 3);
      }
    }
    const eg = new BufferGeometry();
    eg.setAttribute('position', new BufferAttribute(ep, 3));
    eg.setAttribute('color', new BufferAttribute(ec, 3));
    // (A dense mesh's lines fainter, so its surface still shows through them.)
    const opacity =
      nE < 1500 ? 0.85 : Math.max(0.3, 0.85 * Math.sqrt(1500 / nE));
    const lines = new LineSegments(
      eg,
      nearer(
        new LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity,
          depthTest: !xray,
          depthWrite: false,
        }),
      ),
    );
    lines.renderOrder = 13;
    group.add(lines);
    if (topo === T && mode === 'vert') {
      // Dots: the picked ones larger, in the accent colour, drawn over the rest.
      for (const on_ of [false, true]) {
        const pp = [];
        for (let p = 0; p < T.np; p++)
          if (pick.has(p) === on_)
            pp.push(P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
        if (!pp.length) continue;
        const pg = new BufferGeometry();
        pg.setAttribute(
          'position',
          new BufferAttribute(new Float32Array(pp), 3),
        );
        const dots = new Points(
          pg,
          nearer(
            new PointsMaterial({
              size: on_ ? 9 : 6,
              sizeAttenuation: false,
              color: on_ ? hot : off,
              map: dot,
              alphaTest: 0.5,
              transparent: true,
              depthTest: !xray,
              depthWrite: false,
            }),
          ),
        );
        dots.renderOrder = on_ ? 15 : 14;
        group.add(dots);
      }
    }
    const faces = topo === T ? asFaces() : [];
    if (faces.length) {
      const tp = [];
      for (const f of faces)
        for (const t of T.polys[f].tris)
          for (let k = 0; k < 3; k++) {
            const p = T.pointOf[T.tri[t * 3 + k]];
            tp.push(P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
          }
      const tg = new BufferGeometry();
      tg.setAttribute('position', new BufferAttribute(new Float32Array(tp), 3));
      const tint = new Mesh(
        tg,
        new MeshBasicMaterial({
          color: hot,
          transparent: true,
          opacity: 0.32,
          depthTest: !xray,
          depthWrite: false,
          side: DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      tint.renderOrder = 12;
      group.add(tint);
    }
    overlay(group);
  }

  /* What's picked: its middle holds the gizmo. */
  const middle = () => {
    const pts = asPoints();
    if (!pts.length) return null;
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    const p = new Vector3();
    const { P } = shown();
    for (const x of pts) {
      p.set(P[x * 3], P[x * 3 + 1], P[x * 3 + 2]).applyMatrix4(
        mesh.matrixWorld,
      );
      lo.min(p);
      hi.max(p);
    }
    return { centre: lo.clone().add(hi).multiplyScalar(0.5), lo, hi };
  };
  let modal = null;
  let drag = null;
  function holdGizmo() {
    const m = mesh && !modal ? middle() : null;
    if (!m) return void gizmo.detach();
    pivot.position.copy(m.centre);
    pivot.quaternion.identity();
    pivot.scale.set(1, 1, 1);
    pivot.updateMatrixWorld(true);
    gizmo.setMode(kind);
    gizmo.setSpace('world');
    gizmo.attach(pivot);
  }
  const tell = () =>
    on.state?.(
      mesh
        ? {
            id: mesh.userData.fid,
            mode,
            count: pick.size,
            faces: asFaces().length,
            edges: asEdges().length,
            points: asPoints().length,
            xray,
            kind,
            armed,
            triangles: T?.nt || 0,
            modal: modal
              ? {
                  kind: modal.kind,
                  amount: modal.amount,
                  segments: modal.segments,
                  typed: modal.typed,
                  error: modal.error,
                }
              : null,
          }
        : null,
    );
  function changed() {
    draw();
    holdGizmo();
    tell();
  }

  /* Seeing what's in front: the part's distance from the camera at each
     pixel, drawn once for a pick. */
  const depthMat = new ShaderMaterial({
    vertexShader:
      'varying float vDist;\nvoid main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader:
      'varying float vDist;\nvoid main() { gl_FragColor = vec4(vDist, 0.0, 0.0, 1.0); }',
  });
  const depthScene = new Scene();
  const depthMesh = new Mesh(new BufferGeometry(), depthMat);
  depthMesh.matrixAutoUpdate = false;
  depthScene.add(depthMesh);
  let target = null;
  function depthAt() {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (!target || target.width !== w || target.height !== h) {
      target?.dispose();
      target = new WebGLRenderTarget(w, h, {
        type: FloatType,
        format: RGBAFormat,
      });
    }
    depthMesh.geometry = shown().geometry;
    depthMesh.matrix.copy(mesh.matrixWorld);
    depthMesh.matrixWorld.copy(mesh.matrixWorld);
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    depthMat.side = mat?.side ?? 0;
    const was = {
      t: renderer.getRenderTarget(),
      c: renderer.getClearColor(new Color()),
      a: renderer.getClearAlpha(),
      layers: camera.layers.mask,
    };
    camera.layers.set(0);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(depthScene, camera);
    const buf = new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, buf);
    renderer.setRenderTarget(was.t);
    renderer.setClearColor(was.c, was.a);
    camera.layers.mask = was.layers;
    // Seen: nothing nearer than it there (a hair's leeway), or at the rim.
    return (x, y, dist) => {
      const px = Math.round(x);
      const py = h - 1 - Math.round(y);
      let most = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const X = px + i;
          const Y = py + j;
          if (X < 0 || Y < 0 || X >= w || Y >= h) return true;
          const d = buf[(Y * w + X) * 4];
          if (d <= 0) return true;
          most = Math.max(most, d);
        }
      return dist <= most + dist * 0.004 + 1e-4;
    };
  }
  /** Each point's place on screen (css pixels) and distance from the camera. */
  function screen() {
    const r = canvas.getBoundingClientRect();
    const m = new Matrix4().multiplyMatrices(
      camera.matrixWorldInverse,
      mesh.matrixWorld,
    );
    const out = new Float32Array(T.np * 3);
    const p = new Vector3();
    const { P } = shown();
    for (let i = 0; i < T.np; i++) {
      p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(m);
      const dist = -p.z;
      p.applyMatrix4(camera.projectionMatrix);
      out[i * 3] = ((p.x + 1) / 2) * r.width;
      out[i * 3 + 1] = ((1 - p.y) / 2) * r.height;
      out[i * 3 + 2] = dist > 0 ? dist : -1;
    }
    return out;
  }
  const ray = new Raycaster();
  /** What a click at (x, y) in the canvas picks, in the mode: an id or null. */
  function pickAt(x, y) {
    const S = screen();
    const seen = xray ? () => true : depthAt();
    if (mode === 'vert') {
      let best = null;
      let least = NEAR_POINT;
      for (let p = 0; p < T.np; p++) {
        if (S[p * 3 + 2] < 0) continue;
        const d = Math.hypot(S[p * 3] - x, S[p * 3 + 1] - y);
        if (d < least && seen(S[p * 3], S[p * 3 + 1], S[p * 3 + 2]))
          [best, least] = [p, d];
      }
      return best;
    }
    if (mode === 'edge') {
      let best = null;
      let least = NEAR_EDGE;
      const n = T.edges.length / 2;
      for (let e = 0; e < n; e++) {
        const a = T.edges[e * 2];
        const b = T.edges[e * 2 + 1];
        if (S[a * 3 + 2] < 0 || S[b * 3 + 2] < 0) continue;
        const ax = S[a * 3];
        const ay = S[a * 3 + 1];
        const dx = S[b * 3] - ax;
        const dy = S[b * 3 + 1] - ay;
        const l2 = dx * dx + dy * dy;
        const t =
          l2 > 0
            ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2))
            : 0;
        const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
        if (d >= least) continue;
        const dist = S[a * 3 + 2] + (S[b * 3 + 2] - S[a * 3 + 2]) * t;
        if (seen(ax + dx * t, ay + dy * t, dist)) [best, least] = [e, d];
      }
      return best;
    }
    if (xray) {
      // Through the model: the face whose middle is nearest the pointer.
      let best = null;
      let least = NEAR_FACE;
      T.polys.forEach((poly, f) => {
        let sx = 0;
        let sy = 0;
        for (const p of poly.pts) {
          sx += S[p * 3];
          sy += S[p * 3 + 1];
        }
        const d = Math.hypot(
          sx / poly.pts.length - x,
          sy / poly.pts.length - y,
        );
        if (d < least) [best, least] = [f, d];
      });
      if (best !== null) return best;
    }
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1),
      camera,
    );
    depthMesh.geometry = shown().geometry;
    depthMesh.matrix.copy(mesh.matrixWorld);
    depthMesh.matrixWorld.copy(mesh.matrixWorld);
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    depthMesh.material = new MeshBasicMaterial({ side: mat?.side ?? 0 });
    const hit = ray.intersectObject(depthMesh, false)[0];
    depthMesh.material.dispose();
    depthMesh.material = depthMat;
    return hit && hit.faceIndex != null ? T.polyOf[hit.faceIndex] : null;
  }
  /** What's inside box (x0, y0)–(x1, y1) on screen, in the mode. */
  function pickIn(x0, y0, x1, y1) {
    const S = screen();
    const seen = xray ? () => true : depthAt();
    const inside = (p) =>
      S[p * 3 + 2] > 0 &&
      S[p * 3] >= x0 &&
      S[p * 3] <= x1 &&
      S[p * 3 + 1] >= y0 &&
      S[p * 3 + 1] <= y1;
    const vis = (p) => seen(S[p * 3], S[p * 3 + 1], S[p * 3 + 2]);
    if (mode === 'vert')
      return allPick(T, 'vert').filter((p) => inside(p) && vis(p));
    if (mode === 'edge')
      return allPick(T, 'edge').filter((e) => {
        const a = T.edges[e * 2];
        const b = T.edges[e * 2 + 1];
        if (!inside(a) || !inside(b)) return false;
        return seen(
          (S[a * 3] + S[b * 3]) / 2,
          (S[a * 3 + 1] + S[b * 3 + 1]) / 2,
          (S[a * 3 + 2] + S[b * 3 + 2]) / 2,
        );
      });
    const nm = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const eye = camera.getWorldPosition(new Vector3());
    const SP = shown().P;
    return T.polys
      .map((poly, f) => f)
      .filter((f) => {
        const poly = T.polys[f];
        let sx = 0;
        let sy = 0;
        let sd = 0;
        const c = new Vector3();
        for (const p of poly.pts) {
          sx += S[p * 3];
          sy += S[p * 3 + 1];
          sd += S[p * 3 + 2];
          c.x += SP[p * 3];
          c.y += SP[p * 3 + 1];
          c.z += SP[p * 3 + 2];
        }
        const n = poly.pts.length;
        const [x, y] = [sx / n, sy / n];
        if (x < x0 || x > x1 || y < y0 || y > y1 || sd / n <= 0) return false;
        if (xray) return true;
        // Facing the camera, and nothing in front of its middle.
        c.divideScalar(n).applyMatrix4(mesh.matrixWorld);
        const normal = new Vector3();
        for (let i = 0; i < n; i++) {
          const a = poly.pts[i];
          const b = poly.pts[(i + 1) % n];
          normal.x +=
            (SP[a * 3 + 1] - SP[b * 3 + 1]) * (SP[a * 3 + 2] + SP[b * 3 + 2]);
          normal.y += (SP[a * 3 + 2] - SP[b * 3 + 2]) * (SP[a * 3] + SP[b * 3]);
          normal.z += (SP[a * 3] - SP[b * 3]) * (SP[a * 3 + 1] + SP[b * 3 + 1]);
        }
        normal.applyMatrix3(nm);
        if (normal.dot(eye.clone().sub(c)) <= 0) return false;
        return seen(x, y, eye.distanceTo(c));
      });
  }
  function choose(ids, add) {
    if (!add) pick = new Set(ids);
    else if (ids.length === 1 && pick.has(ids[0])) pick.delete(ids[0]);
    else for (const i of ids) pick.add(i);
    changed();
  }

  /* The pointer. */
  let down = null;
  let last = { x: 0, y: 0 };
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function pointer(type, e) {
    if (!mesh) return false;
    if (type === 'move') last = local(e);
    if (modal) {
      if (type === 'move') {
        modalMove();
        return true;
      }
      if (type === 'down') {
        e.preventDefault();
        e.stopPropagation();
        if (e.button === 2) endModal(false);
        else endModal(true);
        return true;
      }
      return type !== 'leave';
    }
    if (type === 'down') {
      if (e.button !== 0) return false;
      down = {
        ...local(e),
        shift: e.shiftKey || e.metaKey,
        gizmo: gizmo.dragging || gizmo.axis !== null,
        box: armed,
      };
      if (armed) {
        // B, then a drag: a box picks what's in it.
        e.preventDefault();
        e.stopPropagation();
        canvas.setPointerCapture?.(e.pointerId);
        return true;
      }
      return false;
    }
    if (type === 'move') {
      if (down?.box) {
        const p = local(e);
        const r = canvas.getBoundingClientRect();
        const hr = host.getBoundingClientRect();
        Object.assign(box.style, {
          left: `${Math.min(p.x, down.x) + r.left - hr.left}px`,
          top: `${Math.min(p.y, down.y) + r.top - hr.top}px`,
          width: `${Math.abs(p.x - down.x)}px`,
          height: `${Math.abs(p.y - down.y)}px`,
        });
        box.hidden = false;
        return true;
      }
      return false;
    }
    if (type === 'up') {
      const d = down;
      down = null;
      if (!d) return false;
      const p = local(e);
      const moved = Math.hypot(p.x - d.x, p.y - d.y) > MOVED;
      if (d.box) {
        box.hidden = true;
        armed = false;
        if (moved)
          choose(
            pickIn(
              Math.min(p.x, d.x),
              Math.min(p.y, d.y),
              Math.max(p.x, d.x),
              Math.max(p.y, d.y),
            ),
            d.shift || e.shiftKey,
          );
        else tell();
        return true;
      }
      if (moved || d.gizmo) return true;
      const hit = pickAt(p.x, p.y);
      if (hit === null) {
        if (!d.shift) choose([], false);
      } else choose([hit], d.shift);
      return true;
    }
    return false;
  }

  /* The gizmo on what's picked: dragged, the points move as it does, and
     let go, the move is one op. */
  function gizmoDrag(on_) {
    if (!mesh) return;
    if (on_) {
      const pts = asPoints();
      if (!pts.length) return;
      pivot.updateMatrixWorld(true);
      const g = mesh.geometry;
      const preview = g.clone();
      preview.setAttribute(
        'position',
        new BufferAttribute(
          new Float32Array(g.attributes.position.count * 3),
          3,
        ),
      );
      for (let i = 0; i < g.attributes.position.count; i++)
        preview.attributes.position.setXYZ(
          i,
          g.attributes.position.getX(i),
          g.attributes.position.getY(i),
          g.attributes.position.getZ(i),
        );
      const set = new Set(pts);
      const verts = [];
      for (let i = 0; i < T.nv; i++) if (set.has(T.pointOf[i])) verts.push(i);
      // A rigged part: a move where it stands, made in its own space by the
      // bones at the first point picked.
      const S = skinMatrix(mesh, verts[0]);
      drag = {
        pts,
        verts,
        set,
        from: pivot.matrixWorld.clone().invert(),
        was: g,
        preview,
        P: shown().P,
        L: new Matrix4(),
        m: new Matrix4(),
        S,
        Sinv: S ? S.clone().invert() : null,
      };
      mesh.geometry = preview;
      return;
    }
    if (!drag) return;
    const d = drag;
    drag = null;
    mesh.geometry = d.was;
    d.preview.dispose();
    const e = d.m.elements;
    const still = d.m.equals(new Matrix4());
    if (!still)
      on.commit?.(
        {
          t: 'mesh',
          id: mesh.userData.fid,
          do: 'move',
          points: toRanges(d.pts),
          m: e.map((v) => Math.round(v * 1e7) / 1e7),
        },
        {
          translate: 'Move points',
          rotate: 'Rotate points',
          scale: 'Scale points',
        }[kind],
      );
    else changed();
  }
  function gizmoMove() {
    if (!drag || !mesh) return;
    pivot.updateMatrixWorld(true);
    const delta = new Matrix4().multiplyMatrices(pivot.matrixWorld, drag.from);
    drag.L.copy(mesh.matrixWorld)
      .invert()
      .multiply(delta)
      .multiply(mesh.matrixWorld);
    if (drag.S) drag.m.copy(drag.Sinv).multiply(drag.L).multiply(drag.S);
    else drag.m.copy(drag.L);
    const src = drag.was.attributes.position;
    const dst = drag.preview.attributes.position;
    const p = new Vector3();
    for (const i of drag.verts) {
      p.fromBufferAttribute(src, i).applyMatrix4(drag.m);
      dst.setXYZ(i, p.x, p.y, p.z);
    }
    dst.needsUpdate = true;
    drag.preview.computeBoundingSphere();
    const P = Float64Array.from(drag.P);
    for (const x of drag.pts) {
      p.set(drag.P[x * 3], drag.P[x * 3 + 1], drag.P[x * 3 + 2]).applyMatrix4(
        drag.L,
      );
      P[x * 3] = p.x;
      P[x * 3 + 1] = p.y;
      P[x * 3 + 2] = p.z;
    }
    draw(P);
  }

  /* Extrude, inset and bevel: shown as the mouse moves, a number typed for
     an exact one; a click or Enter keeps it, Esc or a right click doesn't. */
  function startModal(what) {
    if (!mesh || modal || drag) return false;
    const faces = asFaces();
    const edges = toBevel();
    if (what !== 'bevel' && !faces.length)
      return (on.say?.(`Pick faces to ${what} (3 for faces)`), false);
    if (what === 'bevel' && !edges.length)
      return (on.say?.('Pick edges to bevel (2 for edges)'), false);
    const m = middle();
    const cam = camera.getWorldPosition(new Vector3());
    const r = canvas.getBoundingClientRect();
    const perPx =
      (2 * cam.distanceTo(m.centre) * Math.tan((camera.fov * Math.PI) / 360)) /
      r.height;
    const op = {
      t: 'mesh',
      id: mesh.userData.fid,
      do: what,
      ...(what === 'bevel'
        ? {
            edges: toRanges(edges),
            w: 0,
            segments: modal?.segments || lastSegments,
          }
        : {
            faces: toRanges(faces),
            ...(what === 'extrude' ? { d: 0 } : { w: 0 }),
          }),
    };
    let dir = null;
    if (what === 'extrude') {
      const args = editArgs(mesh, op);
      if (args.dir)
        dir = new Vector3(...args.dir)
          .applyMatrix3(new Matrix3().getNormalMatrix(args.world))
          .normalize();
    }
    const proj = (p) => {
      const q = p.clone().project(camera);
      return new Vector2(((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height);
    };
    const c2 = proj(m.centre);
    const along = dir
      ? proj(m.centre.clone().addScaledVector(dir, perPx * 100)).sub(c2)
      : null;
    modal = {
      kind: what,
      op,
      from: { ...last },
      c2,
      along,
      perPx,
      was: mesh.geometry,
      amount: 0,
      segments: op.segments || 1,
      typed: '',
      error: '',
      shown: null,
      raf: 0,
    };
    gizmo.detach();
    modalShow();
    return true;
  }
  let lastSegments = 1;
  function modalMove() {
    if (!modal || modal.typed) return;
    const { from, c2, along, perPx } = modal;
    if (modal.kind === 'extrude') {
      const d = new Vector2(last.x - from.x, last.y - from.y);
      modal.amount =
        along && along.length() > 8
          ? (d.dot(along) / along.lengthSq()) * perPx * 100
          : -d.y * perPx;
    } else {
      const now = Math.hypot(last.x - c2.x, last.y - c2.y);
      const was = Math.hypot(from.x - c2.x, from.y - c2.y);
      modal.amount = Math.max(0, (now - was) * perPx * 0.5);
    }
    modalShow();
  }
  function modalOp() {
    const amount =
      modal.typed && Number.isFinite(Number(modal.typed))
        ? Number(modal.typed)
        : Math.round(modal.amount * 1e4) / 1e4;
    const key = modal.kind === 'extrude' ? 'd' : 'w';
    return {
      ...modal.op,
      [key]: modal.kind === 'extrude' ? amount : Math.max(0, amount),
      ...(modal.kind === 'bevel' ? { segments: modal.segments } : {}),
    };
  }
  function modalShow() {
    if (!modal || modal.raf) return void tell();
    modal.raf = requestAnimationFrame(() => {
      if (!modal) return;
      modal.raf = 0;
      try {
        // (The part as it was, its bones and place as they are.)
        const was = Object.create(mesh);
        was.geometry = modal.was;
        const out = editGeometry(modal.was, editArgs(was, modalOp()));
        modal.shown?.dispose();
        modal.shown = out.geometry;
        mesh.geometry = out.geometry;
        modal.error = '';
        // (Its lines as they'll be, unless it's large, or bent by bones or shapes.)
        if (out.triangles <= LINES_WHILE_DRAGGING && !bent()) {
          const t2 = topologyOf(out.geometry);
          draw(t2.P, t2);
        } else clear();
      } catch (err) {
        modal.error = err?.message || 'That can’t be made.';
      }
      tell();
    });
    tell();
  }
  function endModal(keep) {
    if (!modal) return;
    const m = modal;
    modal = null;
    cancelAnimationFrame(m.raf);
    mesh.geometry = m.was;
    m.shown?.dispose();
    if (m.kind === 'bevel') lastSegments = m.segments;
    const op = keep
      ? (() => {
          const o = { ...m.op };
          const amount =
            m.typed && Number.isFinite(Number(m.typed))
              ? Number(m.typed)
              : Math.round(m.amount * 1e4) / 1e4;
          if (m.kind === 'extrude') o.d = amount;
          else o.w = Math.max(0, amount);
          if (m.kind === 'bevel') o.segments = m.segments;
          return o;
        })()
      : null;
    if (op && !m.error && (op.d || op.w))
      on.commit?.(
        op,
        { extrude: 'Extrude', inset: 'Inset', bevel: 'Bevel' }[m.kind],
      );
    else changed();
  }
  /** A key while extrude, inset or bevel is being dragged: a number typed,
      segments up or down, kept or not. True when it was the modal's. */
  function modalKey(e) {
    if (!modal) return false;
    if (e.key === 'Escape') endModal(false);
    else if (e.key === 'Enter') endModal(true);
    else if (
      /^[0-9.]$/.test(e.key) ||
      (e.key === '-' && modal.kind === 'extrude' && !modal.typed)
    ) {
      modal.typed += e.key;
      modalShow();
    } else if (e.key === 'Backspace') {
      modal.typed = modal.typed.slice(0, -1);
      modalShow();
    } else if (
      modal.kind === 'bevel' &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown')
    ) {
      modal.segments = Math.max(
        1,
        Math.min(12, modal.segments + (e.key === 'ArrowUp' ? 1 : -1)),
      );
      modalShow();
    } else if (e.metaKey || e.ctrlKey) return true;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }
  /** The wheel while bevelling: more or fewer segments. */
  function wheel(e) {
    if (!modal || modal.kind !== 'bevel') return false;
    modal.segments = Math.max(
      1,
      Math.min(12, modal.segments + (e.deltaY < 0 ? 1 : -1)),
    );
    modalShow();
    return true;
  }

  /* Steps with Shift while the gizmo's dragged. */
  const steps = (e) => {
    if (!mesh || e.key !== 'Shift') return;
    const on_ = e.type === 'keydown';
    const size = mesh.geometry.boundingSphere?.radius || 1;
    const step = 10 ** Math.floor(Math.log10(Math.max(size, 1e-4))) / 10;
    gizmo.setTranslationSnap(on_ ? step : null);
    gizmo.setRotationSnap(on_ ? Math.PI / 12 : null);
    gizmo.setScaleSnap(on_ ? 0.1 : null);
  };
  window.addEventListener('keydown', steps);
  window.addEventListener('keyup', steps);

  const api = {
    get active() {
      return !!mesh;
    },
    get mesh() {
      return mesh;
    },
    get busy() {
      return !!(modal || drag);
    },
    /** Starts editing mesh `m` (stops any other first). */
    start(m) {
      if (mesh === m) return;
      api.stop();
      mesh = m;
      T = topologyOf(m.geometry);
      shownGeometry = m.geometry;
      pick = new Set();
      armed = false;
      scene.add(group);
      api.tick();
      changed();
    },
    stop() {
      if (!mesh) return;
      if (modal) endModal(false);
      if (drag) gizmoDrag(false);
      clear();
      posed?.geometry.dispose();
      posed = null;
      scene.remove(group);
      gizmo.detach();
      box.hidden = true;
      mesh = null;
      T = null;
      pick = new Set();
      tell();
    },
    /** Each frame: the overlay where the part is; its shape read again once it
        changed (an edit made, undone or redone). */
    tick() {
      if (!mesh) return;
      mesh.updateWorldMatrix(true, false);
      group.matrix.copy(mesh.matrixWorld);
      group.matrixWorld.copy(mesh.matrixWorld);
      if (!modal && !drag && mesh.geometry !== shownGeometry) {
        shownGeometry = mesh.geometry;
        T = topologyOf(mesh.geometry);
        const p = nextPick;
        nextPick = null;
        if (p)
          pick = new Set(
            convertPick(
              T,
              p.mode,
              p.ids.filter(
                (i) =>
                  i <
                  (p.mode === 'vert'
                    ? T.np
                    : p.mode === 'edge'
                      ? T.edges.length / 2
                      : T.polys.length),
              ),
              mode,
            ),
          );
        else
          pick = new Set(
            [...pick].filter(
              (i) =>
                i <
                (mode === 'vert'
                  ? T.np
                  : mode === 'edge'
                    ? T.edges.length / 2
                    : T.polys.length),
            ),
          );
        changed();
      }
    },
    /** What's picked as the next shape will have it (an op's meshPick, or one
        kept with a step to undo). */
    setNextPick(p) {
      nextPick = p || null;
    },
    /** What's picked now: { mode, ids }. */
    pickNow() {
      return { mode, ids: [...pick] };
    },
    setMode(next) {
      if (!mesh || next === mode || modal) return;
      pick = new Set(convertPick(T, mode, [...pick], next));
      mode = next;
      changed();
    },
    get mode() {
      return mode;
    },
    all() {
      if (!mesh || modal) return;
      const every = allPick(T, mode);
      pick = pick.size === every.length ? new Set() : new Set(every);
      changed();
    },
    linked() {
      if (!mesh || modal || !pick.size) return;
      pick = new Set(linkedPick(T, mode, [...pick]));
      changed();
    },
    clearPick() {
      if (!pick.size) return false;
      pick = new Set();
      changed();
      return true;
    },
    /** B: the next drag draws a box (again: not). */
    arm(on_ = !armed) {
      if (!mesh || modal) return;
      armed = on_;
      canvas.style.cursor = armed ? 'crosshair' : '';
      tell();
    },
    get armed() {
      return armed;
    },
    setXray(on_) {
      xray = !!on_;
      changed();
    },
    get xray() {
      return xray;
    },
    /** The gizmo moves, turns or sizes what's picked. */
    setKind(k) {
      kind = k;
      holdGizmo();
      tell();
    },
    /** Frames what's picked (else the part). */
    frame() {
      const m = mesh && middle();
      if (m) frameBox(m.lo, m.hi);
      return !!m;
    },
    /** Picked as faces, edges and points, for the editor's buttons. */
    picked() {
      return { faces: asFaces(), edges: asEdges(), points: asPoints() };
    },
    startModal,
    endModal,
    modalKey,
    wheel,
    pointer,
    gizmoDrag,
    gizmoMove,
    dispose() {
      api.stop();
      window.removeEventListener('keydown', steps);
      window.removeEventListener('keyup', steps);
      target?.dispose();
      depthMat.dispose();
      dot.dispose();
      box.remove();
    },
  };
  return api;
}
