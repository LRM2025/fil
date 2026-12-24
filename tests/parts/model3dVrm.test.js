import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  MeshStandardMaterial,
  Scene,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exportGlb, EXPORTS } from '../../src/backend/model3d/exports.js';
import {
  addVrm,
  expressionOf,
  readGlb,
  vrmCopy,
  vrmFile,
  vrmRefusal,
  writeGlb,
} from '../../src/backend/model3d/vrm.js';
import { boneRoles } from '../../src/backend/model3d/bones.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((r) => ((this.result = r), this.onloadend?.()));
  }
  readAsDataURL(b) {
    b.arrayBuffer().then(
      (r) => (
        (this.result = `data:${b.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`),
        this.onloadend?.()
      ),
    );
  }
};

function person({ units = 1, shapes = [], at = [0, 0, 0], without = [] } = {}) {
  const u = units;
  const spec = [
    ['Hips', null, [0, 1, 0]],
    ['Spine', 'Hips', [0, 0.15, 0]],
    ['Spine2', 'Spine', [0, 0.15, 0]],
    ['Neck', 'Spine2', [0, 0.2, 0]],
    ['Head', 'Neck', [0, 0.1, 0]],
    ['HeadTop_End', 'Head', [0, 0.2, 0]],
    ...['Left', 'Right'].flatMap((side) => {
      const s = side === 'Left' ? 1 : -1;
      return [
        [`${side}Shoulder`, 'Spine2', [0.06 * s, 0.15, 0]],
        [`${side}Arm`, `${side}Shoulder`, [0.1 * s, 0, 0]],
        [`${side}ForeArm`, `${side}Arm`, [0.2 * s, -0.2, 0]],
        [`${side}Hand`, `${side}ForeArm`, [0.18 * s, -0.18, 0]],
        [`${side}HandIndex1`, `${side}Hand`, [0.05 * s, -0.05, 0]],
        [`${side}UpLeg`, 'Hips', [0.1 * s, -0.05, 0]],
        [`${side}Leg`, `${side}UpLeg`, [0, -0.45, 0]],
        [`${side}Foot`, `${side}Leg`, [0, -0.45, 0]],
        [`${side}ToeBase`, `${side}Foot`, [0, -0.04, 0.1]],
      ];
    }),
  ].filter(([n]) => !without.includes(n));
  const bones = new Map();
  for (const [name, parent, p] of spec) {
    const b = new Bone();
    b.name = name;
    b.position.set(p[0] * u, p[1] * u, p[2] * u);
    bones.set(name, b);
    if (parent) bones.get(parent)?.add(b);
  }
  const list = [...bones.values()];
  const root = new Group();
  root.position.set(...at);
  const hips = bones.get('Hips');
  root.add(hips);
  root.updateMatrixWorld(true);
  const pos = [];
  const idx = [];
  const wt = [];
  list.forEach((b, i) => {
    const w = b.getWorldPosition(new Vector3()).sub(root.position);
    const d = 0.02 * u;
    pos.push(w.x - d, w.y, w.z, w.x + d, w.y, w.z, w.x, w.y + d, w.z + d);
    for (let k = 0; k < 3; k++) (idx.push(i, 0, 0, 0), wt.push(1, 0, 0, 0));
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(idx), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(wt), 4));
  g.computeVertexNormals();
  if (shapes.length) {
    g.morphAttributes.position = shapes.map(
      () => new BufferAttribute(new Float32Array(pos.length), 3),
    );
  }
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial());
  mesh.name = 'Body';
  if (shapes.length) {
    mesh.updateMorphTargets();
    mesh.morphTargetDictionary = Object.fromEntries(
      shapes.map((s, i) => [s, i]),
    );
  }
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(list));
  new Scene().add(root);
  return { root, mesh, bones };
}
const worldOf = (mesh, name) => {
  const i = mesh.skeleton.bones.findIndex((b) => b.name === name);
  return mesh
    .getVertexPosition(i * 3 + 2, new Vector3())
    .applyMatrix4(mesh.matrixWorld);
};

