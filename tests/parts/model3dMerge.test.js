import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  BufferAttribute,
  DataTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  VectorKeyframeTrack,
} from 'three';
import {
  atlasFor,
  ATLAS_SIZES,
  layoutTiles,
  mergePlan,
  mergePreview,
  mergeWords,
} from '../../src/backend/model3d/merge.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

const part = (geo, mat, id, name = id) => {
  const m = new Mesh(geo, mat);
  m.userData.fid = id;
  m.name = name;
  return m;
};

test('tiles are laid out in the smallest atlas that holds them, the largest halved when they don’t fit', () => {
  const tiles = [
    { need: [1024, 1024] },
    { need: [1000, 1000] },
    { need: [512, 256] },
    { flat: true },
    { flat: true },
  ];
  const { size, shrunk } = layoutTiles(tiles, 4096);
  assert.equal(size, 4096);
  assert.equal(shrunk, false);
  assert.deepEqual([tiles[0].w, tiles[0].pad], [1024 + 32, 16]);
  assert.deepEqual([tiles[2].w, tiles[2].h], [512 + 16, 256 + 16]);
  assert.deepEqual([tiles[3].w, tiles[3].pad], [8, 0]);
  for (const [i, a] of tiles.entries()) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= size && a.y + a.h <= size);
    for (const b of tiles.slice(i + 1))
      assert.ok(
        a.x + a.w <= b.x ||
          b.x + b.w <= a.x ||
          a.y + a.h <= b.y ||
          b.y + b.h <= a.y,
        'overlap',
      );
  }
  const big = Array.from({ length: 4 }, () => ({ need: [2048, 2048] }));
  const out = layoutTiles(big, 2048);
  assert.equal(out.size, 2048);
  assert.equal(out.shrunk, true);
  assert.ok(
    big.every((t) => t.w === big[0].w && t.w <= 1024 && t.w > 800),
    big.map((t) => t.w).join(),
  );
  const flat = Array.from({ length: 22 }, () => ({ flat: true }));
  assert.equal(layoutTiles(flat, 2048).size, 64);
  assert.deepEqual(ATLAS_SIZES, [1024, 2048, 4096]);
  assert.equal(atlasFor('mobile'), 1024);
  assert.equal(atlasFor('web'), 2048);
  assert.equal(atlasFor('game'), 4096);
});

test('the plan joins what can be joined and says why the rest stays apart', () => {
  const root = new Scene();
  const grey = new MeshStandardMaterial({ color: '#888888' });
  const a = part(new BoxGeometry(), grey, 'p1', 'Lid');
  const b = part(
    new SphereGeometry(0.3),
    new MeshStandardMaterial({ color: '#ff0000', roughness: 0.2 }),
    'p2',
    'Button',
  );
  const face = part(new SphereGeometry(0.5), grey, 'p3', 'Face');
  face.geometry.morphAttributes.position = [
    new BufferAttribute(
      new Float32Array(face.geometry.attributes.position.count * 3),
      3,
    ),
  ];
  face.updateMorphTargets();
  const unlit = part(new BoxGeometry(), new MeshBasicMaterial(), 'p4', 'Sign');
  const glass = part(
    new BoxGeometry(),
    new MeshStandardMaterial({ transparent: true, opacity: 0.4 }),
    'p5',
    'Glass',
  );
  const glass2 = part(
    new BoxGeometry(),
    new MeshStandardMaterial({ transparent: true, opacity: 0.6 }),
    'p6',
    'Glass 2',
  );
  const fan = part(new BoxGeometry(), grey, 'p7', 'Fan');
  root.add(a, b, face, unlit, glass, glass2, fan);
  root.children.forEach((o, i) => o.position.set(i * 3, 0, 0));
  root.updateMatrixWorld(true);
  const spin = new AnimationClip('Spin', 1, [
    new VectorKeyframeTrack('Fan.position', [0, 1], [0, 0, 0, 0, 1, 0]),
  ]);
  const plan = mergePlan(root, 'all', { anims: [spin], name: (o) => o.name });
  const why = Object.fromEntries(plan.out.map((x) => [x.name, x.why]));
  assert.match(why.Sign, /isn’t lit/);
  assert.match(why.Fan, /moves in Spin/);
  assert.equal(why.Face, 'its blend shape isn’t on the other parts');
  assert.deepEqual(
    plan.groups.map((g) => g.meshes.map((m) => m.name).sort()),
    [
      ['Button', 'Lid'],
      ['Glass', 'Glass 2'],
    ],
  );
  assert.equal(plan.groups[1].blend, true);
  const p = mergePreview(root, 'all', { anims: [spin], name: (o) => o.name });
  assert.equal(p.merged, 4);
  assert.equal(p.groups, 2);
  assert.equal(p.drawn, 7);
  assert.equal(p.after, 5);
  assert.match(
    mergeWords(p),
    /^4 parts into 2 meshes \(see-through parts make one of their own\), 7 draw calls down to about 5\. Apart: /,
  );
  const two = mergePreview(root, ['p1', 'p2'], { name: (o) => o.name });
  assert.equal(two.merged, 2);
  assert.equal(two.out.length, 0);
  const one = new Scene();
  one.add(part(new BoxGeometry(), grey, 'p1'));
  assert.match(
    mergeWords(mergePreview(one, 'all')),
    /^Nothing here to merge: it’s one mesh with one material already\./,
  );
});

