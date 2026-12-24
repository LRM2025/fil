import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { humanoidJoints } from '../../src/backend/model3d/rigBuild.js';
import {
  fingerJoints,
  fingerOf,
  fingersOf,
  handAxes,
  hasFingers,
  HAND_SHAPES,
  shapeHand,
  vrmFingers,
} from '../../src/backend/model3d/fingers.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { skeletonOf } from '../../src/backend/model3d/pose.js';
import { exportGlb } from '../../src/backend/model3d/exports.js';
import { readGlb, vrmFile } from '../../src/backend/model3d/vrm.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((r) => ((this.result = r), this.onloadend?.()));
  }
};

const BOX = { min: [-0.4, 0, -0.15], max: [0.4, 1.8, 0.15] };
const world = (b) => b.getWorldPosition(new Vector3());

function person() {
  const m = new MeshStandardMaterial();
  const j = humanoidJoints(BOX);
  const g = new Group();
  g.name = 'Hero';
  g.userData.fid = 'p5';
  const add = (name, geo, at) => {
    const x = new Mesh(geo, m);
    x.name = name;
    x.position.set(...at);
    g.add(x);
    return x;
  };
  add('Torso', new BoxGeometry(0.34, 0.6, 0.22, 2, 6, 2), [0, 1.25, 0]);
  add('Head', new BoxGeometry(0.18, 0.22, 0.2), j.head);
  const body = { left: [1, 0, 0], up: [0, 1, 0], side: 'left' };
  const fj = fingerJoints(j.leftWrist, j.leftHandTip, body);
  for (const [name, pts] of Object.entries(fj)) {
    const a = pts[0],
      b = pts[3];
    const c = new Mesh(
      new CylinderGeometry(0.008, 0.009, a.distanceTo(b), 6, 12),
      m,
    );
    c.name = `Left ${name}`;
    c.position.copy(a.clone().add(b).multiplyScalar(0.5));
    c.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    g.add(c);
  }
  const ax = handAxes(j.leftWrist, j.leftHandTip, body);
  const palm = new Mesh(
    new BoxGeometry(ax.width, ax.length * 0.44, ax.width * 0.3, 3, 6, 2),
    m,
  );
  palm.name = 'Left palm';
  palm.position.copy(
    new Vector3(...j.leftWrist).addScaledVector(ax.way, ax.length * 0.24),
  );
  palm.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(ax.across, ax.way, ax.palm),
  );
  g.add(palm);
  const rw = new Vector3(...j.rightWrist),
    rt = new Vector3(...j.rightHandTip);
  const mitt = new Mesh(
    new BoxGeometry(0.03, rw.distanceTo(rt), 0.08, 2, 16, 2),
    m,
  );
  mitt.name = 'Right hand';
  mitt.position.copy(rw.clone().add(rt).multiplyScalar(0.5));
  mitt.quaternion.setFromUnitVectors(
    new Vector3(0, 1, 0),
    rt.clone().sub(rw).normalize(),
  );
  g.add(mitt);
  const root = new Group();
  root.add(g);
  root.updateMatrixWorld(true);
  const step = applyOps({ root }, [{ t: 'rigHumanoid', id: 'p5', joints: j }]);
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  return { root, j, fj };
}

