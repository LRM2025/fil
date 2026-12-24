import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  BufferAttribute,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SphereGeometry,
} from 'three';
import {
  detailReady,
  MAX_TRIANGLES,
  simplifyGeometry,
  subdivideGeometry,
} from '../../src/backend/model3d/detail.js';
import {
  FINISHES,
  finishValues,
  needsPhysical,
  PHYSICAL,
} from '../../src/backend/model3d/finishes.js';
import { EXPORTS } from '../../src/backend/model3d/formats.js';
import { exportFor } from '../../src/backend/model3d/exports.js';
import { applyOp, summarize } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dOfReply, model3dRules } from '../../server/model3dChat.js';

await detailReady();
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function carrier() {
  const g = new SphereGeometry(1, 48, 32);
  const n = g.attributes.position.count;
  const uv = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = Math.round(g.attributes.uv.getX(i) * 32767);
    uv[i * 2 + 1] = Math.round(g.attributes.uv.getY(i) * 32767);
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2, true));
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = g.attributes.position.getY(i);
    si.set([0, 1, 2, 0], i * 4);
    sw.set([(y + 1) / 2, (1 - y) / 2, 0, 0], i * 4);
  }
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  g.morphAttributes.position = [
    new Float32BufferAttribute(new Float32Array(n * 3).fill(0.1), 3),
  ];
  const half = Math.floor(g.index.count / 6) * 3;
  g.addGroup(0, half, 0);
  g.addGroup(half, g.index.count - half, 1);
  return g;
}

test('Simplify keeps a share of the triangles, and every attribute, group and blend shape with the points kept', () => {
  const g = carrier();
  const out = simplifyGeometry(g, { keep: 0.25 });
  assert.ok(
    Math.abs(tris(out) / tris(g) - 0.25) < 0.05,
    `${tris(out)} of ${tris(g)}`,
  );
  assert.deepEqual(
    Object.keys(out.attributes).sort(),
    Object.keys(g.attributes).sort(),
  );
  for (const k of Object.keys(g.attributes)) {
    assert.equal(out.attributes[k].itemSize, g.attributes[k].itemSize, k);
    assert.equal(
      out.attributes[k].array.constructor,
      g.attributes[k].array.constructor,
      k,
    );
    assert.equal(out.attributes[k].normalized, g.attributes[k].normalized, k);
  }
  assert.ok(out.attributes.position.count < g.attributes.position.count);
  assert.ok(Math.max(...out.index.array) < out.attributes.position.count);
  assert.equal(
    out.morphAttributes.position[0].count,
    out.attributes.position.count,
  );
  assert.equal(out.groups.length, 2);
  assert.equal(out.groups[0].start + out.groups[0].count, out.groups[1].start);
  assert.equal(out.groups[1].start + out.groups[1].count, out.index.count);
  assert.deepEqual(
    out.groups.map((x) => x.materialIndex),
    [0, 1],
  );
  const p = out.attributes.position;
  const at = new Map();
  for (let i = 0; i < g.attributes.position.count; i++)
    at.set(
      `${g.attributes.position.getX(i)},${g.attributes.position.getY(i)},${g.attributes.position.getZ(i)},${g.attributes.uv.array[i * 2]}`,
      i,
    );
  for (let i = 0; i < p.count; i += 37) {
    const j = at.get(
      `${p.getX(i)},${p.getY(i)},${p.getZ(i)},${out.attributes.uv.array[i * 2]}`,
    );
    assert.ok(j !== undefined);
    assert.equal(
      out.attributes.skinWeight.getX(i),
      g.attributes.skinWeight.getX(j),
    );
  }
  assert.ok(Math.abs(tris(simplifyGeometry(g, { target: 400 })) - 400) < 40);
});