test('rigged parts join those on their skeleton; gear worn on a bone joins them, skinned to it', () => {
  const root = new Scene();
  const hips = new Bone();
  hips.name = 'Hips';
  const hand = new Bone();
  hand.name = 'Hand';
  hips.add(hand);
  const arm = new Group();
  arm.add(hips);
  root.add(arm);
  const skin = (id) => {
    const g = new BoxGeometry();
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute(
      'skinWeight',
      new BufferAttribute(
        new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)),
        4,
      ),
    );
    const m = new SkinnedMesh(g, new MeshStandardMaterial());
    m.userData.fid = id;
    m.name = id;
    arm.add(m);
    m.bind(new Skeleton([hips, hand]));
    return m;
  };
  skin('Body');
  skin('Legs');
  const sword = part(
    new BoxGeometry(),
    new MeshStandardMaterial(),
    'Sword',
    'Sword',
  );
  hand.add(sword);
  const rock = part(
    new BoxGeometry(),
    new MeshStandardMaterial(),
    'Rock',
    'Rock',
  );
  const pebble = part(
    new BoxGeometry(),
    new MeshStandardMaterial({ color: '#333333' }),
    'Pebble',
    'Pebble',
  );
  root.add(rock, pebble);
  const plan = mergePlan(root, 'all', { name: (o) => o.name });
  const sets = plan.groups.map((g) => [
    !!g.arm,
    g.meshes
      .map((m) => m.name)
      .sort()
      .join(),
  ]);
  assert.deepEqual(sets.sort(), [
    [false, 'Pebble,Rock'],
    [true, 'Body,Legs,Sword'],
  ]);
});

test('a texture repeating many times on a part alone with its material keeps it apart; the op needs a page to draw its atlas', () => {
  const root = new Scene();
  const tile = new DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.repeat.set(20, 20);
  const floor = part(
    new BoxGeometry(),
    new MeshStandardMaterial({ map: tile }),
    'p1',
    'Floor',
  );
  const box = part(new BoxGeometry(), new MeshStandardMaterial(), 'p2', 'Box');
  const ball = part(
    new SphereGeometry(),
    new MeshStandardMaterial({ color: '#00ff00' }),
    'p3',
    'Ball',
  );
  root.add(floor, box, ball);
  root.children.forEach((o, i) => o.position.set(i * 3, 0, 0));
  root.updateMatrixWorld(true);
  const p = mergePreview(root, 'all', { name: (o) => o.name });
  assert.equal(p.merged, 2);
  assert.match(
    p.out.find((x) => x.name === 'Floor').why,
    /repeats about 20 × 20 times across it/,
  );
  const step = applyOps({ root }, [{ t: 'merge', ids: 'all', size: 2048 }]);
  assert.equal(step.count, 0);
  assert.match(step.skipped[0].why, /in a browser/);
  assert.equal(root.children.length, 3);
  assert.match(
    applyOps({ root }, [{ t: 'merge', ids: ['p9'] }]).skipped[0].why,
    /no part p9/,
  );
});

