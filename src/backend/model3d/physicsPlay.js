import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { groundOf } from './look.js';
import {
  DENSITY,
  HULL_POINTS_MOST,
  normalPhysics,
  PLAYER_FALL,
  PLAYER_HEIGHT,
  PLAYER_MASS,
  PLAYER_RADIUS,
  RUN,
  SOLID_TRIANGLES,
  STEP,
  STEPS_MOST,
  WALK,
} from './physicsKinds.js';

/* Physics played (physicsKinds.js has what it is), with Rapier: Fil's 3D
   editor's Preview, Play and its code copies all play a scene's physics with
   this (filScene.js, ModelEditor.jsx, play.js). Rapier itself (some 800 KB)
   comes in only for a scene that has physics (loadRapier), from where the page
   says, else jsDelivr or unpkg.

   createPhysics(root, rapier, options) builds a world of the scene's parts
   as they stand: each part with physics a body shaped like it, the floor,
   and the player, a capsule walked by a character controller that climbs
   steps, slides down steep slopes and pushes what moves. It steps at a
   fixed 60 a second (`tick`, a frame's time; at most five steps a frame,
   so a slow phone slows down rather than falls behind), drawing parts
   between their last two steps; `at(seconds)` plays it from the start to a
   time, the same every time, for a render. Parts that move are put back as
   they were by stop(). */

// Rapier, for a page with no address of its own for it: jsDelivr, else unpkg.
export const RAPIER_VERSION = '0.19.3';
export const RAPIER = [
  'https://cdn.jsdelivr.net/npm/',
  'https://unpkg.com/',
].map((cdn) => `${cdn}@dimforge/rapier3d-compat@${RAPIER_VERSION}/rapier.mjs`);
// A jump can still start just after leaving a ledge, and be asked for just
// before landing (s); a turn toward where the player goes (a second).
const COYOTE = 0.12;
const BUFFER = 0.12;
const TURN = 12;
const BLEND = 0.18;
// The camera that follows: how far (the player's metres, for a 35° lens as
// the editor's and the runtime's), how high it looks down from behind, and
// how fast it catches up (a second).
const BEHIND = 5.2;
const PITCH = 0.38;
const SIDE = 7;
const TOP = 9;
const CATCH = 8;
// Behind, how fast it swings round behind the player as it walks (a second).
const SWING = 2.5;
const KEYS = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'run',
  ShiftRight: 'run',
};

/** Whether key `code` (a KeyboardEvent's code) moves the player. */
export const playerKey = (code) => Object.hasOwn(KEYS, code);

let loading = null;
/** Rapier, ready: from `from`, a function giving its module, an address or
    a list of them tried in turn; the same one for every scene on the page. */
export function loadRapier(from = RAPIER) {
  if (loading) return loading;
  loading = (async () => {
    let last = null;
    for (const at of typeof from === 'function'
      ? [from]
      : [].concat(from || [])) {
      try {
        const mod =
          typeof at === 'function'
            ? await at()
            : await import(/* @vite-ignore */ at);
        const R = mod.default?.World ? mod.default : mod;
        // (Its own start warns of a way of calling it that it uses itself.)
        const warn = console.warn;
        console.warn = (...a) =>
          /deprecated parameters for the initiali[sz]ation/.test(String(a[0]))
            ? undefined
            : warn(...a);
        try {
          await R.init();
        } finally {
          console.warn = warn;
        }
        return R;
      } catch (err) {
        last = err;
      }
    }
    loading = null;
    throw last || new Error('Rapier couldn’t be loaded.');
  })();
  return loading;
}

const byFid = (root) => {
  const out = new Map();
  root.traverse(
    (o) =>
      o.userData?.fid && !out.has(o.userData.fid) && out.set(o.userData.fid, o),
  );
  return out;
};
/** A part's own box, in its own space (its children too). */
function localBox(o) {
  const box = new Box3();
  const inv = new Matrix4().copy(o.matrixWorld).invert();
  const m = new Matrix4();
  o.traverse((x) => {
    if (!x.isMesh || !x.geometry?.attributes?.position) return;
    if (!x.geometry.boundingBox) x.geometry.computeBoundingBox();
    box.union(
      x.geometry.boundingBox
        .clone()
        .applyMatrix4(m.multiplyMatrices(inv, x.matrixWorld)),
    );
  });
  return box;
}
/** A part's points in its own space, `scale` applied (every few of a large
    mesh's, up to `most`), and its triangles (with `faces`). */
function pointsOf(o, scale, most = Infinity, faces = false) {
  const inv = new Matrix4().copy(o.matrixWorld).invert();
  const m = new Matrix4();
  const v = new Vector3();
  const meshes = [];
  o.traverse(
    (x) =>
      x.isMesh &&
      !x.isInstancedMesh &&
      x.geometry?.attributes?.position &&
      meshes.push(x),
  );
  const total = meshes.reduce(
    (n, x) => n + x.geometry.attributes.position.count,
    0,
  );
  const every = faces ? 1 : Math.max(1, Math.ceil(total / most));
  const pts = [];
  const tris = [];
  for (const x of meshes) {
    m.multiplyMatrices(inv, x.matrixWorld);
    const pos = x.geometry.attributes.position;
    const start = pts.length / 3;
    for (let i = 0; i < pos.count; i += every) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m).multiply(scale);
      pts.push(v.x, v.y, v.z);
    }
    if (faces) {
      const idx = x.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i++) tris.push(start + (idx ? idx.getX(i) : i));
    }
  }
  return { points: new Float32Array(pts), faces: new Uint32Array(tris) };
}
/** Mesh `m`'s own points in its own space, `scale` applied (every few of a
    large one's, up to `most`), and its triangles (with `faces`). */
