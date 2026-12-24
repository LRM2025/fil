import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import {
  chainLine,
  createSwing,
  swingSettings,
} from '../../src/backend/model3d/springs.js';
import { skeletonOf } from '../../src/backend/model3d/pose.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function rigged() {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const torso = new Mesh(new CapsuleGeometry(0.15, 0.6, 4, 12), m);
  torso.name = 'Torso';
  torso.userData.fid = 'p6';
  torso.position.set(0, 1.25, 0);
  const head = new Mesh(new CapsuleGeometry(0.1, 0.05, 4, 12), m);
  head.name = 'Head';
  head.userData.fid = 'p7';
  head.position.set(...j.head);
  g.add(torso, head);
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const sk = skeletonOf(root);
  const tail = new Mesh(new CapsuleGeometry(0.03, 0.34, 4, 8), m);
  tail.name = 'Ponytail';
  tail.userData.fid = 'p20';
  sk.roles.head.add(tail);
  sk.roles.head.updateMatrixWorld(true);
  tail.position.copy(
    sk.roles.head.worldToLocal(new Vector3(0, j.head[1] - 0.15, -0.14)),
  );
  root.updateMatrixWorld(true);
  return { root, sk, tail: () => root.getObjectByName('Ponytail') };
}
const tipOf = (root) => {
  let last = null;
  root.traverse((b) => b.isBone && /swing 4$/.test(b.name) && (last = b));
  return new Vector3()
    .fromArray(last.userData.swing.tip)
    .applyMatrix4(last.matrixWorld);
};

test('a ponytail on the head is made to swing: a chain of bones down it, skinned to it, hanging from the head', () => {
  const { root, tail } = rigged();
  const step = applyOps({ root }, [{ t: 'swing', id: 'p20', bones: 4 }]);
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  assert.match(
    step.facts.join(' '),
    /Ponytail swings now: a chain of 4 bones from Head down it/,
  );
  const t = tail();
  assert.equal(t.isSkinnedMesh, true);
  assert.equal(t.skeleton.bones.length, 5);
  assert.equal(t.skeleton.bones[0].name, 'Head');
  assert.deepEqual(t.userData.springs.bones, 4);
  const pos = t.geometry.attributes.position;
  let low = 0,
    high = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < pos.getY(low)) low = i;
    if (pos.getY(i) > pos.getY(high)) high = i;
  }
  const strongest = (i) =>
    t.skeleton.bones[t.geometry.attributes.skinIndex.getComponent(i, 0)].name;
  assert.equal(strongest(high), 'Head');
  assert.match(strongest(low), /swing [34]$/);
  const { root: from, tip } = chainLine(
    [new Vector3(0, 1, 0), new Vector3(0, 0.6, 0), new Vector3(0, 0.62, 0)],
    new Vector3(0, 1.1, 0),
  );
  assert.ok(from.y > tip.y);
  step.undo();
  assert.ok(!tail().isSkinnedMesh);
  assert.equal(tail().parent.name, 'Head');
  let chain = 0;
  root.traverse((b) => (chain += b.userData?.swing ? 1 : 0));
  assert.equal(chain, 0);
});

test('moved, it trails behind, then swings back to hang as it did', () => {
  const { root, sk } = rigged();
  applyOps({ root }, [
    { t: 'swing', id: 'p20', stiffness: 0.5, drag: 0.4, gravity: 0.4 },
  ]);
  const swing = createSwing(root);
  assert.equal(swing.count, 1);
  for (let i = 0; i < 120; i++) swing.tick(1 / 60);
  const rest = tipOf(root).clone();
  const head0 = sk.roles.head.getWorldPosition(new Vector3());
  sk.roles.hips.position.x +=
    0.3 / sk.roles.hips.parent.getWorldScale(new Vector3()).x;
  root.updateMatrixWorld(true);
  swing.tick(1 / 60);
  const moved = tipOf(root).x - rest.x;
  assert.ok(
    moved > 0 && moved < 0.29,
    `the tip moved ${moved.toFixed(3)} of 0.3`,
  );
  for (let i = 0; i < 240; i++) swing.tick(1 / 60);
  const head1 = sk.roles.head.getWorldPosition(new Vector3());
  const back = tipOf(root).sub(head1).distanceTo(rest.clone().sub(head0));
  assert.ok(back < 0.03, `settled ${back.toFixed(3)} from where it hung`);
});

