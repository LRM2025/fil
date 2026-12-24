/* Physics (pure: the server checks the agent's with it; physicsPlay.js
   plays it with Rapier, loaded only for a scene that has some). A part can
   stay put and be bumped into (fixed), fall, roll, bounce and be knocked
   over (dynamic, Moves), follow its own motion, states or timeline and push
   what it meets (kinematic, Animated), or be an area: a box no one sees
   that knows when the player walks into it. Its shape for the physics is a
   box, a ball, a capsule or a hull around it (a fixed part can be its mesh
   itself); its mass, bounce and friction say how it moves. The floor
   collides (the ground the look draws, ending at its edge; with no
   backdrop it goes on), the scene's gravity pulls, and everything else drawn is solid
   where it stands (`solid`, on unless turned off): a table a box falls onto
   needs no setting of its own.

   One part can be the player: a rigged character or anything else, walked
   by WASD or the arrows, Space to jump, Shift to run (on a touch screen, a
   stick and a jump button), seen from behind, from the side or from above
   by a camera that follows it, its idle, walk, run and jump motions picked
   by its speed (motion.js roles, as Play's are). It plays in Preview, Play
   and code copies, at a fixed step, still while
   it's out of sight.

   Lengths are in metres: the player's, its height over 1.75, when there is
   one (as Play's are), else the scene's own units. Speeds are metres a
   second, gravity metres a second², masses kilograms.

   fil.physics: { gravity, floor, solid, bodies: { <part id>: { body,
   shape, mass, bounce, friction } }, player: { part, camera, speed, jump } }. Its two
   interactions (states.js) are Collides with (on a part, with another or
   anything, above a speed) and Player enters an area; its two actions Push
   (a part or the player, a speed up, away from the player or the way it
   faces) and Back to start (a part, the player or everything). */

export const BODY_KINDS = {
  off: 'Off',
  fixed: 'Fixed',
  dynamic: 'Moves',
  kinematic: 'Animated',
  area: 'Area',
};
export const BODY_SHAPES = {
  box: 'Box',
  sphere: 'Ball',
  capsule: 'Capsule',
  hull: 'Hull',
  mesh: 'Mesh',
};
export const PLAYER_CAMERAS = {
  behind: 'Behind',
  side: 'Side-on',
  top: 'Top-down',
  still: 'Still',
};
/** Which way a Push sends what it pushes. */
export const PUSH_DIRS = {
  up: 'Up',
  away: 'Away from the player',
  forward: 'Where it faces',
};
// A scene's most bodies, and a hull's most points (a larger mesh is sampled).
export const BODIES_MOST = 200;
export const HULL_POINTS_MOST = 600;
// What's solid with no setting of its own is its own triangles up to this
// many, else a hull around it (a sculpture's 150,000 aren't worth walking on).
export const SOLID_TRIANGLES = 20000;
// The fixed step physics moves by, and the most steps a frame catches up (a
// slow frame after that loses the rest, so a phone that falls behind slows
// down instead of spiralling).
export const STEP = 1 / 60;
export const STEPS_MOST = 5;
// Earth's, and a player's metre: its height over this.
export const GRAVITY = 9.81;
export const PLAYER_HEIGHT = 1.75;
// The player: walking and running (m/s), how much harder it falls than the
// scene's gravity pulls (a jump that feels like a game's), its radius (m).
export const WALK = 1.5;
export const RUN = 4.2;
export const PLAYER_FALL = 2.2;
export const PLAYER_RADIUS = 0.3;
// A part's mass when none is given: as dense as light wood (kg/m³), and the
// player's (kg).
export const DENSITY = 300;
export const PLAYER_MASS = 70;

// The settings that are numbers: [lowest, highest, as new].
const NUM = {
  mass: [0.01, 100000, 0],
  bounce: [0, 1, 0.1],
  friction: [0, 2, 0.6],
};
const PLAYER_NUM = { speed: [0.25, 4, 1], jump: [0, 5, 1] };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, [lo, hi, d]) =>
  finite(Number(v)) && v !== null && v !== ''
    ? Math.min(hi, Math.max(lo, Number(v)))
    : d;
const round = (v, k = 1000) => Math.round(v * k) / k;
const partRef = (v) =>
  typeof v === 'string' && v && v.length <= 40 ? v : undefined;

/** The shape a part takes when none is given: its own (a ball for a
    sphere, a box for a box or a plane), else a hull, or for a fixed part
    its mesh itself. */
export function shapeFor(body, shapeKind) {
  if (shapeKind === 'sphere') return 'sphere';
  if (shapeKind === 'box' || shapeKind === 'plane' || shapeKind === 'text')
    return 'box';
  if (shapeKind === 'capsule') return 'capsule';
  if (body === 'area') return 'box';
  return body === 'fixed' ? 'mesh' : 'hull';
}

/** A part's physics as kept (`had` what it was: only what's given
    changes), or null for none (body off). An area is always a box; only a
    fixed part can be its mesh (one that moves is a hull of it). */