function meshPoints(m, scale, most = Infinity, faces = false) {
  const pos = m.geometry.attributes.position;
  const every = faces ? 1 : Math.max(1, Math.ceil(pos.count / most));
  const v = new Vector3();
  const pts = [];
  for (let i = 0; i < pos.count; i += every) {
    v.fromBufferAttribute(pos, i).multiply(scale);
    pts.push(v.x, v.y, v.z);
  }
  const idx = m.geometry.index;
  const tris = faces
    ? Array.from(idx ? idx.array : { length: pos.count }, (x, i) =>
        idx ? x : i,
      )
    : [];
  return { points: new Float32Array(pts), faces: new Uint32Array(tris) };
}
/** Where a rigged character's toes point, flat (else its +Z in the world). */
function forwardOf(parts) {
  const bones = [];
  for (const p of parts) p.traverse((o) => o.isBone && bones.push(o));
  const dir = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  for (const side of ['left', 'right', 'l_', 'r_', '_l', '_r']) {
    const foot = bones.find(
      (x) =>
        new RegExp(side, 'i').test(x.name) &&
        /foot|ankle/i.test(x.name) &&
        !/toe/i.test(x.name),
    );
    const toe = bones.find(
      (x) => new RegExp(side, 'i').test(x.name) && /toe/i.test(x.name),
    );
    if (foot && toe)
      dir.add(toe.getWorldPosition(b).sub(foot.getWorldPosition(a)));
  }
  if (dir.setY(0).lengthSq() < 1e-10)
    dir
      .set(0, 0, 1)
      .applyQuaternion(parts[0].getWorldQuaternion(new Quaternion()))
      .setY(0);
  return dir.lengthSq() > 1e-10 ? dir.normalize() : new Vector3(0, 0, 1);
}

/** Which of a player's motions plays now, from how it moves: 'idle',
    'walk', 'run' or 'jump'. `flat` its speed over the ground (m/s). */
export function motionRole({ grounded, flat, speed = 1 }) {
  if (!grounded) return 'jump';
  if (flat < 0.12) return 'idle';
  return flat > ((WALK + RUN) / 2) * speed ? 'run' : 'walk';
}
/** Where a following camera goes ({ position, target }), for a player at
    `head` facing `facing` (radians about up, 0 toward +Z): behind keeps the
    view's own direction and distance (dragging still turns it), side-on
    and top-down hold theirs. `M` the player's metre; `aspect` the view's
    width over its height (a phone held upright stands further back, so
    there's room around her). */
export function followView(mode, view, head, facing, M, aspect = 1.6) {
  const t = head;
  const far = aspect < 1 ? Math.min(1.6, 1 / Math.sqrt(aspect)) : 1;
  if (mode === 'behind') {
    const off = view ? view.position.map((x, i) => x - view.target[i]) : null;
    const d = BEHIND * M * far;
    // (Upright, from higher: more of the ground, less of the sky.)
    const pitch = aspect < 1 ? PITCH * 1.5 : PITCH;
    const o =
      off && Math.hypot(...off) > 1e-6
        ? off
        : [
            -Math.sin(facing) * Math.cos(pitch) * d,
            Math.sin(pitch) * d,
            -Math.cos(facing) * Math.cos(pitch) * d,
          ];
    return { position: t.map((x, i) => x + o[i]), target: t };
  }
  // Side-on: to its left as it first faced, so walking on goes right.
  if (mode === 'side')
    return {
      position: [
        t[0] - Math.cos(facing) * SIDE * M * far,
        t[1] + 0.6 * M,
        t[2] + Math.sin(facing) * SIDE * M * far,
      ],
      target: t,
    };
  // From above, a little behind.
  const up = TOP * M * far;
  return {
    position: [
      t[0] - Math.sin(facing) * up * 0.35,
      t[1] + up,
      t[2] - Math.cos(facing) * up * 0.35,
    ],
    target: t,
  };
}
/** The way to go, flat in the world, for stick or keys `x` (right) and `y`
    (forward), the view looking from `from` to `to`: forward is into the
    screen. */
export function wishOf(x, y, from, to) {
  let fx = to[0] - from[0];
  let fz = to[2] - from[2];
  const l = Math.hypot(fx, fz);
  if (l < 1e-9) [fx, fz] = [0, 1];
  else [fx, fz] = [fx / l, fz / l];
  // Right of forward (up × back), so +x on the screen.
  const rx = -fz;
  const rz = fx;
  return [fx * y + rx * x, fz * y + rz * x];
}

/** The scene's physics in a world of Rapier's (`R`, loadRapier's). Options:
    floor (its height; else the lowest point of everything), box (the
    scene's box its look was fitted to, for the ground it draws: the floor
    is that ground, ending where it does; else it goes on), hooks {
    collide(part, other, speed) (part hit by other, null the floor, at
    speed m/s), area(part) (the player walked into area part) }, roles
    { idle, walk, run, jump } (its motions' names) and durations { name:
    seconds }; player false (Play walks its own character: the player is
    measured, not played) with pusher { object, radius, height } (a capsule
    following object's feet, pushing what moves), and skip (an object whose
    parts have no bodies: Play's character). */