test('a VRM needs a person’s skeleton', () => {
  assert.equal(vrmRefusal(person().root), null);
  assert.match(vrmRefusal(new Group()), /rig it first/);
  assert.match(
    vrmRefusal(
      person({ without: ['LeftForeArm', 'LeftHand', 'LeftHandIndex1'] }).root,
    ),
    /no left forearm, left hand/,
  );
});

test('a Blender rig as a file keeps it (upperarm.L as upperarmL) is a person too; its IK and slot bones aren’t', () => {
  const kaykit = [
    'root',
    'hips',
    'spine',
    'chest',
    'head',
    'upperarml',
    'lowerarml',
    'wristl',
    'handl',
    'handslotl',
    'upperarmr',
    'lowerarmr',
    'wristr',
    'handr',
    'handslotr',
    'upperlegl',
    'lowerlegl',
    'footl',
    'toesl',
    'upperlegr',
    'lowerlegr',
    'footr',
    'toesr',
    'kneeIKl',
    'heelIKl',
    'IK-footl',
    'control-foot-rolll',
    'elbowIKl',
    'handIKl',
    'handIKr',
  ];
  const roles = boneRoles(kaykit);
  assert.deepEqual(
    [
      'leftUpperArm',
      'leftForearm',
      'leftHand',
      'rightHand',
      'leftThigh',
      'leftShin',
      'leftFoot',
      'rightFoot',
      'hips',
      'spine',
      'chest',
      'head',
    ].map((r) => roles[r]),
    [
      'upperarml',
      'lowerarml',
      'wristl',
      'wristr',
      'upperlegl',
      'lowerlegl',
      'footl',
      'footr',
      'hips',
      'spine',
      'chest',
      'head',
    ],
  );
  assert.equal(
    boneRoles(['thighL', 'shinL', 'footL', 'thighR'].map((n) => n)).leftThigh,
    'thighL',
  );
  assert.equal(boneRoles(['collar', 'shoulder']).leftShoulder, undefined);
});

test('blend shapes that are expressions by name, whatever the rig calls them', () => {
  const want = {
    eyeBlinkLeft: 'blinkLeft',
    Blink_R: 'blinkRight',
    Blink: 'blink',
    jawOpen: 'aa',
    viseme_aa: 'aa',
    Fcl_MTH_I: 'ih',
    Mouth_U: 'ou',
    E: 'ee',
    viseme_O: 'oh',
    Smile: 'happy',
    Angry: 'angry',
    sad: 'sad',
    Surprised: 'surprised',
    relaxed: 'relaxed',
    browInnerUp: null,
    cheekPuff: null,
  };
  for (const [n, e] of Object.entries(want))
    assert.equal(expressionOf(n), e, n);
});

