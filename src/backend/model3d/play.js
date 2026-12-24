import {
  AnimationMixer,
  Box3,
  CanvasTexture,
  CircleGeometry,
  Group,
  LoopOnce,
  LoopRepeat,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { clone as cloneDeep } from 'three/addons/utils/SkeletonUtils.js';
import { characterParts, worldBox } from './scene.js';
import { rolesOf } from './motion.js';
import { createLook } from './lookRender.js';
import { hasPhysics } from './physicsKinds.js';
import { createSwing } from './swingPlay.js';

/* Play mode (PlayView.jsx): the character walked around a stage by the
   keyboard, a gamepad or a phone's thumbs. A copy of the scene: the
   character's parts move as one, the props around it (shapes, models put
   beside it) stand still and can be stood on or bumped into. Idle, walk
   and run are picked by speed and blended; a jump rises and falls by its
   own physics while its clip plays, its rise taken out of the clip so it
   doesn't jump twice. Distances are in the character's own size: a
   "metre" is a 1.75th of its height, whatever units the model uses. It's
   drawn in the scene's look (lookRender.js) as the editor draws it: its
   style, lights, sky, background, backdrop and effects, the lights going
   along with her so she stays lit and keeps her shadow. A scene with
   physics plays it too (physicsPlay.js): what moves falls, rolls and is
   pushed over as she walks into it, areas are hidden; her own walking stays
   Play's, so its interactions (a hit, an area) wait for Preview. Her hair,
   scarves and capes swing as she walks, runs, turns and jumps (swingPlay.js). */

const BLEND = 0.18;
// Speeds (m/s), the jump and gravity, in the character's metres.
const WALK = 1.5;
const RUN = 4.2;
const JUMP = 1.0;
const GRAVITY = 22;
// How long a jump can still start after leaving a ledge, and be asked for
// before landing (s).
const COYOTE = 0.12;
const BUFFER = 0.12;
// The highest step she walks up, and her radius (m).
const STEP = 0.35;
const RADIUS = 0.3;

/** Where the character's toes point (in its own space, on the ground):
    from its feet bones to its toes, else glTF's front (+Z). */
function forwardOf(group) {
  const bones = [];
  group.traverse((o) => o.isBone && bones.push(o));
  const pairs = [];
  for (const side of ['left', 'right', 'l_', 'r_', '_l', '_r']) {
    const foot = bones.find(
      (b) =>
        new RegExp(side, 'i').test(b.name) &&
        /foot|ankle/i.test(b.name) &&
        !/toe/i.test(b.name),
    );
    const toe = bones.find(
      (b) => new RegExp(side, 'i').test(b.name) && /toe/i.test(b.name),
    );
    if (foot && toe) pairs.push([foot, toe]);
  }
  const dir = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  for (const [foot, toe] of pairs)
    dir.add(toe.getWorldPosition(b).sub(foot.getWorldPosition(a)));
  dir.y = 0;
  return dir.lengthSq() > 1e-10 ? dir.normalize() : new Vector3(0, 0, 1);
}

/** Clip `clip` without its rise: the hips' height held at where it starts,
    so the jump's height comes from physics alone. */
function withoutRise(clip) {
  const c = clip.clone();
  for (const t of c.tracks) {
    if (!/\.position$/.test(t.name) || !/hips|pelvis|root/i.test(t.name))
      continue;
    const v = t.values;
    for (let i = 1; i < v.length; i += 3) v[i] = v[1];
  }
  return c;
}

/** The editor's grid on the floor (viewport.js), drawn once: its lines
    alone, the look's background showing between them. */
function gridTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(102, 102, 112, 0.34)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(102, 102, 112, 0.16)';
  g.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 256);
    g.moveTo(0, i);
    g.lineTo(256, i);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The floor's edge melting away (the disc's own 0 to 1). */
function fadeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.35, '#fff');
  r.addColorStop(0.95, '#000');
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

/** A player in element `host` for scene `source` (the editor's, copied)
    with animations `clips`; `roles` names the clip for each of idle,
    walk, run and jump where the model's file says; `fileSrc(src)` where a
    photographed sky's own file is (look.photo), as the editor has it.
    `on.state(name)` hears what she's doing. Returns its controls. */