export function createPhysics(root, R, opts = {}) {
  const phys = normalPhysics(root.userData?.fil?.physics);
  const hooks = opts.hooks || {};
  root.updateMatrixWorld(true);
  const parts = byFid(root);
  const v3 = new Vector3();
  const q4 = new Quaternion();

  /* The player: its part, and for a character the rest of it beside that
     part in the scene (a skeleton and its skinned mesh side by side),
     moving as one. */
  const measured = phys.player && parts.get(phys.player.part);
  const pp = opts.player === false ? null : measured;
  const skinned = (o) => {
    let b = false;
    o.traverse((x) => (b ||= x.isBone || x.isSkinnedMesh));
    return b;
  };
  const own = pp
    ? pp.parent === root && skinned(pp)
      ? root.children.filter(
          (c) =>
            c === pp ||
            (!c.userData?.shape &&
              c.userData?.placed !== 'beside' &&
              skinned(c)),
        )
      : [pp]
    : [];
  const ownSet = new Set();
  for (const p of own) p.traverse((o) => ownSet.add(o));
  const pbox = new Box3();
  for (const p of own) pbox.union(new Box3().setFromObject(p, true));
  if (!pp && measured) pbox.setFromObject(measured, true);
  const height = pp || measured ? Math.max(pbox.max.y - pbox.min.y, 1e-3) : 1;
  const rigged = own.some(skinned);
  // The player's metre, or the scene's own.
  const M = pp || measured ? height / PLAYER_HEIGHT : 1;
  const skipped = new Set();
  opts.skip?.traverse((o) => skipped.add(o));
  const g = phys.gravity * M;
  const sceneBox = opts.box || new Box3().setFromObject(root);
  const floorY = Number.isFinite(opts.floor) ? opts.floor : sceneBox.min.y;
  // The ground the look draws (look.js groundOf): the floor ends where it
  // does, so a player walks off its edge and falls, as on a level's last
  // platform, rather than on over nothing to the horizon. None drawn: it goes on.
  const ground = phys.floor
    ? groundOf(root.userData?.fil?.look, sceneBox)
    : null;

  /* What's in the world: each part with physics, as it stood. */
  const list = [];
  for (const [id, b] of Object.entries(phys.bodies)) {
    const o = parts.get(id);
    if (!o || ownSet.has(o) || skipped.has(o)) continue;
    // (Inside a part with physics of its own: that one moves it.)
    let inside = false;
    for (let p = o.parent; p && p !== root; p = p.parent)
      inside ||= !!(p.userData?.fid && phys.bodies[p.userData.fid]);
    if (inside) continue;
    const p = new Vector3();
    const q = new Quaternion();
    const s = new Vector3();
    o.matrixWorld.decompose(p, q, s);
    list.push({
      id,
      o,
      b,
      start: { p, q, s },
      local: {
        p: o.position.clone(),
        q: o.quaternion.clone(),
        s: o.scale.clone(),
      },
      visible: o.visible,
    });
  }
  // Areas hide while it plays.
  for (const x of list) if (x.b.body === 'area') x.o.visible = false;

  /* Everything else drawn, solid where it stands (phys.solid): each mesh
     shown that no body moves, fixed, as its own triangles up to
     SOLID_TRIANGLES, else a hull around it; a character that isn't the
     player as its box. Never the player's own meshes, a scatter's copies
     (grass is walked through), a shader's fog or light beam, letters as
     they animate in, or what can't be seen. A text is solid like any part. */
  const solids = [];
  if (phys.solid) {
    const up = (o, fn) => {
      for (let p = o; p && p !== root; p = p.parent) if (fn(p)) return p;
      return null;
    };
    root.traverse((m) => {
      if (
        !m.isMesh ||
        m.isInstancedMesh ||
        ownSet.has(m) ||
        skipped.has(m) ||
        m.userData?.letterOf ||
        m.userData?.helper ||
        !m.geometry?.attributes?.position
      )
        return;
      if (
        up(m, (p) => !p.visible) ||
        up(m, (p) => p.userData?.fid && phys.bodies[p.userData.fid]) ||
        up(
          m,
          (p) =>
            p.userData?.shaderObject === 'fog' ||
            p.userData?.shaderObject === 'beam',
        )
      )
        return;
      if (
        []
          .concat(m.material || [])
          .every((x) => x?.transparent && x.opacity < 0.05)
      )
        return;
      const fid = up(m, (p) => p.userData?.fid)?.userData.fid || null;
      if (m.isSkinnedMesh) {
        const box = new Box3().setFromObject(m);
        if (!box.isEmpty())
          solids.push({
            fid,
            p: box.getCenter(new Vector3()),
            q: new Quaternion(),
            half: box.getSize(new Vector3()).multiplyScalar(0.5),
          });
        return;
      }
      const p = new Vector3();
      const q = new Quaternion();
      const s = new Vector3();
      m.matrixWorld.decompose(p, q, s);
      s.set(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
      const tris =
        (m.geometry.index
          ? m.geometry.index.count
          : m.geometry.attributes.position.count) / 3;
      solids.push({
        fid,
        p,
        q,
        ...meshPoints(m, s, HULL_POINTS_MOST, tris <= SOLID_TRIANGLES),
      });
    });
  }

  let world = null;
  let queue = null;
  let kcc = null;
  const owner = new Map();
  let player = null;
  let pusher = null;

  /** A part's collider, shaped as it says, in its own space at its world size. */
  const colliderOf = (x) => {
    const { o, b, start } = x;
    const s = new Vector3(
      Math.abs(start.s.x),
      Math.abs(start.s.y),
      Math.abs(start.s.z),
    );
    const box = localBox(o);
    if (box.isEmpty())
      box.set(new Vector3(-0.05, -0.05, -0.05), new Vector3(0.05, 0.05, 0.05));
    const c = box.getCenter(new Vector3()).multiply(s);
    const h = box.getSize(new Vector3()).multiply(s).multiplyScalar(0.5);
    let d = null;
    if (b.shape === 'hull' || b.shape === 'mesh') {
      const { points, faces } = pointsOf(
        o,
        s,
        HULL_POINTS_MOST,
        b.shape === 'mesh',
      );
      if (points.length >= 12)
        d =
          b.shape === 'mesh' && faces.length >= 3
            ? R.ColliderDesc.trimesh(points, faces)
            : R.ColliderDesc.convexHull(points);
    }
    if (!d && b.shape === 'sphere')
      d = R.ColliderDesc.ball(Math.max(h.x, h.y, h.z, 1e-3)).setTranslation(
        c.x,
        c.y,
        c.z,
      );
    if (!d && b.shape === 'capsule') {
      const r = Math.max(h.x, h.z, 1e-3);
      d = R.ColliderDesc.capsule(Math.max(0, h.y - r), r).setTranslation(
        c.x,
        c.y,
        c.z,
      );
    }
    if (!d)
      d = R.ColliderDesc.cuboid(
        Math.max(h.x, 1e-3),
        Math.max(h.y, 1e-3),
        Math.max(h.z, 1e-3),
      ).setTranslation(c.x, c.y, c.z);
    if (b.body === 'area') return d.setSensor(true);
    d.setRestitution(b.bounce ?? 0.1).setFriction(b.friction ?? 0.6);
    if (b.mass) d.setMass(b.mass);
    else d.setDensity(DENSITY / M ** 3);
    return d.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
  };

  /* The player's start: its feet, its middle, which way it faces. */
  const feet0 = pp
    ? new Vector3(
        (pbox.min.x + pbox.max.x) / 2,
        pbox.min.y,
        (pbox.min.z + pbox.max.z) / 2,
      )
    : null;
  const facing0 = pp ? (rigged ? forwardOf(own) : forwardOf([pp])) : null;
  const yaw0 = facing0 ? Math.atan2(facing0.x, facing0.z) : 0;
  const ownStart = own.map((o) => ({
    o,
    world: o.matrixWorld.clone(),
    local: {
      p: o.position.clone(),
      q: o.quaternion.clone(),
      s: o.scale.clone(),
    },
  }));
  const radius = pp
    ? Math.min(
        rigged
          ? PLAYER_RADIUS * M
          : Math.max(pbox.max.x - pbox.min.x, pbox.max.z - pbox.min.z) / 2,
        height / 2,
      )
    : 0;
  const half = pp ? Math.max(0, height / 2 - radius) : 0;
  const mid0 = feet0 ? feet0.clone().setY(feet0.y + height / 2) : null;

  /** The world built anew, everything where it started. */
  const build = () => {
    free();
    world = new R.World({ x: 0, y: -g, z: 0 });
    world.timestep = STEP;
    world.lengthUnit = M;
    queue = new R.EventQueue(true);
    owner.clear();
    for (const x of list) {
      const { p, q } = x.start;
      const kind =
        x.b.body === 'dynamic'
          ? R.RigidBodyDesc.dynamic().setCcdEnabled(true)
          : x.b.body === 'kinematic'
            ? R.RigidBodyDesc.kinematicPositionBased()
            : R.RigidBodyDesc.fixed();
      x.body = world.createRigidBody(
        kind
          .setTranslation(p.x, p.y, p.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      x.collider = world.createCollider(colliderOf(x), x.body);
      owner.set(x.collider.handle, x.id);
      x.was = { p: p.clone(), q: q.clone() };
      x.now = { p: p.clone(), q: q.clone() };
      x.vel = new Vector3();
      x.inside = false;
    }
    for (const x of solids) {
      const body = world.createRigidBody(
        R.RigidBodyDesc.fixed()
          .setTranslation(x.p.x, x.p.y, x.p.z)
          .setRotation({ x: x.q.x, y: x.q.y, z: x.q.z, w: x.q.w }),
      );
      const d = x.half
        ? R.ColliderDesc.cuboid(
            Math.max(x.half.x, 1e-3),
            Math.max(x.half.y, 1e-3),
            Math.max(x.half.z, 1e-3),
          )
        : x.points.length >= 12
          ? x.faces.length >= 3
            ? R.ColliderDesc.trimesh(x.points, x.faces)
            : R.ColliderDesc.convexHull(x.points)
          : null;
      if (!d) continue;
      const c = world.createCollider(
        d.setFriction(0.8).setRestitution(0.1),
        body,
      );
      if (x.fid) owner.set(c.handle, x.fid);
    }
    const floorAt = (desc) =>
      world.createCollider(desc.setFriction(0.8).setRestitution(0.05));
    if (ground?.kind === 'ground')
      floorAt(
        R.ColliderDesc.cylinder(0.5 * M, ground.radius).setTranslation(
          ground.centre[0],
          floorY - 0.5 * M,
          ground.centre[1],
        ),
      );
    else if (ground?.kind === 'sweep') {
      // Its floor from the wall to its front edge, and its wall, turned as it is.
      const a = (ground.turn * Math.PI) / 180;
      const turn = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
      const at = (x, y, z) => [
        ground.centre[0] + x * Math.cos(a) + z * Math.sin(a),
        y,
        ground.centre[1] - x * Math.sin(a) + z * Math.cos(a),
      ];
      const deep = (ground.front + ground.back) / 2;
      floorAt(
        R.ColliderDesc.cuboid(ground.halfWide, 0.5 * M, deep)
          .setTranslation(
            ...at(0, floorY - 0.5 * M, (ground.front - ground.back) / 2),
          )
          .setRotation(turn),
      );
      floorAt(
        R.ColliderDesc.cuboid(ground.halfWide, ground.height / 2, 0.5 * M)
          .setTranslation(
            ...at(0, floorY + ground.height / 2, -ground.back - 0.5 * M),
          )
          .setRotation(turn),
      );
    } else if (phys.floor) {
      // Endless: a plane, not a slab a kilometre wide (whose size cost Rapier
      // its precision, so a player stood 30 cm sunk into it).
      floorAt(
        new R.ColliderDesc(
          new R.HalfSpace({ x: 0, y: 1, z: 0 }),
        ).setTranslation(0, floorY, 0),
      );
    }
    if (opts.pusher) {
      const {
        object,
        radius: r = PLAYER_RADIUS * M,
        height: h = PLAYER_HEIGHT * M,
      } = opts.pusher;
      object.getWorldPosition(v3);
      pusher = world.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(
          v3.x,
          v3.y + h / 2,
          v3.z,
        ),
      );
      world.createCollider(
        R.ColliderDesc.capsule(Math.max(0, h / 2 - r), r).setFriction(0.2),
        pusher,
      );
      pusher.half = h / 2;
    }
    if (pp) {
      const body = world.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(
          mid0.x,
          mid0.y,
          mid0.z,
        ),
      );
      const collider = world.createCollider(
        R.ColliderDesc.capsule(half, radius)
          .setFriction(0)
          .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),
        body,
      );
      owner.set(collider.handle, phys.player.part);
      kcc = world.createCharacterController(0.02 * M);
      kcc.setUp({ x: 0, y: 1, z: 0 });
      kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
      kcc.setMinSlopeSlideAngle((40 * Math.PI) / 180);
      // (Up steps, never onto what moves: that it pushes.)
      kcc.enableAutostep(0.35 * M, 0.15 * M, false);
      kcc.enableSnapToGround(0.25 * M);
      kcc.setApplyImpulsesToDynamicBodies(true);
      kcc.setCharacterMass(PLAYER_MASS);
      player = {
        body,
        collider,
        mid: mid0.clone(),
        was: mid0.clone(),
        vel: new Vector3(),
        kick: new Vector3(),
        vy: 0,
        grounded: true,
        lastGround: 0,
        facing: yaw0,
        wasFacing: yaw0,
      };
    }
  };
  function free() {
    if (!world) return;
    if (kcc) world.removeCharacterController(kcc);
    kcc = null;
    queue?.free();
    world.free();
    world = null;
    queue = null;
  }
  build();

  /* Input: keys, a stick, buttons. */
  const held = new Set();
  const stick = [0, 0];
  let runHeld = false;
  let jumpAsk = -1;
  let clock = 0;
  // The view the player walks by: from the camera to what it looks at; and
  // that view as a walk began, held until the keys are let go, so a walk to
  // the side goes on in a line while the camera swings round behind it.
  let looking = { position: [0, 1, -1], target: [0, 0, 0] };
  let heading = null;

  /* Motions by speed. */
  const roles = opts.roles || {};
  const durations = opts.durations || {};
  const clipFor = (role) =>
    roles[role] ||
    (role === 'run' && roles.walk) ||
    (role === 'jump' && (roles.run || roles.walk)) ||
    roles.idle ||
    null;
  const motion = { role: 'idle', t: 0, from: null, fromT: 0, k: 1, pace: 1 };

  let steps = 0;
  let acc = 0;
  // Pairs touching last step ("a b"), so a hit is told once as it starts.
  let touching = new Set();
  const hitNow = new Set();
  const told = (a, b, speed) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (hitNow.has(key)) return;
    hitNow.add(key);
    if (touching.has(key)) return;
    hooks.collide?.(a, b, speed);
    if (b) hooks.collide?.(b, a, speed);
  };

  const playerStep = (dt) => {
    const P = player;
    const ps = phys.player;
    const ix =
      (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0) + stick[0];
    const iz = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0) + stick[1];
    const amount = Math.min(1, Math.hypot(ix, iz));
    const running =
      held.has('run') || runHeld || Math.hypot(stick[0], stick[1]) > 0.92;
    if (amount > 0.01)
      heading ||= {
        position: [...looking.position],
        target: [...looking.target],
      };
    else heading = null;
    const by = heading || looking;
    const [wx, wz] = wishOf(ix, iz, by.position, by.target);
    const wl = Math.hypot(wx, wz);
    const speed = (running ? RUN : WALK) * M * ps.speed * amount;
    const tx = wl > 1e-6 && amount > 0.01 ? (wx / wl) * speed : 0;
    const tz = wl > 1e-6 && amount > 0.01 ? (wz / wl) * speed : 0;
    const accel = P.grounded ? 14 : 4;
    P.vel.x += (tx - P.vel.x) * Math.min(1, accel * dt);
    P.vel.z += (tz - P.vel.z) * Math.min(1, accel * dt);
    // A push dies away along the ground.
    P.kick.multiplyScalar(Math.exp(-(P.grounded ? 4 : 0.6) * dt));
    const fall = g * PLAYER_FALL;
    if (
      jumpAsk >= 0 &&
      clock - jumpAsk <= BUFFER &&
      clock - P.lastGround <= COYOTE &&
      P.vy <= 0 &&
      ps.jump > 0
    ) {
      P.vy = Math.sqrt(2 * fall * ps.jump * M);
      P.grounded = false;
      jumpAsk = -1;
      P.lastGround = -1;
    }
    P.vy -= fall * dt;
    const want = {
      x: (P.vel.x + P.kick.x) * dt,
      y: P.vy * dt,
      z: (P.vel.z + P.kick.z) * dt,
    };
    kcc.computeColliderMovement(
      P.collider,
      want,
      R.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    const m = kcc.computedMovement();
    P.grounded = kcc.computedGrounded();
    if (P.grounded) {
      P.lastGround = clock;
      if (P.vy < 0) P.vy = 0;
    } else if (want.y > 0 && m.y < want.y * 0.5) P.vy = 0;
    // What it ran into, told once as it starts.
    const sp = Math.hypot(P.vel.x + P.kick.x, P.vy, P.vel.z + P.kick.z) / M;
    for (let i = 0; i < kcc.numComputedCollisions(); i++) {
      const c = kcc.computedCollision(i);
      if (!c?.collider) continue;
      const other = owner.has(c.collider.handle)
        ? owner.get(c.collider.handle)
        : null;
      told(ps.part, other, sp);
    }
    P.was.copy(P.mid);
    P.wasFacing = P.facing;
    P.mid.set(P.mid.x + m.x, P.mid.y + m.y, P.mid.z + m.z);
    P.body.setNextKinematicTranslation({ x: P.mid.x, y: P.mid.y, z: P.mid.z });
    // Facing where it goes.
    const fx = P.vel.x;
    const fz = P.vel.z;
    if (Math.hypot(fx, fz) > 0.05 * M) {
      let d = Math.atan2(fx, fz) - P.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      P.facing += d * Math.min(1, TURN * dt);
    }
    // Fallen off the world (off the ground's edge, or no floor): back to the start.
    if (P.mid.y < floorY - (ground ? 12 : 40) * M) restartPlayer();
    // Areas walked into: any of its feet, middle or head in one.
    for (const x of list) {
      if (x.b.body !== 'area') continue;
      x.o.updateWorldMatrix(true, false);
      const inv = new Matrix4().copy(x.o.matrixWorld).invert();
      const box = (x.box ||= localBox(x.o));
      const inside = [-0.4, 0, 0.4].some((k) =>
        box.containsPoint(
          v3.set(P.mid.x, P.mid.y + k * height, P.mid.z).applyMatrix4(inv),
        ),
      );
      if (inside && !x.inside) hooks.area?.(x.id);
      x.inside = inside;
    }
  };

  const step = () => {
    clock += STEP;
    steps++;
    hitNow.clear();
    // Animated parts follow their motion, states and timelines.
    for (const x of list) {
      if (x.b.body === 'kinematic') {
        x.o.updateWorldMatrix(true, false);
        x.o.matrixWorld.decompose(v3, q4, new Vector3());
        x.body.setNextKinematicTranslation({ x: v3.x, y: v3.y, z: v3.z });
        x.body.setNextKinematicRotation({ x: q4.x, y: q4.y, z: q4.z, w: q4.w });
      }
      // Speeds before the step, for how hard a hit is.
      if (x.body.isDynamic() || x.body.isKinematic()) {
        const l = x.body.linvel();
        x.vel.set(l.x, l.y, l.z);
      }
    }
    if (player) playerStep(STEP);
    if (pusher) {
      opts.pusher.object.getWorldPosition(v3);
      pusher.setNextKinematicTranslation({
        x: v3.x,
        y: v3.y + pusher.half,
        z: v3.z,
      });
    }
    world.step(queue);
    queue.drainCollisionEvents((h1, h2, started) => {
      // (An area knows the player alone, by where it is.)
      if (
        !started ||
        world.getCollider(h1)?.isSensor() ||
        world.getCollider(h2)?.isSensor()
      )
        return;
      const a = owner.has(h1) ? owner.get(h1) : null;
      const b = owner.has(h2) ? owner.get(h2) : null;
      if (!a && !b) return;
      const va =
        list.find((x) => x.id === a)?.vel ||
        (a && a === phys.player?.part ? player.vel : null);
      const vb =
        list.find((x) => x.id === b)?.vel ||
        (b && b === phys.player?.part ? player.vel : null);
      const speed =
        v3
          .copy(va || new Vector3())
          .sub(vb || new Vector3())
          .length() / M;
      told(a || b, a ? b : null, speed);
    });
    // A pair still touching (a box resting on another) isn't a new hit.
    for (const k of [...touching])
      if (!hitNow.has(k) && !stillTouching(k)) touching.delete(k);
    for (const k of hitNow) touching.add(k);
    for (const x of list) {
      if (!x.body.isDynamic()) continue;
      x.was.p.copy(x.now.p);
      x.was.q.copy(x.now.q);
      const t = x.body.translation();
      const r = x.body.rotation();
      x.now.p.set(t.x, t.y, t.z);
      x.now.q.set(r.x, r.y, r.z, r.w);
    }
  };
  // Whether pair "a b" still touches (Rapier's contacts, or the player's).
  const stillTouching = (key) => {
    const [a, b] = key.split(' ');
    const ca = colliderOfId(a);
    const cb = colliderOfId(b);
    if (!ca || !cb) return false;
    let on = false;
    world.contactPair(ca, cb, (m) => (on ||= m.numContacts() > 0));
    return on;
  };
  const colliderOfId = (id) =>
    (id === phys.player?.part
      ? player?.collider
      : list.find((x) => x.id === id)?.collider) || null;

  /* Drawn: parts and the player between their last two steps. */
  const m4 = new Matrix4();
  const inv = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const place = (o, p, q, s) => {
    m4.compose(p, q, s);
    if (o.parent) m4.premultiply(inv.copy(o.parent.matrixWorld).invert());
    m4.decompose(o.position, o.quaternion, o.scale);
    o.updateMatrixWorld(true);
  };
  const draw = (k) => {
    for (const x of list) {
      if (!x.body.isDynamic()) continue;
      x.o.parent?.updateWorldMatrix(true, false);
      place(
        x.o,
        at.lerpVectors(x.was.p, x.now.p, k),
        q4.slerpQuaternions(x.was.q, x.now.q, k),
        x.start.s,
      );
    }
    if (player) {
      const P = player;
      at.lerpVectors(P.was, P.mid, k);
      let d = P.facing - P.wasFacing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      turn.setFromAxisAngle(up, P.wasFacing + d * k - yaw0);
      // Each of its parts: turned about its middle, moved with it.
      const frame = new Matrix4()
        .makeRotationFromQuaternion(turn)
        .setPosition(at)
        .multiply(new Matrix4().makeTranslation(-mid0.x, -mid0.y, -mid0.z));
      for (const s of ownStart) {
        m4.multiplyMatrices(frame, s.world);
        if (s.o.parent) {
          s.o.parent.updateWorldMatrix(true, false);
          m4.premultiply(inv.copy(s.o.parent.matrixWorld).invert());
        }
        m4.decompose(s.o.position, s.o.quaternion, s.o.scale);
        s.o.updateMatrixWorld(true);
      }
    }
  };

  /* Motions: crossfaded as the player's speed picks them. */
  const moveMotion = (dt) => {
    if (!player) return;
    const flat = Math.hypot(player.vel.x, player.vel.z) / M;
    const role = motionRole({
      grounded: player.grounded || clock - player.lastGround < 0.08,
      flat,
      speed: phys.player.speed,
    });
    if (role !== motion.role) {
      motion.from = motion.role;
      motion.fromT = motion.t;
      motion.k = 0;
      motion.role = role;
      motion.t = 0;
    }
    motion.pace =
      role === 'walk' || role === 'run'
        ? Math.min(
            1.4,
            Math.max(
              0.55,
              flat / ((role === 'run' ? RUN : WALK) * phys.player.speed),
            ),
          )
        : 1;
    motion.t += dt * motion.pace;
    if (motion.from) motion.fromT += dt;
    motion.k = Math.min(1, motion.k + dt / BLEND);
    if (motion.k >= 1) motion.from = null;
  };

  /** View `view` turned a little round its target toward behind the
      player, as fast as the player walks (none while it stands). */
  const swing = (view, dt) => {
    const flat = Math.hypot(player.vel.x, player.vel.z) / M;
    const off = view.position.map((x, i) => x - view.target[i]);
    const h = Math.hypot(off[0], off[2]);
    if (flat < 0.3 || h < 1e-6) return view;
    const yaw = Math.atan2(off[0], off[2]);
    let d = player.facing + Math.PI - yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const y = yaw + d * (1 - Math.exp(-dt * SWING * Math.min(1, flat / WALK)));
    return {
      position: [
        view.target[0] + Math.sin(y) * h,
        view.position[1],
        view.target[2] + Math.cos(y) * h,
      ],
      target: view.target,
    };
  };
  const restartPlayer = () => {
    if (!player) return;
    const P = player;
    P.mid.copy(mid0);
    P.was.copy(mid0);
    P.vel.set(0, 0, 0);
    P.kick.set(0, 0, 0);
    P.vy = 0;
    P.facing = P.wasFacing = yaw0;
    P.body.setTranslation({ x: mid0.x, y: mid0.y, z: mid0.z }, true);
  };
  const restartBody = (x) => {
    const { p, q } = x.start;
    x.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    x.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    if (x.body.isDynamic()) {
      x.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      x.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    x.was.p.copy(p);
    x.now.p.copy(p);
    x.was.q.copy(q);
    x.now.q.copy(q);
  };
  /** Everything as it started: the world built again (as a render needs). */
  const restartAll = () => {
    build();
    steps = 0;
    acc = 0;
    clock = 0;
    touching = new Set();
    Object.assign(motion, {
      role: 'idle',
      t: 0,
      from: null,
      fromT: 0,
      k: 1,
      pace: 1,
    });
    draw(1);
  };
  const dirOf = (dir, id, from) => {
    if (Array.isArray(dir)) return new Vector3(...dir).normalize();
    if (dir === 'up') return new Vector3(0, 1, 0);
    const isPlayer = id === 'player' || id === phys.player?.part;
    const x = isPlayer ? null : list.find((y) => y.id === id);
    if (dir === 'forward')
      return isPlayer
        ? new Vector3(Math.sin(player.facing), 0, Math.cos(player.facing))
        : new Vector3(0, 0, 1)
            .applyQuaternion(
              x.body ? new Quaternion().copy(x.body.rotation()) : x.start.q,
            )
            .setY(0)
            .normalize();
    // Away from the player (the player itself: away from what pushed it).
    const here = isPlayer
      ? player.mid
      : new Vector3().copy(x.body.translation());
    const there = isPlayer
      ? list.find((y) => y.id === from)?.body
        ? new Vector3().copy(list.find((y) => y.id === from).body.translation())
        : null
      : player?.mid;
    const d = there ? here.clone().sub(there).setY(0) : new Vector3();
    return d.lengthSq() > 1e-10
      ? d
          .normalize()
          .add(new Vector3(0, 0.25, 0))
          .normalize()
      : new Vector3(0, 1, 0);
  };

  return {
    /** The player's metre (scene units), its part, its height. */
    M,
    height,
    get player() {
      return phys.player;
    },
    /** A frame's time gone by: as many fixed steps as fit (five at most),
        then everything drawn where it is between steps. */
    tick(dt) {
      if (!world) return;
      acc = Math.min(acc + Math.max(0, dt), STEP * STEPS_MOST);
      let n = 0;
      while (acc >= STEP - 1e-9 && n < STEPS_MOST) {
        step();
        acc -= STEP;
        n++;
      }
      moveMotion(dt);
      draw(Math.min(1, acc / STEP));
    },
    /** Everything `seconds` from the start, stepped there at the fixed
        step from where it started (a render's frames: the same each time). */
    at(seconds) {
      const n = Math.max(0, Math.round(seconds / STEP));
      if (n < steps || !world) restartAll();
      while (steps < n) step();
      draw(1);
    },
    /** Key `code` (a KeyboardEvent's code) down or up; true when it's the player's. */
    key(code, down) {
      const k = KEYS[code];
      if (!k || !player) return false;
      if (down) {
        if (k === 'jump' && !held.has('jump')) jumpAsk = clock;
        held.add(k);
      } else held.delete(k);
      return true;
    },
    /** Every key let go (the window lost the keyboard). */
    letGo() {
      held.clear();
      stick[0] = stick[1] = 0;
      runHeld = false;
    },
    /** A touch screen's stick: x right, y forward, each −1…1. */
    setStick(x, y) {
      stick[0] = Math.max(-1, Math.min(1, x));
      stick[1] = Math.max(-1, Math.min(1, y));
    },
    setRun(on) {
      runHeld = !!on;
    },
    jump() {
      jumpAsk = clock;
    },
    /** Where the camera goes now ({ position, target }), from the view it
        has (`view`), `dt` seconds on, the view `aspect` wide for its
        height; null when it doesn't follow. */
    follow(view, dt = 1 / 60, aspect = 1.6) {
      if (!player) return null;
      if (phys.player.camera === 'still') {
        if (view) looking = view;
        return null;
      }
      const head = [player.mid.x, player.mid.y + height * 0.3, player.mid.z];
      const k = 1 - Math.exp(-CATCH * dt);
      const was = looking.followed ? looking.target : head;
      const target = was.map((x, i) => x + (head[i] - x) * k);
      // Behind, it swings round behind the player as it walks; a drag
      // looks around, and it eases back once the player moves on.
      const from =
        phys.player.camera === 'behind' && looking.followed && view
          ? swing(view, dt)
          : null;
      const next = followView(
        phys.player.camera,
        from,
        target,
        yaw0,
        M,
        aspect,
      );
      looking = { ...next, followed: true };
      return { position: next.position, target: next.target };
    },
    /** The motions to pose now ([{ clip, at, weight }], timeline.js
        poseMotions'), or null for a player without motions. */
    motions() {
      if (!player || !rigged || !roles.idle) return null;
      const at = (role, t) => {
        const c = clipFor(role);
        const d = durations[c] || 1;
        return { clip: c, at: role === 'jump' ? Math.min(t, d - 1e-3) : t % d };
      };
      const out = [
        { ...at(motion.role, motion.t), weight: motion.from ? motion.k : 1 },
      ];
      if (motion.from && clipFor(motion.from) !== out[0].clip)
        out.push({ ...at(motion.from, motion.fromT), weight: 1 - motion.k });
      return out.filter((x) => x.clip);
    },
    /** Part `id` (or 'player') pushed `dir` (physicsKinds.js PUSH_DIRS, or
        [x, y, z]) at `speed` m/s; `from` the part whose interaction it was. */
    push(id, dir, speed, from = null) {
      if (!world) return;
      const isPlayer =
        id === 'player' || (!!phys.player && id === phys.player.part);
      const x = !isPlayer && list.find((y) => y.id === id);
      if (!isPlayer && (!x || !x.body.isDynamic())) return;
      const d = dirOf(dir, id, from).multiplyScalar(speed * M);
      if (isPlayer) {
        if (!player) return;
        player.vy = Math.max(player.vy, 0) + d.y;
        player.kick.x += d.x;
        player.kick.z += d.z;
        if (d.y > 0) player.grounded = false;
        return;
      }
      const mass = x.body.mass();
      x.body.applyImpulse(
        { x: d.x * mass, y: d.y * mass, z: d.z * mass },
        true,
      );
    },
    /** Part `id` (or 'player') back where it started; none: everything. */
    restart(id = null) {
      if (!world) return;
      if (!id) return restartAll();
      if (id === 'player' || id === phys.player?.part) return restartPlayer();
      const x = list.find((y) => y.id === id);
      if (x) restartBody(x);
    },
    /** Where things are, for checks. */
    measure() {
      return {
        steps,
        player: player
          ? {
              feet: [player.mid.x, player.mid.y - height / 2, player.mid.z],
              grounded: player.grounded,
              facing: player.facing,
              motion: motion.role,
            }
          : null,
        bodies: Object.fromEntries(
          list.map((x) => [
            x.id,
            x.body
              ? [
                  x.body.translation().x,
                  x.body.translation().y,
                  x.body.translation().z,
                ]
              : null,
          ]),
        ),
        floor: floorY,
        ground,
        M,
      };
    },
    /** Everything put back as it was, the world let go. */
    stop() {
      free();
      for (const x of list) {
        x.o.position.copy(x.local.p);
        x.o.quaternion.copy(x.local.q);
        x.o.scale.copy(x.local.s);
        x.o.visible = x.visible;
      }
      for (const s of ownStart) {
        s.o.position.copy(s.local.p);
        s.o.quaternion.copy(s.local.q);
        s.o.scale.copy(s.local.s);
      }
      root.updateMatrixWorld(true);
    },
  };
}

