import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
} from 'three';
import {
  normalParticle,
  particleRules,
  particleWords,
} from '../../src/backend/model3d/particleKinds.js';
import { columnsOf, createSim } from '../../src/backend/model3d/particleSim.js';
import { createParticles } from '../../src/backend/model3d/particlePlay.js';
import { ensureIds } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';

function trisOf(g, at = [0, 0, 0]) {
  const pos = g.attributes.position;
  const idx = g.index;
  const out = [];
  for (let i = 0; i < (idx ? idx.count : pos.count); i++) {
    const v = idx ? idx.getX(i) : i;
    out.push(pos.getX(v) + at[0], pos.getY(v) + at[1], pos.getZ(v) + at[2]);
  }
  return out;
}
const spanAt = (C, x, z) => {
  const c =
    Math.floor((z - C.z0) / C.cell) * C.n + Math.floor((x - C.x0) / C.cell);
  return Array.from(C.ys.slice(C.starts[c], C.starts[c + 1])).map(
    (v) => Math.round(v * 1000) / 1000,
  );
};
const all = (sim) => {
  const out = [];
  sim.each((i, x, y, z, vx, vy, vz) => out.push({ x, y, z, vx, vy, vz }));
  return out;
};
const AT = (x, y, z) => () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

test('columns hold each part’s solid span, from above', () => {
  const C = columnsOf([
    ...trisOf(new BoxGeometry(2, 0.2, 2), [0, 1, 0]),
    ...trisOf(new BoxGeometry(1, 1, 1), [3, 0.5, 0]),
  ]);
  assert.deepEqual(spanAt(C, 0, 0), [0.9, 1.1]);
  assert.deepEqual(spanAt(C, 3, 0), [0, 1]);
  assert.deepEqual(spanAt(C, 1.6, 0), [], 'between them, nothing');
  const stack = columnsOf([
    ...trisOf(new BoxGeometry(1, 1, 1), [0, 0.5, 0]),
    ...trisOf(new BoxGeometry(1, 1, 1), [0, 2.5, 0]),
  ]);
  assert.deepEqual(spanAt(stack, 0, 0), [0, 1, 2, 3]);
  const lying = columnsOf(
    trisOf(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 1, 0)),
  );
  const [lo, hi] = spanAt(lying, 0, 0);
  assert.ok(hi === 1 && lo < 1 && lo > 0.9);
  assert.ok(
    Array.from(columnsOf(trisOf(new PlaneGeometry(2, 2))).ys).length === 0,
    'upright: no spans',
  );
  assert.equal(columnsOf([]), null);
});

test('snow lands on a table top and stays there; without hit it falls through to the floor', () => {
  const table = columnsOf(trisOf(new BoxGeometry(2, 0.2, 2), [0, 1, 0]));
  const snow = {
    preset: 'snow',
    area: [1.5, 0, 1.5],
    warm: false,
    rate: 0,
    burst: 300,
    run: 'once',
    life: 20,
    lifeVary: 0,
    swirl: 0,
    speedVary: 0,
    spread: 0,
    floor: true,
    bounce: 0,
  };
  const run = (hit) => {
    const sim = createSim(normalParticle({ ...snow, hit }), {
      matrix: AT(0, 3, 0),
      floor: () => 0,
      solids: () => table,
    });
    sim.begin(false);
    sim.steps(60 * 8);
    return all(sim);
  };
  const landed = run(true);
  assert.equal(landed.length, 300);
  assert.ok(
    landed.every((q) => Math.abs(q.y - 1.1) < 1e-6 && q.vy === 0),
    'on the top, still',
  );
  assert.ok(
    run(false).every((q) => q.y === 0),
    'through it, to the floor',
  );
});

test('what settles on a part stays there through a swirl, and falls when the part goes', () => {
  let under = columnsOf(trisOf(new BoxGeometry(4, 0.2, 4), [0, 1, 0]));
  const spec = normalParticle({
    preset: 'confetti',
    rate: 0,
    burst: 200,
    run: 'once',
    life: 30,
    lifeVary: 0,
    speed: 0,
    aim: 'down',
    spread: 0,
    bounce: 0,
    hit: true,
    floor: true,
  });
  const sim = createSim(spec, {
    matrix: AT(0, 2, 0),
    floor: () => 0,
    solids: () => under,
  });
  sim.begin(false);
  sim.steps(60 * 6);
  const landed = all(sim).filter((q) => Math.abs(q.y - 1.1) < 1e-6);
  assert.ok(landed.length > 150, `most on the top: ${landed.length}`);
  const at = JSON.stringify(landed.map((q) => [q.x, q.z]));
  sim.steps(60 * 6);
  assert.equal(
    JSON.stringify(
      all(sim)
        .filter((q) => Math.abs(q.y - 1.1) < 1e-6)
        .map((q) => [q.x, q.z]),
    ),
    at,
    'not one moved',
  );
  under = null;
  sim.steps(60 * 8);
  assert.ok(all(sim).every((q) => q.y === 0));
});