test('a ponytail lying against the back stays there: the body it rests on is measured, not guessed from the shoulders', () => {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const add = (name, geo, at, fid) => {
    const x = new Mesh(geo, m);
    x.name = name;
    x.userData.fid = fid;
    x.position.set(...at);
    g.add(x);
  };
  add('Head', new SphereGeometry(0.11, 24, 12), j.head, 'p6');
  add('Torso', new CapsuleGeometry(0.15, 0.5, 8, 24), [0, 1.25, 0], 'p7');
  add('Legs', new CapsuleGeometry(0.12, 0.7, 4, 16), [0, 0.5, 0], 'p8');
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const sk = skeletonOf(root);
  const tail = new Mesh(new CapsuleGeometry(0.02, 0.36, 4, 8), m);
  tail.name = 'Ponytail';
  tail.userData.fid = 'p20';
  sk.roles.head.add(tail);
  root.updateMatrixWorld(true);
  tail.position.copy(sk.roles.head.worldToLocal(new Vector3(0, 1.36, -0.158)));
  root.updateMatrixWorld(true);
  applyOps({ root }, [
    { t: 'swing', id: 'p20', stiffness: 0.5, drag: 0.4, gravity: 0.4 },
  ]);
  root.updateMatrixWorld(true);
  const rest = tipOf(root).clone();
  const swing = createSwing(root);
  for (let i = 0; i < 180; i++) swing.tick(1 / 60);
  const out = rest.z - tipOf(root).z;
  assert.ok(
    out < 0.004,
    `its end pushed ${(out * 100).toFixed(1)} cm off the back`,
  );
});

test('long hair swings by its ponytail while its cap stays on the head', () => {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  for (const [name, geo, at, fid] of [
    ['Head', new SphereGeometry(0.11, 24, 12), j.head, 'p6'],
    ['Torso', new CapsuleGeometry(0.15, 0.5, 8, 24), [0, 1.25, 0], 'p7'],
    ['Legs', new CapsuleGeometry(0.12, 0.7, 4, 16), [0, 0.5, 0], 'p8'],
  ]) {
    const x = new Mesh(geo, m);
    x.name = name;
    x.userData.fid = fid;
    x.position.set(...at);
    g.add(x);
  }
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const sk = skeletonOf(root);
  const hair = new Group();
  hair.name = 'Long hair';
  hair.userData.fid = 'p30';
  const cap = new Mesh(
    new SphereGeometry(0.125, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    m,
  );
  cap.name = 'Cap';
  const tail = new Mesh(new CapsuleGeometry(0.03, 0.3, 4, 8), m);
  tail.name = 'Tail';
  tail.position.set(0, -0.28, -0.2);
  hair.add(cap, tail);
  sk.roles.head.add(hair);
  root.updateMatrixWorld(true);
  hair.position.copy(sk.roles.head.worldToLocal(new Vector3(...j.head)));
  root.updateMatrixWorld(true);
  assert.equal(applyOps({ root }, [{ t: 'swing', id: 'p30' }]).count, 1);
  const c = root.getObjectByName('Cap');
  const onChain = (mesh, i) =>
    [0, 1, 2, 3].reduce(
      (s, k) =>
        s +
        (mesh.skeleton.bones[
          mesh.geometry.attributes.skinIndex.getComponent(i, k)
        ].userData?.swing
          ? mesh.geometry.attributes.skinWeight.getComponent(i, k)
          : 0),
      0,
    );
  let most = 0;
  for (let i = 0; i < c.geometry.attributes.position.count; i++)
    most = Math.max(most, onChain(c, i));
  assert.ok(
    most < 0.01,
    `the cap follows the chain up to ${(most * 100).toFixed(0)}%`,
  );
  const t = root.getObjectByName('Tail');
  let tailMost = 0;
  for (let i = 0; i < t.geometry.attributes.position.count; i++)
    tailMost = Math.max(tailMost, onChain(t, i));
  assert.ok(tailMost > 0.99, 'its tail swings');
});

test('its settings change, it stops, and the agent is taught when to use it', () => {
  const { root, tail } = rigged();
  applyOps({ root }, [{ t: 'swing', id: 'p20' }]);
  applyOps({ root }, [{ t: 'swing', id: 'p20', stiffness: 0.9 }]);
  assert.equal(tail().userData.springs.stiffness, 0.9);
  applyOps({ root }, [{ t: 'swing', id: 'p20', on: false }]);
  assert.equal(tail().userData.springs.off, true);
  assert.equal(createSwing(root).count, 0);
  assert.deepEqual(swingSettings({ stiffness: 2, bones: 9 }), {
    stiffness: 1,
    drag: 0.35,
    gravity: 0.4,
    bones: 6,
  });
  assert.equal(applyOps({ root }, [{ t: 'swing', id: 'p6' }]).count, 0);
  const ids = new Set(['p20']);
  assert.deepEqual(
    cleanAgentOps(
      [{ op: 'swing', part: 'p20', stiffness: 0.6, gravity: 3, bones: 3 }],
      ids,
    ).ops,
    [{ t: 'swing', id: 'p20', stiffness: 0.6, gravity: 1, bones: 3 }],
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'swing', part: 'p20', on: false }], ids).ops,
    [{ t: 'swing', id: 'p20', on: false }],
  );
  assert.match(model3dRules(), /\{"op":"swing","part":"p7"/);
});
