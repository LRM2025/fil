import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import {
  createSwing,
  keptBalls,
  swingChains,
  swingColliders,
} from '../../src/backend/model3d/swingPlay.js';
import { createSwing as editorSwing } from '../../src/backend/model3d/springs.js';
import { skeletonOf } from '../../src/backend/model3d/pose.js';

function person() {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] });
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const part = (name, geo, at) => {
    const x = new Mesh(geo, m);
    x.name = name;
    x.position.set(...at);
    g.add(x);
  };
  part('Torso', new CylinderGeometry(0.16, 0.14, 0.6, 16, 8), [0, 1.25, 0]);
  part('Head', new CylinderGeometry(0.1, 0.1, 0.22, 16, 4), j.head);
  for (const s of ['left', 'right'])
    part(`${s} leg`, new CylinderGeometry(0.07, 0.06, 0.85, 12, 10), [
      j[`${s}Hip`][0],
      0.47,
      0,
    ]);
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  assert.equal(
    applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5', joints: j }]).count,
    1,
  );
  const sk = skeletonOf(root);
  const sash = new Mesh(new CylinderGeometry(0.015, 0.015, 0.5, 6, 12), m);
  sash.name = 'Sash';
  sash.userData.fid = 'p30';
  sk.roles.hips.add(sash);
  sk.roles.hips.updateMatrixWorld(true);
  sash.position.copy(
    sk.roles.hips.worldToLocal(
      new Vector3(j.leftHip[0], j.leftHip[1] - 0.28, 0.01),
    ),
  );
  root.updateMatrixWorld(true);
  assert.equal(
    applyOps({ root }, [
      { t: 'swing', id: 'p30', bones: 4, stiffness: 0.3, gravity: 0.5 },
    ]).count,
    1,
  );
  return { root, sk };
}
const toLine = (p, a, b) => {
  const ab = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
};

test('the thighs and shins are capsules a chain stays out of, as thick as the body there', () => {
  const { root } = person();
  const limbs = swingColliders(root).filter((c) => c.tail);
  assert.deepEqual(
    limbs.map((c) => c.role),
    [
      'leftThigh',
      'leftShin',
      'rightThigh',
      'rightShin',
      'leftUpperArm',
      'rightUpperArm',
    ],
  );
  const legs = limbs.slice(0, 4);
  for (const c of legs)
    assert.ok(
      c.radius > 0.03 && c.radius < 0.2 && c.tail.length() > 0.2,
      `${c.role} ${c.radius}`,
    );
  editorSwing(root);
  const kept = keptBalls(root);
  for (const r of ['leftThigh', 'leftShin', 'rightThigh', 'rightShin'])
    assert.ok(
      kept[r]?.length === 1 && kept[r][0] > 0.05 && kept[r][0] < 0.09,
      `${r} ${kept[r]}`,
    );
});

test('a sash hanging through the thigh is pushed out of it as it swings', () => {
  const { root, sk } = person();
  const swing = createSwing(root);
  for (let t = 0; t < 1.5; t += 1 / 60) swing.tick(1 / 60);
  root.updateMatrixWorld(true);
  const thigh = swingColliders(root).find((c) => c.role === 'leftThigh');
  const a = sk.roles.leftThigh.getWorldPosition(new Vector3());
  const b = sk.roles.leftShin.getWorldPosition(new Vector3());
  const [c] = swingChains(root);
  const tails = c.bones
    .slice(1)
    .map((bone, i) =>
      i + 2 < c.bones.length
        ? c.bones[i + 2].getWorldPosition(new Vector3())
        : c.tip.clone().applyMatrix4(bone.matrixWorld),
    );
  for (const p of tails)
    assert.ok(
      toLine(p, a, b) > thigh.radius * 0.95,
      `${toLine(p, a, b)} inside ${thigh.radius}`,
    );
});