test('they bounce off a wall’s side and back off an underside', () => {
  const wall = columnsOf(trisOf(new BoxGeometry(0.4, 3, 4), [1.2, 1.5, 0]));
  const thrown = {
    look: 'dot',
    rate: 0,
    burst: 50,
    run: 'once',
    life: 10,
    lifeVary: 0,
    from: 'point',
    aim: 'forward',
    spread: 0,
    speed: 2,
    speedVary: 0,
    gravity: 0,
    swirl: 0,
    bounce: 0.5,
    hit: true,
  };
  const toX = () => [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1];
  const sim = createSim(normalParticle(thrown), {
    matrix: toX,
    solids: () => wall,
  });
  sim.begin(false);
  sim.steps(120);
  const list = all(sim);
  assert.equal(list.length, 50);
  assert.ok(
    list.every((q) => q.x < 1 && q.vx < 0),
    'turned back at its side, slower',
  );
  assert.ok(list.every((q) => Math.abs(q.vx + 1) < 0.05));

  const ceiling = columnsOf(trisOf(new BoxGeometry(10, 0.4, 10), [0, 2.2, 0]));
  const up = createSim(normalParticle({ ...thrown, aim: 'up' }), {
    matrix: AT(0, 1, 0),
    solids: () => ceiling,
  });
  up.begin(false);
  up.steps(120);
  assert.ok(
    all(up).every((q) => q.y <= 2 && q.vy < 0),
    'back down off its underside',
  );
});

test('those born inside a part go on through it', () => {
  const block = columnsOf(trisOf(new BoxGeometry(2, 2, 2), [0, 1, 0]));
  const sim = createSim(
    normalParticle({
      look: 'dot',
      rate: 0,
      burst: 20,
      run: 'once',
      life: 10,
      lifeVary: 0,
      from: 'point',
      aim: 'up',
      spread: 0,
      speed: 1,
      speedVary: 0,
      gravity: 0,
      swirl: 0,
      hit: true,
    }),
    { matrix: AT(0, 1, 0), solids: () => block },
  );
  sim.begin(false);
  sim.steps(180);
  assert.ok(
    all(sim).every((q) => q.y > 3.5),
    'out of its top and on',
  );
});

test('in the scene, they meet its parts as they stand, made again when one moves', () => {
  const root = new Group();
  const table = new Mesh(
    new BoxGeometry(2, 0.2, 2),
    new MeshStandardMaterial(),
  );
  table.position.set(0, 1, 0);
  const emitter = new Group();
  emitter.userData.emitter = { size: [1, 0, 1] };
  emitter.position.set(0, 3, 0);
  root.add(table, emitter);
  ensureIds(root);
  const scene = new Scene();
  scene.add(root);
  root.userData.fil = {
    particles: {
      [emitter.userData.fid]: normalParticle({
        preset: 'snow',
        area: [1, 0, 1],
        warm: false,
        rate: 0,
        burst: 100,
        run: 'once',
        life: 20,
        lifeVary: 0,
        swirl: 0,
        spread: 0,
        speedVary: 0,
        hit: true,
        bounce: 0,
        floor: false,
      }),
    },
  };
  const P = createParticles(root);
  P.start();
  for (let i = 0; i < 60 * 6; i++) P.tick(1 / 60);
  const id = emitter.userData.fid;
  const drawn = () => {
    const mesh = scene.getObjectByName(`Particles ${id}`);
    const a = mesh.geometry.attributes.iPos.array;
    return Array.from({ length: P.alive(id) }, (_, i) => [
      a[i * 3],
      a[i * 3 + 1],
      a[i * 3 + 2],
    ]);
  };
  const ys = drawn().map((q) => q[1]);
  assert.ok(
    ys.length === 100 && ys.every((y) => Math.abs(y - 1.1) < 1e-4),
    `on the table: ${ys.slice(0, 3)}`,
  );
  table.position.y = 0.5;
  table.updateMatrixWorld(true);
  const was = performance.now;
  performance.now = () => was.call(performance) + 5000;
  P.play(id, 'clear');
  P.play(id, 'play');
  for (let i = 0; i < 60 * 6; i++) P.tick(1 / 60);
  performance.now = was;
  const now = drawn().map((q) => q[1]);
  assert.ok(
    now.length === 100 && now.every((y) => Math.abs(y - 0.6) < 1e-4),
    `on the table where it is now: ${now.slice(0, 3)}`,
  );
  P.dispose();
});

test('hit is kept, said and taught', () => {
  const p = normalParticle({ preset: 'confetti', hit: true });
  assert.equal(p.hit, true);
  assert.equal(normalParticle({ preset: 'confetti' }).hit, false);
  assert.match(particleWords(p), /hitting the scene's parts \(bounce 0\.1\)/);
  assert.equal(
    cleanAgentOps(
      [{ op: 'set_particles', part: 'p1', hit: true }],
      new Set(['p1']),
    ).ops[0].particles.hit,
    true,
  );
  assert.match(
    particleRules(),
    /hit true: they meet the scene's parts as they stand/,
  );
});
