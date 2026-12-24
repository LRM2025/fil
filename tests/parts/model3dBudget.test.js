import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone,
  BufferAttribute,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  TorusKnotGeometry,
} from 'three';
import {
  detailReady,
  simplifyGeometry,
} from '../../src/backend/model3d/detail.js';
import {
  budgetWords,
  faceIn,
  fitShares,
  fitStep,
  FLOOR,
  headOf,
  mapWords,
  shrinkMaps,
} from '../../src/backend/model3d/budget.js';
import { BUDGETS } from '../../src/backend/model3d/look.js';
import { applyOp, applyOps } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

await detailReady();
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const sum = (list) => list.reduce((s, v) => s + v, 0);

test('a budget is shared out half by triangles, half by surface: the densest lose most, none goes under its floor', () => {
  const items = [
    { tris: 60000, area: 1, copies: 1 },
    { tris: 30000, area: 9, copies: 1 },
    { tris: 2000, area: 0.01, copies: 1 },
  ];
  const keep = fitShares(items, 20000);
  assert.ok(Math.abs(sum(keep) - 20000) <= 3, `${sum(keep)}`);
  assert.ok(keep[0] / 60000 < keep[1] / 30000, keep.join());
  assert.ok(keep[2] >= FLOOR);
  assert.deepEqual(fitShares(items, 1e6), [60000, 30000, 2000]);
  const capped = fitShares(
    [
      { tris: 500, area: 50, copies: 1 },
      { tris: 100000, area: 1, copies: 1 },
    ],
    50000,
  );
  assert.equal(capped[0], 500);
  assert.ok(Math.abs(capped[1] - 49500) <= 2, `${capped[1]}`);
  const copies = fitShares(
    [
      { tris: 1000, area: 1, copies: 100 },
      { tris: 100000, area: 100, copies: 1 },
    ],
    20000,
  );
  assert.ok(
    Math.abs(copies[0] * 100 + copies[1] - 20000) <= 100,
    copies.join(),
  );
  const many = Array.from({ length: 50 }, () => ({
    tris: 1000,
    area: 1,
    copies: 1,
  }));
  assert.ok(fitShares(many, 1000).every((k) => k === FLOOR));
});

test('a focus keeps more of the triangles near it', () => {
  const g = new TorusKnotGeometry(1, 0.3, 300, 40);
  const near = (out) => {
    let n = 0;
    const p = out.attributes.position;
    for (let i = 0; i < out.index.count; i += 3)
      if (p.getX(out.index.getX(i)) > 0.6) n++;
    return n;
  };
  const plain = simplifyGeometry(g, { target: 2000 });
  const kept = simplifyGeometry(g, {
    target: 2000,
    focus: { center: [1.2, 0, 0], radius: 0.6, scale: 3 },
    shading: 0.5,
  });
  assert.ok(Math.abs(tris(kept) - 2000) < 60, `${tris(kept)}`);
  assert.ok(near(kept) > near(plain) * 1.3, `${near(kept)} vs ${near(plain)}`);
  const was = new Set();
  for (let i = 0; i < g.attributes.position.count; i++)
    was.add(
      [0, 1, 2].map((k) => g.attributes.position.getComponent(i, k)).join(),
    );
  for (let i = 0; i < kept.attributes.position.count; i += 7)
    assert.ok(
      was.has(
        [0, 1, 2]
          .map((k) => kept.attributes.position.getComponent(i, k))
          .join(),
      ),
    );
});

function character() {
  const g = new SphereGeometry(1, 192, 128);
  g.scale(0.4, 1, 0.4);
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    si[i * 4] = g.attributes.position.getY(i) > 0.75 ? 1 : 0;
    sw[i * 4] = 1;
  }
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  const hips = new Bone();
  hips.name = 'Hips';
  const head = new Bone();
  head.name = 'Head';
  head.position.y = 0.8;
  hips.add(head);
  const m = new SkinnedMesh(g, new MeshStandardMaterial());
  m.add(hips);
  m.bind(new Skeleton([hips, head]));
  return m;
}

test("a character's head is found in its own points, and kept in more detail as it's fitted", () => {
  const m = character();
  const h = headOf(m);
  assert.ok(
    h && h.center[1] > 0.8 && h.radius > 0.1 && h.radius < 0.5,
    JSON.stringify(h),
  );
  const root = new Scene();
  m.userData.fid = 'p1';
  root.add(m);
  const was = m.geometry;
  const before = tris(was);
  assert.ok(before > BUDGETS.mobile.triangles);
  const step = applyOp({ root }, { t: 'fit', for: 'mobile' });
  assert.match(
    step.fact,
    /^Fitted for a mobile game: .*its head kept in more detail than the rest/,
  );
  const top = (g) => {
    let k = 0;
    for (let i = 0; i < g.index.count; i += 3)
      if (g.attributes.position.getY(g.index.getX(i)) > 0.75) k++;
    return k;
  };
  const plain = simplifyGeometry(was, { target: tris(m.geometry) });
  assert.ok(
    top(m.geometry) > top(plain) * 1.25,
    `${top(m.geometry)} vs ${top(plain)}`,
  );
  step.undo();
  assert.equal(m.geometry, was);
});