test('Rig as a person gives each hand a thumb and four fingers, three joints and an end each, with Mixamo’s names', () => {
  const { root, j } = person();
  const sk = skeletonOf(root);
  for (const S of ['Left', 'Right'])
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'])
      for (const k of [1, 2, 3, 4]) {
        const b = sk.byName.get(`${S}Hand${f}${k}`);
        assert.ok(b, `${S}Hand${f}${k}`);
        assert.equal(
          b.parent.name,
          k === 1 ? `${S}Hand` : `${S}Hand${f}${k - 1}`,
        );
      }
  assert.ok(
    world(sk.byName.get('LeftHandMiddle4')).distanceTo(
      new Vector3(...j.leftHandTip),
    ) < 1e-6,
  );
  const knuckle = world(sk.byName.get('LeftHandMiddle1'));
  const hand = world(sk.byName.get('LeftHand'));
  const len = hand.distanceTo(new Vector3(...j.leftHandTip));
  assert.ok(Math.abs(hand.distanceTo(knuckle) / len - 0.47) < 0.01);
  assert.ok(
    world(sk.byName.get('LeftHandThumb3')).z >
      world(sk.byName.get('LeftHandIndex1')).z,
  );
  assert.ok(
    world(sk.byName.get('LeftHandIndex1')).z >
      world(sk.byName.get('LeftHandPinky1')).z,
  );
  let skinned = null;
  root.traverse((o) => o.isSkinnedMesh && (skinned = o));
  const names = skinned.skeleton.bones.map((b) => b.name);
  assert.ok(
    names.includes('LeftHandIndex3') &&
      !names.includes('LeftHandIndex4') &&
      !names.includes('HeadTop_End'),
  );
  assert.equal(names.length, 50);
  assert.ok(hasFingers(root));
  assert.equal(sk.roles.leftHand.name, 'LeftHand');
  assert.equal(sk.roles.rightHand.name, 'RightHand');
});

test('each finger built as a piece of its own is skinned to its own finger’s bones', () => {
  const { root } = person();
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
    const piece = root.getObjectByName(`Left ${f}`);
    assert.ok(piece.isSkinnedMesh);
    const bones = piece.skeleton.bones;
    const si = piece.geometry.attributes.skinIndex,
      sw = piece.geometry.attributes.skinWeight;
    let own = 0,
      all = 0;
    for (let i = 0; i < si.count; i++)
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        all += w;
        if (fingerOf(bones[si.getComponent(i, k)].name)?.finger === f) own += w;
      }
    assert.ok(own / all > 0.8, `${f}: ${own / all}`);
  }
  const palm = root.getObjectByName('Left palm');
  const si = palm.geometry.attributes.skinIndex,
    sw = palm.geometry.attributes.skinWeight;
  let fingers = 0,
    all = 0;
  for (let i = 0; i < si.count; i++)
    for (let k = 0; k < 4; k++) {
      all += sw.getComponent(i, k);
      if (fingerOf(palm.skeleton.bones[si.getComponent(i, k)].name))
        fingers += sw.getComponent(i, k);
    }
  assert.ok(
    fingers / all < 0.12,
    `the palm's share on the fingers: ${fingers / all}`,
  );
});

function tipOf(root, side = 'left') {
  root.updateMatrixWorld(true);
  const S = side === 'left' ? 'Left' : 'Right';
  const sk = skeletonOf(root);
  const w = world(sk.byName.get(`${S}Hand`));
  const tip = world(sk.byName.get(`${S}HandMiddle4`));
  return w.distanceTo(tip);
}

test('a fist closes every finger toward the palm, a grip less, pointing keeps the index out, open puts them back', () => {
  const { root } = person();
  const sk = skeletonOf(root);
  const open = tipOf(root);
  const index = () =>
    world(sk.byName.get('LeftHandIndex4')).distanceTo(
      world(sk.byName.get('LeftHand')),
    );
  const indexOpen = index();
  shapeHand(root, 'left', 'fist');
  const fist = tipOf(root);
  assert.ok(fist < open * 0.62, `fist ${fist} of ${open}`);
  const palmSide =
    world(sk.byName.get('LeftHandMiddle4')).x -
    world(sk.byName.get('LeftHandMiddle1')).x;
  assert.ok(palmSide < -0.01, String(palmSide));
  assert.ok(Math.abs(tipOf(root, 'right') - open) < 1e-6);
  shapeHand(root, 'left', 'grip');
  const grip = tipOf(root);
  assert.ok(grip > fist && grip < open * 0.85, `grip ${grip}`);
  shapeHand(root, 'left', 'point');
  assert.ok(Math.abs(index() - indexOpen) < 1e-6);
  assert.ok(tipOf(root) < open * 0.62);
  shapeHand(root, 'both', 'open');
  assert.ok(Math.abs(tipOf(root) - open) < 1e-6);
  shapeHand(root, 'left', 'fist', 0.5);
  assert.ok(tipOf(root) < open && tipOf(root) > fist);
});

