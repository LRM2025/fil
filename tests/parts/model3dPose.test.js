import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Vector3,
} from 'three';
import {
  aimBone,
  blendShapesOf,
  facingFlat,
  mirrorPose,
  poseOf,
  POSES,
  posePreset,
  reach,
  rememberPose,
  skeletonOf,
  turnBone,
} from '../../src/backend/model3d/pose.js';
import { applyOp, applyOps } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function rig() {
  const root = new Scene();
  const bone = (name, [x, y, z], parent) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    (parent || root).add(b);
    return b;
  };
  const hips = bone('Hips', [0, 1, 0]);
  const spine = bone('Spine', [0, 0.1, 0], hips);
  const chest = bone('Spine2', [0, 0.2, 0], bone('Spine1', [0, 0.1, 0], spine));
  bone('Head', [0, 0.1, 0], bone('Neck', [0, 0.15, 0], chest));
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const shoulder = bone(`${side}Shoulder`, [0.05 * s, 0.1, 0], chest);
    const hand = bone(
      `${side}Hand`,
      [0.25 * s, 0, 0],
      bone(
        `${side}ForeArm`,
        [0.25 * s, 0, 0],
        bone(`${side}Arm`, [0.1 * s, 0, 0], shoulder),
      ),
    );
    bone(`${side}HandMiddle1`, [0.08 * s, 0, 0], hand);
    const foot = bone(
      `${side}Foot`,
      [0, -0.45, 0],
      bone(
        `${side}Leg`,
        [0, -0.45, 0],
        bone(`${side}UpLeg`, [0.1 * s, -0.05, 0], hips),
      ),
    );
    bone(`${side}ToeBase`, [0, -0.05, 0.1], foot);
  }
  root.updateMatrixWorld(true);
  rememberPose(root);
  return root;
}
const W = (b) => b.getWorldPosition(new Vector3());
const dirOf = (sk, from, to) =>
  W(sk.roles[to]).sub(W(sk.roles[from])).normalize();
const near = (a, b, eps = 1e-3) =>
  assert.ok(
    a.distanceTo(b) < eps,
    `${a.toArray().map((v) => v.toFixed(4))} vs ${b.toArray().map((v) => v.toFixed(4))}`,
  );

test('the skeleton is read by role, whatever the rig calls its bones', () => {
  const sk = skeletonOf(rig());
  assert.equal(sk.roles.leftUpperArm.name, 'LeftArm');
  assert.equal(sk.roles.rightShin.name, 'RightLeg');
  assert.equal(sk.roles.chest.name, 'Spine2');
  assert.equal(sk.list[0].name, 'Hips');
});

test('aim turns a bone to point along a direction, its children with it', () => {
  const root = rig();
  const sk = skeletonOf(root);
  aimBone(root, 'leftUpperArm', [0, -1, 0]);
  near(dirOf(sk, 'leftUpperArm', 'leftForearm'), new Vector3(0, -1, 0));
  near(dirOf(sk, 'leftForearm', 'leftHand'), new Vector3(0, -1, 0));
  aimBone(root, 'LeftArm', [1, 0, 0]);
  near(dirOf(sk, 'leftUpperArm', 'leftForearm'), new Vector3(1, 0, 0));
  assert.throws(() => aimBone(root, 'tail', [0, 1, 0]), /no bone tail/);
});

test('every preset aims both sides as mirror images, and rest puts the opened pose back', () => {
  const root = rig();
  const sk = skeletonOf(root);
  const opened = poseOf(root);
  posePreset(root, 'apose');
  near(
    dirOf(sk, 'leftForearm', 'leftHand'),
    new Vector3(0.72, -0.69, 0).normalize(),
  );
  near(
    dirOf(sk, 'rightForearm', 'rightHand'),
    new Vector3(-0.72, -0.69, 0).normalize(),
  );
  for (const name of Object.keys(POSES)) {
    posePreset(root, name);
    for (const [role, dir] of POSES[name].aim) {
      const next = {
        UpperArm: 'Forearm',
        Forearm: 'Hand',
        Thigh: 'Shin',
        Shin: 'Foot',
      }[role.replace(/^(left|right)/, '')];
      if (next)
        near(
          dirOf(sk, role, role.match(/^(left|right)/)[0] + next),
          new Vector3(...dir).normalize(),
          2e-3,
        );
    }
  }
  posePreset(root, 'rest');
  assert.deepEqual(poseOf(root), opened);
});

