import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
} from 'three';
import {
  PRINT_GAP,
  printCheck,
  printInput,
  printLines,
  printWords,
} from '../../src/backend/model3d/printCheck.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

const now = () => Promise.resolve();
const mat = new MeshBasicMaterial();
function model(...parts) {
  const root = new Group();
  for (const [g, name, { at = [0, 0, 0], scale = null } = {}] of parts) {
    const m = new Mesh(g, mat);
    m.name = name;
    m.position.set(...at);
    if (scale) m.scale.set(...scale);
    root.add(m);
  }
  return root;
}
const box = (w = 2, h = 2, d = 2) =>
  new BoxGeometry(w, h, d).translate(0, h / 2, 0);
const check = (root, opts = {}) =>
  printCheck(printInput(root), { tick: now, ...opts });
function edited(g, { drop = [], turn = [] } = {}) {
  const ids = Array.from(g.index.array);
  const out = [];
  for (let t = 0; t < ids.length / 3; t++) {
    if (drop.includes(t)) continue;
    const [a, b, c] = ids.slice(t * 3, t * 3 + 3);
    out.push(...(turn === 'all' || turn.includes(t) ? [a, c, b] : [a, b, c]));
  }
  const copy = g.clone();
  copy.setIndex(new BufferAttribute(new Uint32Array(out), 1));
  return copy;
}