test('a hand shape on a rig without fingers says why', () => {
  const g = new Group();
  const m = new Mesh(
    new BoxGeometry(0.3, 1.6, 0.2, 1, 8, 1),
    new MeshStandardMaterial(),
  );
  m.position.y = 0.9;
  g.add(m);
  assert.throws(() => shapeHand(g, 'both', 'fist'), /no finger bones/);
  assert.throws(() => shapeHand(g, 'both', 'claw'), /A hand shape is one of/);
});

test('finger names whatever the rig’s prefix: Mixamo’s, with a colon, Little as Pinky', () => {
  assert.deepEqual(fingerOf('mixamorig:LeftHandIndex2'), {
    side: 'left',
    finger: 'Index',
    joint: 2,
  });
  assert.deepEqual(fingerOf('mixamorigRightHandThumb1'), {
    side: 'right',
    finger: 'Thumb',
    joint: 1,
  });
  assert.deepEqual(fingerOf('RightHandLittle3'), {
    side: 'right',
    finger: 'Pinky',
    joint: 3,
  });
  assert.equal(fingerOf('LeftHand'), null);
  assert.equal(fingerOf('LeftForeArm'), null);
});

test('the agent’s hand command: a step to undo, and keyed in a motion', () => {
  const { ops } = cleanAgentOps([
    { op: 'hand', hand: 'right', shape: 'grip' },
    { op: 'hand', shape: 'claw' },
    { op: 'hand', hand: 'up', shape: 'fist', amount: 3 },
  ]);
  assert.deepEqual(ops, [
    { t: 'handPose', hand: 'right', shape: 'grip' },
    { t: 'handPose', hand: 'both', shape: 'fist', amount: 1 },
  ]);
  const { root } = person();
  const open = tipOf(root, 'right');
  const step = applyOps({ root }, ops.slice(0, 1));
  assert.equal(step.count, 1, JSON.stringify(step.skipped));
  assert.ok(tipOf(root, 'right') < open * 0.85);
  step.undo();
  assert.ok(Math.abs(tipOf(root, 'right') - open) < 1e-6);
  const keyed = cleanAgentOps([
    {
      op: 'key_pose',
      clip: 'Grab',
      time: 0.5,
      do: [{ op: 'hand', hand: 'left', shape: 'fist' }],
    },
  ]).ops;
  assert.deepEqual(keyed[0].do, [
    { t: 'handPose', hand: 'left', shape: 'fist' },
  ]);
  const rules = model3dRules();
  assert.match(
    rules,
    /\{"op":"hand","hand":"left\|right\|both","shape":"open\|relaxed\|fist\|grip\|point\|thumbs_up\|peace","amount":1\}/,
  );
  assert.match(rules, /each hand gets a thumb and four fingers/);
  assert.match(rules, /reset_bone, hand\]/);
});

test('every shape names its label; Export › VRM carries the fingers as VRM’s finger bones', async () => {
  for (const s of Object.values(HAND_SHAPES))
    assert.ok(s.label && s.fingers.length === 3 && s.thumb.length === 3);
  const { root } = person();
  assert.equal(vrmFingers(root).length, 30);
  const made = await vrmFile(root, {
    name: 'Hero',
    exportGlb: (r) => exportGlb(r, []),
  });
  const { json } = readGlb(made.bytes);
  const hb = json.extensions.VRMC_vrm.humanoid.humanBones;
  const name = (k) => json.nodes[hb[k].node].name;
  assert.equal(name('leftThumbMetacarpal'), 'LeftHandThumb1');
  assert.equal(name('leftIndexProximal'), 'LeftHandIndex1');
  assert.equal(name('rightLittleDistal'), 'RightHandPinky3');
  assert.equal(made.bones.length, 19 + 30);
  assert.equal(fingersOf(root).left.Index.length, 3);
});