/** A touch screen's controls over element `host` for physics `phys`: a stick
    bottom left, a jump button bottom right (above a scene's mute button).
    Returns what takes them away. */
export function touchControls(host, phys) {
  const pad = document.createElement('div');
  pad.style.cssText =
    'position:absolute;left:24px;bottom:24px;width:120px;height:120px;border-radius:50%;background:rgba(20,20,24,.28);border:1px solid rgba(255,255,255,.28);touch-action:none;z-index:2';
  const knob = document.createElement('i');
  knob.style.cssText =
    'position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(255,255,255,.7);pointer-events:none';
  pad.append(knob);
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.textContent = 'Jump';
  jump.setAttribute('aria-label', 'Jump');
  jump.style.cssText =
    'position:absolute;right:24px;bottom:60px;width:76px;height:76px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(20,20,24,.32);color:#fff;font:600 14px/1 system-ui,sans-serif;touch-action:none;z-index:2';
  const move = (e) => {
    const r = pad.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - (r.left + R)) / R;
    let y = (e.clientY - (r.top + R)) / R;
    const l = Math.hypot(x, y);
    if (l > 1) [x, y] = [x / l, y / l];
    knob.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`;
    phys.setStick(x, -y);
  };
  const end = () => {
    knob.style.transform = '';
    phys.setStick(0, 0);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture?.(e.pointerId);
    move(e);
  });
  pad.addEventListener(
    'pointermove',
    (e) => pad.hasPointerCapture?.(e.pointerId) && move(e),
  );
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  jump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    phys.jump();
  });
  host.append(pad, jump);
  return () => {
    pad.remove();
    jump.remove();
  };
}