test('Subdivide splits each triangle in four; flat keeps its shape, smooth rounds it without opening a seam', () => {
  const plane = new PlaneGeometry(2, 2, 3, 3);
  const flat = subdivideGeometry(plane, { smooth: false });
  assert.equal(tris(flat), tris(plane) * 4);
  for (let i = 0; i < flat.attributes.position.count; i++)
    assert.equal(flat.attributes.position.getZ(i), 0);
  const box = new BoxGeometry(1, 1, 1);
  const round = subdivideGeometry(box, { smooth: true });
  assert.equal(tris(round), 48);
  const at = new Set();
  const p = round.attributes.position;
  for (let i = 0; i < p.count; i++)
    at.add([p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join());
  assert.equal(at.size, 26);
  for (let i = 0; i < box.attributes.position.count; i++)
    assert.ok(
      Math.max(Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i))) <
        0.45,
    );
  const nAt = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join();
    const n = [
      round.attributes.normal.getX(i),
      round.attributes.normal.getY(i),
      round.attributes.normal.getZ(i),
    ]
      .map((v) => v.toFixed(4))
      .join();
    if (nAt.has(k)) assert.equal(nAt.get(k), n);
    else nAt.set(k, n);
  }
});

test('Subdivide gives each new point the skin of its edge, at most four bones summing to one, and keeps groups and blend shapes', () => {
  const g = carrier();
  const out = subdivideGeometry(g, { smooth: true });
  assert.equal(tris(out), tris(g) * 4);
  const w = out.attributes.skinWeight;
  for (let i = 0; i < w.count; i++) {
    const s = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i);
    assert.ok(Math.abs(s - 1) < 1e-5, `weights at ${i} sum to ${s}`);
  }
  assert.equal(out.groups.length, 2);
  assert.equal(out.groups[1].start + out.groups[1].count, out.index.count);
  assert.equal(
    out.morphAttributes.position[0].count,
    out.attributes.position.count,
  );
  assert.equal(out.attributes.uv.normalized, true);
  assert.throws(
    () => subdivideGeometry(new SphereGeometry(1, 800, 700)),
    /Simplify it first/,
  );
  assert.equal(MAX_TRIANGLES, 2_000_000);
});

test('the simplify and subdivide ops change a part or the whole model as one step, a shared mesh once', () => {
  const root = new Scene();
  const shared = new SphereGeometry(1, 32, 16);
  const a = new Mesh(shared, new MeshStandardMaterial());
  const b = new Mesh(shared, new MeshStandardMaterial());
  const c = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  a.userData.fid = 'p1';
  b.userData.fid = 'p2';
  c.userData.fid = 'p3';
  root.add(a, b, c);
  const step = applyOp({ root }, { t: 'simplify', id: 'all', keep: 0.5 });
  assert.equal(a.geometry, b.geometry);
  assert.ok(tris(a.geometry) < tris(shared));
  step.undo();
  assert.equal(a.geometry, shared);
  step.redo();
  assert.notEqual(a.geometry, shared);
  const sub = applyOp({ root }, { t: 'subdivide', id: 'p3', smooth: false });
  assert.equal(tris(c.geometry), 48);
  sub.undo();
  assert.equal(tris(c.geometry), 12);
});

test('a finish makes a part physical (clearcoat, glass…), the next one sets the rest back, undo brings the plain material back', () => {
  const root = new Scene();
  const m = new Mesh(
    new BoxGeometry(),
    new MeshStandardMaterial({ color: '#ff0000' }),
  );
  m.userData.fid = 'p1';
  root.add(m);
  const plain = m.material;
  const glass = applyOp({ root }, { t: 'mat', id: 'p1', finish: 'glass' });
  assert.ok(m.material.isMeshPhysicalMaterial);
  assert.equal(m.material.transmission, 1);
  assert.equal(m.material.defines.PHYSICAL, '');
  applyOp({ root }, { t: 'mat', id: 'p1', finish: 'carpaint' });
  assert.equal(m.material.transmission, 0);
  assert.equal(m.material.clearcoat, 1);
  applyOp({ root }, { t: 'mat', id: 'p1', finish: 'rubber', color: '#334455' });
  assert.equal(m.material.clearcoat, 0);
  assert.equal(m.material.color.getHexString(), '334455');
  assert.deepEqual(summarize(root).parts[0].material.clearcoat, undefined);
  applyOp({ root }, { t: 'mat', id: 'p1', sheen: 0.6, sheenColor: '#ff00ff' });
  assert.equal(summarize(root).parts[0].material.sheen, 0.6);
  glass.undo();
  assert.equal(m.material, plain);
  assert.ok(!plain.isMeshPhysicalMaterial);
  for (const k of Object.keys(FINISHES)) {
    const v = finishValues(k);
    for (const p of Object.keys(PHYSICAL))
      assert.equal(typeof v[p], 'number', `${k}.${p}`);
    assert.equal(v.emissive === '#000000', k !== 'neon', k);
  }
  assert.equal(needsPhysical(finishValues('gold')), false);
  assert.equal(needsPhysical(finishValues('velvet')), true);
});

