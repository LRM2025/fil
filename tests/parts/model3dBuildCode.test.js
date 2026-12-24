import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three';
import { applyOps, byId, summarize } from '../../src/backend/model3d/scene.js';
import { model3dOfReply } from '../../server/model3dChat.js';

let worker = null;
let loaded;
const ready = new Promise((ok) => (loaded = ok));
globalThis.self = globalThis;
globalThis.postMessage = (m) => worker?.onmessage?.({ data: m });
globalThis.Worker = class {
  constructor() {
    worker = this;
  }
  postMessage(m, transfer) {
    const data = structuredClone(m, { transfer });
    ready.then(() => self.onmessage({ data }));
  }
  terminate() {}
};
const { compileCode } = await import('../../src/backend/model3d/proc.js');
const first = compileCode(
  { do: 'build', code: 'return box(1, 1, 1);' },
  { root: new Scene(), anims: { current: [] }, key: 'first' },
);
await import('../../src/backend/model3d/procWorker.js');
loaded();
await first;

const FENCE = `const S = settings({ seed: { value: 3, label: 'Seed' }, posts: { value: 4, min: 1, max: 12, step: 1, label: 'Posts' }, wood: { value: '#8a5a33', label: 'Wood' } });
const r = rand(S.seed);
const g = group();
for (let i = 0; i < S.posts; i++) {
  const p = at(box(0.1, 0.6 + r() * 0.4, 0.1, mat(S.wood)), i * 0.3, 0.3, 0);
  p.name = 'Post';
  g.add(p);
}
return g;`;

async function make(root, cmd, anims = { current: [] }) {
  const models = new Map();
  const out = await compileCode(cmd, { root, anims, key: 'k' + Math.random() });
  for (const [k, v] of out.models) models.set(k, v);
  const step = applyOps({ root, models, anims }, out.ops);
  return { step, facts: [...out.facts, ...(step.facts || [])] };
}
const posts = (fence) => fence.children.filter((c) => c.name === 'Post');

