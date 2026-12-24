import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultPicture,
  emitterSize,
  normalParticle,
  normalPicture,
  packPicture,
  particleRules,
  particleWords,
  pictureCells,
  PICTURE_POINTS_MOST,
} from '../../src/backend/model3d/particleKinds.js';
import { createSim, linearOf } from '../../src/backend/model3d/particleSim.js';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { applyOps, byId, ensureIds } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';

function picture(w, h, paint) {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) rgba.set(paint(x, y), (y * w + x) * 4);
  return rgba;
}
const all = (sim) => {
  const out = [];
  sim.each((i, x, y, z, vx, vy, vz, s, rot, r, g, b, a) =>
    out.push({ x, y, z, r, g, b, a }),
  );
  return out;
};
const near = (a, b, d = 1e-3) => Math.abs(a - b) <= d;

test('a picture packs its shown pixels, its colours and its shape; see-through ones are left out', () => {
  const packed = packPicture(
    picture(20, 10, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 0])),
    20,
    10,
  );
  assert.equal(packed.aspect, 2);
  const cells = pictureCells(packed);
  assert.equal(cells.n, 100);
  for (let i = 0; i < cells.n; i++) {
    assert.ok(cells.x[i] < 0.5, 'only its left half');
    assert.deepEqual(
      [cells.rgb[i * 3], cells.rgb[i * 3 + 1], cells.rgb[i * 3 + 2]],
      [1, 0, 0],
    );
  }
  assert.equal(
    packPicture(
      picture(4, 4, () => [0, 0, 0, 0]),
      4,
      4,
    ),
    null,
  );
});

test('a logo on a plain background leaves the background out', () => {
  const logo = picture(30, 30, (x, y) =>
    x >= 10 && x < 20 && y >= 10 && y < 20
      ? [20, 200, 90, 255]
      : [252, 252, 250, 255],
  );
  const cells = pictureCells(packPicture(logo, 30, 30));
  assert.equal(cells.n, 100);
  assert.ok([...cells.x].every((x) => x > 0.3 && x < 0.7));
  const photo = picture(10, 10, (x, y) => [x * 25, y * 25, 100, 255]);
  assert.equal(pictureCells(packPicture(photo, 10, 10)).n, 100);
  assert.equal(
    pictureCells(
      packPicture(
        picture(6, 6, () => [9, 9, 9, 255]),
        6,
        6,
      ),
    ).n,
    36,
  );
});

test('a large picture keeps at most its share of points, the same ones each time', () => {
  const big = picture(160, 100, (x, y) => [x, y, 0, 255]);
  const a = packPicture(big, 160, 100);
  const b = packPicture(big, 160, 100);
  assert.equal(pictureCells(a).n, PICTURE_POINTS_MOST);
  assert.equal(a.points, b.points);
  assert.equal(pictureCells(packPicture(big, 160, 100, { most: 500 })).n, 500);
});

test('a picture as kept is checked: its points base64 and not too many, its shape in range', () => {
  const ok = packPicture(
    picture(4, 2, () => [9, 9, 9, 255]),
    4,
    2,
  );
  assert.deepEqual(
    normalPicture({
      ...ok,
      name: 'Logo.png',
      src: 'facet:asset/abc',
      aspect: 99,
    }),
    { name: 'Logo.png', src: 'facet:asset/abc', aspect: 20, points: ok.points },
  );
  assert.equal(normalPicture({ points: 'not base64!' }), null);
  assert.equal(normalPicture({ points: 'A'.repeat(40000) }), null);
  assert.equal(
    normalPicture('Logo.png'),
    null,
    'a name alone is for the editor to read first',
  );
  assert.equal(normalPicture(null), null);
});

test('the Picture preset leaves from a picture in its colours and comes back; a picture given is kept, null takes it off', () => {
  const p = normalParticle({ preset: 'picture' });
  assert.equal(p.from, 'picture');
  assert.equal(p.colorBy, 'picture');
  assert.equal(p.home, 3);
  assert.equal(p.picture, undefined);
  assert.match(
    particleWords(p),
    /from a picture \(none given yet: a heart shows\), each pulled back to where it left \(home 3\)/,
  );
  const logo = {
    name: 'Logo',
    ...packPicture(
      picture(8, 4, () => [255, 255, 0, 255]),
      8,
      4,
    ),
  };
  const given = normalParticle({ picture: logo }, p);
  assert.equal(given.picture.name, 'Logo');
  assert.match(
    particleWords(given),
    /in its picture’s colours, .*from the picture Logo/,
  );
  assert.equal(
    normalParticle({ rate: 900 }, given).picture.points,
    logo.points,
  );
  assert.equal(normalParticle({ picture: null }, given).picture, undefined);
  assert.deepEqual(emitterSize({ ...given, area: [4, 0, 0] }), [4, 2, 0.024]);
});

