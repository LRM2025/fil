import {
  AnimationMixer,
  Box3,
  Clock,
  LoopOnce,
  LoopRepeat,
  BoxGeometry,
  BoxHelper,
  EdgesGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Plane,
  Points,
  PointsMaterial,
  Quaternion,
  GridHelper,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Spherical,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { worldBox } from './scene.js';
import { ownBox, pivotRefusal } from './pivot.js';
import { LIMBS, reachWorld, skeletonOf } from './pose.js';
import { normalLook } from './look.js';
import {
  VIEW_FOV,
  frameIn,
  ratioOf,
  verticalAngle,
  viewAngleFor,
} from './shots.js';
import { createLook, OVERLAY } from './lookRender.js';
import { withoutSettle } from './settle.js';
import { poseMotions } from './timeline.js';
import { createTexts } from './textAnim.js';
import { createVideos } from './videoPlay.js';
import { createParticles } from './particlePlay.js';
import { createSwing } from './springs.js';
import { createPartMotions } from './partMotions.js';
import { emitterSize } from './particleKinds.js';
import { createWebs } from './webPlay.js';
import {
  boxPick,
  gizmoReach,
  glide,
  moveStep,
  nearAngle,
  onSide,
  readout,
  readoutSpot,
  SIDES,
  sideTurn,
  SIZE_STEP,
  stepped,
  TURN_STEP,
} from './precise.js';
import { createMeshEdit } from './meshEditView.js';

/* The 3D editor's viewport (ModelEditor.jsx): the scene in three.js with
   orbit, a gizmo to move, turn and size the picked part, picking by click,
   and a brush that paints faces of a mesh to make them a part of their own.
   Pictures of it (shot) go to the agent, to a saved version's thumbnail,
   and, of one part alone, to a run that makes that part again. The model
   is lit and drawn as its look says (lookRender.js), in the view mode
   picked; the helpers (grid, gizmo, boxes, paint) sit on layer OVERLAY,
   drawn over it untouched. Shift held while dragging the gizmo goes in
   steps, with a readout of how far; the view turns to a side (Front,
   Right, Top…) and draws flat (orthographic); a drag over empty space with
   Select draws a box that picks the parts in it; a locked part is passed
   through by a click and a box (precise.js). */

const MOVED = 4;

/** A viewport in element `host`. `on`: { select(id, add), pick(ids) (a
    box's), change(op), paint(count), hover(id), side({ side, ortho }),
    locked(part) (whether it's locked), unit() (the scene's units to a
    metre), front() (the way the model faces, [x, z], or null for +z) }. */
/** An emitter's outline, in a box 1 on a side: line ends as [x, y, z, …]. */
function emitterOutline(from) {
  const circle = (a, b) => {
    const out = [];
    for (let i = 0; i < 48; i++)
      for (const j of [i, i + 1]) {
        const t = (j / 48) * Math.PI * 2;
        const p = [0, 0, 0];
        p[a] = Math.cos(t) / 2;
        p[b] = Math.sin(t) / 2;
        out.push(...p);
      }
    return out;
  };
  const h = 0.5;
  if (from === 'ring') return circle(0, 2);
  if (from === 'sphere')
    return [...circle(0, 2), ...circle(0, 1), ...circle(1, 2)];
  if (from === 'plane')
    return [
      -h,
      0,
      -h,
      h,
      0,
      -h,
      h,
      0,
      -h,
      h,
      0,
      h,
      h,
      0,
      h,
      -h,
      0,
      h,
      -h,
      0,
      h,
      -h,
      0,
      -h,
    ];
  // A picture stands upright, facing the front.
  if (from === 'picture')
    return [
      -h,
      -h,
      0,
      h,
      -h,
      0,
      h,
      -h,
      0,
      h,
      h,
      0,
      h,
      h,
      0,
      -h,
      h,
      0,
      -h,
      h,
      0,
      -h,
      -h,
      0,
    ];
  if (from === 'box') {
    const c = [-h, h];
    const out = [];
    for (const x of c)
      for (const y of c)
        out.push(x, y, -h, x, y, h, x, -h, y, x, h, y, -h, x, y, h, x, y);
    return out;
  }
  // A point: a small star.
  return [
    -h,
    0,
    0,
    h,
    0,
    0,
    0,
    -h,
    0,
    0,
    h,
    0,
    0,
    0,
    -h,
    0,
    0,
    h,
    ...circle(0, 2).map((v) => v * 0.5),
  ];
}

export function createViewport(host, on = {}) {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: false,
  });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  // (A text's letters rising from under their line are cut along it.)
  renderer.localClippingEnabled = true;
  const canvas = renderer.domElement;
  canvas.className = 'm3-gl';
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.01, 1000);
  // (A photographed sky's own file is read as a video's is: setVideoSource.)
  const look = createLook(renderer, scene, camera, {
    resolve: (src) => (videoSource ? videoSource(src) : src),
    small: window.innerWidth < 700 || matchMedia('(pointer: coarse)').matches,
  });
  look.set(undefined);
  // How the model shows (look.js VIEW_MODES), and the parts shown alone.
  let viewMode = 'rendered';
  let isolated = null;
  /** Something drawn over the picture, not in it. */
  const overlay = (o) => {
    o.traverse((x) => x.layers.set(OVERLAY));
    return o;
  };
  camera.position.set(2, 1.5, 3);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  // The view let go of (an orbit, a pan or a zoom done): where it is now.
  orbit.addEventListener('end', () =>
    on.viewEnd?.({
      position: lensPlace().toArray(),
      target: orbit.target.toArray(),
    }),
  );
  const gizmo = new TransformControls(camera, canvas);
  gizmo.setSize(0.8);
  const gizmoHelper = overlay(gizmo.getHelper());
  gizmo.getRaycaster().layers.enableAll();
  scene.add(gizmoHelper);
  let grid = null;
  let root = null;
  let selected = [];
  const boxes = [];
  let mode = 'translate';
  let dragFrom = null;

  /* The gizmo holds a pivot at the middle of the picked part, not the
     part itself: a part's own origin is often the model's, at its feet.
     Moving, turning or sizing the pivot does the same to the part about
     that middle. A part given a pivot of its own (pivot.js) has its real
     origin there, and the gizmo sits on it; the Pivot tool's gizmo moves
     only that point, the part taking it as it's let go. */
  const pivot = new Object3D();
  pivot.userData.helper = true;
  scene.add(pivot);
  // That point, seen: a dot in a ring, the same size however far away.
  const DOT = 0.026;
  const pivotDot = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(32, 32, 24, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(32, 32, 24, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(32, 32, 7, 0, Math.PI * 2);
    g.fill();
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    const s = new Sprite(
      new SpriteMaterial({
        map,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        sizeAttenuation: false,
      }),
    );
    s.scale.setScalar(DOT);
    s.renderOrder = 12;
    s.userData.helper = true;
    s.visible = false;
    pivot.add(overlay(s));
    return s;
  })();
  const placeOf = (o) => ({
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
  });
  const putPivot = (o) => {
    // A bone turns about its own joint, its axes its own.
    if (o.isBone) {
      o.getWorldPosition(pivot.position);
      o.getWorldQuaternion(pivot.quaternion);
    } else if (o.userData?.pivot) {
      o.getWorldPosition(pivot.position);
      pivot.quaternion.identity();
    } else {
      pivot.position.copy(worldBox(o).getCenter(new Vector3()));
      pivot.quaternion.identity();
    }
    pivot.scale.set(1, 1, 1);
    pivotDot.scale.setScalar(DOT);
    pivot.updateMatrixWorld(true);
  };
  /* The Pivot tool's drag: where it started, and the corners, edges and
     middles of the part's box it snaps to, near them on screen. */
  let pivotDrag = null;
  const SNAP_PX = 9;
  const spotsOf = (o) => {
    const b = ownBox(o);
    const out = [];
    if (b.isEmpty()) return out;
    const size = b.getSize(new Vector3());
    for (const u of [0, 0.5, 1])
      for (const v of [0, 0.5, 1])
        for (const k of [0, 0.5, 1])
          out.push(
            o.localToWorld(
              new Vector3(
                b.min.x + size.x * u,
                b.min.y + size.y * v,
                b.min.z + size.z * k,
              ),
            ),
          );
    return out;
  };
  const screenAt = (p) => {
    const q = p.clone().project(camera);
    return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h];
  };
  /* Steps: Shift held while dragging turns in 15° steps, sizes in 10% steps
     and moves in a round step that suits the scene (precise.js), counted
     from where the drag began; a small readout by the pointer says how far
     it's gone, stepped or not. */
  let stepping = false;
  const pointerAt = { x: 0, y: 0 };
  const tag = document.createElement('div');
  tag.className = 'm3-readout';
  tag.hidden = true;
  host.appendChild(tag);
  const steps = (on) => {
    if (on === stepping) return;
    stepping = on;
    gizmo.setRotationSnap(on ? (TURN_STEP * Math.PI) / 180 : null);
    gizmo.setScaleSnap(on ? SIZE_STEP : null);
    // Held or let go without moving: the drag as it would be now.
    if (gizmo.dragging) {
      const r = canvas.getBoundingClientRect();
      gizmo.pointerMove({
        x: ((pointerAt.x - r.left) / r.width) * 2 - 1,
        y: -((pointerAt.y - r.top) / r.height) * 2 + 1,
        button: -1,
      });
    }
  };
  /* A ring turned: three's gizmo turns by how far the pointer goes over how
     far off the camera is, so orthographic (the camera far off) it would
     hardly turn, and a ring seen face on (its axis toward you: the top view's
     Y) by a sideways sliver of the drag. It's turned here again: at the
     speed a view in perspective has, and a ring face on follows the
     pointer round, as Blender's does; then stepped (Shift). */
  const gizmoMove = gizmo.pointerMove.bind(gizmo);
  const turnQ = new Quaternion();
  const turnAxis = new Vector3();
  const seenAt = new Vector3();
  gizmo.pointerMove = (p) => {
    const axis = gizmo.axis;
    if (
      gizmo.mode !== 'rotate' ||
      !gizmo.dragging ||
      !['X', 'Y', 'Z', 'XYZE'].includes(axis)
    )
      return gizmoMove(p);
    const snap = gizmo.rotationSnap;
    gizmo.rotationSnap = null;
    try {
      gizmoMove(p);
    } finally {
      gizmo.rotationSnap = snap;
    }
    const o = gizmo.object;
    if (!o || !gizmo.dragging) return;
    const local = gizmo.space === 'local' && axis !== 'XYZE';
    let a = gizmo.rotationAngle * (TAN_VIEW / tanOf(lensFov));
    if (axis !== 'XYZE') {
      turnAxis.set(
        axis === 'X' ? 1 : 0,
        axis === 'Y' ? 1 : 0,
        axis === 'Z' ? 1 : 0,
      );
      if (local) turnAxis.applyQuaternion(gizmo.worldQuaternion);
      const facing = turnAxis.dot(gizmo.eye);
      if (Math.abs(facing) > 0.97) {
        const s = gizmo.pointStart.clone().normalize();
        const e = gizmo.pointEnd.clone().normalize();
        a =
          gizmo.pointEnd.angleTo(gizmo.pointStart) *
          (e.cross(s).dot(gizmo.eye) < 0 ? 1 : -1) *
          Math.sign(facing);
      }
    }
    if (snap) a = Math.round(a / snap) * snap;
    gizmo.rotationAngle = a;
    turnQ.setFromAxisAngle(gizmo.rotationAxis, a);
    if (local)
      o.quaternion.copy(gizmo._quaternionStart).multiply(turnQ).normalize();
    else o.quaternion.copy(turnQ).multiply(gizmo._quaternionStart).normalize();
    gizmo.dispatchEvent({ type: 'objectChange' });
  };
  const shiftKey = (e) => steps(!!e.shiftKey);
  const unshift = () => steps(false);
  window.addEventListener('keydown', shiftKey, true);
  window.addEventListener('keyup', shiftKey, true);
  window.addEventListener('blur', unshift);
  const say = (text) => {
    if (!text) return void (tag.hidden = true);
    tag.textContent = text;
    tag.hidden = false;
    const r = host.getBoundingClientRect();
    const reach = gizmoReach(h, gizmo.size, camera.fov, gizmo.mode);
    const [x, y] = readoutSpot(
      [pointerAt.x - r.left, pointerAt.y - r.top],
      screenAt(gizmo.worldPosition),
      reach,
      [tag.offsetWidth, tag.offsetHeight],
      w,
      h,
    );
    tag.style.transform = `translate(${x}px, ${y}px)`;
  };
  /** How the drag stands now, in words, for the readout. */
  const dragWords = () => {
    const unit = on.unit?.() || 1;
    if (pivotDrag)
      return readout(
        'move',
        gizmo.axis || '',
        pivot.position.clone().sub(pivotDrag.from).divideScalar(unit).toArray(),
      );
    if (!dragFrom) return '';
    if (mode === 'rotate' || mode === 'pose')
      return readout(
        'turn',
        gizmo.axis || '',
        (gizmo.rotationAngle * 180) / Math.PI,
      );
    if (mode === 'scale')
      return readout('size', gizmo.axis || '', pivot.scale.toArray());
    return readout(
      'move',
      gizmo.axis || '',
      pivot.position.clone().sub(dragFrom.at).divideScalar(unit).toArray(),
    );
  };
  gizmo.addEventListener('dragging-changed', (e) => {
    orbit.enabled = !e.value;
    if (!e.value) say('');
    // Editing a part's shape: the gizmo holds what's picked of it.
    if (edit.active) return void edit.gizmoDrag(e.value);
    const o = selected.length === 1 ? selected[0] : null;
    if (!o) return;
    if (mode === 'pivot') {
      if (e.value)
        pivotDrag = { from: pivot.position.clone(), spots: spotsOf(o) };
      else if (pivotDrag) {
        const moved = !pivot.position.equals(pivotDrag.from);
        pivotDrag = null;
        // In its own space: the part may be shown turned, at a key.
        if (moved)
          on.change?.({
            t: 'pivot',
            id: o.userData.fid,
            local: o.worldToLocal(pivot.position.clone()).toArray(),
          });
        putPivot(o);
      }
      return;
    }
    if (e.value) {
      o.updateWorldMatrix(true, false);
      pivot.updateMatrixWorld(true);
      // (A move's step is measured once Shift is held: stepOf.)
      dragFrom = {
        place: placeOf(o),
        world: o.matrixWorld.clone(),
        pivot: pivot.matrixWorld.clone().invert(),
        at: pivot.position.clone(),
        step: 0,
      };
    } else if (dragFrom) {
      const to = placeOf(o);
      const from = dragFrom.place;
      const same =
        to.p.equals(from.p) && to.q.equals(from.q) && to.s.equals(from.s);
      // A bone turned is a change of pose.
      if (!same && o.isBone)
        on.change?.({
          t: 'pose',
          bones: { [o.name]: to.q.toArray() },
          from: { [o.name]: from.q.toArray() },
        });
      else if (!same) on.change?.({ t: 'place', id: o.userData.fid, from, to });
      dragFrom = null;
      putPivot(o);
    }
  });
  const m4 = new Matrix4();
  /** A move's step for this drag: a round step about a 150th of the scene. */
  const stepOf = (drag) => {
    if (!drag.step) {
      const all = root
        ? worldBox(root).getSize(new Vector3())
        : new Vector3(1, 1, 1);
      drag.step = moveStep(Math.max(all.x, all.y, all.z), on.unit?.() || 1);
    }
    return drag.step;
  };
  gizmo.addEventListener('objectChange', () => {
    if (edit.active) {
      edit.gizmoMove();
      on.moving?.();
      return;
    }
    const o = selected.length === 1 ? selected[0] : null;
    if (pivotDrag) {
      const [x, y] = screenAt(pivot.position);
      let best = null;
      let least = SNAP_PX;
      for (const p of pivotDrag.spots) {
        const [sx, sy] = screenAt(p);
        const d = Math.hypot(sx - x, sy - y);
        if (d < least) [best, least] = [p, d];
      }
      if (best) pivot.position.copy(best);
      pivot.updateMatrixWorld(true);
      say(dragWords());
      return;
    }
    if (o && dragFrom) {
      // Shift: the move in steps from where it began (the gizmo's own snap
      // would step the middle of the part to a grid instead).
      if (stepping && mode === 'translate') {
        const step = stepOf(dragFrom);
        const a = dragFrom.at;
        pivot.position.set(
          a.x + stepped(pivot.position.x - a.x, step),
          a.y + stepped(pivot.position.y - a.y, step),
          a.z + stepped(pivot.position.z - a.z, step),
        );
      }
      // The part's new place in the world: the pivot's change since the
      // drag began, applied to where the part was.
      pivot.updateMatrixWorld(true);
      m4.multiplyMatrices(pivot.matrixWorld, dragFrom.pivot).multiply(
        dragFrom.world,
      );
      if (o.parent)
        m4.premultiply(new Matrix4().copy(o.parent.matrixWorld).invert());
      m4.decompose(o.position, o.quaternion, o.scale);
      // A bone only turns: its joint and size stay put.
      if (o.isBone) {
        o.position.copy(dragFrom.place.p);
        o.scale.copy(dragFrom.place.s);
      }
      // Turned or sized about its own pivot, its place stays exactly as it
      // is (and a turn its size), not off by a rounding error: else a key
      // would be made for them.
      if (o.userData?.pivot && !o.isBone && mode !== 'translate') {
        o.position.copy(dragFrom.place.p);
        if (mode === 'rotate') o.scale.copy(dragFrom.place.s);
      }
      o.updateMatrixWorld(true);
      pivotDot.scale.set(
        DOT / (pivot.scale.x || 1),
        DOT / (pivot.scale.y || 1),
        1,
      );
      say(dragWords());
    }
    for (const b of boxes) b.update();
    on.moving?.();
  });

  const accent = () =>
    new Color(
      getComputedStyle(host).getPropertyValue('--m3-accent').trim() ||
        '#8b93ff',
    );
  /** Any colour CSS can read (a theme's variable too), for a line in the scene. */
  const cssColor = (css) => {
    const el = document.createElement('i');
    el.style.color = css;
    host.appendChild(el);
    const seen = getComputedStyle(el).color;
    el.remove();
    const paint = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true });
    paint.fillStyle = seen;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
    return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
  };
  // The Edit tool: one part's points, edges and faces (meshEditView.js).
  const edit = createMeshEdit({
    scene,
    camera,
    renderer,
    canvas,
    host,
    gizmo,
    pivot,
    overlay,
    accent,
    frameBox: (lo, hi) => frameBox(new Box3(lo, hi)),
    on: on.edit || {},
  });

  /* Picking. */
  const ray = new Raycaster();
  const pointer = new Vector2();
  const meshes = () => {
    const out = [];
    root?.traverseVisible((o) => {
      if (o.isMesh) out.push(o);
    });
    return out;
  };
  const hitAt = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(meshes(), false)[0] || null;
  };
  // The part a click picks: the mesh hit, or the part holding it that
  // Layers shows (`pickable`).
  let pickable = (mesh) => mesh;
  /** What a click at `e` picks: the nearest part hit that isn't locked (a
      locked one, a floor or a backdrop, is clicked through), as { hit, part }
      or null. */
  const pickAt = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    for (const hit of ray.intersectObjects(meshes(), false)) {
      const part = pickable(hit.object);
      if (part && !on.locked?.(part)) return { hit, part };
    }
    return null;
  };

  /* Painting faces. */
  let brush = 0.05;
  const painted = new Map(); // mesh → Uint8Array of faces
  let centroids = new WeakMap();
  let paintMesh = null;
  const faceCentres = (mesh) => {
    let c = centroids.get(mesh);
    if (c) return c;
    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry;
    const idx = g.index;
    const n = (idx ? idx.count : g.attributes.position.count) / 3;
    c = new Float32Array(n * 3);
    const v = new Vector3();
    // Each vertex once, in the world (a skinned one as posed).
    const count = g.attributes.position.count;
    const world = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      world[i * 3] = v.x;
      world[i * 3 + 1] = v.y;
      world[i * 3 + 2] = v.z;
    }
    for (let f = 0; f < n; f++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let k = 0; k < 3; k++) {
        const i = idx ? idx.getX(f * 3 + k) : f * 3 + k;
        x += world[i * 3];
        y += world[i * 3 + 1];
        z += world[i * 3 + 2];
      }
      c[f * 3] = x / 3;
      c[f * 3 + 1] = y / 3;
      c[f * 3 + 2] = z / 3;
    }
    centroids.set(mesh, { c, world });
    return centroids.get(mesh);
  };
  const paintAt = (hit, erase) => {
    const mesh = hit.object;
    const { c } = faceCentres(mesh);
    let marks = painted.get(mesh);
    if (!marks) painted.set(mesh, (marks = new Uint8Array(c.length / 3)));
    const r2 = brush * brush;
    const p = hit.point;
    for (let f = 0; f < marks.length; f++) {
      const dx = c[f * 3] - p.x,
        dy = c[f * 3 + 1] - p.y,
        dz = c[f * 3 + 2] - p.z;
      if (dx * dx + dy * dy + dz * dz <= r2) marks[f] = erase ? 0 : 1;
    }
    // The face hit, however small the brush.
    if (hit.faceIndex != null) marks[hit.faceIndex] = erase ? 0 : 1;
    drawOverlay();
  };
  const paintedCount = () => {
    let n = 0;
    for (const m of painted.values()) for (const x of m) n += x;
    return n;
  };
  function drawOverlay() {
    if (paintMesh) {
      scene.remove(paintMesh);
      paintMesh.geometry.dispose();
    }
    paintMesh = null;
    const pos = [];
    for (const [mesh, marks] of painted) {
      const { world } = faceCentres(mesh);
      const idx = mesh.geometry.index;
      for (let f = 0; f < marks.length; f++) {
        if (!marks[f]) continue;
        for (let k = 0; k < 3; k++) {
          const i = idx ? idx.getX(f * 3 + k) : f * 3 + k;
          pos.push(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]);
        }
      }
    }
    if (pos.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      paintMesh = overlay(
        new Mesh(
          g,
          new MeshBasicMaterial({
            color: accent(),
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        ),
      );
      paintMesh.renderOrder = 10;
      paintMesh.userData.helper = true;
      scene.add(paintMesh);
    }
    on.paint?.(paintedCount());
  }

  /* Pointer: a click picks, a drag orbits, and in Paint a drag over the
     model paints (Alt erases). With Select, a drag that starts on empty
     space (or on a locked part) draws a box instead, as Figma's and
     Spline's do, and picks the parts mostly inside it as it goes: ⇧ adds
     them, ⌘ or Ctrl takes them away; ⌥ (Option) orbits from anywhere. */
  let down = null;
  let stroke = null;
  let boxing = null;
  // How strongly the parts a box picks are outlined while it's dragged.
  const BOXED = 0.3;
  const marquee = document.createElement('div');
  marquee.className = 'm3-marquee';
  marquee.hidden = true;
  host.appendChild(marquee);
  /** What a box can pick, each part once with where its box is on screen,
      in pixels from the view's corner: [{ id, rect }]. */
  const boxTargets = () => {
    const out = new Map();
    const left = new Set(isolating() || []);
    // Its box's corners on screen (those in front of the camera).
    const rect = (box) => {
      let r = null;
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) {
            const p = seenAt.set(x, y, z).project(camera);
            if (p.z > 1) continue;
            const sx = ((p.x + 1) / 2) * w;
            const sy = ((1 - p.y) / 2) * h;
            r = r
              ? {
                  x0: Math.min(r.x0, sx),
                  y0: Math.min(r.y0, sy),
                  x1: Math.max(r.x1, sx),
                  y1: Math.max(r.y1, sy),
                }
              : { x0: sx, y0: sy, x1: sx, y1: sy };
          }
      return r;
    };
    const take = (part) => {
      if (!part?.userData?.fid || out.has(part) || on.locked?.(part)) return;
      const box = worldBox(part);
      const r = !box.isEmpty() && rect(box);
      if (r) out.set(part, r);
    };
    root?.traverseVisible((m) => {
      if (m.isMesh && !left.has(m)) take(pickable(m));
    });
    for (const x of particles?.emitters() || [])
      if (x.part?.userData?.emitter && x.part.visible) take(x.part);
    return [...out].map(([part, r]) => ({ id: part.userData.fid, rect: r }));
  };
  const drawBox = () => {
    const { x0, y0, x1, y1 } = boxing.box;
    Object.assign(marquee.style, {
      left: `${Math.min(x0, x1)}px`,
      top: `${Math.min(y0, y1)}px`,
      width: `${Math.abs(x1 - x0)}px`,
      height: `${Math.abs(y1 - y0)}px`,
    });
    marquee.hidden = false;
  };
  const boxAt = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const endBox = (keep) => {
    const b = boxing;
    boxing = null;
    marquee.hidden = true;
    for (const x of boxes) x.material.opacity = 1;
    window.removeEventListener('keydown', boxKey, true);
    if (b && !keep && b.moved) on.pick?.(b.had);
  };
  // Esc lets go of the box, the pick as it was.
  const boxKey = (e) => {
    if (e.key !== 'Escape' || !boxing) return;
    e.preventDefault();
    e.stopPropagation();
    endBox(false);
  };
  // Preview (interact.js): the pointer goes to the interactions, not to
  // picking; a drag still orbits.
  let preview = null;
  const ndc = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -((e.clientY - r.top) / r.height) * 2 + 1,
    };
  };
  const pointerDown = (e) => {
    // (The view takes the keys after a click in it: Tab edits the part picked.)
    if (
      document.activeElement !== host &&
      !host.contains(document.activeElement)
    )
      host.focus?.({ preventScroll: true });
    if (!preview && edit.active && edit.pointer('down', e)) return;
    if (e.button !== 0) return;
    down = {
      x: e.clientX,
      y: e.clientY,
      gizmo: gizmo.dragging || gizmo.axis !== null,
    };
    if (preview) {
      const hit = hitAt(e);
      // A part people drag has this drag, not the orbit.
      if (
        preview.pointer({
          type: 'down',
          object: hit?.object || null,
          ...ndc(e),
          ray: ray.ray,
          point: hit?.point || null,
        })
      ) {
        e.stopPropagation();
        e.preventDefault();
        canvas.setPointerCapture?.(e.pointerId);
        canvas.style.cursor = 'grabbing';
      }
      return;
    }
    // Posing: a hand or foot's handle drags that limb (IK).
    if (mode === 'pose' && !down.gizmo) {
      const limb = handleAt(e);
      if (limb) {
        e.stopPropagation();
        e.preventDefault();
        canvas.setPointerCapture?.(e.pointerId);
        startReach(limb);
        return;
      }
    }
    // Select: on empty space (or a locked part), a box; ⌥ orbits, and so does
    // a finger (a touch screen has no other way to).
    if (
      mode === 'select' &&
      e.pointerType !== 'touch' &&
      !down.gizmo &&
      !e.altKey &&
      root &&
      !pickAt(e)
    ) {
      e.stopPropagation();
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      const [x, y] = boxAt(e);
      boxing = {
        box: { x0: x, y0: y, x1: x, y1: y },
        how: e.metaKey || e.ctrlKey ? 'take' : e.shiftKey ? 'add' : 'set',
        had: selected.filter((o) => o.userData?.fid).map((o) => o.userData.fid),
        targets: null,
        moved: false,
        last: '',
      };
      window.addEventListener('keydown', boxKey, true);
      return;
    }
    if (mode !== 'paint') return;
    const hit = hitAt(e);
    if (!hit) return;
    // The brush, not the orbit, has this drag.
    e.stopPropagation();
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    stroke = { erase: e.altKey };
    paintAt(hit, stroke.erase);
  };
  const pointerMove = (e) => {
    if (!preview && edit.active && edit.pointer('move', e)) return;
    if (preview) {
      const hit = hitAt(e);
      preview.pointer({
        type: 'move',
        object: hit?.object || null,
        ...ndc(e),
        ray: ray.ray,
      });
      canvas.style.cursor = preview.dragging?.()
        ? 'grabbing'
        : hit && preview.wants(hit.object)
          ? preview.grabs?.(hit.object)
            ? 'grab'
            : 'pointer'
          : '';
      return;
    }
    if (reaching) {
      moveReach(e);
      return;
    }
    if (stroke) {
      const hit = hitAt(e);
      if (hit) paintAt(hit, stroke.erase || e.altKey);
      return;
    }
    if (boxing) {
      const [x, y] = boxAt(e);
      const b = boxing.box;
      [b.x1, b.y1] = [x, y];
      if (!boxing.moved && Math.hypot(x - b.x0, y - b.y0) <= MOVED) return;
      // What it can pick is measured once, as the box starts.
      boxing.moved = true;
      boxing.targets ||= boxTargets();
      drawBox();
      const ids = boxPick(boxing.targets, b, boxing.how, boxing.had);
      const key = ids.join(' ');
      if (key !== boxing.last) {
        boxing.last = key;
        on.pick?.(ids);
      }
      return;
    }
    if (!down && mode !== 'paint') {
      canvas.style.cursor = pickAt(e) ? 'pointer' : '';
    }
  };
  const pointerUp = (e) => {
    if (preview) {
      const moved =
        down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > MOVED;
      const object =
        e.target === canvas || host.contains(e.target)
          ? hitAt(e)?.object || null
          : null;
      preview.pointer({ type: 'up', object, ...ndc(e) });
      if (down && !moved) preview.pointer({ type: 'click', object, ...ndc(e) });
      down = null;
      return;
    }
    if (reaching) {
      endReach();
      down = null;
      return;
    }
    if (stroke) {
      stroke = null;
      down = null;
      return;
    }
    if (edit.active && edit.pointer('up', e)) {
      down = null;
      return;
    }
    // A box let go: what it picked stays picked. Not dragged, it was a
    // click on empty space.
    if (boxing) {
      const moved = boxing.moved;
      endBox(true);
      if (moved) {
        down = null;
        return;
      }
    }
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > MOVED;
    const onGizmo = down.gizmo;
    down = null;
    if (moved || onGizmo || mode === 'paint') return;
    // Posing: a click picks the joint nearest it.
    if (mode === 'pose') {
      on.pickBone?.(jointAt(e)?.name || null);
      return;
    }
    const got = pickAt(e);
    // (An emitter draws nothing: a click through everything else finds it.
    // The Edit tool picks the very mesh clicked.)
    const part = got
      ? mode === 'edit'
        ? got.hit.object
        : got.part
      : particles
          ?.emitters()
          .find(
            (x) =>
              x.part?.userData?.emitter &&
              x.part.visible &&
              !on.locked?.(x.part) &&
              ray.ray.intersectsBox(worldBox(x.part)),
          )?.part;
    on.select?.(part?.userData.fid || null, e.shiftKey || e.metaKey);
  };
  // Where the pointer is (for the readout), and Shift as it's held mid-drag.
  const track = (e) => {
    pointerAt.x = e.clientX;
    pointerAt.y = e.clientY;
    if (gizmo.dragging) steps(!!e.shiftKey);
  };
  // The pointer leaving the view leaves what it hovered.
  const pointerLeave = () => preview?.pointer({ type: 'move', object: null });
  // In Preview a scroll interaction has the wheel (the zoom doesn't).
  const wheel = (e) => {
    if (edit.active && edit.wheel(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (preview?.wheel?.(e.deltaY)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  host.addEventListener('pointerdown', pointerDown, true);
  host.addEventListener('pointermove', track, true);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerleave', pointerLeave);
  host.addEventListener('wheel', wheel, { capture: true, passive: false });
  window.addEventListener('pointerup', pointerUp);

  /* The skeleton, drawn over the model: a line from each bone to its
     parent and a dot at each joint, the picked one larger; in Pose, a
     handle on each hand and foot to drag it (two-bone IK, pose.js). */
  let showBones = false;
  let picked = null;
  let skel = null;
  const dropSkel = () => {
    if (!skel) return;
    scene.remove(skel.group);
    skel.group.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()));
    skel = null;
  };
  const makeSkel = () => {
    dropSkel();
    const sk = root ? skeletonOf(root) : null;
    if (!sk?.list.length) return;
    const linked = sk.list.filter((b) => b.parent?.isBone);
    const lines = new LineSegments(
      new BufferGeometry(),
      new LineBasicMaterial({
        color: accent(),
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      }),
    );
    lines.geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(linked.length * 6), 3),
    );
    const dot = (size, color, n) => {
      const pts = new Points(
        new BufferGeometry(),
        new PointsMaterial({
          color,
          size,
          sizeAttenuation: false,
          depthTest: false,
          transparent: true,
        }),
      );
      pts.geometry.setAttribute(
        'position',
        new BufferAttribute(new Float32Array(n * 3), 3),
      );
      return pts;
    };
    const joints = dot(5, accent(), sk.list.length);
    const pick = dot(11, 0xffffff, 1);
    const limbs = Object.keys(LIMBS).filter((l) => sk.roles[LIMBS[l][2]]);
    const handles = dot(14, 0xffb020, limbs.length);
    const group = new Group();
    for (const o of [lines, joints, pick, handles]) {
      o.renderOrder = 12;
      o.frustumCulled = false;
      group.add(o);
    }
    // Drawn over the picture, with the grid and gizmo; in the agent's
    // picture of the view too (with the boxes) when it's shown.
    overlay(group);
    group.userData.helper = true;
    group.userData.box = true;
    scene.add(group);
    skel = { sk, linked, lines, joints, pick, handles, limbs, group };
  };
  const at = new Vector3();
  const drawSkel = () => {
    const shown = showBones || mode === 'pose';
    if (skel) skel.group.visible = shown;
    if (!shown || !skel) return;
    const { sk, linked, lines, joints, pick, handles, limbs } = skel;
    const lp = lines.geometry.attributes.position;
    linked.forEach((b, i) => {
      b.getWorldPosition(at).toArray(lp.array, i * 6);
      b.parent.getWorldPosition(at).toArray(lp.array, i * 6 + 3);
    });
    lp.needsUpdate = true;
    const jp = joints.geometry.attributes.position;
    sk.list.forEach((b, i) => b.getWorldPosition(at).toArray(jp.array, i * 3));
    jp.needsUpdate = true;
    pick.visible = !!picked;
    if (picked) {
      picked
        .getWorldPosition(at)
        .toArray(pick.geometry.attributes.position.array, 0);
      pick.geometry.attributes.position.needsUpdate = true;
    }
    handles.visible = mode === 'pose';
    const hp = handles.geometry.attributes.position;
    limbs.forEach((l, i) =>
      sk.roles[LIMBS[l][2]].getWorldPosition(at).toArray(hp.array, i * 3),
    );
    hp.needsUpdate = true;
  };
  /** Where world point `p` is on screen, in CSS pixels from the canvas's corner. */
  const onScreen = (p) => {
    const r = canvas.getBoundingClientRect();
    const v = p.clone().project(camera);
    return {
      x: ((v.x + 1) / 2) * r.width + r.left,
      y: ((1 - v.y) / 2) * r.height + r.top,
      behind: v.z > 1,
    };
  };
  const nearest = (e, list, most = 14) => {
    let best = null;
    let d = most;
    for (const [item, p] of list) {
      const s = onScreen(p);
      const dd = Math.hypot(s.x - e.clientX, s.y - e.clientY);
      if (!s.behind && dd < d) ((d = dd), (best = item));
    }
    return best;
  };
  const jointAt = (e) =>
    skel
      ? nearest(
          e,
          skel.sk.list.map((b) => [b, b.getWorldPosition(new Vector3())]),
        )
      : null;
  const handleAt = (e) =>
    skel
      ? nearest(
          e,
          skel.limbs.map((l) => [
            l,
            skel.sk.roles[LIMBS[l][2]].getWorldPosition(new Vector3()),
          ]),
          16,
        )
      : null;
  // A limb being dragged: its bones as they were, and the plane it moves in.
  let reaching = null;
  const startReach = (limb) => {
    const end = skel.sk.roles[LIMBS[limb][2]];
    const from = {};
    for (const r of LIMBS[limb])
      from[skel.sk.roles[r].name] = skel.sk.roles[r].quaternion.toArray();
    const p = end.getWorldPosition(new Vector3());
    reaching = {
      limb,
      from,
      plane: new Plane().setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(new Vector3()),
        p,
      ),
    };
    orbit.enabled = false;
  };
  const hitPoint = new Vector3();
  const moveReach = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    if (ray.ray.intersectPlane(reaching.plane, hitPoint))
      reachWorld(root, reaching.limb, hitPoint);
  };
  const endReach = () => {
    const { limb, from } = reaching;
    reaching = null;
    orbit.enabled = true;
    const bones = {};
    for (const r of LIMBS[limb])
      bones[skel.sk.roles[r].name] = skel.sk.roles[r].quaternion.toArray();
    if (JSON.stringify(bones) !== JSON.stringify(from))
      on.change?.({
        t: 'pose',
        bones,
        from,
        label: 'Move ' + limb.replace(/([A-Z])/g, ' $1').toLowerCase(),
      });
  };

  /* Views: the camera turned to look from a side (precise.js SIDES), gliding
     there, and orthographic, drawn flat: nothing smaller for being further
     off. Orthographic is a lens so long, from so far, that distance makes
     no difference to size (half a degree, from seventy times as far), the
     lens narrowing as the camera backs away so what's in the middle keeps
     its size all the way; the look, picking, the gizmo and the agent's
     pictures work as they do in perspective. A side asked for in
     perspective turns orthographic on its own, and back once the view is
     orbited off it, as Blender's auto perspective does. Looking through a
     camera, a render and what the view is set to from elsewhere (a camera's
     move, the timeline's) are in perspective. */
  const ORTHO_FOV = 0.5;
  const tanOf = (fov) => Math.tan((fov * Math.PI) / 360);
  const TAN_VIEW = tanOf(VIEW_FOV);
  const TAN_ORTHO = tanOf(ORTHO_FOV);
  let lensFov = VIEW_FOV;
  let side = null;
  // How far round from +z the model's front was when the side was picked
  // (a character facing +x: a quarter turn).
  let sideTurnNow = 0;
  let ortho = false;
  let autoOrtho = false;
  let gliding = null;
  const told = { side: null, ortho: false };
  const tell = () => {
    if (told.side === side && told.ortho === ortho) return;
    told.side = side;
    told.ortho = ortho;
    on.side?.({ side, ortho });
  };
  // How far into orthographic the lens is, 0 (perspective) to 1.
  const orthoShare = () =>
    Math.min(
      1,
      Math.max(
        0,
        Math.log(TAN_VIEW / tanOf(lensFov)) / Math.log(TAN_VIEW / TAN_ORTHO),
      ),
    );
  /** Near and far planes for a camera backed away: close round what it
      looks at, so depth stays exact so far off. */
  const fitDepth = () => {
    const d = camera.position.distanceTo(orbit.target);
    const o = orthoShare();
    const near = d * (0.005 + (0.4 - 0.005) * o);
    const far = d * (50 + (3 - 50) * o);
    if (
      Math.abs(camera.near - near) > near * 1e-3 ||
      Math.abs(camera.far - far) > far * 1e-3
    ) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  };
  /** Where the camera would stand in perspective, seeing what it sees now. */
  const lensPlace = () =>
    camera.position
      .clone()
      .sub(orbit.target)
      .multiplyScalar(tanOf(lensFov) / TAN_VIEW)
      .add(orbit.target);
  // A fling still going (three's OrbitControls keeps what's left of it here).
  const stopFling = () => {
    orbit._sphericalDelta?.set(0, 0, 0);
    orbit._panOffset?.set(0, 0, 0);
    if (orbit._scale !== undefined) orbit._scale = 1;
  };
  /** Glides the view to `to` ({ phi, theta }; null keeps where it looks
      from) and its lens to `fov`, over `ms`. */
  const glideView = (to, fov, ms) => {
    stopFling();
    const s = new Spherical().setFromVector3(
      camera.position.clone().sub(orbit.target),
    );
    gliding = {
      t0: performance.now(),
      ms,
      from: { phi: s.phi, theta: s.theta },
      to: to && { phi: to.phi, theta: nearAngle(s.theta, to.theta) },
      tan0: tanOf(lensFov),
      tan1: tanOf(fov),
    };
    stepGlide();
  };
  const stepGlide = () => {
    const g = gliding;
    const t = g.ms > 0 ? Math.min(1, (performance.now() - g.t0) / g.ms) : 1;
    const k = glide(t);
    const fov =
      (Math.atan(
        Math.exp(Math.log(g.tan0) + (Math.log(g.tan1) - Math.log(g.tan0)) * k),
      ) *
        360) /
      Math.PI;
    const s = new Spherical().setFromVector3(
      camera.position.clone().sub(orbit.target),
    );
    // Further back as the lens narrows, closer as it widens.
    s.radius *= tanOf(lensFov) / tanOf(fov);
    lensFov = fov;
    if (g.to) {
      s.phi = g.from.phi + (g.to.phi - g.from.phi) * k;
      s.theta = g.from.theta + (g.to.theta - g.from.theta) * k;
    }
    camera.position.setFromSpherical(s).add(orbit.target);
    camera.lookAt(orbit.target);
    if (!framing) camera.fov = lensFov;
    camera.updateProjectionMatrix();
    fitDepth();
    if (t >= 1) gliding = null;
  };
  /** Back in perspective at once, off any side (looking through a camera,
      the view set from elsewhere). */
  const flatOff = () => {
    gliding = null;
    if (lensFov !== VIEW_FOV) {
      camera.position.copy(lensPlace());
      lensFov = VIEW_FOV;
      if (!framing) camera.fov = VIEW_FOV;
      fitDepth();
    }
    side = null;
    ortho = false;
    autoOrtho = false;
    tell();
  };
  /** The view orbited off its side: no side; back to perspective if the
      side had made it orthographic. */
  const offSide = () => {
    if (!side || gliding?.to || framing) return;
    if (
      onSide(
        side,
        camera.position.clone().sub(orbit.target).toArray(),
        0.5,
        sideTurnNow,
      )
    )
      return;
    side = null;
    if (autoOrtho) {
      ortho = false;
      autoOrtho = false;
      glideView(null, VIEW_FOV, 300);
    }
    tell();
  };
  // Orbiting, panning or zooming takes over from a glide (its lens goes on).
  orbit.addEventListener('start', () => {
    if (gliding) gliding.to = null;
  });

  /* Size and drawing. */
  let w = 1,
    h = 1;
  // Looking through a camera (shots.js): its frame, as a share of the
  // view, showing what its lens sees ({ ratio, angle, margin }), or null.
  let framing = null;
  const frameView = () => {
    if (!framing) {
      camera.fov = lensFov;
      on.frame?.(null);
    } else {
      const r = frameIn(w, h, framing.ratio, framing.margin ?? 0.86);
      camera.fov = viewAngleFor(framing.angle, r.h, h);
      on.frame?.(r);
    }
    camera.updateProjectionMatrix();
  };
  const resize = () => {
    w = Math.max(1, host.clientWidth);
    h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.aspect = w / h;
    frameView();
    look.setSize(w, h, renderer.getPixelRatio());
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  let raf = 0;
  let alive = true;
  let paused = false;
  // Work on the model at rest (atRest): the view holds its last frame.
  let holding = 0;
  /* A clip playing on the model (the Motion tab): one at a time. */
  let mixer = null;
  let action = null;
  // The scene timeline's motion blocks, posed on a mixer of their own
  // (setMotion), and the clips' actions they posed.
  let motionMixer = null;
  const posed = new Map();
  const clock = new Clock();
  const loop = () => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta());
    if (paused || holding) return;
    if (mixer && action && !action.paused) {
      mixer.update(dt);
      on.time?.(action.time);
    }
    // Keys the clip has beside it (lights, the camera) at its time.
    if (driver && action) driver(action.time);
    ticker?.(dt);
    texts?.tick(dt);
    videos?.tick(dt);
    particles?.tick(dt);
    // People in the scene playing motions of their own (partMotions.js).
    partMotions?.tick(dt);
    // Hair, scarves and capes that swing (springs.js), after the motion.
    swing?.tick(dt);
    webs?.tick();
    if (gliding) stepGlide();
    orbit.update();
    // Orthographic: its depth kept close round what it looks at as it
    // zooms; a side orbited off left.
    if (lensFov < VIEW_FOV && !framing) fitDepth();
    offSide();
    look.lensAt(orbit.target);
    for (const b of boxes) b.update();
    // A pivot of its own goes with its part (a timeline playing).
    if (
      selected.length === 1 &&
      !dragFrom &&
      !pivotDrag &&
      selected[0].userData?.pivot
    )
      selected[0].getWorldPosition(pivot.position);
    drawSkel();
    drawEmitters();
    edit.tick();
    drawAreas();
    look.draw({ mode: viewMode, hide: hiddenNow() });
  };
  let driver = null;
  // Called each frame with the time since the last (Preview's player).
  let ticker = null;
  // The model's texts' letters as they animate (textAnim.js), and the
  // videos on its parts (videoPlay.js), muted but in Preview, each
  // address from its src as the editor says (setVideoSource).
  let texts = null;
  let videos = null;
  let videoSource = null;
  // Its particles (particlePlay.js), and an outline of each emitter that has
  // nothing else to show it (Add › Particles).
  let particles = null;
  // What swings (springs.js): its chains, played each frame.
  let swing = null;
  // Parts playing motions of their own (partMotions.js).
  let partMotions = null;
  const outlines = new Map();
  const drawEmitters = () => {
    const list =
      particles && !preview
        ? particles.emitters().filter((x) => x.part?.userData?.emitter)
        : [];
    const seen = new Set();
    for (const { id, part, spec } of list) {
      seen.add(id);
      let line = outlines.get(id);
      if (!line || line.userData.from !== spec.from) {
        if (line) {
          scene.remove(line);
          line.geometry.dispose();
          line.material.dispose();
        }
        line = new LineSegments(
          new BufferGeometry().setAttribute(
            'position',
            new BufferAttribute(new Float32Array(emitterOutline(spec.from)), 3),
          ),
          new LineBasicMaterial({ transparent: true, depthTest: false }),
        );
        line.matrixAutoUpdate = false;
        line.frustumCulled = false;
        line.renderOrder = 10;
        line.userData.helper = true;
        line.userData.from = spec.from;
        outlines.set(id, line);
        scene.add(overlay(line));
      }
      const chosen = selected.includes(part);
      line.material.color.copy(chosen ? accent() : new Color('#a4a8b4'));
      line.material.opacity = chosen ? 1 : 0.7;
      line.visible = part.visible;
      const [x, y, z] = emitterSize(spec);
      part.updateWorldMatrix(true, false);
      line.matrix
        .copy(part.matrixWorld)
        .multiply(new Matrix4().makeScale(x, Math.max(y, 1e-4), z));
      line.matrixWorldNeedsUpdate = true;
    }
    for (const [id, line] of outlines)
      if (!seen.has(id)) {
        scene.remove(line);
        line.geometry.dispose();
        line.material.dispose();
        outlines.delete(id);
      }
  };
  // Its physics' areas (physicsKinds.js), boxes no one sees as it plays:
  // drawn in place of themselves as a faint see-through box with its edges,
  // and left out of pictures and renders (setAreas).
  // A printability check's marks (setPrintMarks).
  let printMarks = null;
  let areaParts = [];
  const areaLooks = new Map();
  const areaMeshes = () => {
    const out = [];
    for (const o of areaParts)
      if (o.parent) o.traverse((m) => m.isMesh && m.visible && out.push(m));
    return out.length ? out : null;
  };
  const drawAreas = () => {
    const seen = new Set();
    for (const o of areaParts) {
      if (!o.parent) continue;
      seen.add(o);
      let g = areaLooks.get(o);
      if (!g) {
        const fill = new Mesh(
          new BoxGeometry(1, 1, 1),
          new MeshBasicMaterial({
            transparent: true,
            opacity: 0.08,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        const edges = new LineSegments(
          new EdgesGeometry(new BoxGeometry(1, 1, 1)),
          new LineBasicMaterial({
            transparent: true,
            opacity: 0.85,
            toneMapped: false,
          }),
        );
        g = new Group();
        g.add(fill, edges);
        g.matrixAutoUpdate = false;
        g.userData.helper = true;
        g.renderOrder = 10;
        areaLooks.set(o, g);
        scene.add(overlay(g));
      }
      const color = selected.includes(o) ? accent() : new Color('#8fd3ff');
      for (const x of g.children) x.material.color.copy(color);
      g.visible = o.visible;
      // Its box in its own space, turned and sized with it.
      o.updateWorldMatrix(true, true);
      const inv = new Matrix4().copy(o.matrixWorld).invert();
      const box = new Box3();
      o.traverse((m) => {
        if (!m.isMesh) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        box.union(
          m.geometry.boundingBox
            .clone()
            .applyMatrix4(new Matrix4().multiplyMatrices(inv, m.matrixWorld)),
        );
      });
      if (box.isEmpty()) continue;
      const c = box.getCenter(new Vector3());
      const s = box.getSize(new Vector3()).max(new Vector3(1e-4, 1e-4, 1e-4));
      g.matrix
        .copy(o.matrixWorld)
        .multiply(new Matrix4().makeTranslation(c.x, c.y, c.z))
        .multiply(new Matrix4().makeScale(s.x, s.y, s.z));
      g.matrixWorldNeedsUpdate = true;
    }
    for (const [o, g] of areaLooks)
      if (!seen.has(o)) {
        scene.remove(g);
        for (const x of g.children) {
          x.geometry.dispose();
          x.material.dispose();
        }
        areaLooks.delete(o);
      }
  };
  // Its web pages, their pictures (live in its code).
  let webs = null;
  let restHook = null;
  let camGroup = null;
  // The camera looked through's depth of field (setLens).
  let lensNow = null;
  let speed = 1;
  let looping = true;
  /** What isn't drawn as itself: what Isolate leaves out, and the areas. */
  const hiddenNow = () => {
    const a = isolating();
    const b = areaMeshes();
    return a && b ? [...a, ...b] : a || b;
  };
  /** The meshes Isolate leaves out: all but those in the parts isolated. */
  const isolating = () => {
    if (!isolated?.length || !root) return null;
    const out = [];
    root.traverse(
      (o) => o.isMesh && !isolated.some((p) => isInside(o, p)) && out.push(o),
    );
    return out;
  };
  loop();

  const frameBox = (box, { snap = false } = {}) => {
    if (box.isEmpty()) return;
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    const radius = Math.max(size.length() / 2, 0.01);
    const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.05;
    const dir = snap
      ? new Vector3(0.55, 0.32, 1).normalize()
      : camera.position.clone().sub(orbit.target).normalize();
    orbit.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir, dist);
    camera.near = Math.max(0.001, dist / 200);
    camera.far = dist * 50;
    camera.updateProjectionMatrix();
    orbit.update();
  };

  /* Each bone's pose as the model came in, to come back to. */
  const rests = new WeakMap();
  const keepRest = () =>
    root?.traverse((o) => {
      if (o.isBone && !rests.has(o))
        rests.set(o, [
          o.position.clone(),
          o.quaternion.clone(),
          o.scale.clone(),
        ]);
    });
  const toRest = () =>
    root?.traverse((o) => {
      const r = o.isBone && rests.get(o);
      if (!r) return;
      o.position.copy(r[0]);
      o.quaternion.copy(r[1]);
      o.scale.copy(r[2]);
    });

  /** The picture just drawn (or `from`, a copy of it), with pins over it: each
      of `pins` ({ at: [x, y, z], n, color }) a numbered dot where it falls, as
      the editor draws them. */
  function pinned(W, H, pins, from = null) {
    let c = from;
    if (!c) {
      c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d').drawImage(canvas, 0, 0, W, H);
    }
    const g = c.getContext('2d');
    const r = Math.max(11, Math.round(W / 60));
    for (const p of pins) {
      const v = new Vector3().fromArray(p.at).project(camera);
      if (v.z > 1) continue;
      const x = ((v.x + 1) / 2) * W;
      const y = ((1 - v.y) / 2) * H;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = cssColor(p.color || '#ff5a4f').getStyle();
      g.fill();
      g.lineWidth = Math.max(2, r / 5);
      g.strokeStyle = '#ffffff';
      g.stroke();
      g.fillStyle = '#ffffff';
      g.font = `700 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(p.n), x, y + 1);
    }
    return c;
  }

  /** The picture just drawn, copied with a ruler over it (a canvas): lines
      at round heights, labelled y …, where the box `near` (or the whole
      model) stands; across the bottom, x … when seen from the front, z …
      from the side. */
  function measured(W, H, near = null) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.drawImage(canvas, 0, 0, W, H);
    const box = near && !near.isEmpty() ? near : worldBox(root);
    if (box.isEmpty()) return c;
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    // Round steps, about `n` of them across a span.
    const step = (span, n) => {
      const raw = span / n;
      const p = 10 ** Math.floor(Math.log10(raw));
      return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw);
    };
    const at = (x, y, z) => {
      const v = new Vector3(x, y, z).project(camera);
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, v.z];
    };
    const digits = (s) =>
      Math.max(
        0,
        -Math.floor(Math.log10(s)) +
          (s % 10 ** Math.floor(Math.log10(s)) > 1e-9 ? 1 : 0),
      );
    const font = Math.round(Math.max(11, W / 70));
    g.font = `600 ${font}px ui-monospace, Menlo, monospace`;
    g.textBaseline = 'middle';
    const label = (text, x, y) => {
      const w = g.measureText(text).width + 8;
      g.fillStyle = 'rgba(0,0,0,0.62)';
      g.fillRect(x, y - font * 0.7, w, font * 1.4);
      g.fillStyle = '#ffe14d';
      g.fillText(text, x + 4, y);
    };
    g.lineWidth = 1;
    // Labels at least 24 px apart up the side.
    let sy = step(Math.max(size.y, 1e-4), 20);
    while (
      Math.abs(
        at(centre.x, centre.y + sy, centre.z)[1] -
          at(centre.x, centre.y, centre.z)[1],
      ) < 24 &&
      sy < size.y * 4
    )
      sy = step(sy * 2.01, 1);
    for (
      let y = Math.ceil(box.min.y / sy) * sy;
      y <= box.max.y + 1e-9;
      y += sy
    ) {
      const [, py, pz] = at(centre.x, y, centre.z);
      if (pz > 1 || py < 0 || py > H) continue;
      g.strokeStyle = 'rgba(255,225,77,0.35)';
      g.beginPath();
      g.moveTo(0, py);
      g.lineTo(W, py);
      g.stroke();
      label(`y ${y.toFixed(digits(sy))}`, 4, py);
    }
    // Across, when it faces us (x) or we see it from its side (z).
    const dir = camera.getWorldDirection(new Vector3());
    const axis = dir.z < -0.98 ? 'x' : Math.abs(dir.x) > 0.98 ? 'z' : null;
    if (axis) {
      const k = axis === 'x' ? 0 : 2;
      const lo = box.min.getComponent(k),
        hi = box.max.getComponent(k),
        span = Math.max(hi - lo, 1e-4);
      const point = (v) =>
        axis === 'x' ? at(v, box.min.y, centre.z) : at(centre.x, box.min.y, v);
      const mid = centre.getComponent(k);
      // Labels at least 90 px apart.
      let sx = step(span, 5);
      while (Math.abs(point(mid + sx)[0] - point(mid)[0]) < 90 && sx < span * 4)
        sx = step(sx * 2.01, 1);
      for (
        let x = Math.ceil((lo - span) / sx) * sx;
        x <= hi + span + 1e-9;
        x += sx
      ) {
        const [px, , pz] = point(x);
        if (pz > 1 || px < 0 || px > W) continue;
        g.strokeStyle = 'rgba(120,200,255,0.3)';
        g.beginPath();
        g.moveTo(px, 0);
        g.lineTo(px, H);
        g.stroke();
        g.textBaseline = 'middle';
        const t = `${axis} ${(Math.abs(x) < 1e-9 ? 0 : x).toFixed(digits(sx))}`;
        label(t, Math.min(W - g.measureText(t).width - 12, px + 3), H - font);
      }
    }
    return c;
  }

  const api = {
    scene,
    camera,
    renderer,
    get root() {
      return root;
    },
    /** The model to edit (a Scene of its own, under this one). */
    setModel(next) {
      mixer?.stopAllAction();
      mixer = null;
      action = null;
      if (root) scene.remove(root);
      texts?.stop();
      videos?.dispose();
      particles?.dispose();
      webs?.dispose();
      root = next;
      texts = createTexts(root);
      videos = createVideos(root, {
        resolve: (src) => (videoSource ? videoSource(src) : src),
        quiet: true,
      });
      videos.start();
      particles = createParticles(root, { edit: true });
      partMotions?.rest();
      partMotions = createPartMotions(root);
      swing = createSwing(root);
      webs = createWebs(root, {
        resolve: (src) => (videoSource ? videoSource(src) : src),
      });
      scene.add(root);
      particles.start();
      // As it comes in, its bones' pose is the one to come back to.
      keepRest();
      api.clearPaint();
      centroids = new WeakMap();
      api.select([]);
      const box = worldBox(root);
      const size = box.getSize(new Vector3());
      if (grid) scene.remove(grid);
      const span = Math.max(size.x, size.z, 0.1) * 3;
      grid = overlay(new GridHelper(span, 20, 0x666670, 0x3a3a42));
      grid.material.transparent = true;
      grid.material.opacity = 0.5;
      grid.position.y = box.isEmpty() ? 0 : box.min.y;
      grid.userData.helper = true;
      scene.add(grid);
      grid.visible = look.look.backdrop.kind === 'none';
      brush = Math.max(size.x, size.y, size.z, 0.01) * 0.04;
      isolated = null;
      picked = null;
      makeSkel();
      // Its own look, from its file.
      look.set(root.userData.fil?.look);
      look.fit(root, box);
      flatOff();
      frameBox(box, { snap: true });
    },
    /** Shows look `next` (look.js), as the Scene tab and the agent change it. */
    /** A camera's depth of field over the look's ({ blur, focus }), or null. */
    setLens(next) {
      lensNow = next || null;
      look.setLens(lensNow);
    },
    setLook(next) {
      look.set(next);
      // A backdrop is the floor: no grid over it.
      if (grid) grid.visible = look.look.backdrop.kind === 'none';
    },
    /** Measures the model again for the look (lights, floor) after parts moved. */
    refit() {
      if (root) look.fit(root, worldBox(root));
    },
    /** How the model shows: 'rendered' (its look), or one material
        ('solid', 'matcap', 'wire', 'normals', 'xray'). */
    setViewMode(mode) {
      viewMode = mode;
    },
    get viewMode() {
      return viewMode;
    },
    /** Shows the skeleton over the model (always, in Pose). */
    setBones(on) {
      showBones = !!on;
    },
    /** The skeleton anew (bones added: a character rigged again). */
    refreshBones() {
      makeSkel();
    },
    /** The bones as they are now, kept as the pose to come back to (a
        save, a clip stopped): after the pose changes. */
    holdPose() {
      root?.traverse(
        (o) =>
          o.isBone &&
          rests.set(o, [
            o.position.clone(),
            o.quaternion.clone(),
            o.scale.clone(),
          ]),
      );
    },
    /** Shows only parts `objs` (null for all), as Blender's local view. */
    setIsolate(objs) {
      isolated = objs?.length ? objs : null;
    },
    setPickable(fn) {
      pickable = fn;
    },
    /** Plays `clip` on the model (looping unless `once`), or stops and puts
        the model back in its rest pose with null. */
    playClip(clip, { once = false } = {}) {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot());
      }
      mixer = null;
      action = null;
      // Back to the pose the model came in (not the skeleton's bind pose,
      // which a Tripo rig has at another size), then any bone new since
      // (a character rigged anew) kept as it is now.
      toRest();
      keepRest();
      if (!clip || !root) {
        if (root && grid) grid.position.y = worldBox(root).min.y;
        if (root) look.fit(root, worldBox(root));
        return;
      }
      mixer = new AnimationMixer(root);
      mixer.timeScale = speed;
      action = mixer.clipAction(clip);
      action.setLoop(once || !looping ? LoopOnce : LoopRepeat, Infinity);
      action.clampWhenFinished = true;
      action.play();
      // The floor under her as the clip stands her (it can move and size
      // the skeleton away from its rest pose).
      mixer.update(0);
      if (grid) grid.position.y = worldBox(root).min.y;
      look.fit(root, worldBox(root));
    },
    /** The scene timeline's motions (timeline.js) at a time: `list` [{
        clip (its name), at, weight }] of `clips`, posed in place of a clip
        playing; an empty list leaves the model in its rest pose, and null
        gives the Motion tab its clips back. */
    setMotion(list, clips = []) {
      if (!root) return;
      if (!list?.length) {
        if (!motionMixer) return;
        const had = posed.size > 0;
        poseMotions(motionMixer, clips, null, posed);
        if (!list) {
          motionMixer.uncacheRoot(root);
          motionMixer = null;
        }
        if (had) {
          toRest();
          keepRest();
        }
        return;
      }
      // A clip playing gives way.
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot());
        mixer = null;
        action = null;
      }
      motionMixer ||= new AnimationMixer(root);
      poseMotions(motionMixer, clips, list, posed);
    },
    /** `fn` run now on the bones as they rest, if a clip has them, then the
        clip's pose put back; bones `fn` turned stay turned underneath. */
    restNow(fn, posed = () => false) {
      if (!mixer || !action) return fn();
      const was = new Map();
      root?.traverse(
        (o) =>
          o.isBone &&
          was.set(o, [
            o.position.clone(),
            o.quaternion.clone(),
            o.scale.clone(),
          ]),
      );
      toRest();
      try {
        return fn();
      } finally {
        if (posed()) api.holdPose();
        for (const [o, [p, q, s]] of was) {
          o.position.copy(p);
          o.quaternion.copy(q);
          o.scale.copy(s);
        }
      }
    },
    /** `fn` run with the model in the pose it came in (a save while a clip
        plays keeps that, not the frame showing), then the frame put back. */
    async atRest(fn) {
      const was = new Map();
      root?.traverse(
        (o) =>
          o.isBone &&
          was.set(o, [
            o.position.clone(),
            o.quaternion.clone(),
            o.scale.clone(),
          ]),
      );
      holding += 1;
      toRest();
      // People playing their own motions back as they were made (three
      // puts a node back once nothing plays on it), and again after.
      partMotions?.rest();
      // What shows over it put back too (the scene timeline's parts, the
      // texts' letters).
      const back = restHook?.();
      const lettersBack = texts?.rest();
      try {
        return await withoutSettle(root, fn);
      } finally {
        lettersBack?.();
        back?.();
        partMotions?.reset();
        holding -= 1;
        for (const [o, [p, q, s]] of was) {
          o.position.copy(p);
          o.quaternion.copy(q);
          o.scale.copy(s);
        }
      }
    },
    /** The clip playing paused or going on, and moved to `t` seconds. */
    pauseClip(on) {
      if (action) action.paused = !!on;
    },
    /** The clip playing, and where it is. */
    get clip() {
      return action?.getClip() || null;
    },
    get clipTime() {
      return action?.time || 0;
    },
    /** `clip` (the same clip made again: keys changed) in place of the one
        playing, at the same time, paused or not. */
    swapClip(clip) {
      if (!action) return;
      const t = action.time;
      const still = action.paused;
      api.playClip(clip);
      if (!action) return;
      action.paused = still;
      api.seekClip(Math.min(t, clip.duration));
    },
    /** How fast clips play (1 as made), and whether they loop. */
    setSpeed(k) {
      speed = k;
      if (mixer) mixer.timeScale = k;
    },
    setLooping(on) {
      looping = !!on;
      if (action) {
        action.setLoop(looping ? LoopRepeat : LoopOnce, Infinity);
        if (looping) action.enabled = true;
      }
    },
    /** `fn(time)` each frame a clip is on: its lights and camera. */
    setDriver(fn) {
      driver = fn;
    },
    /** Where the camera is and looks, and the camera put there. Orthographic,
        where it would stand in perspective seeing the same, with the side
        and `ortho` (setView puts them back). */
    getView() {
      return {
        position: lensPlace().toArray(),
        target: orbit.target.toArray(),
        ...(side || ortho ? { side, ortho } : {}),
      };
    },
    /** The view's size, in CSS pixels: [width, height]. */
    get size() {
      return [w, h];
    },
    setView({ position, target, side: onto = null, ortho: flat = false }) {
      flatOff();
      if (position) camera.position.fromArray(position);
      if (target) orbit.target.fromArray(target);
      camera.lookAt(orbit.target);
      orbit.update();
      // As it was got (getView): on its side, orthographic.
      if (flat || onto) api.setSide(onto, { ortho: !!flat, now: true });
    },
    /** The view turned to look from side `name` (precise.js SIDES: front,
        back, right, left, top, bottom) of the model's own front (`front()`:
        the way a character faces, else +z), gliding there unless `now`;
        `ortho` true or false draws it flat or in perspective, and left out
        a side from perspective turns orthographic until it's orbited off. */
    setSide(name, { ortho: flat, now = false } = {}) {
      if (framing) return;
      const s = SIDES[name] || null;
      let next = ortho;
      if (typeof flat === 'boolean') {
        next = flat;
        autoOrtho = false;
      } else if (s && !ortho) {
        next = true;
        autoOrtho = true;
      }
      side = s ? name : null;
      ortho = next;
      // The model's own front: the way a character faces, else +z.
      sideTurnNow = s ? sideTurn(on.front?.()) : 0;
      glideView(
        s && { phi: s.phi, theta: s.theta + sideTurnNow },
        next ? ORTHO_FOV : VIEW_FOV,
        now ? 0 : 360,
      );
      tell();
    },
    /** Orthographic on or off, gliding there unless `now`. */
    setOrtho(on, { now = false } = {}) {
      if (framing) return;
      ortho = !!on;
      autoOrtho = false;
      glideView(null, ortho ? ORTHO_FOV : VIEW_FOV, now ? 0 : 300);
      tell();
    },
    /** The side the view looks from (or null) and whether it's orthographic. */
    get side() {
      return { side, ortho };
    },
    /** Looking through a camera: its frame `ratio` and its lens's angle
        top to bottom (`angle`), as a share `margin` of the view; null for
        the view's own. Orbiting then glides no more, so where it's let go
        (viewEnd) is where it stays. */
    setFraming(next) {
      // (Through a camera is its lens, in perspective.)
      if (next) flatOff();
      framing = next;
      orbit.enableDamping = !next;
      frameView();
    },
    /** The model's cameras drawn as small wire frames (not in pictures):
        `list` (shots.js), the one `picked` brighter, the one looked
        through left out. */
    setCameras(list = [], { picked = null, through = null } = {}) {
      if (camGroup) {
        scene.remove(camGroup);
        camGroup.traverse((o) => o.geometry?.dispose());
      }
      camGroup = null;
      const shown = list.filter((c) => c.id !== through);
      if (!shown.length) return;
      const box = root ? worldBox(root) : new Box3();
      const L = box.isEmpty()
        ? 0.3
        : box.getSize(new Vector3()).length() * 0.12;
      camGroup = new Group();
      camGroup.userData.helper = true;
      const m = new Matrix4();
      const up = new Vector3(0, 1, 0);
      for (const c of shown) {
        const ratio = ratioOf(c.frame, w / h);
        const hy = Math.tan((verticalAngle(c.lens, ratio) * Math.PI) / 360) * L;
        const hx = hy * ratio;
        const pts = [
          [-hx, -hy],
          [hx, -hy],
          [hx, hy],
          [-hx, hy],
        ];
        const seg = [];
        for (let i = 0; i < 4; i++)
          seg.push(
            [0, 0, 0],
            [...pts[i], -L],
            [...pts[i], -L],
            [...pts[(i + 1) % 4], -L],
          );
        // Which way is up: a little roof over the frame.
        seg.push(
          [-hx * 0.5, hy * 1.15, -L],
          [hx * 0.5, hy * 1.15, -L],
          [hx * 0.5, hy * 1.15, -L],
          [0, hy * 1.7, -L],
          [0, hy * 1.7, -L],
          [-hx * 0.5, hy * 1.15, -L],
        );
        const eye = new Vector3().fromArray(c.position);
        const at = new Vector3().fromArray(c.target);
        m.lookAt(eye, at, up).setPosition(eye);
        const g = new BufferGeometry().setAttribute(
          'position',
          new BufferAttribute(new Float32Array(seg.flat()), 3),
        );
        g.applyMatrix4(m);
        const line = new LineSegments(
          g,
          new LineBasicMaterial({
            color: c.id === picked ? accent() : new Color('#a4a8b4'),
            transparent: true,
            opacity: c.id === picked ? 1 : 0.7,
            depthTest: false,
          }),
        );
        line.renderOrder = 10;
        line.userData.helper = true;
        camGroup.add(line);
      }
      scene.add(overlay(camGroup));
    },
    /** For a render (render.js): the view drawn at `width` × `height`, its
        effects' pixels `fx` as large as the view's (so it looks as the
        view does), without helpers, a see-through background if
        `transparent`, until end(). Each frame({ position, target, angle,
        time, at }) draws one: from there, looking there, `angle` degrees
        top to bottom, the clip playing at `time` seconds, `at` seconds
        into the render (a shader background's time). */
    startRender({ width, height, fx = 1, transparent = false }) {
      holding += 1;
      const hidden = [];
      scene.traverse((o) => {
        if ((o.userData?.helper || o === gizmoHelper) && o.visible) {
          hidden.push(o);
          o.visible = false;
        }
      });
      const was = {
        p: camera.position.clone(),
        q: camera.quaternion.clone(),
        fov: camera.fov,
        aspect: camera.aspect,
        near: camera.near,
        far: camera.far,
      };
      const size = new Vector2();
      renderer.getSize(size);
      const pr = renderer.getPixelRatio();
      const mine = normalLook(root?.userData.fil?.look);
      // See-through: no background, and no backdrop filling the frame
      // behind it either (its floor's shadow stays).
      const shown = (l) =>
        transparent
          ? {
              ...l,
              background: { ...l.background, kind: 'none' },
              backdrop: { ...l.backdrop, kind: 'none' },
            }
          : l;
      look.set(shown(mine));
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      look.setSize(width, height, 1, fx);
      camera.aspect = width / height;
      const aim = new Vector3();
      let open = true;
      // What swings, from rest at the render's first frame, then stepped
      // by each frame's time (the view's own loop waits while it renders).
      let swungTo = null;
      return {
        canvas,
        /* `lit`: the look at this frame (the scene timeline's keys), if
           it changes as it plays. */
        frame({
          position,
          target,
          angle,
          time = null,
          at = null,
          look: lit = null,
        }) {
          if (!open) return;
          if (lit) look.set(shown(lit));
          if (time != null && action && mixer) {
            action.time = Math.max(
              0,
              Math.min(action.getClip().duration, time),
            );
            mixer.update(0);
            driver?.(action.time);
          }
          // People's own motions where they are at this frame, every render alike.
          if (at != null) partMotions?.at(at);
          // Hair, scarves and capes swinging as the body moves, every render alike.
          // (A still keeps them as they are.)
          if (swing?.count && at != null) {
            if (swungTo == null || at < swungTo) swing.reset();
            else swing.tick(at - swungTo);
            swungTo = at;
          }
          camera.position.fromArray(position);
          camera.lookAt(aim.fromArray(target));
          look.lensAt(aim);
          camera.fov = angle;
          // Far enough for a camera pulled back, near enough for one close.
          const d = camera.position.distanceTo(aim);
          camera.near = Math.max(0.001, Math.min(was.near, d / 50));
          camera.far = Math.max(was.far, d * 20);
          camera.updateProjectionMatrix();
          look.draw({
            mode: 'rendered',
            overlays: false,
            at,
            hide: areaMeshes(),
          });
        },
        end() {
          if (!open) return;
          open = false;
          look.set(mine);
          renderer.setPixelRatio(pr);
          renderer.setSize(size.x, size.y, false);
          look.setSize(size.x, size.y, pr);
          for (const o of hidden) o.visible = true;
          camera.position.copy(was.p);
          camera.quaternion.copy(was.q);
          Object.assign(camera, {
            fov: was.fov,
            aspect: was.aspect,
            near: was.near,
            far: was.far,
          });
          camera.updateProjectionMatrix();
          holding -= 1;
          look.draw({ mode: viewMode, hide: hiddenNow() });
        },
      };
    },
    seekClip(t) {
      if (!action || !mixer) return;
      action.time = Math.max(0, Math.min(action.getClip().duration, t));
      mixer.update(0);
      on.time?.(action.time);
    },
    /** Stops drawing (the editor hidden behind View), or starts again. */
    pause(on) {
      paused = !!on;
    },
    /** Parts `objs` picked: boxed, the gizmo on the first. */
    select(objs) {
      const next = objs.filter(Boolean);
      // Mid-drag the same part stays as it is (the panel follows the drag).
      if (
        (dragFrom || pivotDrag) &&
        next.length === selected.length &&
        next.every((o, i) => o === selected[i])
      )
        return;
      selected = next;
      for (const b of boxes.splice(0)) {
        scene.remove(b);
        b.dispose?.();
      }
      picked = selected.length === 1 && selected[0].isBone ? selected[0] : null;
      // Editing a part's shape, the gizmo is the Edit tool's and the part has no box.
      if (edit.active) {
        pivotDot.visible = false;
        return;
      }
      for (const o of selected) {
        // A bone has its dot (drawSkel), an emitter its outline (drawEmitters), not a box.
        if (o.isBone || o.userData?.emitter) continue;
        const b = overlay(new BoxHelper(o, accent()));
        b.userData.helper = true;
        b.userData.box = true;
        b.material.depthTest = false;
        b.material.transparent = true;
        // Quieter than the box being dragged over them.
        b.material.opacity = boxing ? BOXED : 1;
        b.renderOrder = 11;
        boxes.push(b);
        scene.add(b);
      }
      const only = selected.length === 1 ? selected[0] : null;
      // (The Pivot tool has nothing to hold on a rig: the panel says why.)
      const held =
        only &&
        mode !== 'paint' &&
        mode !== 'select' &&
        mode !== 'edit' &&
        !(mode === 'pivot' && pivotRefusal(only));
      if (held || only?.userData?.pivot) putPivot(only);
      if (held) gizmo.attach(pivot);
      else gizmo.detach();
      // The point itself, where it's been moved and in the Pivot tool.
      pivotDot.visible =
        !!only &&
        !only.isBone &&
        !only.userData?.emitter &&
        mode !== 'paint' &&
        mode !== 'pose' &&
        mode !== 'edit' &&
        (mode === 'pivot' ? !pivotRefusal(only) : !!only.userData?.pivot);
      if (pivotDot.visible)
        pivotDot.material.color.copy(accent()).lerp(new Color('#ffffff'), 0.35);
    },
    refreshSelection() {
      api.select(selected);
    },
    setMode(next) {
      mode = next;
      if (['translate', 'rotate', 'scale'].includes(next)) gizmo.setMode(next);
      if (next === 'pivot') gizmo.setMode('translate');
      // Bones turn: the gizmo rotates, about the bone's own axes.
      if (next === 'pose') gizmo.setMode('rotate');
      gizmo.setSpace(next === 'pose' ? 'local' : 'world');
      canvas.style.cursor = next === 'paint' ? 'crosshair' : '';
      // (Out of the Edit tool, its part goes back to how it was drawn.)
      if (next !== 'edit') edit.stop();
      api.select(selected);
    },
    /** The Edit tool (meshEditView.js): start(mesh), stop(), what's picked,
        the edits as they're dragged. */
    edit,
    get mode() {
      return mode;
    },
    /** Whether a handle is being dragged now. */
    get dragging() {
      return !!(dragFrom || pivotDrag);
    },
    setSpace(local) {
      gizmo.setSpace(local ? 'local' : 'world');
    },
    /** The brush's radius, as a share of the model's size. */
    setBrush(share) {
      const size = root
        ? worldBox(root).getSize(new Vector3())
        : new Vector3(1, 1, 1);
      brush = Math.max(size.x, size.y, size.z, 0.01) * share;
    },
    /** The painted faces, by mesh: [{ mesh, faces: [index…] }]. */
    paintedFaces() {
      const out = [];
      for (const [mesh, marks] of painted) {
        const faces = [];
        marks.forEach((x, f) => x && faces.push(f));
        if (faces.length) out.push({ mesh, faces });
      }
      return out;
    },
    clearPaint() {
      painted.clear();
      drawOverlay();
    },
    /** Forget what's known of meshes' faces (after their geometry changed). */
    forgetFaces() {
      centroids = new WeakMap();
    },
    frame(obj) {
      frameBox(obj ? worldBox(obj) : root ? worldBox(root) : new Box3());
    },
    /** Where a place in the scene shows in the view, in its pixels, or null
        when it's behind the camera. */
    project(x, y, z) {
      const p = seenAt.set(x, y, z).project(camera);
      return p.z > 1
        ? null
        : { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
    },
    /** Preview: `h` ({ pointer, wants, grabs, dragging, wheel }) gets
        the pointer and the wheel instead of picking (pointer saying true
        as it takes a part to drag); null gives them back. */
    setPreview(h) {
      preview = h || null;
      if (preview) gizmo.detach();
      canvas.style.cursor = '';
    },
    /** The model's texts' animations (textAnim.js createTexts): played,
        set to a time, put back. */
    get texts() {
      return texts;
    },
    /** The videos on the model's parts (videoPlay.js createVideos):
        played, paused, stopped, set to a time. */
    get videos() {
      return videos;
    },
    /** Parts playing motions of their own (partMotions.js): found again after a change. */
    get partMotions() {
      return partMotions;
    },
    /** What swings (springs.js createSwing): found again after a change. */
    get swing() {
      return swing;
    },
    /** The particles from the model's parts (particlePlay.js createParticles):
        started, stopped, set to a time. */
    get particles() {
      return particles;
    },
    /** The web pages on the model's parts (webPlay.js createWebs), their pictures. */
    get webs() {
      return webs;
    },
    /** Once the look's sky is in (a photographed one loaded). */
    skyReady() {
      return look.ready();
    },
    /** The photographed sky's sun, as a light's { around, height, color }, or null. */
    skySun() {
      return look.sun();
    },
    /** Where a video (or a photographed sky's own file) is from its src (fil.videos, look.photo): fn(src) → its address, or a promise of it. */
    setVideoSource(fn) {
      videoSource = fn;
    },
    /** The parts that are physics areas (physicsKinds.js), drawn as faint
        see-through boxes, not as themselves. */
    setAreas(parts) {
      areaParts = (parts || []).filter(Boolean);
    },
    /** A printability check's marks (printCheck.js), or null for none:
        { holes: edges, flipped, thin, floating: triangles }, x y z each in
        the scene's space, each in its kind's colour. A hole's edges show
        through what's in front of them, fainter. */
    setPrintMarks(marks, colors = {}) {
      if (printMarks) {
        scene.remove(printMarks);
        printMarks.traverse((x) => {
          x.geometry?.dispose();
          x.material?.dispose();
        });
        printMarks = null;
      }
      if (!marks) return;
      const g = new Group();
      g.userData.helper = true;
      const geometryOf = (arr) =>
        new BufferGeometry().setAttribute(
          'position',
          new BufferAttribute(arr, 3),
        );
      const add = (o, order) => {
        o.renderOrder = order;
        o.frustumCulled = false;
        o.userData.helper = true;
        g.add(o);
      };
      // Floating parts under thin walls under faces facing in.
      ['floating', 'thin', 'flipped'].forEach((k, n) => {
        if (!marks[k]?.length) return;
        add(
          new Mesh(
            geometryOf(marks[k]),
            new MeshBasicMaterial({
              color: colors[k] || '#ff9f1a',
              transparent: true,
              opacity: 0.55,
              side: DoubleSide,
              depthWrite: false,
              toneMapped: false,
              polygonOffset: true,
              polygonOffsetFactor: -2 - n,
              polygonOffsetUnits: -2 - n,
            }),
          ),
          10 + n,
        );
      });
      if (marks.holes?.length) {
        const color = colors.holes || '#ff4d4f';
        add(
          new LineSegments(
            geometryOf(marks.holes),
            new LineBasicMaterial({
              color,
              transparent: true,
              opacity: 0.3,
              depthTest: false,
              toneMapped: false,
            }),
          ),
          13,
        );
        add(
          new LineSegments(
            geometryOf(marks.holes),
            new LineBasicMaterial({ color, toneMapped: false }),
          ),
          14,
        );
      }
      printMarks = overlay(g);
      scene.add(printMarks);
    },
    /** `fn(seconds)` called every frame (null: none). */
    setTicker(fn) {
      ticker = fn || null;
    },
    /** `fn()` called as work on the model at rest starts (atRest): it puts
        back what it shows over the model and returns what shows it again. */
    setRest(fn) {
      restHook = fn || null;
    },
    /** Where a point on the screen lands in the scene: on what's drawn
        there, else on the floor (height `floor`); null when it's sky. */
    pointAt(clientX, clientY, floor = 0) {
      const hit = hitAt({ clientX, clientY });
      if (hit) return hit.point.clone();
      const at = new Vector3();
      return ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -floor), at)
        ? at
        : null;
    },
    /** Where a point on the screen falls on the plane through what the view
        looks at, facing it: a place in the scene found with no work, where
        pointAt's ray takes a long moment on a dense model. */
    placeAt(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      pointer.set(
        ((clientX - r.left) / r.width) * 2 - 1,
        -((clientY - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      const at = new Vector3();
      const facing = new Plane().setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(new Vector3()),
        orbit.target,
      );
      return ray.ray.intersectPlane(facing, at);
    },
    /** A picture of the view, as its look draws it: `width` × `height`
        (the view's shape when only one is given), JPEG or PNG. `only`: a
        part alone, framed from the front at a three-quarter turn, in plain
        studio light (a picture for Tripo to model from); `clean`: without
        the grid, the gizmo and (unless `boxes`) the picked parts' boxes;
        `whole`: the whole model framed the same way. */
    async shot({
      width = 1024,
      height,
      type = 'image/jpeg',
      quality = 0.86,
      only = null,
      clean = true,
      boxes = false,
      whole = false,
      focus = null,
      front = false,
      side = false,
      ruler = false,
      background = null,
      pins = null,
      box: fixedBox = null,
      dir: fixedDir = null,
    } = {}) {
      const ratio = w / h;
      const W = Math.round(width);
      const H = Math.round(height ?? width / ratio);
      const hidden = [];
      if (clean)
        scene.traverse((o) => {
          if (
            (o.userData?.helper || o === gizmoHelper) &&
            o.visible &&
            !(boxes && o.userData.box)
          ) {
            hidden.push(o);
            o.visible = false;
          }
        });
      if (only)
        root.traverse((o) => {
          if (o.isMesh && o.visible && !isInside(o, only)) {
            hidden.push(o);
            o.visible = false;
          }
        });
      // The view's own camera, put where the picture is taken from (the
      // look's effects follow it), then back.
      const was = {
        p: camera.position.clone(),
        q: camera.quaternion.clone(),
        aspect: camera.aspect,
        near: camera.near,
        far: camera.far,
        fov: camera.fov,
      };
      camera.aspect = W / H;
      if (front || side) {
        // Straight at its front (or its right side, its front to the right)
        // from far off, a narrow lens: near enough to a drawing that
        // heights, widths and depths read off a ruler.
        const box = worldBox(root);
        const size = box.getSize(new Vector3());
        const centre = box.getCenter(new Vector3());
        camera.fov = 10;
        const fit =
          Math.max(size.y, (side ? size.z : size.x) / camera.aspect) * 0.56;
        const dist = Math.max(
          fit / Math.tan((camera.fov * Math.PI) / 360),
          (side ? size.x : size.z) * 2,
          0.05,
        );
        if (side) camera.position.set(box.min.x - dist, centre.y, centre.z);
        else camera.position.set(centre.x, centre.y, box.max.z + dist);
        camera.near = dist / 10;
        camera.far = dist * 10;
        camera.lookAt(centre);
      } else if (only || whole) {
        // (A box and a way to look given: the same camera for every frame
        // of a clip's review, however the pose moves.)
        const box = fixedBox || worldBox(only || root);
        const size = box.getSize(new Vector3());
        const centre = box.getCenter(new Vector3());
        // (A fixed box is fitted by its largest side, so a clip's frames fill them.)
        const radius = Math.max(
          fixedBox
            ? Math.max(size.x, size.y, size.z) * 0.55
            : size.length() / 2,
          0.01,
        );
        const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.02;
        camera.position
          .copy(centre)
          .addScaledVector(
            (fixedDir
              ? new Vector3(...fixedDir)
              : new Vector3(0.45, 0.25, 1)
            ).normalize(),
            dist,
          );
        camera.near = dist / 100;
        camera.far = dist * 10;
        camera.lookAt(centre);
      } else if (focus && !focus.isEmpty()) {
        // Close up on a box (what a change touched), from where they look.
        const size = focus.getSize(new Vector3());
        const centre = focus.getCenter(new Vector3());
        const radius = Math.max(size.length() / 2, 0.02);
        const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.15;
        const dir = camera.position.clone().sub(orbit.target).normalize();
        camera.position.copy(centre).addScaledVector(dir, dist);
        camera.near = dist / 100;
        camera.far = dist * 100;
        camera.lookAt(centre);
      }
      camera.updateProjectionMatrix();
      const size = new Vector2();
      renderer.getSize(size);
      const pr = renderer.getPixelRatio();
      // The look as the model has it now (a change just made may not have
      // reached the view yet), or plain studio light for Tripo.
      const mine = normalLook(root?.userData.fil?.look);
      look.set(only ? normalLook(undefined) : mine);
      if (only) look.setLens(null);
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      look.setSize(W, H, 1);
      if (background) scene.background = new Color(background);
      // toBlob copies the picture when it's called: all of it is put back
      // before waiting for it to be encoded, so nothing set meanwhile is
      // undone.
      let blob;
      try {
        look.draw({
          mode: 'rendered',
          overlays: !clean || boxes,
          trail: false,
          hide: areaMeshes(),
        });
        // A ruler drawn over it: heights (and across, from the front) in the
        // scene's units, where they fall in the picture.
        let marked = ruler && measured(W, H, focus);
        // Its pins, numbered, where they are.
        if (pins?.length) marked = pinned(W, H, pins, marked || null);
        blob = new Promise((ok) =>
          (marked || canvas).toBlob(ok, type, quality),
        );
      } finally {
        look.set(mine);
        if (only) look.setLens(lensNow);
        renderer.setPixelRatio(pr);
        renderer.setSize(size.x, size.y, false);
        look.setSize(size.x, size.y, pr);
        for (const o of hidden) o.visible = true;
        camera.position.copy(was.p);
        camera.quaternion.copy(was.q);
        Object.assign(camera, {
          aspect: was.aspect,
          near: was.near,
          far: was.far,
          fov: was.fov,
        });
        camera.updateProjectionMatrix();
        look.draw({ mode: viewMode, hide: hiddenNow() });
      }
      return blob;
    },
    dispose() {
      alive = false;
      mixer?.stopAllAction();
      videos?.dispose();
      particles?.dispose();
      webs?.dispose();
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener('pointerdown', pointerDown, true);
      host.removeEventListener('pointermove', track, true);
      window.removeEventListener('keydown', shiftKey, true);
      window.removeEventListener('keyup', shiftKey, true);
      window.removeEventListener('blur', unshift);
      window.removeEventListener('keydown', boxKey, true);
      tag.remove();
      marquee.remove();
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerleave', pointerLeave);
      host.removeEventListener('wheel', wheel, { capture: true });
      window.removeEventListener('pointerup', pointerUp);
      edit.dispose();
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      look.dispose();
      renderer.dispose();
      // Its context let go at once (a tab has few): a browser only does it
      // when it gets round to collecting the canvas.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  return api;
}

const isInside = (o, part) => {
  for (let x = o; x; x = x.parent) if (x === part) return true;
  return false;
};