test('the copy is T-posed, that its rest, on the origin, and the model itself is untouched', () => {
  const { root, mesh } = person({ at: [3, 0, -2] });
  const handBefore = worldOf(mesh, 'LeftHand');
  const { copy, height, scaled } = vrmCopy(root);
  const cm = copy.getObjectByName('Body');
  const arm = worldOf(cm, 'LeftArm');
  const hand = worldOf(cm, 'LeftHand');
  assert.ok(Math.abs(hand.y - arm.y) < 1e-3, `level: ${hand.y} ${arm.y}`);
  assert.ok(hand.x - arm.x > 0.45, 'out to its left (+x)');
  for (let i = 0; i < cm.skeleton.bones.length; i++) {
    const m = cm.skeleton.bones[i].matrixWorld
      .clone()
      .multiply(cm.skeleton.boneInverses[i]);
    assert.ok(
      m.equals(m.clone().identity()) ||
        m.elements.every((v, k) => Math.abs(v - (k % 5 === 0 ? 1 : 0)) < 1e-5),
      cm.skeleton.bones[i].name,
    );
  }
  const pts = Array.from(
    { length: cm.geometry.attributes.position.count },
    (_, i) =>
      cm.getVertexPosition(i, new Vector3()).applyMatrix4(cm.matrixWorld),
  );
  const low = Math.min(...pts.map((p) => p.y));
  const mid =
    (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
  assert.ok(Math.abs(low) < 1e-6 && Math.abs(mid) < 1e-6, `${low} ${mid}`);
  assert.equal(scaled, false);
  assert.ok(height > 1.7 && height < 1.9, `${height}`);
  assert.ok(worldOf(mesh, 'LeftHand').distanceTo(handBefore) < 1e-9);
});

test('a character in centimetres is made a person’s height in metres; one facing −z is turned to face +z', () => {
  const big = vrmCopy(person({ units: 100 }).root);
  assert.equal(big.scaled, true);
  assert.equal(big.height, 1.7);
  const back = person();
  back.root.rotation.y = Math.PI;
  back.root.updateMatrixWorld(true);
  const { copy } = vrmCopy(back.root, { facing: [0, -1] });
  const cm = copy.getObjectByName('Body');
  assert.ok(worldOf(cm, 'LeftHand').x > 0.4);
  assert.ok(worldOf(cm, 'LeftToeBase').z > worldOf(cm, 'LeftFoot').z);
});

test('a VRM file: its humanoid bones by node, its expressions, its meta; it loads with its arms out', async () => {
  const { root } = person({
    shapes: ['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'browInnerUp'],
  });
  const made = await vrmFile(root, {
    name: 'Ava',
    exportGlb: (copy) => exportGlb(copy, [], { maxTextureSize: 512 }),
  });
  const { json } = readGlb(made.bytes);
  assert.ok(json.extensionsUsed.includes('VRMC_vrm'));
  const vrm = json.extensions.VRMC_vrm;
  assert.equal(vrm.specVersion, '1.0');
  assert.equal(vrm.meta.name, 'Ava');
  assert.deepEqual(vrm.meta.authors, ['Fil']);
  assert.equal(vrm.meta.licenseUrl, 'https://vrm.dev/licenses/1.0/');
  const name = (bone) => json.nodes[vrm.humanoid.humanBones[bone].node].name;
  assert.deepEqual(
    [
      'hips',
      'spine',
      'chest',
      'neck',
      'head',
      'leftShoulder',
      'leftUpperArm',
      'leftLowerArm',
      'leftHand',
      'rightUpperLeg',
      'rightLowerLeg',
      'rightFoot',
    ].map(name),
    [
      'Hips',
      'Spine',
      'Spine2',
      'Neck',
      'Head',
      'LeftShoulder',
      'LeftArm',
      'LeftForeArm',
      'LeftHand',
      'RightUpLeg',
      'RightLeg',
      'RightFoot',
    ],
  );
  assert.equal(made.bones.length, 19);
  assert.deepEqual(Object.keys(vrm.expressions.preset).sort(), [
    'aa',
    'blinkLeft',
    'blinkRight',
  ]);
  assert.deepEqual(vrm.expressions.preset.aa.morphTargetBinds[0].index, 2);
  const glb = await new GLTFLoader().parseAsync(
    made.bytes.buffer.slice(
      made.bytes.byteOffset,
      made.bytes.byteOffset + made.bytes.byteLength,
    ),
    '',
  );
  let body = null;
  glb.scene.traverse((o) => o.isSkinnedMesh && (body = o));
  glb.scene.updateMatrixWorld(true);
  const arm = worldOf(body, 'LeftArm');
  const hand = worldOf(body, 'LeftHand');
  assert.ok(Math.abs(hand.y - arm.y) < 1e-3 && hand.x - arm.x > 0.45);
  assert.equal(glb.animations.length, 0);
});

test('a GLB read and written again is the same file', async () => {
  const bytes = await exportGlb(person().root, []);
  const { json, bin } = readGlb(bytes);
  const again = writeGlb(json, bin);
  const back = readGlb(again);
  assert.deepEqual(back.json, json);
  assert.equal(Buffer.compare(Buffer.from(back.bin), Buffer.from(bin)), 0);
  assert.throws(
    () => addVrm({ nodes: [], skins: [] }, person().root),
    /couldn’t be found/,
  );
});

test('VRM is an export the agent can ask for', () => {
  assert.equal(EXPORTS.vrm.ext, 'vrm');
  assert.deepEqual(
    cleanAgentOps([{ op: 'export', preset: 'vrm' }], new Set()).export,
    { preset: 'vrm' },
  );
  assert.match(model3dRules(), /vrm: VRM, A rigged character as an avatar/);
});
