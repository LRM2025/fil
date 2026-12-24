import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  BONES,
  humanoidJoints,
  JOINTS,
  jointsFor,
} from '../../src/backend/model3d/rigBuild.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { posePreset, skeletonOf } from '../../src/backend/model3d/pose.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

const H = 1.8;
function blockout() {
  const m = new MeshStandardMaterial({ color: '#9aa0aa' });
  const j = humanoidJoints({ min: [-0.4, 0, -0.15], max: [0.4, H, 0.15] });
  const limb = (name, a, b, r) => {
    const A = new Vector3(...a),
      B = new Vector3(...b);
    const len = A.distanceTo(B);
    const c = new Mesh(
      new CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 12),
      m,
    );
    c.name = name;
    c.position.copy(A).add(B).multiplyScalar(0.5);
    c.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      B.clone().sub(A).normalize(),
    );
    return c;
  };
  const head = new Mesh(new SphereGeometry(0.11, 16, 12), m);
  head.name = 'Head';
  head.position.set(...j.head);
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const parts = [
    head,
    limb('Neck', j.neck, j.head, 0.05),
    limb('Chest', j.hips, j.neck, 0.15),
    ...['left', 'right'].flatMap((s) => [
      limb(`${s} upper arm`, j[`${s}Shoulder`], j[`${s}Elbow`], 0.045),
      limb(`${s} forearm`, j[`${s}Elbow`], j[`${s}Wrist`], 0.04),
      limb(`${s} hand`, j[`${s}Wrist`], j[`${s}HandTip`], 0.035),
      limb(`${s} thigh`, j[`${s}Hip`], j[`${s}Knee`], 0.07),
      limb(`${s} shin`, j[`${s}Knee`], j[`${s}Ankle`], 0.055),
      limb(`${s} foot`, j[`${s}Ankle`], j[`${s}Toe`], 0.04),
    ]),
  ];
  parts.forEach((p, i) => {
    p.userData.fid = `p${10 + i}`;
    g.add(p);
  });
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  return { root, g, j };
}
const worldOf = (mesh, i) =>
  mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);

test('a blockout is rigged as a person in one step: Mixamo’s bones in the part, every mesh skinned, its ids kept, and undone whole', () => {
  const { root, g } = blockout();
  g.userData.placed = 'beside';
  const step = applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  assert.equal(
    g.userData.placed,
    undefined,
    'a person now, not a prop beside one',
  );
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  const skinned = [];
  g.traverse((o) => o.isSkinnedMesh && skinned.push(o));
  assert.equal(skinned.length, 15);
  assert.ok(skinned.some((s) => s.userData.fid === 'p10' && s.name === 'Head'));
  const sk = skeletonOf(root);
  for (const role of [
    'hips',
    'spine',
    'chest',
    'neck',
    'head',
    'leftUpperArm',
    'leftForearm',
    'leftHand',
    'rightThigh',
    'rightShin',
    'rightFoot',
  ])
    assert.ok(sk.roles[role], `no ${role}`);
  assert.equal(sk.roles.leftUpperArm.name, 'LeftArm');
  assert.match(
    step.facts.join(' '),
    /rigged Hero as a person: 15 meshes skinned to a skeleton of \d+ bones/,
  );
  step.undo();
  assert.equal(g.userData.placed, 'beside');
  let left = 0;
  g.traverse((o) => (left += o.isSkinnedMesh || o.isBone ? 1 : 0));
  assert.equal(left, 0);
  step.redo();
  assert.ok(skeletonOf(root).roles.leftHand);
  assert.equal(applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]).count, 0);
});

test('a forearm hanging by the thigh moves with the arm, not the leg, and a T-pose takes the hand out to its side', () => {
  const { root, g, j } = blockout();
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const fore = g.children.find((o) => o.name === 'left forearm');
  const bones = fore.skeleton.bones;
  const si = fore.geometry.attributes.skinIndex,
    sw = fore.geometry.attributes.skinWeight;
  for (let i = 0; i < si.count; i++)
    for (let k = 0; k < 4; k++)
      if (sw.getComponent(i, k) > 0)
        assert.match(
          bones[si.getComponent(i, k)].name,
          /^Left(Arm|ForeArm|Hand)$/,
        );
  const hand = g.children.find((o) => o.name === 'left hand');
  const tip = () => {
    let best = null;
    for (let i = 0; i < hand.geometry.attributes.position.count; i++) {
      const p = worldOf(hand, i);
      if (!best || p.x > best.x) best = p;
    }
    return best;
  };
  const before = tip();
  assert.ok(before.y < j.leftShoulder[1] - 0.3);
  posePreset(root, 'tpose');
  root.updateMatrixWorld(true);
  const after = tip();
  assert.ok(
    Math.abs(after.y - j.leftShoulder[1]) < 0.08,
    `hand at y ${after.y.toFixed(3)}`,
  );
  assert.ok(after.x > 0.75, `hand at x ${after.x.toFixed(3)}`);
});