test("the agent's detail, finish and export commands are checked", () => {
  const ids = new Set(['p1']);
  const out = cleanAgentOps(
    [
      { op: 'simplify', part: 'all', triangles: 20000 },
      { op: 'simplify', part: 'p1', keep: 7 },
      { op: 'simplify', part: 'p9', keep: 0.5 },
      { op: 'subdivide', part: 'p1', smooth: false },
      { op: 'material', part: 'p1', finish: 'pearl', clearcoat: 3, ior: 0.5 },
      { op: 'material', part: 'p1', finish: 'unobtanium' },
      { op: 'export', preset: 'print', height: 9999 },
    ],
    ids,
  );
  assert.deepEqual(out.ops, [
    { t: 'simplify', id: 'all', target: 20000 },
    { t: 'simplify', id: 'p1', keep: 1 },
    { t: 'subdivide', id: 'p1', smooth: false },
    { t: 'mat', id: 'p1', finish: 'pearl', clearcoat: 1, ior: 1 },
  ]);
  assert.deepEqual(out.export, { preset: 'print', height: 2000 });
  assert.deepEqual(
    cleanAgentOps([{ op: 'export', preset: 'fbx' }], ids).export,
    { preset: 'fbx' },
  );
  assert.equal(
    cleanAgentOps([{ op: 'export', preset: 'maya' }], ids).export,
    undefined,
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'export', preset: 'web', height: 50 }], ids).export,
    { preset: 'web' },
  );
  const e = model3dOfReply(
    {
      to: 2,
      summary: '',
      commands: '[{"op":"export","preset":"ar"}]',
      code: [],
    },
    { node: 'n1', ids },
  );
  assert.deepEqual(e.export, { preset: 'ar' });
  const rules = model3dRules(2);
  for (const s of [
    '"op":"simplify"',
    '"op":"subdivide"',
    '"op":"export"',
    '"finish":"gold|chrome',
    '"clearcoat" 0–1',
    'game: For a game engine',
  ])
    assert.ok(rules.includes(s), s);
  assert.deepEqual(Object.keys(EXPORTS), [
    'glb',
    'web',
    'game',
    'ar',
    'print',
    'obj',
    'fbx',
    'vrm',
  ]);
});

test('the print export is an STL standing on the bed, Z up, as tall as asked in millimetres', async () => {
  const root = new Scene();
  const m = new Mesh(
    new BoxGeometry(0.5, 1.8, 0.3),
    new MeshStandardMaterial(),
  );
  m.position.set(3, 0.9, -2);
  root.add(m);
  const { blob, filename } = await exportFor('print', {
    root,
    name: 'Liora.glb',
    height: 120,
  });
  assert.equal(filename, 'Liora (print) 120 mm.stl');
  const view = new DataView(await blob.arrayBuffer());
  const count = view.getUint32(80, true);
  assert.equal(count, 12);
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = -Infinity;
  for (let t = 0; t < count; t++)
    for (let v = 0; v < 3; v++) {
      const at = 84 + t * 50 + 12 + v * 12;
      minZ = Math.min(minZ, view.getFloat32(at + 8, true));
      maxZ = Math.max(maxZ, view.getFloat32(at + 8, true));
      maxY = Math.max(maxY, Math.abs(view.getFloat32(at + 4, true)));
    }
  assert.ok(
    Math.abs(minZ) < 1e-3 && Math.abs(maxZ - 120) < 1e-3,
    `${minZ}–${maxZ}`,
  );
  assert.ok(Math.abs(maxY - 10) < 1e-3, `${maxY}`);
});