test('a preset turns with the character: one facing +x, as Tripo makes them, gets its arms out to its sides, not forward and back', () => {
  const root = rig();
  const sk = skeletonOf(root);
  assert.deepEqual(facingFlat(root), [0, 1]);
  sk.roles.hips.rotation.y = Math.PI / 2;
  root.updateMatrixWorld(true);
  assert.deepEqual(facingFlat(root), [1, 0]);
  posePreset(root, 'tpose');
  near(dirOf(sk, 'leftForearm', 'leftHand'), new Vector3(0, 0, -1));
  near(dirOf(sk, 'rightForearm', 'rightHand'), new Vector3(0, 0, 1));
  posePreset(root, 'run');
  const [x, y, z] = POSES.run.aim.find(([r]) => r === 'leftThigh')[1];
  near(
    dirOf(sk, 'leftThigh', 'leftShin'),
    new Vector3(z, y, -x).normalize(),
    2e-3,
  );
  sk.roles.hips.rotation.y = Math.PI / 2 + 0.1;
  root.updateMatrixWorld(true);
  assert.deepEqual(facingFlat(root), [1, 0]);
  sk.roles.hips.rotation.y = Math.PI / 4;
  root.updateMatrixWorld(true);
  const f = facingFlat(root);
  assert.ok(
    Math.abs(f[0] - Math.SQRT1_2) < 1e-6 &&
      Math.abs(f[1] - Math.SQRT1_2) < 1e-6,
    f.join(', '),
  );
});

test('reach bends an arm so the hand lands on the point, turned as it was; too far, it reaches straight toward it', () => {
  const root = rig();
  const sk = skeletonOf(root);
  const hand = sk.roles.leftHand;
  const turned = hand.getWorldQuaternion(new Quaternion());
  const to = new Vector3(0.3, 1.15, 0.25);
  reach(root, 'leftHand', to.toArray());
  near(W(hand), to);
  assert.ok(hand.getWorldQuaternion(new Quaternion()).angleTo(turned) < 1e-4);
  assert.ok(
    dirOf(sk, 'leftUpperArm', 'leftForearm').angleTo(
      dirOf(sk, 'leftForearm', 'leftHand'),
    ) > 0.3,
  );
  assert.ok(
    W(sk.roles.leftForearm).z < (W(sk.roles.leftUpperArm).z + W(hand).z) / 2,
  );
  const far = new Vector3(2, 1.4, 0);
  reach(root, 'leftHand', far.toArray());
  const shoulder = W(sk.roles.leftUpperArm);
  near(
    W(hand).sub(shoulder).normalize(),
    far.clone().sub(shoulder).normalize(),
    2e-3,
  );
  reach(root, 'rightFoot', [-0.1, 0.3, 0.2]);
  near(W(sk.roles.rightFoot), new Vector3(-0.1, 0.3, 0.2));
  const fresh = rig();
  reach(fresh, 'leftFoot', [0.1, 0.25, 0]);
  const fs = skeletonOf(fresh);
  assert.ok(W(fs.roles.leftShin).z > 0.05, 'the knee comes forward');
});

test('mirror puts one side’s pose on the other, seen in a mirror; flip swaps them', () => {
  const root = rig();
  const sk = skeletonOf(root);
  aimBone(root, 'leftUpperArm', [0.5, 0.8, 0.3]);
  mirrorPose(root, 'left_to_right');
  near(
    dirOf(sk, 'rightUpperArm', 'rightForearm'),
    new Vector3(-0.5, 0.8, 0.3).normalize(),
  );
  near(
    dirOf(sk, 'leftUpperArm', 'leftForearm'),
    new Vector3(0.5, 0.8, 0.3).normalize(),
  );
  aimBone(root, 'rightUpperArm', [-1, 0, 0]);
  mirrorPose(root, 'flip');
  near(dirOf(sk, 'leftUpperArm', 'leftForearm'), new Vector3(1, 0, 0));
  near(
    dirOf(sk, 'rightUpperArm', 'rightForearm'),
    new Vector3(-0.5, 0.8, 0.3).normalize(),
  );
});

test('turn_bone turns a bone about the scene’s axis', () => {
  const root = rig();
  const head = skeletonOf(root).roles.head;
  const was = head.getWorldQuaternion(new Quaternion());
  turnBone(root, 'head', 'y', 90);
  const want = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    .multiply(was);
  assert.ok(head.getWorldQuaternion(new Quaternion()).angleTo(want) < 1e-5);
});