test('a torso’s sides stay with its spine when the arm hanging beside them is lifted', () => {
  const { root, g, j } = blockout();
  const chest = g.children.find((o) => o.name === 'Chest');
  const r = j.leftShoulder[0] - 0.045 - 0.02;
  chest.geometry = new CylinderGeometry(r, r, j.neck[1] - j.hips[1], 24, 16);
  chest.quaternion.identity();
  chest.position.set(0, (j.neck[1] + j.hips[1]) / 2, 0);
  root.updateMatrixWorld(true);
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  const t = g.children.find((o) => o.name === 'Chest');
  const sides = [];
  for (let i = 0; i < t.geometry.attributes.position.count; i++) {
    const p = worldOf(t, i);
    if (p.x > r * 0.9 && p.y > j.hips[1] + 0.1 && p.y < j.leftShoulder[1] - 0.1)
      sides.push([i, p]);
  }
  assert.ok(sides.length > 10);
  posePreset(root, 'tpose');
  root.updateMatrixWorld(true);
  const most = Math.max(...sides.map(([i, p]) => worldOf(t, i).distanceTo(p)));
  assert.ok(
    most < 0.01,
    `its side moved ${(most * 100).toFixed(1)} cm with the arm`,
  );
});

test('rigged where it stands, a metre from the middle, it keeps its shape to the micrometre: every point’s weights sum to 1', () => {
  const { root, g } = blockout();
  g.position.set(-0.9, 0, 0.4);
  root.updateMatrixWorld(true);
  const was = new Map();
  g.traverse(
    (o) =>
      o.isMesh &&
      was.set(
        o.name,
        Array.from({ length: o.geometry.attributes.position.count }, (_, i) =>
          new Vector3()
            .fromBufferAttribute(o.geometry.attributes.position, i)
            .applyMatrix4(o.matrixWorld),
        ),
      ),
  );
  applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5' }]);
  root.updateMatrixWorld(true);
  let most = 0,
    least = 1;
  g.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const w = o.geometry.attributes.skinWeight;
    was.get(o.name).forEach((p, i) => {
      most = Math.max(most, worldOf(o, i).distanceTo(p));
      least = Math.min(least, w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i));
    });
  });
  assert.ok(least > 0.9999, `a point's weights sum to ${least.toFixed(4)}`);
  assert.ok(
    most < 1e-5,
    `a point moved ${(most * 1000).toFixed(2)} mm when rigged`,
  );
});

test('joints are given in the world or read off the box, and refused when they don’t stand as a person', () => {
  const box = { min: [-0.4, 0, -0.15], max: [0.4, H, 0.15] };
  const d = humanoidJoints(box);
  assert.deepEqual(Object.keys(d), JOINTS);
  assert.ok(
    d.head[1] > d.chest[1] &&
      d.chest[1] > d.hips[1] &&
      d.leftKnee[1] < d.hips[1],
  );
  assert.ok(
    humanoidJoints({ min: [-0.9, 0, -0.15], max: [0.9, H, 0.15] })
      .leftWrist[1] > 1.4,
  );
  assert.deepEqual(
    jointsFor(box, { leftElbow: [0.3, 1.2, 0] }).joints.leftElbow,
    [0.3, 1.2, 0],
  );
  assert.match(
    jointsFor(box, { hips: [0, 0.01, 0] }).why,
    /don’t stand as a person/,
  );
  assert.match(
    jointsFor(box, { head: [0, 'up', 0] }).why,
    /head isn't a point/,
  );
  assert.equal(BONES[0][0], 'Hips');
});

test('the agent rigs a part with its own joints, and is taught to build a person part by part', () => {
  const ids = new Set(['p5']);
  const out = cleanAgentOps(
    [
      {
        op: 'rig_humanoid',
        part: 'p5',
        joints: {
          hips: [0, 0.95, 0],
          head: [0, 1.65, 0.02],
          tail: [0, 1, 0],
          leftKnee: [0.1, 'x', 0],
        },
      },
    ],
    ids,
  );
  assert.deepEqual(out.ops, [
    {
      t: 'rigHumanoid',
      id: 'p5',
      joints: { hips: [0, 0.95, 0], head: [0, 1.65, 0.02] },
    },
  ]);
  assert.deepEqual(
    cleanAgentOps([{ op: 'rig_humanoid', part: 'p5' }], ids).ops,
    [{ t: 'rigHumanoid', id: 'p5' }],
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'rig_humanoid', part: 'nope' }], ids).ops,
    [],
  );
  const rules = model3dRules();
  assert.match(rules, /blockout first/);
  assert.match(rules, /\{"op":"rig_humanoid","part":"p5"/);
  assert.match(
    rules,
    /what's worn closest \(a bodysuit, sleeves, trousers\), then straps and belts, then gloves and boots, then what hangs/,
  );
});
