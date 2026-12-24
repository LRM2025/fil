import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  MeshBasicMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import {
  clipStretch,
  frameMarked,
  REVIEW_AT,
  roleWords,
  stretchEdges,
  stretchWords,
} from '../../src/backend/model3d/clipReview.js';
import { cleanAgentOps } from '../../server/model3d.js';
import {
  model3dEditorText,
  model3dOfReply,
  model3dRules,
  VIEW_FILES,
} from '../../server/model3dChat.js';

function robe({ blend = true } = {}) {
  const hips = new Bone();
  hips.name = 'Hips';
  hips.position.set(0, 1, 0);
  const spine = new Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.2, 0);
  hips.add(spine);
  const thighs = ['Left', 'Right'].map((side, i) => {
    const b = new Bone();
    b.name = `${side}UpLeg`;
    b.position.set(i ? -0.1 : 0.1, -0.05, 0);
    hips.add(b);
    const shin = new Bone();
    shin.name = `${side}Leg`;
    shin.position.set(0, -0.45, 0);
    b.add(shin);
    return b;
  });
  const pos = [],
    idx = [],
    si = [],
    sw = [];
  const rows = 12;
  for (let r = 0; r <= rows; r++) {
    const y = 1 - (r / rows) * 0.6;
    for (const x of [0.05, 0.15]) {
      pos.push(x, y, 0.08);
      const k = blend ? Math.min(1, Math.max(0, (r - 3) / 4)) : 0;
      si.push(0, 2, 0, 0);
      sw.push(1 - k, k, 0, 0);
    }
  }
  for (let r = 0; r < rows; r++) {
    const a = r * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  const bones = [
    hips,
    spine,
    thighs[0],
    thighs[0].children[0],
    thighs[1],
    thighs[1].children[0],
  ];
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  const root = new Group();
  root.add(hips, mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  return root;
}
const sit = () =>
  new AnimationClip('Sit', 2, [
    new QuaternionKeyframeTrack(
      'LeftUpLeg.quaternion',
      [0, 2],
      [
        0,
        0,
        0,
        1,
        ...new Quaternion()
          .setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
          .toArray(),
      ],
    ),
  ]);
const glide = () =>
  new AnimationClip('Glide', 2, [
    new VectorKeyframeTrack('Hips.position', [0, 2], [0, 1, 0, 0, 1, 1]),
  ]);

test('a sit that bends the thigh under a robe shared with the hips pulls it out of shape, and says where and when', () => {
  const root = robe();
  const edges = stretchEdges(root);
  assert.ok(edges.length > 20);
  assert.deepEqual([...new Set(edges.map((e) => e.role))].sort(), [
    'hips',
    'leftThigh',
  ]);
  const out = clipStretch(root, sit(), { edges });
  assert.ok(out.length >= 1, JSON.stringify(out));
  assert.ok(out[0].stretch > 0.3, `stretch ${out[0].stretch}`);
  assert.equal(out[0].at, Math.round(2 * REVIEW_AT.at(-1) * 100) / 100);
  assert.match(
    stretchWords(out[0]),
    /^what moves with the (hips|left thigh) stretches \d+% out of shape at 1\.84 s$/,
  );
  assert.equal(root.getObjectByName('LeftUpLeg').quaternion.w, 1);
});

test('moving the whole body, or a part bound to one bone, stretches nothing', () => {
  assert.deepEqual(clipStretch(robe(), glide()), []);
  assert.deepEqual(clipStretch(robe({ blend: false }), sit()), []);
  assert.deepEqual(stretchEdges(new Group()), []);
});

test('a frame is marked near an overlap’s span or a stretch’s moment', () => {
  const problems = {
    overlaps: [{ from: 0.8, to: 1.2 }],
    stretch: [{ at: 1.84 }],
  };
  assert.equal(frameMarked(0.12, 2, problems), false);
  assert.equal(frameMarked(1.0, 2, problems), true);
  assert.equal(frameMarked(1.7, 2, problems), true);
  assert.equal(frameMarked(0.6, 2, {}), false);
  assert.equal(roleWords('leftUpperArm'), 'the left upper arm');
  assert.equal(roleWords('spine'), 'the waist');
});

test('the agent asks for a review of every clip, gets it as a picture after a new motion’s frames, and is told how to work through it', () => {
  assert.equal(
    cleanAgentOps([{ op: 'review_clips' }], new Set()).reviewClips,
    true,
  );
  const e = model3dOfReply(
    {
      to: 1,
      summary: 'Reviewing',
      commands: JSON.stringify([{ op: 'review_clips' }]),
      code: [],
    },
    { node: 'n', ids: new Set() },
  );
  assert.equal(e.reviewClips, true);
  assert.ok(VIEW_FILES.includes('clips.jpg'));
  const text = model3dEditorText({
    n: { name: 'Hero' },
    k: 2,
    scene: { parts: [] },
    views: 4,
    shown: ['view', 'view2', 'view3', 'clips'],
    check: 1,
    motion: 'Walk',
  });
  assert.match(text, /The first 3 images are frames of “Walk”/);
  assert.match(
    text,
    /The last image is every clip \(the first six, a row each\)/,
  );
  const rules = model3dRules();
  assert.match(rules, /\{"op":"review_clips"\}/);
  assert.match(
    rules,
    /fix one clip\\?'s worst problem per step|fix one clip's worst problem per step/,
  );
});
