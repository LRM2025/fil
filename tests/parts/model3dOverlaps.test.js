import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  LoopOnce,
  BoxGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  bodyOf,
  clipOverlaps,
  fixOverlaps,
  overlapWords,
  OVERLAP_MOST,
} from '../../src/backend/model3d/overlaps.js';
import { applyOp, ensureIds } from '../../src/backend/model3d/scene.js';
import { skeletonOf } from '../../src/backend/model3d/pose.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function figure() {
  const root = new Scene();
  const bones = [];
  const bone = (name, parent, [x, y, z]) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    (parent || root).add(b);
    bones.push(b);
    return b;
  };
  const hips = bone('Hips', null, [0, 1, 0]);
  const chest = bone('Chest', bone('Spine', hips, [0, 0.15, 0]), [0, 0.2, 0]);
  bone('Head', bone('Neck', chest, [0, 0.15, 0]), [0, 0.1, 0]);
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const arm = bone(
      `${side}Arm`,
      bone(`${side}Shoulder`, chest, [0.1 * s, 0.1, 0]),
      [0.15 * s, 0, 0],
    );
    bone(
      `${side}Hand`,
      bone(`${side}ForeArm`, arm, [0, -0.28, 0]),
      [0, -0.26, 0],
    );
    bone(
      `${side}Foot`,
      bone(
        `${side}Leg`,
        bone(`${side}UpLeg`, hips, [0.1 * s, -0.05, 0]),
        [0, -0.45, 0],
      ),
      [0, -0.42, 0],
    );
  }
  root.updateMatrixWorld(true);
  const at = (n) => bones.findIndex((b) => b.name === n);
  const boxes = [
    ['Spine', [-0.16, 0.95, -0.1], [0.16, 1.5, 0.1]],
    ['Head', [-0.1, 1.55, -0.1], [0.1, 1.8, 0.1]],
  ];
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const x = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    boxes.push(
      [
        `${side}Arm`,
        [x(0.21, 0.29)[0], 1.17, -0.04],
        [x(0.21, 0.29)[1], 1.45, 0.04],
      ],
      [
        `${side}ForeArm`,
        [x(0.215, 0.285)[0], 0.91, -0.035],
        [x(0.215, 0.285)[1], 1.17, 0.035],
      ],
      [
        `${side}Hand`,
        [x(0.22, 0.28)[0], 0.75, -0.03],
        [x(0.22, 0.28)[1], 0.91, 0.03],
      ],
      [
        `${side}UpLeg`,
        [x(0.04, 0.16)[0], 0.5, -0.06],
        [x(0.04, 0.16)[1], 0.95, 0.06],
      ],
      [
        `${side}Leg`,
        [x(0.05, 0.15)[0], 0.08, -0.05],
        [x(0.05, 0.15)[1], 0.5, 0.05],
      ],
      [
        `${side}Foot`,
        [x(0.05, 0.15)[0], 0, -0.05],
        [x(0.05, 0.15)[1], 0.08, 0.12],
      ],
    );
  }
  const seg = (d) => Math.max(1, Math.ceil(d / 0.02));
  const geos = boxes.map(([b, [x0, y0, z0], [x1, y1, z1]]) => {
    const g = new BoxGeometry(
      x1 - x0,
      y1 - y0,
      z1 - z0,
      seg(x1 - x0),
      seg(y1 - y0),
      seg(z1 - z0),
    ).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const n = g.attributes.position.count;
    g.setAttribute(
      'skinIndex',
      new Uint16BufferAttribute(
        Array.from({ length: n }, () => [at(b), 0, 0, 0]).flat(),
        4,
      ),
    );
    g.setAttribute(
      'skinWeight',
      new Float32BufferAttribute(
        Array.from({ length: n }, () => [1, 0, 0, 0]).flat(),
        4,
      ),
    );
    return g;
  });
  const mesh = new SkinnedMesh(
    mergeGeometries(geos),
    new MeshStandardMaterial(),
  );
  mesh.name = 'Body';
  root.add(mesh);
  mesh.bind(new Skeleton(bones));
  ensureIds(root);
  root.updateMatrixWorld(true);
  return root;
}
const turn = (axis, deg) =>
  new Quaternion()
    .setFromAxisAngle(new Vector3(...axis), (deg * Math.PI) / 180)
    .toArray();
const reachIn = () =>
  new AnimationClip('Reach in', 1, [
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 1],
      [...turn([0, 0, 1], 0), ...turn([0, 0, 1], -13)],
    ),
  ]);
const sinking = () =>
  new AnimationClip('Sink', 1, [
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, 1, 0, 0, 0.9, 0]),
  ]);