test('what code builds keeps its code and settings, and is built again with others', async () => {
  const root = new Scene();
  const { facts } = await make(root, {
    do: 'build',
    name: 'Fence',
    code: FENCE,
    at: [0, 0, 0],
    ask: 'a wooden fence',
  });
  const fence = root.children.find((c) => c.name === 'Fence');
  const b = fence.userData.build;
  assert.equal(b.code, FENCE);
  assert.deepEqual(Object.keys(b.settings), ['seed', 'posts', 'wood']);
  assert.deepEqual(b.values, { seed: 3, posts: 4, wood: '#8a5a33' });
  assert.equal(b.ask, 'a wooden fence');
  assert.deepEqual(Object.keys(b.base), [
    'Post',
    'Post/Post',
    'Post~2',
    'Post~2/Post',
    'Post~3',
    'Post~3/Post',
    'Post~4',
    'Post~4/Post',
  ]);
  assert.match(
    facts[0],
    /Fence: built, .* 3 settings \(Seed 3, Posts 4, Wood #8a5a33\)/,
  );
  const seen = summarize(root).parts.find((p) => p.name === 'Fence');
  assert.deepEqual(seen.madeByCode.settings, {
    seed: '3 (1–99999)',
    posts: '4 (1–12)',
    wood: '#8a5a33',
  });
  assert.equal(seen.madeByCode.code, FENCE);

  fence.position.x += 2;
  const [p1, p2, , p4] = posts(fence);
  p2.position.z += 0.5;
  const m1 = p1.children[0];
  m1.material = m1.material.clone();
  m1.material.color.set('#ff0000');
  const sign = new Mesh(
    new BoxGeometry(0.2, 0.1, 0.02),
    new MeshStandardMaterial(),
  );
  sign.name = 'Sign';
  sign.userData.fid = 'p90';
  p4.add(sign);
  const ids = posts(fence).map((p) => p.userData.fid);
  const placed = fence.position.clone();
  const scale = fence.scale.clone();
  const lowest = () => new Box3().setFromObject(fence).min.y;
  const floor = lowest();

  const more = await make(root, {
    do: 'build',
    part: fence.userData.fid,
    values: { posts: 6 },
  });
  assert.match(
    more.facts.at(-1),
    /Fence built again: 6 parts, 2 new; what you changed on 2 kept/,
  );
  const now = posts(fence);
  assert.equal(now.length, 6);
  assert.deepEqual(
    now.slice(0, 4).map((p) => p.userData.fid),
    ids,
  );
  assert.equal(new Set(now.map((p) => p.userData.fid)).size, 6);
  assert(Math.abs(now[1].position.z - 0.5) < 1e-6);
  assert.equal(now[0].children[0].material.color.getHexString(), 'ff0000');
  assert.equal(now[2].children[0].material.color.getHexString(), '8a5a33');
  assert.equal(sign.parent, now[3]);
  assert(
    Math.abs(fence.position.x - placed.x) < 1e-6 &&
      Math.abs(fence.position.z - placed.z) < 1e-6 &&
      fence.scale.equals(scale),
  );
  assert(Math.abs(lowest() - floor) < 1e-6);
  assert.deepEqual(fence.userData.build.values, {
    seed: 3,
    posts: 6,
    wood: '#8a5a33',
  });

  more.step.undo();
  assert.equal(posts(fence).length, 4);
  assert.deepEqual(fence.userData.build.values.posts, 4);
  more.step.redo();
  assert.equal(posts(fence).length, 6);

  const signAt = sign
    .getWorldPosition(sign.position.clone())
    .sub(fence.position);
  await make(root, {
    do: 'build',
    part: fence.userData.fid,
    values: { posts: 2 },
  });
  assert.equal(posts(fence).length, 2);
  assert.equal(sign.parent, fence);
  assert(
    sign
      .getWorldPosition(sign.position.clone())
      .sub(fence.position)
      .distanceTo(signAt) < 1e-6,
  );

  const tall = posts(fence).map(
    (p) => p.children[0].geometry.boundingBox.max.y,
  );
  await make(root, { do: 'build', part: fence.userData.fid, reseed: true });
  assert.notEqual(fence.userData.build.values.seed, 3);
  assert.notDeepEqual(
    posts(fence).map((p) => p.children[0].geometry.boundingBox.max.y),
    tall,
  );
});

test('new code builds it again in place; code without settings keeps its code', async () => {
  const root = new Scene();
  await make(root, {
    do: 'build',
    name: 'Stool',
    code: "const seat = at(cylinder(0.2, 0.2, 0.05, mat('#bbbbbb')), 0, 0.45, 0); seat.name = 'Seat'; return group(seat, at(cylinder(0.03, 0.03, 0.45, mat('#333333')), 0, 0.225, 0));",
  });
  const stool = root.children.find((c) => c.name === 'Stool');
  assert.deepEqual(stool.userData.build.settings, {});
  const seat = stool.children.find((c) => c.name === 'Seat');
  seat.position.y += 0.1;
  const id = seat.userData.fid;
  const code =
    "const seat = at(box(0.4, 0.05, 0.4, mat('#bbbbbb')), 0, 0.45, 0); seat.name = 'Seat'; return group(seat, at(cylinder(0.03, 0.03, 0.45, mat('#333333')), 0, 0.225, 0));";
  await make(root, { do: 'build', part: stool.userData.fid, code });
  const again = stool.children.find((c) => c.name === 'Seat');
  assert.equal(again.userData.fid, id);
  assert.equal(stool.userData.build.code, code);
  assert.equal(again.children[0].geometry.attributes.position.count, 36);
  assert(Math.abs(again.position.y - 0.55) < 1e-6);
  const box = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  box.userData.fid = 'p77';
  root.add(box);
  await assert.rejects(
    compileCode(
      { do: 'build', part: 'p77' },
      { root, anims: { current: [] }, key: 'x' },
    ),
    /wasn’t made by code/,
  );
});

test('one piece then several: the part made anew, keeping its id and place', async () => {
  const root = new Scene();
  const code =
    "const S = settings({ legs: { value: false, label: 'Legs' } }); const top = box(1, 0.1, 1, mat('#aa8866')); if (!S.legs) return top; top.name = 'Top'; return group(top, at(box(0.1, 0.5, 0.1, mat('#333333')), 0.4, -0.3, 0.4));";
  await make(root, { do: 'build', name: 'Table', code });
  const table = root.children.find((c) => c.name === 'Table');
  assert(table.isMesh);
  const id = table.userData.fid;
  table.position.set(1, 0, 2);
  const step = (
    await make(root, { do: 'build', part: id, values: { legs: true } })
  ).step;
  const now = byId(root, id);
  assert(!now.isMesh && now.children.length === 2);
  assert.equal(now.name, 'Table');
  assert.deepEqual([now.position.x, now.position.z], [1, 2]);
  assert.equal(now.userData.build.values.legs, true);
  step.undo();
  assert.equal(byId(root, id), table);
});

test('the agent regrows a part made by code with a command', () => {
  const ids = new Set(['p1', 'p2']);
  const e = model3dOfReply(
    {
      to: 1,
      summary: 'More posts',
      commands: JSON.stringify([
        {
          op: 'regrow',
          part: 'p2',
          values: { posts: 8, 'bad key': 1, wood: '#112233', nested: { a: 1 } },
          seed: 'new',
        },
        { op: 'regrow', part: 'p9' },
      ]),
      code: [],
    },
    { node: 'n', ids },
  );
  assert.deepEqual(e.steps, [
    {
      code: {
        do: 'build',
        name: '',
        part: 'p2',
        values: { posts: 8, wood: '#112233' },
        reseed: true,
      },
    },
  ]);
  const b = model3dOfReply(
    {
      to: 1,
      summary: '',
      commands: '[]',
      code: [
        {
          do: 'build',
          name: 'Fence',
          part: 'p2',
          at: [],
          height: 0,
          into: '',
          on: '',
          seconds: 0,
          code: 'return box(1,1,1);',
        },
      ],
    },
    { node: 'n', ids },
  );
  assert.equal(b.steps[0].code.part, 'p2');
});