test('a closed box is ready: its size in millimetres at the height asked, its material', async () => {
  const r = await check(model([box(), 'Box']), { height: 100 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.size, [100, 100, 100]);
  assert.equal(r.volume, 1000);
  assert.equal(r.parts, 1);
  assert.equal(
    r.holes.count + r.flipped.count + r.thin.count + r.floating.count,
    0,
  );
  assert.match(
    printWords(r),
    /^100 × 100 × 100 mm, about 1000 cm³ of material: ready to print/,
  );
  assert.equal(
    (await check(model([box(), 'Box']), { height: 50 })).volume,
    125,
  );
});

test('a sphere is closed though its points repeat along its seam and at its poles', async () => {
  const r = await check(
    model([new SphereGeometry(1, 32, 16).translate(0, 1, 0), 'Ball']),
  );
  assert.equal(r.ok, true);
  assert.equal(r.triangles, 32 * 16 * 2 - 64);
  assert.ok(Math.abs(r.volume - ((4 / 3) * Math.PI * 50 ** 3) / 1000) < 20);
});

test('a hole is its open edges, in a loop, on the part that has it', async () => {
  const r = await check(model([edited(box(), { drop: [4, 5] }), 'Cup']));
  assert.equal(r.ok, false);
  assert.equal(r.holes.count, 1);
  assert.equal(r.holes.edges, 4);
  assert.deepEqual(r.holes.names, ['Cup']);
  assert.equal(r.holes.lines.length, 4 * 6);
  assert.equal(r.volume, null);
  assert.equal(printLines(r)[0].words, '1 hole, 4 open edges (Cup)');
});

test('a face wound against its neighbours faces in; a box wound all the wrong way is inside out', async () => {
  for (const one of [0, 7]) {
    const r = await check(model([edited(box(), { turn: [one] }), 'Box']));
    assert.equal(r.flipped.count, 1, `triangle ${one}`);
    assert.equal(r.flipped.tris.length, 9);
    assert.equal(r.holes.count, 0);
  }
  const r = await check(model([edited(box(), { turn: 'all' }), 'Box']));
  assert.equal(r.flipped.count, 12);
  assert.deepEqual(r.flipped.inside, ['Box']);
  assert.equal(printLines(r)[1].words, 'Box is inside out');
  assert.equal(r.volume, 1000);
});

test('a mirrored part keeps facing out', async () => {
  const r = await check(model([box(), 'Box', { scale: [-1, 1, 1] }]));
  assert.equal(r.ok, true);
});

test('a wall thinner than the printer makes well is found, with how thin and where', async () => {
  const fin = model(
    [box(2, 2, 2), 'Body'],
    [box(0.01, 1, 1), 'Fin', { at: [1.005, 0.5, 0] }],
  );
  const r = await check(fin, { height: 100 });
  assert.equal(r.thin.count > 0, true);
  assert.equal(r.thin.least, 0.5);
  assert.equal(r.thin.at, 'Fin');
  assert.deepEqual(r.thin.names, ['Fin']);
  assert.match(
    printLines(r)[2].words,
    /faces on walls under 0\.8 mm, the thinnest 0\.5 mm on Fin$/,
  );
  assert.equal(
    (await check(fin, { height: 100, printer: 'resin' })).thin.count,
    0,
  );
  assert.equal((await check(fin, { height: 200 })).thin.count, 0);
});

test('a surface with nothing behind it has no thickness', async () => {
  const card = new PlaneGeometry(2, 2).translate(0, 1, 0);
  const r = await check(model([card, 'Card']));
  assert.deepEqual(r.thin.sheets, ['Card']);
  assert.equal(r.thin.walls, 0);
  assert.equal(r.thin.least, null);
  assert.equal(r.thin.count, 2);
  assert.equal(r.holes.count, 1);
  assert.equal(printLines(r)[2].words, 'Card is a surface with no thickness');
});

test('an open part wound inside out still has its thickness: its in is looked for both ways', async () => {
  const r = await check(
    model([edited(box(), { drop: [4, 5], turn: 'all' }), 'Cup']),
  );
  assert.deepEqual(r.thin.sheets, []);
  assert.equal(r.thin.count, 0);
  assert.equal(r.holes.count, 1);
});

test('surfaces with no thickness and walls too thin are both said', async () => {
  const r = await check(
    model(
      [box(2, 2, 2), 'Body'],
      [box(0.01, 1, 1), 'Fin', { at: [1.005, 0.5, 0] }],
      [new PlaneGeometry(1, 1).translate(0, 0.5, 1.2), 'Card'],
    ),
  );
  assert.equal(r.thin.least, 0.5);
  assert.equal(r.thin.at, 'Fin');
  assert.match(
    printLines(r)[2].words,
    /^Card is a surface with no thickness; \d+ faces on walls under 0\.8 mm, the thinnest 0\.5 mm on Fin$/,
  );
});

test('a part touching nothing that reaches the bed floats; one resting on another, or inside it, does not', async () => {
  const floats = await check(
    model([box(2, 1, 2), 'Base'], [box(1, 1, 1), 'Hat', { at: [0, 1.5, 0] }]),
  );
  assert.equal(floats.floating.count, 1);
  assert.deepEqual(floats.floating.names, ['Hat']);
  assert.equal(floats.floating.tris.length, 12 * 9);
  assert.match(
    printWords(floats),
    /1 part touching nothing that reaches the bed \(Hat\)/,
  );
  for (const y of [1, 0.8, 1 + (PRINT_GAP * 0.5) / 50])
    assert.equal(
      (
        await check(
          model(
            [box(2, 1, 2), 'Base'],
            [box(1, 1, 1), 'Hat', { at: [0, y, 0] }],
          ),
        )
      ).floating.count,
      0,
      `at ${y}`,
    );
  assert.equal(
    (
      await check(
        model(
          [box(2, 2, 2), 'Head'],
          [box(0.4, 0.4, 0.4), 'Eye', { at: [0, 0.8, 0] }],
        ),
      )
    ).floating.count,
    0,
  );
  const chain = model(
    [box(1, 1, 1), 'A'],
    [box(1, 1, 1), 'B', { at: [0, 1, 0] }],
    [box(1, 1, 1), 'C', { at: [0, 2, 0] }],
  );
  assert.equal((await check(chain)).floating.count, 0);
});

test('nothing showing: nothing to print', async () => {
  const r = await check(model());
  assert.equal(r.empty, true);
  assert.equal(printWords(r), 'there’s nothing to print: no part shows');
  const root = model([box(), 'Box']);
  root.children[0].visible = false;
  assert.equal((await check(root)).empty, true);
});

test("the agent's print_check is checked and taught", () => {
  const ids = new Set(['p1']);
  assert.deepEqual(
    cleanAgentOps([{ op: 'print_check', height: 150, printer: 'resin' }], ids)
      .printCheck,
    { height: 150, printer: 'resin' },
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'print_check', height: 1e6, printer: 'clay' }], ids)
      .printCheck,
    { height: 2000 },
  );
  assert.deepEqual(cleanAgentOps([{ op: 'print_check' }], ids).printCheck, {
    height: 100,
  });
  assert.equal(
    cleanAgentOps([{ op: 'fit_budget', for: 'web' }], ids).printCheck,
    undefined,
  );
  assert.match(
    model3dRules(),
    /"op":"print_check","height":100,"printer":"filament\|resin"/,
  );
});