test('a part lying flush on one that stays apart stays apart too, said why', () => {
  const root = new Scene();
  const lid = part(
    new BoxGeometry(2, 0.1, 2),
    new MeshBasicMaterial({ color: '#cccccc' }),
    'p1',
    'Lid',
  );
  const logo = part(
    new PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: '#dddddd', metalness: 1 }),
    'p2',
    'Logo',
  );
  logo.position.y = 0.05 - 1e-5;
  const foot = part(
    new SphereGeometry(0.1),
    new MeshStandardMaterial(),
    'p3',
    'Foot',
  );
  const foot2 = part(
    new SphereGeometry(0.1),
    new MeshStandardMaterial({ color: '#222222' }),
    'p4',
    'Foot 2',
  );
  foot.position.set(0.8, -0.15, 0.8);
  foot2.position.set(-0.8, -0.15, 0.8);
  root.add(lid, logo, foot, foot2);
  root.updateMatrixWorld(true);
  const p = mergePreview(root, 'all', { name: (o) => o.name });
  assert.equal(
    p.out.find((x) => x.name === 'Logo')?.why,
    'it lies flush on Lid, which stays apart',
  );
  assert.equal(p.merged, 2);
});

test('parts whose texture repeats too often for a tile join with that material kept, and what lies on them comes along when it’s drawn as it was', () => {
  const tiled = (n) => {
    const t = new DataTexture(new Uint8Array(4 * 4 * 4), 4, 4);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(n, n);
    return t;
  };
  const logoMat = new MeshStandardMaterial({ color: '#dddddd', metalness: 1 });
  const alu = new MeshStandardMaterial({ map: tiled(30), metalness: 1 });
  const badgeMat = new MeshStandardMaterial({ color: '#111111' });
  const scene = (badge) => {
    const root = new Scene();
    const shell = part(new BoxGeometry(2, 0.1, 2), alu, 'p1', 'Shell');
    const wall = part(new BoxGeometry(2, 0.5, 0.1), alu, 'p2', 'Wall');
    wall.position.set(0, -0.3, 1.2);
    const base = part(
      new BoxGeometry(2, 0.1, 2),
      new MeshStandardMaterial({ map: tiled(40) }),
      'p3',
      'Base',
    );
    base.position.y = -1;
    const key = part(
      new BoxGeometry(0.2, 0.05, 0.2),
      new MeshStandardMaterial({ color: '#333333' }),
      'p4',
      'Key',
    );
    key.position.set(3, 0, 0);
    const button = part(
      new SphereGeometry(0.1),
      new MeshStandardMaterial({ color: '#ff0000' }),
      'p5',
      'Button',
    );
    button.position.set(-3, 0, 0);
    const logo = part(
      new PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
      logoMat,
      'p6',
      'Logo',
    );
    logo.position.set(-0.5, 0.05 - 1e-5, 0);
    root.add(shell, wall, base, key, button, logo);
    if (badge) {
      const b = part(
        new PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2),
        badgeMat,
        'p7',
        'Badge',
      );
      b.position.set(0.5, 0.05 - 1e-5, 0);
      root.add(b);
    }
    root.updateMatrixWorld(true);
    return root;
  };
  const p = mergePreview(scene(false), 'all', { name: (o) => o.name });
  assert.deepEqual(
    [p.merged, p.groups, p.kept, p.drawn, p.after],
    [5, 2, 1, 6, 3],
  );
  assert.deepEqual(p.out, [
    {
      id: 'p3',
      name: 'Base',
      why: 'its texture repeats about 40 × 40 times across it, too many to draw into one tile, and no other part merging has its material',
    },
  ]);
  assert.match(
    mergeWords(p),
    /^5 parts into 2 meshes \(one keeps its own material, its texture repeating across it\), 6 draw calls down to about 3\. Apart: Base, its texture repeats/,
  );
  const q = mergePreview(scene(true), 'all', { name: (o) => o.name });
  assert.equal(q.merged, 5);
  assert.equal(
    q.out.find((x) => x.name === 'Badge')?.why,
    'it lies flush on Shell, and merged they’d be drawn the other way round',
  );
  const root = new Scene();
  const lid = part(
    new BoxGeometry(2, 0.1, 2),
    new MeshStandardMaterial({ map: tiled(30) }),
    'p1',
    'Lid',
  );
  const mark = part(
    new PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: '#dddddd', metalness: 1 }),
    'p2',
    'Mark',
  );
  mark.position.y = 0.05 - 1e-5;
  const foot = part(
    new SphereGeometry(0.1),
    new MeshStandardMaterial(),
    'p3',
    'Foot',
  );
  foot.position.set(0.8, -0.15, 0.8);
  root.add(lid, mark, foot);
  root.updateMatrixWorld(true);
  const r = mergePreview(root, 'all', { name: (o) => o.name });
  assert.deepEqual([r.merged, r.groups, r.kept, r.out.length], [3, 2, 1, 0]);
  const lidMat = new MeshStandardMaterial({ map: tiled(30) });
  const markMat = new MeshStandardMaterial({ color: '#eeeeee' });
  const both = scene(false);
  const lid2 = part(new BoxGeometry(1, 0.1, 1), lidMat, 'p8', 'Lid');
  lid2.position.set(0, 2, 0);
  const mark2 = part(
    new PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2),
    markMat,
    'p9',
    'Mark',
  );
  mark2.position.set(0, 2.05 - 1e-5, 0);
  both.add(lid2, mark2);
  both.updateMatrixWorld(true);
  const s = mergePreview(both, 'all', { name: (o) => o.name });
  assert.equal(s.kept, 1);
  assert.equal(
    s.out.find((x) => x.name === 'Mark')?.why,
    'it lies flush on Lid, which stays apart',
  );
  assert.match(
    s.out.find((x) => x.name === 'Lid')?.why,
    /no other part merging has its material$/,
  );
});

test("the agent's merge is checked, taught, and a merged copy can be exported for a game engine", () => {
  const ids = new Set(['p1', 'p2']);
  assert.deepEqual(
    cleanAgentOps(
      [
        { op: 'merge', ids: ['p1', 'p2', 'p9'], size: 1024 },
        { op: 'merge', ids: 'all' },
        { op: 'merge', ids: ['p9'] },
        { op: 'merge', ids: 'all', size: 3000 },
      ],
      ids,
    ).ops,
    [
      { t: 'merge', ids: ['p1', 'p2'], size: 1024 },
      { t: 'merge', ids: 'all' },
      { t: 'merge', ids: 'all' },
    ],
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'export', preset: 'game', merged: true }], ids).export,
    { preset: 'game', merged: true },
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'export', preset: 'web', merged: true }], ids).export,
    { preset: 'web' },
  );
  const rules = model3dRules();
  assert.match(
    rules,
    /\{"op":"merge","ids":\["p3","p4"\] or "all","size":1024\|2048\|4096\}/,
  );
  assert.match(
    rules,
    /not while they still move, recolour or animate the parts one by one/,
  );
  assert.match(rules, /"preset":"game","merged":true/);
});