export function normalBody(b, had = null, shapeKind = null) {
  const v = { ...(had || {}), ...(b || {}) };
  if (!Object.hasOwn(BODY_KINDS, v.body) || v.body === 'off') return null;
  let shape = Object.hasOwn(BODY_SHAPES, v.shape)
    ? v.shape
    : shapeFor(v.body, shapeKind);
  if (v.body === 'area') shape = 'box';
  else if (shape === 'mesh' && v.body !== 'fixed') shape = 'hull';
  const out = { body: v.body, shape };
  if (v.body === 'dynamic') {
    // (None, or 0: from its size.)
    if (Number(v.mass) > 0) out.mass = round(clamp(v.mass, NUM.mass), 100);
  }
  if (v.body !== 'area') {
    out.bounce = round(clamp(v.bounce, NUM.bounce), 100);
    out.friction = round(clamp(v.friction, NUM.friction), 100);
  }
  return out;
}

/** The player as kept, or null. */
export function normalPlayer(p, had = null) {
  const v = { ...(had || {}), ...(p || {}) };
  const part = partRef(v.part);
  if (!part) return null;
  return {
    part,
    camera: Object.hasOwn(PLAYER_CAMERAS, v.camera) ? v.camera : 'behind',
    speed: round(clamp(v.speed, PLAYER_NUM.speed), 100),
    jump: round(clamp(v.jump, PLAYER_NUM.jump), 100),
  };
}

/** A scene's physics as kept: its gravity (m/s² down, 0–50), whether the
    floor collides, whether everything else is solid, its bodies and its
    player. */
export function normalPhysics(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const bodies = {};
  for (const [id, b] of Object.entries(
    r.bodies && typeof r.bodies === 'object' ? r.bodies : {},
  ).slice(0, BODIES_MOST)) {
    const n = partRef(id) && normalBody(b);
    if (n) bodies[id] = n;
  }
  return {
    gravity: round(clamp(r.gravity, [0, 50, GRAVITY]), 100),
    floor: r.floor !== false,
    solid: r.solid !== false,
    bodies,
    player: normalPlayer(r.player),
  };
}

/** Model `root`'s physics. */
export const physicsOf = (root) => normalPhysics(root?.userData?.fil?.physics);
/** Whether `fil.physics` has anything to play: a body or a player. */
export function hasPhysics(raw) {
  const p = raw && typeof raw === 'object' ? raw : null;
  return (
    !!p &&
    (!!p.player?.part ||
      Object.values(p.bodies || {}).some((b) => b?.body && b.body !== 'off'))
  );
}

/** The settings an agent's command gives, those known. */
export function agentBody(o) {
  const out = {};
  for (const k of ['body', 'shape', 'mass', 'bounce', 'friction'])
    if (o?.[k] !== undefined) out[k] = o[k];
  return out;
}

/* Words: the agent's facts and the code's notes. */

/** A part's physics in words ("moves, a ball of 2 kg, bounce 0.6"). */
export function bodyWords(b) {
  if (!b) return 'no physics';
  if (b.body === 'area')
    return 'an area: hidden while it plays, it knows when the player walks in';
  const what = {
    fixed: 'fixed (stays put, things hit it and stand on it)',
    dynamic: 'moves (falls, rolls, is knocked over)',
    kinematic:
      'animated (follows its own motion, states or timeline and pushes what it meets)',
  }[b.body];
  return `${what}, as a ${BODY_SHAPES[b.shape].toLowerCase()}${b.mass ? ` of ${b.mass} kg` : ''}, bounce ${b.bounce}, friction ${b.friction}`;
}
/** The player in words. */
export const playerWords = (p, nameOf = (id) => id) =>
  p
    ? `${nameOf(p.part)} is the player (WASD or the arrows walk it, Shift runs, Space jumps${p.jump ? ` ${p.jump} m` : ' (it can’t: jump 0)'}), seen ${{ behind: 'from behind', side: 'side-on', top: 'from above', still: 'through the scene’s own view' }[p.camera]}, at ${p.speed}× walking speed`
    : 'no player';

/* Its interactions and actions (states.js keeps them; these say what of
   them is right). */

/** Collides with: on `part`, when `with` (a part; none is anything)
    touches it at `speed` m/s or more. */
export function collideFields(e) {
  return {
    with: partRef(e.with),
    speed: round(clamp(e.speed, [0, 100, 0]), 100) || undefined,
  };
}
/** A Push: `part` (none: the interaction's own, or 'player'), `dir` (up,
    away from the player, the way it faces, or [x, y, z]) at `speed` m/s. */