test("a character's face is kept in more detail again than the rest of its head", () => {
  const m = character();
  const root = new Scene();
  m.userData.fid = 'p1';
  root.add(m);
  root.updateMatrixWorld(true);
  const face = { nose: [0, 0.86, 0.2], eyes: 0.9, chin: 0.8, faceWide: 0.16 };
  const at = faceIn(m, face, [0, 1]);
  assert.ok(
    at &&
      at.center[2] > 0.1 &&
      at.center[1] > 0.82 &&
      at.center[1] < 0.9 &&
      at.radius > 0.09 &&
      at.radius < 0.11,
    JSON.stringify(at),
  );
  root.position.set(3, 0, 0);
  root.scale.setScalar(2);
  root.updateMatrixWorld(true);
  const moved = faceIn(
    m,
    { nose: [3, 1.72, 0.4], eyes: 1.8, chin: 1.6, faceWide: 0.32 },
    [0, 1],
  );
  moved.center.forEach((v, i) =>
    assert.ok(Math.abs(v - at.center[i]) < 1e-6, JSON.stringify(moved)),
  );
  assert.ok(Math.abs(moved.radius - at.radius) < 1e-6);
  root.position.set(0, 0, 0);
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  assert.equal(faceIn(m, {}, [0, 1]), null);
  const front = (g) => {
    let k = 0;
    const p = g.attributes.position;
    for (let i = 0; i < g.index.count; i += 3)
      if (p.getY(g.index.getX(i)) > 0.78 && p.getZ(g.index.getX(i)) > 0.1) k++;
    return k;
  };
  const was = m.geometry;
  const alone = fitStep(root, 'mobile');
  const headOnly = m.geometry;
  alone.undo();
  const step = fitStep(root, 'mobile', {
    face: () => face,
    facing: () => [0, 1],
  });
  assert.equal(step.face, true);
  assert.match(
    step.fact,
    /its head, and its face most, kept in more detail than the rest/,
  );
  assert.ok(
    front(m.geometry) > front(headOnly) * 1.2,
    `${front(m.geometry)} vs ${front(headOnly)}`,
  );
  step.undo();
  assert.equal(m.geometry, was);
});

test('the fit op brings the whole model within a target, as one step, and says what changed', () => {
  const root = new Scene();
  const big = new Mesh(
    new TorusKnotGeometry(1, 0.3, 600, 64),
    new MeshStandardMaterial(),
  );
  const eye = new Mesh(
    new SphereGeometry(0.05, 12, 8),
    new MeshStandardMaterial(),
  );
  big.userData.fid = 'p1';
  eye.userData.fid = 'p2';
  root.add(big, eye);
  const was = [big.geometry, eye.geometry];
  const before = tris(big.geometry) + tris(eye.geometry);
  assert.ok(before > BUDGETS.mobile.triangles);
  const step = applyOps({ root }, [{ t: 'fit', for: 'mobile' }]);
  const after = tris(big.geometry) + tris(eye.geometry);
  assert.ok(after <= BUDGETS.mobile.triangles * 1.02, `${after}`);
  assert.ok(tris(eye.geometry) >= Math.min(FLOOR, tris(was[1])));
  assert.match(
    step.facts[0],
    new RegExp(`${before.toLocaleString('en-US')} → `),
  );
  step.undo();
  assert.deepEqual([big.geometry, eye.geometry], was);
  step.redo();
  assert.notEqual(big.geometry, was[0]);
  const again = applyOps({ root }, [{ t: 'fit', for: 'film' }]);
  assert.equal(again.count, 0);
  assert.match(
    again.skipped[0].why,
    /within the budget for film and renders already/,
  );
  assert.match(
    applyOps({ root }, [{ t: 'fit', for: 'phone' }]).skipped[0].why,
    /no target phone/,
  );
});

test("maps are shrunk in place only where they can be drawn; what can't is said", () => {
  const root = new Scene();
  const tex = new DataTexture(new Uint8Array(4096 * 2 * 4), 4096, 2);
  const m = new Mesh(
    new SphereGeometry(),
    new MeshStandardMaterial({ map: tex }),
  );
  root.add(m);
  const made = shrinkMaps(root, 2048);
  assert.equal(made.redo, null);
  assert.equal(made.kept[0].why, 'unseen');
  assert.equal(tex.image.width, 4096);
  assert.deepEqual(
    mapWords({
      shrunk: [
        { words: ['colour'], from: 4096, to: 2048 },
        { words: ['normal'], from: 4096, to: 2048 },
      ],
      kept: [{ words: ['colour'], size: 4096, why: 'compressed' }],
    }),
    [
      'its colour and normal maps 4,096 → 2,048 px',
      'a compressed (KTX2) texture stays as it is: Export › For the web makes them smaller',
    ],
  );
});

test("the agent's fit_budget is checked, taught, and the scene says where the model stands", () => {
  const ids = new Set(['p1']);
  assert.deepEqual(
    cleanAgentOps(
      [
        { op: 'fit_budget', for: 'web' },
        { op: 'fit_budget', for: 'phone' },
        { op: 'fit_budget' },
      ],
      ids,
    ).ops,
    [{ t: 'fit', for: 'web' }],
  );
  const rules = model3dRules();
  assert.match(rules, /"op":"fit_budget","for":"mobile\|web\|game\|film"/);
  assert.match(
    rules,
    /mobile: mobile game, 20,000 triangles and textures up to 1,024 px/,
  );
  assert.equal(
    budgetWords({ triangles: 149917, textures: 3, maxTexture: 4096 }, 'web'),
    'Web page: 149,917 of 100,000 triangles, 49,917 over, its largest texture 4,096 of 2,048 px; over the guide (fit_budget brings it within)',
  );
  assert.equal(
    budgetWords({ triangles: 9000, textures: 0, maxTexture: 0 }, 'mobile'),
    'Mobile game: 9,000 of 20,000 triangles; within the guide',
  );
});