test('each particle leaves from a pixel of the picture, upright on the emitter, in that pixel’s colour', () => {
  const pic = {
    name: 'Flag',
    ...packPicture(
      picture(20, 10, (x, y) => (y < 5 ? [255, 0, 0, 255] : [0, 0, 255, 255])),
      20,
      10,
    ),
  };
  const spec = normalParticle({
    preset: 'picture',
    picture: pic,
    speed: 0,
    swirl: 0,
    home: 0,
    burst: 400,
    rate: 0,
    run: 'once',
    life: 5,
    fadeIn: 0,
    fadeOut: 0,
  });
  const sim = createSim(spec);
  sim.begin(false);
  sim.steps(1);
  const list = all(sim);
  assert.equal(list.length, 400);
  const red = linearOf('#ff0000');
  const blue = linearOf('#0000ff');
  for (const q of list) {
    assert.ok(
      Math.abs(q.x) <= 1 && Math.abs(q.y) <= 0.5 && near(q.z, 0),
      'on the picture',
    );
    const want = q.y > 0 ? red : blue;
    assert.deepEqual(
      [q.r, q.g, q.b].map((v) => Math.round(v * 1000)),
      want.map((v) => Math.round(v * 1000)),
      `at y ${q.y}`,
    );
  }
  const plain = createSim({ ...spec, colorBy: 'life', colors: ['#00ff00'] });
  plain.begin(false);
  plain.steps(1);
  assert.ok(all(plain).every((q) => q.g > 0.9 && q.r === 0));
});

test('with no picture given a heart shows', () => {
  const heart = defaultPicture();
  assert.ok(pictureCells(heart).n > 500);
  const sim = createSim(
    normalParticle({ preset: 'picture', rate: 0, burst: 300, run: 'once' }),
  );
  sim.begin(false);
  sim.steps(1);
  assert.equal(all(sim).length, 300);
});

test('home pulls each back to where it left: a burst flies apart and comes together again', () => {
  const pic = {
    name: 'Dot',
    ...packPicture(
      picture(10, 10, () => [255, 255, 255, 255]),
      10,
      10,
    ),
  };
  const base = {
    preset: 'picture',
    picture: pic,
    area: [0.01, 0, 0],
    rate: 0,
    burst: 200,
    run: 'once',
    life: 30,
    lifeVary: 0,
    aim: 'any',
    speed: 3,
    speedVary: 0,
    swirl: 0,
    drag: 0,
  };
  const spread = (sim) =>
    Math.max(...all(sim).map((q) => Math.hypot(q.x, q.y, q.z)));
  const free = createSim(normalParticle({ ...base, home: 0 }));
  const held = createSim(normalParticle({ ...base, home: 3 }));
  for (const s of [free, held]) {
    s.begin(false);
    s.steps(20);
  }
  assert.ok(
    spread(held) > 0.3 && spread(free) > 0.8,
    `${spread(held)} ${spread(free)}`,
  );
  for (const s of [free, held]) s.steps(240);
  assert.ok(spread(free) > 10);
  assert.ok(spread(held) < 0.02, `back where they left: ${spread(held)}`);
});

test('Add › Particles › Picture stands it upright in front of the model, its foot off the floor', () => {
  const root = new Group();
  const table = new Mesh(
    new BoxGeometry(4, 2, 2).translate(0, 1, 0),
    new MeshStandardMaterial(),
  );
  root.add(table);
  ensureIds(root);
  new Scene().add(root);
  const step = applyOps({ root }, [
    { t: 'addParticles', preset: 'picture', unit: 1 },
  ]);
  const mark = byId(root, step.ids[0]);
  assert.ok(mark.position.z >= 1 + 0.5, `in front: ${mark.position.z}`);
  assert.equal(mark.position.x, 0);
  assert.ok(
    mark.position.y - 1 >= 0,
    'its foot (1 below its middle, 2 tall) off the floor',
  );
});

test('the agent names a library picture, takes one off, and is told how', () => {
  const ids = new Set(['p1']);
  const [op] = cleanAgentOps(
    [
      {
        op: 'set_particles',
        part: 'p1',
        preset: 'picture',
        picture: 'logo.png',
        home: 4,
      },
    ],
    ids,
  ).ops;
  assert.deepEqual(op, {
    t: 'particles',
    id: 'p1',
    particles: { preset: 'picture', home: 4, picture: 'logo.png' },
  });
  assert.equal(
    cleanAgentOps([{ op: 'set_particles', part: 'p1', picture: 'none' }], ids)
      .ops[0].particles.picture,
    null,
  );
  const rules = particleRules();
  assert.match(
    rules,
    /from picture: each leaves from one of a picture's pixels/,
  );
  assert.match(rules, /home 0–12 pulls each back to where it left/);
});