export function pushAction(a) {
  const dir = Object.hasOwn(PUSH_DIRS, a.dir)
    ? a.dir
    : Array.isArray(a.dir) &&
        a.dir.length === 3 &&
        a.dir.every((x) => finite(Number(x))) &&
        a.dir.some((x) => Number(x))
      ? a.dir.map((x) => round(Number(x)))
      : 'up';
  return {
    do: 'push',
    ...(partRef(a.part) ? { part: a.part } : {}),
    dir,
    speed: round(clamp(a.speed, [0, 50, 3]), 100),
  };
}
/** Back to start: `part` (a part, 'player'), or none: everything. */
export const restartAction = (a) => ({
  do: 'restart',
  ...(partRef(a.part) ? { part: a.part } : {}),
});
/** Those actions in words. */
export function physicsActionWords(a, nameOf = (id) => id, own = null) {
  const who = (id) => (id === 'player' ? 'the player' : nameOf(id));
  if (a.do === 'push')
    return `pushes ${who(a.part || own)} ${Array.isArray(a.dir) ? `toward [${a.dir.join(', ')}]` : PUSH_DIRS[a.dir].toLowerCase()} at ${a.speed} m/s`;
  return a.part
    ? `${who(a.part)} back to where it started`
    : 'everything back to where it started';
}
/** Those interactions' "when", in words. */
export function physicsWhen(e, nameOf = (id) => id) {
  if (e.on === 'area') return 'the player walks into this area';
  return `${e.with ? nameOf(e.with) : 'anything'} hits it${e.speed ? ` at ${e.speed} m/s or more` : ''}`;
}

/** The scene's physics in a few lines, for the agent's brief. */
export function physicsFacts(raw, nameOf = (id) => id) {
  const p = normalPhysics(raw);
  const n = Object.keys(p.bodies).length;
  if (!n && !p.player) return null;
  return {
    gravity: `${p.gravity} m/s²${p.gravity === 0 ? ' (floating)' : ''}`,
    floor: p.floor
      ? 'collides: the backdrop’s ground or sweep when the look has one, ending at its edge (the player falls off it and starts again); with no backdrop it goes on'
      : 'nothing stops what falls',
    everythingElse: p.solid
      ? 'solid where it stands (a table, a wall, a ramp need no setting)'
      : 'passes through: only parts with physics collide',
    player: playerWords(p.player, nameOf),
    bodies: n,
  };
}

/** What the agent is told physics is (server/model3dChat.js). */
export function physicsRules() {
  const list = (o) => Object.keys(o).join('|');
  return `{"op":"physics","part":"p4","body":"${list(BODY_KINDS)}","shape":"${list(BODY_SHAPES)}","mass":2,"bounce":0.3,"friction":0.6} gives a part physics, free (only what you give changes; body off takes it away): fixed stays put and is stood on and bumped into (everything else drawn already is, so give fixed only for a shape, bounce or friction of its own), dynamic falls, rolls, bounces and is knocked over (a ball, boxes, cans), kinematic follows its own states, timelines and motions and pushes what it meets (a moving platform, a door, a spinning bar), area is an invisible box that knows when the player walks in (a goal, a pit, a jump pad: a box shape you place and size, hidden while it plays). shape box|sphere (a ball)|capsule|hull (wraps it, for odd shapes)|mesh (fixed only: its triangles, for a ramp or terrain); left out, the part's own (a sphere is a ball, a box a box). mass kg (left out: from its size, as light wood), bounce 0–1, friction 0–2. {"op":"physics_world","gravity":9.81,"floor":true,"solid":true} sets the scene's gravity (m/s², 1.6 the Moon, 0 floating), whether the floor collides (the floor is the backdrop's ground or sweep when the look has one, ending at its edge, so a level on a ground needs no walls: the player falls off and starts again; with no backdrop it goes on), and whether everything else drawn is solid where it stands (true unless you say false; then only parts with physics collide). {"op":"player","part":"p1","camera":"${list(PLAYER_CAMERAS)}","speed":1,"jump":1} makes a part the player ("part":"none" takes it away): a rigged character (its Armature part, the character's own) or any part, walked by WASD or the arrows, Space jumps (jump m high, 0 can't), Shift runs, a stick and a jump button on phones, the camera behind it, side-on (a platformer), from above or still; its idle, walk, run and jump motions are picked by speed (set motion_role first when its clips' names don't say). Lengths are metres: the player's height over 1.75 when there is one (so a character 1 tall walks 1.5/1.75 a second), else the scene's units. Interactions: {"op":"add_interaction","on":"collide","part":"p5","with":"p1","speed":1,"actions":[…]} runs when p1 hits p5 at 1 m/s or more ("with" left out: anything); {"on":"area","part":"p9","actions":[…]} when the player walks into area p9. Actions {"do":"push","part":"p5"|"player","dir":"${list(PUSH_DIRS)}"|[x,y,z],"speed":4} (a jump pad pushes the player up, a bumper away from it) and {"do":"restart","part":"player"} (back to where it started; no part: everything). A ball rolling down a ramp: the ramp a box turned 20–30° about x (solid as it is), the ball a sphere above its top, dynamic, bounce 0.3. A stack the player knocks over: boxes the same size stacked touching, each dynamic, shape box, mass 2–5. A small level: platforms, ramps and steps as they are (solid; steps no taller than 0.3 m so it walks up them), the character as the player, an area at the end with Tell the page or a state, and an area under a gap with restart player. Physics plays in Preview, Play and code copies, not in your check pictures: say what will happen.`;
}