export function createPlayer(
  host,
  { source, clips, roles: chosen = {}, fileSrc = null },
  on = {},
) {
  // See-through where the look has no background: the editor's stage behind.
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'm3-play-gl';
  canvas.tabIndex = 0;
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.01, 1000);
  const look = createLook(renderer, scene, camera, {
    resolve: fileSrc,
    small: window.innerWidth < 700 || matchMedia('(pointer: coarse)').matches,
  });

  /* The world: the scene copied, its character lifted out into a player
     whose origin is between its feet. Both in one group, which the look
     is placed around and styles. */
  const world = cloneDeep(source);
  world.traverse((o) => {
    if (o.isSkinnedMesh) o.frustumCulled = false;
  });
  const all = new Group();
  all.add(world);
  scene.add(all);
  // Its parts' shaders (shaderLib.js), wherever its parts end up in the scene.
  all.userData.fil = {
    shaders: world.userData.fil?.shaders,
    matLayers: world.userData.fil?.matLayers,
  };
  look.set(world.userData.fil?.look);
  // Measured as she stands while playing: a file's clips can move and
  // size the skeleton away from its rest pose (Tripo's do).
  const names = clips.map((c) => c.name);
  const roles = rolesOf(names, chosen);
  const standing =
    clips.find((c) => c.name === roles.idle) ||
    clips.find((c) => c.name === roles.walk);
  // (Left posed: stopping a mixer puts the bones back to their rest.)
  if (standing) {
    const pose = new AnimationMixer(world);
    pose.clipAction(standing).play();
    pose.update(0);
  }
  world.updateMatrixWorld(true);
  const parts = characterParts(world);
  const props = world.children.filter((c) => !parts.includes(c));
  const box = new Box3();
  for (const p of parts) box.union(worldBox(p));
  const size = box.getSize(new Vector3());
  const height = Math.max(size.y, 1e-3);
  // Her metres.
  const M = height / 1.75;
  const player = new Group();
  const body = new Group();
  player.add(body);
  all.add(player);
  const feet = new Vector3(
    (box.min.x + box.max.x) / 2,
    box.min.y,
    (box.min.z + box.max.z) / 2,
  );
  player.position.copy(feet);
  for (const p of parts) body.attach(p);
  // Turned so her toes point along the player's +Z.
  const fwd = forwardOf(body);
  body.rotation.y = -Math.atan2(fwd.x, fwd.z);
  const floorY = box.min.y;
  // What swings (Part › Swing), found once she's the player, at rest.
  all.updateMatrixWorld(true);
  const swing = createSwing(all);

  camera.near = 0.02 * M;
  camera.far = 200 * M;

  /* The look placed around the scene as it opens, as the editor places
     it; its lights then go where she goes. */
  const props3d = new Box3();
  for (const p of props) props3d.union(worldBox(p));
  const whole = box.clone().union(props3d);
  look.fit(all, whole);
  const style = look.look;
  const lit = style.lights.some((l) => l.on && l.shadow && l.kind !== 'fill');
  const bare = style.backdrop.kind === 'none';
  const ground = style.backdrop.kind === 'ground';

  /* The stage: the editor's grid reaching past the props, melting away at
     its edge (a ground hides it, as a backdrop does in the editor; past a
     sweep's floor it goes on), and her shadow wherever she goes on it
     (the look's own shadow floor is only as large as the scene). */
  const reach = Math.max(
    40 * M,
    props3d.isEmpty() ? 0 : props3d.getSize(new Vector3()).length() * 2,
  );
  // A ground reaching as far as she can walk, its pattern as large as it was.
  if (ground) {
    const r = Math.max(whole.getSize(new Vector3()).length() / 2, 0.01);
    const k = reach / (style.backdrop.size * r);
    if (k > 1) {
      look.stage.scale.setScalar(r * k);
      look.stage.traverse((o) => o.material?.map?.repeat.multiplyScalar(k));
    }
  }
  const tex = gridTexture();
  tex.repeat.set(reach / (2 * M), reach / (2 * M));
  const fade = fadeTexture();
  const floor = new Mesh(
    new CircleGeometry(reach, 96).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      map: tex,
      alphaMap: fade,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  floor.position.y = floorY - 0.0005 * M;
  floor.visible = !ground;
  scene.add(floor);
  look.floor.visible = false;
  // A floor reflection as far as she can walk, over this floor and her shadow.
  look.reflectTo(reach);
  if (style.reflection.on || style.fog.on) floor.renderOrder = -2;
  // Under a backdrop's own ground, catching her shadow past its edge.
  const shade = new Mesh(
    new CircleGeometry(reach, 64).rotateX(-Math.PI / 2),
    new ShadowMaterial({ opacity: style.floor.opacity, depthWrite: false }),
  );
  shade.position.y = floorY - (bare ? 0 : 0.002 * M);
  shade.receiveShadow = true;
  shade.visible = lit && style.floor.shadow;
  if (style.reflection.on || style.fog.on) shade.renderOrder = -2;
  scene.add(shade);

  /* Animation: each role's clip, the jump without its rise. */
  const mixer = new AnimationMixer(player);
  const actionOf = {};
  for (const [role, name] of Object.entries(roles)) {
    if (!name) continue;
    const clip = clips.find((c) => c.name === name);
    const a = mixer.clipAction(role === 'jump' ? withoutRise(clip) : clip);
    if (role === 'jump') {
      a.setLoop(LoopOnce, 1);
      a.clampWhenFinished = true;
    } else a.setLoop(LoopRepeat, Infinity);
    actionOf[role] = a;
  }
  let current = null;
  const play = (role, { restart = false } = {}) => {
    const a =
      actionOf[role] ||
      (role === 'run' && actionOf.walk) ||
      (role === 'jump' && (actionOf.run || actionOf.walk)) ||
      actionOf.idle;
    if (!a) return;
    if (a === current && !restart) return;
    a.reset().setEffectiveWeight(1).play();
    if (current && current !== a) current.crossFadeTo(a, BLEND, false);
    current = a;
  };
  play('idle');

  /* Camera: behind and above her head, turned by dragging. On a screen
     taller than wide it aims at her middle, so she stands clear of the
     thumbs' controls at the bottom. */
  const head = () =>
    new Vector3(
      player.position.x,
      player.position.y + height * (camera.aspect < 1 ? 0.5 : 0.85),
      player.position.z,
    );
  let yaw = 0;
  let pitch = 0.32;
  let dist = 3.6 * M;
  const camPos = new Vector3();
  const ray = new Raycaster();
  const colliders = [];
  // (What moves by physics isn't a wall or a floor to her: she pushes it.)
  const moves = new Set(
    Object.entries(world.userData.fil?.physics?.bodies || {})
      .filter(([, b]) => b?.body === 'dynamic' || b?.body === 'area')
      .map(([id]) => id),
  );
  const moving = (o) => {
    for (let x = o; x; x = x.parent)
      if (moves.has(x.userData?.fid)) return true;
    return false;
  };
  for (const p of props)
    p.traverse((o) => o.isMesh && !moving(o) && colliders.push(o));
  // Its physics, once Rapier is in: she pushes what moves as a capsule.
  let physics = null;
  if (hasPhysics(world.userData.fil?.physics))
    import('./physicsPlay.js')
      .then(({ createPhysics, loadRapier }) =>
        loadRapier(() => import('@dimforge/rapier3d-compat')).then((R) => [
          createPhysics,
          R,
        ]),
      )
      .then(([createPhysics, R]) => {
        if (alive)
          physics = createPhysics(world, R, {
            floor: floorY,
            player: false,
            pusher: { object: player, radius: RADIUS * M, height },
          });
      })
      .catch(() => {});
  const placeCamera = (snap) => {
    const target = head();
    // Behind her (away from where the camera faces) and above.
    const want = new Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    )
      .multiplyScalar(dist)
      .add(target);
    // Pulled in front of anything between her and the camera.
    const dir = want.clone().sub(target);
    const len = dir.length();
    ray.set(target, dir.normalize());
    ray.far = len;
    const hit = colliders.length
      ? ray.intersectObjects(colliders, false)[0]
      : null;
    const at = hit
      ? target
          .clone()
          .addScaledVector(dir, Math.max(0.3 * M, hit.distance - 0.2 * M))
      : want;
    at.y = Math.max(at.y, floorY + 0.15 * M);
    if (snap) camPos.copy(at);
    else camPos.lerp(at, 0.18);
    camera.position.copy(camPos);
    camera.lookAt(target);
  };

  /* Input. */
  const keys = new Set();
  const stick = new Vector2();
  let runHeld = false;
  let jumpAsk = -1;
  const down = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      [
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'ShiftLeft',
        'ShiftRight',
      ].includes(e.code)
    ) {
      keys.add(e.code);
      if (e.code === 'Space' && !e.repeat) jumpAsk = clock;
      e.preventDefault();
    }
  };
  const up = (e) => keys.delete(e.code);
  const blur = () => keys.clear();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  let drag = null;
  const pdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture?.(e.pointerId);
    canvas.focus();
  };
  const pmove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw -= (e.clientX - drag.x) * 0.006;
    pitch = MathUtils.clamp(pitch + (e.clientY - drag.y) * 0.004, -0.15, 1.2);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  const pup = (e) => drag?.id === e.pointerId && (drag = null);
  const wheel = (e) => {
    e.preventDefault();
    dist = MathUtils.clamp(dist * Math.exp(e.deltaY * 0.001), 1.4 * M, 12 * M);
  };
  canvas.addEventListener('pointerdown', pdown);
  canvas.addEventListener('pointermove', pmove);
  canvas.addEventListener('pointerup', pup);
  canvas.addEventListener('pointercancel', pup);
  canvas.addEventListener('wheel', wheel, { passive: false });

  /* Ground under a point: the floor, or the top of a prop below her
     knees; walls are props in the way at her shins and chest. */
  const downRay = new Raycaster();
  const groundAt = (x, z, fromY) => {
    let y = floorY;
    if (colliders.length) {
      downRay.set(new Vector3(x, fromY + STEP * M, z), new Vector3(0, -1, 0));
      downRay.far = STEP * M + height;
      const hit = downRay.intersectObjects(colliders, false)[0];
      if (hit) y = Math.max(y, hit.point.y);
    }
    return y;
  };
  const sideRay = new Raycaster();
  const blocked = (from, dir, len) => {
    if (!colliders.length) return null;
    for (const h of [STEP * 1.2, (height * 0.45) / M]) {
      sideRay.set(new Vector3(from.x, from.y + h * M, from.z), dir);
      sideRay.far = len + RADIUS * M;
      const hit = sideRay.intersectObjects(colliders, false)[0];
      if (hit) return hit;
    }
    return null;
  };

  /* The loop. */
  const vel = new Vector3();
  let vy = 0;
  let grounded = true;
  let lastGround = 0;
  let clock = 0;
  let facing = 0;
  let state = 'idle';
  let raf = 0;
  let padJump = false;
  let last = performance.now();
  let alive = true;
  let paused = false;
  const fwdV = new Vector3();
  const rightV = new Vector3();
  const tick = () => {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (paused) return;
    clock += dt;
    // Gamepad: left stick moves, right stick looks, A jumps, a shoulder runs.
    const pad = navigator.getGamepads?.()?.find((g) => g?.connected);
    let px = 0,
      pz = 0,
      padRun = false;
    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      px = dz(pad.axes[0] || 0);
      pz = -dz(pad.axes[1] || 0);
      yaw -= dz(pad.axes[2] || 0) * 2.4 * dt;
      pitch = MathUtils.clamp(
        pitch + dz(pad.axes[3] || 0) * 1.6 * dt,
        -0.15,
        1.2,
      );
      if (pad.buttons[0]?.pressed && !padJump) jumpAsk = clock;
      padJump = !!pad.buttons[0]?.pressed;
      padRun = !!(
        pad.buttons[5]?.pressed ||
        pad.buttons[7]?.pressed ||
        pad.buttons[10]?.pressed
      );
    }
    const ix =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) +
      px +
      stick.x;
    const iz =
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) +
      pz +
      stick.y;
    const amount = Math.min(1, Math.hypot(ix, iz));
    const running =
      keys.has('ShiftLeft') ||
      keys.has('ShiftRight') ||
      runHeld ||
      padRun ||
      Math.hypot(stick.x, stick.y) > 0.92;
    // Moving relative to the camera.
    fwdV.set(Math.sin(yaw), 0, Math.cos(yaw));
    rightV.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const wish = new Vector3()
      .addScaledVector(fwdV, iz)
      .addScaledVector(rightV, ix);
    const speed = (running ? RUN : WALK) * M * amount;
    const target =
      amount > 0.01 && wish.lengthSq() > 1e-8
        ? wish.normalize().multiplyScalar(speed)
        : new Vector3();
    const accel = grounded ? 14 : 4;
    vel.x += (target.x - vel.x) * Math.min(1, accel * dt);
    vel.z += (target.z - vel.z) * Math.min(1, accel * dt);
    // Walls: stop the part of the move going into them.
    const step = new Vector3(vel.x * dt, 0, vel.z * dt);
    if (step.lengthSq() > 0) {
      const dir = step.clone().normalize();
      const hit = blocked(player.position, dir, step.length());
      if (hit) {
        const top = groundAt(
          hit.point.x + dir.x * 0.05 * M,
          hit.point.z + dir.z * 0.05 * M,
          player.position.y + height,
        );
        if (top - player.position.y > STEP * M || !grounded) {
          const n = hit.face
            ? hit.face.normal
                .clone()
                .transformDirection(hit.object.matrixWorld)
                .setY(0)
                .normalize()
            : dir.clone().negate();
          const into = step.dot(n);
          if (into < 0) step.addScaledVector(n, -into);
          const vin = vel.dot(n);
          if (vin < 0) vel.addScaledVector(n, -vin);
        }
      }
      player.position.add(step);
    }
    // Kept on the stage.
    const off = Math.hypot(
      player.position.x - feet.x,
      player.position.z - feet.z,
    );
    const edge = reach * 0.92;
    if (off > edge) {
      const k = edge / off;
      player.position.x = feet.x + (player.position.x - feet.x) * k;
      player.position.z = feet.z + (player.position.z - feet.z) * k;
    }
    // Ground, gravity and the jump.
    const ground = groundAt(
      player.position.x,
      player.position.z,
      player.position.y,
    );
    if (grounded) {
      if (player.position.y - ground > STEP * M) grounded = false;
      else {
        player.position.y = ground;
        lastGround = clock;
      }
    }
    if (
      jumpAsk >= 0 &&
      clock - jumpAsk <= BUFFER &&
      clock - lastGround <= COYOTE &&
      vy <= 0
    ) {
      vy = Math.sqrt(2 * GRAVITY * M * JUMP * M);
      grounded = false;
      jumpAsk = -1;
      lastGround = -1;
      play('jump', { restart: true });
      state = 'jump';
      on.state?.(state);
    }
    if (!grounded) {
      vy -= GRAVITY * M * dt;
      player.position.y += vy * dt;
      if (player.position.y <= ground && vy <= 0) {
        player.position.y = ground;
        vy = 0;
        grounded = true;
        lastGround = clock;
      }
    }
    // Facing where she goes.
    const flat = Math.hypot(vel.x, vel.z);
    if (flat > 0.05 * M) {
      const want = Math.atan2(vel.x, vel.z);
      let d = want - facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      facing += d * Math.min(1, 12 * dt);
      player.rotation.y = facing;
    }
    // Which clip.
    let next = state;
    if (grounded)
      next =
        flat < 0.12 * M
          ? 'idle'
          : flat > ((WALK + RUN) / 2) * M
            ? 'run'
            : 'walk';
    else if (state !== 'jump') next = 'jump';
    if (next !== state) {
      if (next === 'jump') play('jump', { restart: true });
      else play(next);
      state = next;
      on.state?.(state);
    }
    // Walk and run at the pace she moves, so her feet don't slide.
    if (current && (state === 'walk' || state === 'run'))
      current.timeScale = MathUtils.clamp(
        flat / ((state === 'run' ? RUN : WALK) * M),
        0.55,
        1.4,
      );
    else if (current) current.timeScale = 1;
    mixer.update(dt);
    physics?.tick(dt);
    // Hair, scarves and capes after the body has moved.
    swing.tick(dt);
    look.rig.position.copy(player.position).sub(feet);
    placeCamera(false);
    look.draw({ mode: 'rendered', overlays: false });
  };

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    look.setSize(w, h, renderer.getPixelRatio());
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  // Behind her, looking the way she faces.
  placeCamera(true);
  canvas.focus();
  tick();

  return {
    roles,
    /** The phone's stick: x right, y forward, each −1…1. */
    setStick(x, y) {
      stick.set(MathUtils.clamp(x, -1, 1), MathUtils.clamp(y, -1, 1));
    },
    setRun(on) {
      runHeld = !!on;
    },
    jump() {
      jumpAsk = clock;
    },
    look(dx, dy) {
      yaw -= dx * 0.006;
      pitch = MathUtils.clamp(pitch + dy * 0.004, -0.15, 1.2);
    },
    pause(on) {
      paused = !!on;
      if (!on) last = performance.now();
    },
    get state() {
      return state;
    },
    /** Where things are, for checks: her feet, the floor, her box now,
        where the parts with physics are, and what swings. */
    measure() {
      const b = new Box3();
      for (const p of body.children) b.union(worldBox(p));
      // What swings: how many pieces, and how far their bones are turned off rest now (degrees).
      let swung = 0;
      all.traverse(
        (o) =>
          o.isBone &&
          o.userData?.swing &&
          (swung +=
            (o.quaternion.angleTo(
              o.quaternion.clone().fromArray(o.userData.swing.rest),
            ) *
              180) /
            Math.PI),
      );
      return {
        feet: player.position.toArray(),
        floorY,
        height,
        M,
        box: [b.min.toArray(), b.max.toArray()],
        camera: camera.position.toArray(),
        bodies: physics?.measure().bodies || null,
        swing: { pieces: swing.count, degrees: Math.round(swung) },
      };
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      mixer.stopAllAction();
      physics?.stop();
      tex.dispose();
      fade.dispose();
      look.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