test('pose ops are steps to undo; poses keep in the file; blend shapes and Play’s motions are set by name', () => {
  const root = rig();
  const opened = poseOf(root);
  const step = applyOps({ root }, [
    { t: 'posePreset', preset: 'victory' },
    { t: 'mirrorPose', mode: 'flip' },
  ]);
  assert.equal(step.pose, true);
  const victory = poseOf(root);
  step.undo();
  assert.deepEqual(poseOf(root), opened);
  step.redo();
  assert.deepEqual(poseOf(root), victory);
  applyOp({ root }, { t: 'savePose', name: 'Cheer' });
  applyOp({ root }, { t: 'posePreset', preset: 'rest' });
  applyOp({ root }, { t: 'posePreset', saved: 'cheer' });
  assert.deepEqual(poseOf(root), victory);
  assert.deepEqual(
    root.userData.fil.poses.map((p) => p.name),
    ['Cheer'],
  );
  assert.equal(
    JSON.parse(JSON.stringify(root.userData.fil)).poses[0].bones.LeftArm.length,
    4,
  );
  applyOp({ root }, { t: 'delPose', name: 'Cheer' });
  assert.deepEqual(root.userData.fil.poses, []);
  applyOp({ root }, { t: 'turnBone', bone: 'head', axis: 'y', deg: 40 });
  applyOp({ root }, { t: 'resetBone', bone: 'Head' });
  assert.deepEqual(poseOf(root).Head, opened.Head);
  const g = applyOp(
    { root },
    {
      t: 'pose',
      bones: { Head: [0, 0.7071068, 0, 0.7071068] },
      from: { Head: [0, 0, 0, 1] },
    },
  );
  g.undo();
  assert.deepEqual(
    skeletonOf(root).byName.get('Head').quaternion.toArray(),
    [0, 0, 0, 1],
  );
  const face = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  face.geometry.morphAttributes.position = [
    new Float32BufferAttribute(new Float32Array(72), 3),
    new Float32BufferAttribute(new Float32Array(72), 3),
  ];
  face.updateMorphTargets();
  face.morphTargetDictionary = { smile: 0, blink: 1 };
  root.add(face);
  const m = applyOp({ root }, { t: 'morph', name: 'smile', value: 0.8 });
  assert.deepEqual(blendShapesOf(root), { smile: 0.8, blink: 0 });
  m.undo();
  assert.equal(blendShapesOf(root).smile, 0);
  assert.throws(
    () => applyOp({ root }, { t: 'morph', name: 'frown', value: 1 }),
    /no blend shape frown/,
  );
  const anims = { current: [new AnimationClip('Stroll', 1, [])] };
  applyOp({ root, anims }, { t: 'role', role: 'walk', name: 'stroll' });
  assert.equal(root.userData.fil.roles.walk, 'Stroll');
  assert.throws(
    () => applyOp({ root: new Scene() }, { t: 'posePreset', preset: 'tpose' }),
    /no skeleton/,
  );
});

test("the agent's pose, blend shape, motion and view commands are checked and taught", () => {
  const ids = new Set(['p1']);
  const out = cleanAgentOps(
    [
      { op: 'pose', preset: 'wave' },
      { op: 'pose', preset: 'moonwalk' },
      { op: 'pose', saved: 'Cheer' },
      { op: 'aim', bone: 'leftUpperArm', direction: [1, 0] },
      { op: 'reach', limb: 'tail', to: [0, 1, 0] },
      { op: 'turn_bone', bone: 'head', axis: 'w', degrees: 10 },
      { op: 'mirror_pose', mode: 'flip' },
      { op: 'reset_bone', bone: 'head' },
      { op: 'save_pose', name: 'Hello' },
      { op: 'blend_shape', name: 'smile', value: 0.4 },
      { op: 'pieces', part: 'p1' },
      { op: 'rename_motion', name: 'Walk', to: 'Stroll' },
      { op: 'delete_motion', name: 'Run' },
      { op: 'motion_role', role: 'dance', name: 'Walk' },
      {
        op: 'view',
        mode: 'solid',
        isolate: ['p1', 'p9'],
        focus: 'p9',
        bones: true,
        budget: 'mobile',
      },
    ],
    ids,
  );
  assert.deepEqual(out.ops, [
    { t: 'posePreset', preset: 'wave' },
    { t: 'posePreset', saved: 'Cheer' },
    { t: 'mirrorPose', mode: 'flip' },
    { t: 'resetBone', bone: 'head' },
    { t: 'savePose', name: 'Hello' },
    { t: 'morph', name: 'smile', value: 0.4 },
    { t: 'loose', id: 'p1' },
    { t: 'clipname', name: 'Walk', to: 'Stroll' },
    { t: 'clipdel', name: 'Run' },
  ]);
  assert.deepEqual(out.view, {
    mode: 'solid',
    isolate: ['p1'],
    bones: true,
    budget: 'mobile',
  });
  const rules = model3dRules(2);
  for (const s of [
    '"op":"pose","preset":"tpose|apose',
    '"op":"aim"',
    '"op":"reach","limb":"leftHand|rightHand|leftFoot|rightFoot"',
    '"op":"turn_bone"',
    '"op":"mirror_pose"',
    '"op":"save_pose"',
    '"op":"blend_shape"',
    '"op":"pieces"',
    '"op":"motion_role"',
    '"bones":true',
    '"budget":"mobile|web|game|film"',
  ])
    assert.ok(rules.includes(s), s);
});