const handAt = (root, clip, t) => {
  const { roles } = skeletonOf(root);
  const out = {};
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(t);
  root.updateMatrixWorld(true);
  out.hand = roles.leftHand.getWorldPosition(new Vector3());
  out.hips = roles.hips.getWorldPosition(new Vector3());
  mixer.stopAllAction();
  return out;
};

test('a hand swung into a thigh, and a body sinking into the floor, are found and said', () => {
  const root = figure();
  const body = bodyOf(root);
  assert.ok(Math.abs(body.H - 1.8) < 1e-6);
  assert.deepEqual(Object.keys(body.radius).sort(), [
    'leftShin',
    'leftThigh',
    'rightShin',
    'rightThigh',
    'torso',
  ]);
  const still = new AnimationClip('Still', 1, [
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 1],
      [...turn([0, 0, 1], 0), ...turn([0, 0, 1], 0)],
    ),
  ]);
  assert.deepEqual(clipOverlaps(root, still, { body }), []);
  const found = clipOverlaps(root, reachIn(), { body });
  const hand = found.find((o) => o.part === 'leftHand');
  assert.equal(hand.into, 'leftThigh');
  assert.ok(found.some((o) => o.part === 'leftForearm'));
  assert.ok(found.every((o) => !o.part.startsWith('right')));
  assert.ok(hand.depth > OVERLAP_MOST && hand.depth < 0.05, hand.depth);
  assert.equal(hand.to, 1);
  assert.ok(hand.from > 0.5 && hand.from < 1, hand.from);
  assert.match(
    overlapWords(hand),
    /^the left hand goes \d% of its height into the left thigh, 0\.\d+–1 s$/,
  );
  assert.ok(
    skeletonOf(root).roles.leftUpperArm.quaternion.equals(new Quaternion()),
  );
  const [sink] = clipOverlaps(root, sinking(), { body });
  assert.deepEqual([sink.part, sink.into], ['body', 'floor']);
  assert.ok(Math.abs(sink.depth - 0.1 / 1.8) < 0.003, sink.depth);
  assert.match(
    overlapWords(sink),
    /^it sinks 6% of its height into the floor, 0\.\d+–1 s$/,
  );
});

test('the fix lifts the hand out of the thigh and the body out of the floor, and keeps the rest', () => {
  const root = figure();
  const body = bodyOf(root);
  const before = handAt(root, reachIn(), 1);
  const { clip, fixed } = fixOverlaps(root, reachIn(), { body });
  assert.ok(fixed.some((o) => o.part === 'leftHand' && o.into === 'leftThigh'));
  assert.equal(clip.name, 'Reach in');
  assert.deepEqual(clipOverlaps(root, clip, { body }), []);
  const after = handAt(root, clip, 1);
  assert.ok(
    after.hand.x > before.hand.x + 0.02 && after.hand.x < before.hand.x + 0.12,
    `${before.hand.x} → ${after.hand.x}`,
  );
  assert.ok(
    handAt(root, clip, 0).hand.distanceTo(handAt(root, reachIn(), 0).hand) <
      1e-3,
  );
  const sunk = fixOverlaps(root, sinking(), { body });
  assert.deepEqual(clipOverlaps(root, sunk.clip, { body }), []);
  assert.ok(
    handAt(root, sunk.clip, 1).hips.y > 0.995,
    handAt(root, sunk.clip, 1).hips.y,
  );
  const still = new AnimationClip('Still', 1, [
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 1],
      [...turn([0, 0, 1], 0), ...turn([0, 0, 1], 0)],
    ),
  ]);
  assert.equal(fixOverlaps(root, still, { body }).clip, still);
});

test('Fix overlaps is one step to undo, and the agent is told to fix them', () => {
  const root = figure();
  const anims = { current: [reachIn(), sinking()] };
  const done = applyOp({ root, anims }, { t: 'clipFix', name: 'Reach in' });
  assert.match(
    done.fact,
    /^Reach in: fixed \d overlaps, the deepest the left (hand|forearm) \d% into the left thigh$/,
  );
  assert.deepEqual(clipOverlaps(root, anims.current[0]), []);
  done.undo();
  assert.ok(clipOverlaps(root, anims.current[0]).length > 0);
  assert.throws(
    () => applyOp({ root, anims }, { t: 'clipFix', name: 'Nope' }),
    /no animation Nope/,
  );
  const out = cleanAgentOps(
    [{ op: 'fix_overlaps', clip: 'Sit' }, { op: 'fix_overlaps' }],
    new Set(),
  );
  assert.deepEqual(out.ops, [{ t: 'clipFix', name: 'Sit' }]);
  const rules = model3dRules(2);
  assert.ok(rules.includes('"op":"fix_overlaps"'));
  assert.match(rules, /A motion with overlaps isn’t finished/);
});
