import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  LoopOnce,
  BoxGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Scene,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import {
  cameraAt,
  inPlaceClip,
  layerClips,
  lightsAt,
  loopClip,
  maskBones,
  retargetClip,
  speedClip,
  valueAt,
} from '../../src/backend/model3d/anim.js';
import {
  aimBone,
  poseOf,
  rememberPose,
  skeletonOf,
} from '../../src/backend/model3d/pose.js';
import { applyOp } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function rig(names, armDir) {
  const root = new Scene();
  const bone = (name, [x, y, z], parent) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    (parent || root).add(b);
    return b;
  };
  const hips = bone(names.hips, [0, 1, 0]);
  const chest = bone(
    names.chest,
    [0, 0.2, 0],
    bone(names.spine, [0, 0.1, 0], hips),
  );
  bone(names.head, [0, 0.1, 0], bone(names.neck, [0, 0.15, 0], chest));
  for (const [side, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const n = (k) => names[k](side);
    const shoulder = bone(n('shoulder'), [0.05 * s, 0.1, 0], chest);
    const d = new Vector3(armDir[0] * s, armDir[1], 0).normalize();
    const hand = bone(
      n('hand'),
      d.clone().multiplyScalar(0.25).toArray(),
      bone(
        n('forearm'),
        d.clone().multiplyScalar(0.25).toArray(),
        bone(n('upper'), [0.1 * s, 0, 0], shoulder),
      ),
    );
    bone(n('finger'), d.clone().multiplyScalar(0.08).toArray(), hand);
    const foot = bone(
      n('foot'),
      [0, -0.45, 0],
      bone(
        n('shin'),
        [0, -0.45, 0],
        bone(n('thigh'), [0.1 * s, -0.05, 0], hips),
      ),
    );
    bone(n('toe'), [0, -0.05, 0.1], foot);
  }
  root.updateMatrixWorld(true);
  rememberPose(root);
  return root;
}
const side = (L, R) => (s) => (s === 'L' ? L : R);
const MIXAMO = {
  hips: 'Hips',
  spine: 'Spine',
  chest: 'Spine2',
  neck: 'Neck',
  head: 'Head',
  shoulder: side('LeftShoulder', 'RightShoulder'),
  upper: side('LeftArm', 'RightArm'),
  forearm: side('LeftForeArm', 'RightForeArm'),
  hand: side('LeftHand', 'RightHand'),
  finger: side('LeftHandMiddle1', 'RightHandMiddle1'),
  thigh: side('LeftUpLeg', 'RightUpLeg'),
  shin: side('LeftLeg', 'RightLeg'),
  foot: side('LeftFoot', 'RightFoot'),
  toe: side('LeftToeBase', 'RightToeBase'),
};
const TRIPO = {
  hips: 'Hip',
  spine: 'Spine01',
  chest: 'Spine02',
  neck: 'Neck',
  head: 'Head',
  shoulder: (s) => `${s}_Clavicle`,
  upper: (s) => `${s}_Upperarm`,
  forearm: (s) => `${s}_Forearm`,
  hand: (s) => `${s}_Hand`,
  finger: (s) => `${s}_Finger1`,
  thigh: (s) => `${s}_Thigh`,
  shin: (s) => `${s}_Calf`,
  foot: (s) => `${s}_Foot`,
  toe: (s) => `${s}_ToeBase`,
};
const W = (b) => b.getWorldPosition(new Vector3());
const dir = (sk, a, b) => W(sk.roles[b]).sub(W(sk.roles[a])).normalize();
const near = (a, b, eps = 2e-3) =>
  assert.ok(
    a.distanceTo(b) < eps,
    `${a.toArray().map((v) => v.toFixed(3))} vs ${b.toArray().map((v) => v.toFixed(3))}`,
  );
const playAt = (root, clip, t) => {
  const m = new AnimationMixer(root);
  const a = m.clipAction(clip);
  a.setLoop(LoopOnce, 1);
  a.clampWhenFinished = true;
  a.play();
  m.setTime(t);
  root.updateMatrixWorld(true);
  return () => (m.stopAllAction(), m.uncacheRoot(root));
};

test('a keyed clip bakes to a clip of its keys, eased between them, its keys kept in the file', () => {
  const root = rig(MIXAMO, [1, 0]);
  const anims = { current: [] };
  const ctx = { root, anims };
  applyOp(ctx, { t: 'clipNew', name: 'Wave', seconds: 1 });
  applyOp(ctx, {
    t: 'key',
    clip: 'Wave',
    kind: 'bone',
    target: 'leftUpperArm',
    time: 0,
    ease: 'inout',
  });
  const up = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
    .toArray();
  applyOp(ctx, {
    t: 'key',
    clip: 'Wave',
    kind: 'bone',
    target: 'LeftArm',
    time: 1,
    value: [...up, 0.1, 0, 0],
  });
  const data = root.userData.fil.keys.Wave;
  assert.equal(Object.keys(data.tracks).length, 1);
  const tr = data.tracks['bone:LeftArm'];
  assert.deepEqual(
    tr.keys.map((k) => k.t),
    [0, 1],
  );
  const at = (t) =>
    new Quaternion().fromArray(valueAt(tr, t)).angleTo(new Quaternion());
  assert.ok(Math.abs(at(0.5) - Math.PI / 4) < 1e-3);
  assert.ok(at(0.25) < (Math.PI / 2) * 0.1);
  const clip = anims.current[0];
  assert.equal(clip.name, 'Wave');
  assert.equal(clip.tracks[0].name, 'LeftArm.quaternion');
  assert.equal(
    clip.tracks.length,
    1,
    'no place track where the bone doesn’t move',
  );
  const stop = playAt(root, clip, 1);
  near(
    dir(skeletonOf(root), 'leftUpperArm', 'leftForearm'),
    new Vector3(0, 1, 0),
  );
  stop();
  const mv = applyOp(ctx, {
    t: 'keyMove',
    clip: 'Wave',
    kind: 'bone',
    target: 'LeftArm',
    time: 1,
    to: 1.5,
  });
  assert.equal(root.userData.fil.keys.Wave.length, 1.5);
  applyOp(ctx, {
    t: 'keyEase',
    clip: 'Wave',
    kind: 'bone',
    target: 'LeftArm',
    time: 0,
    ease: 'step',
  });
  assert.equal(
    root.userData.fil.keys.Wave.tracks['bone:LeftArm'].keys[0].e,
    'step',
  );
  const del = applyOp(ctx, {
    t: 'keyDel',
    clip: 'Wave',
    kind: 'bone',
    target: 'LeftArm',
    time: 0,
  });
  assert.equal(
    root.userData.fil.keys.Wave.tracks['bone:LeftArm'].keys.length,
    1,
  );
  del.undo();
  assert.equal(
    root.userData.fil.keys.Wave.tracks['bone:LeftArm'].keys.length,
    2,
  );
  mv.undo();
  assert.throws(
    () =>
      applyOp(ctx, {
        t: 'key',
        clip: 'Nope',
        kind: 'bone',
        target: 'Head',
        time: 0,
      }),
    /no keyed clip Nope/,
  );
  applyOp(ctx, { t: 'clipname', name: 'Wave', to: 'Hello' });
  assert.ok(root.userData.fil.keys.Hello && !root.userData.fil.keys.Wave);
  const gone = applyOp(ctx, { t: 'clipdel', name: 'Hello' });
  assert.equal(root.userData.fil.keys.Hello, undefined);
  gone.undo();
  assert.ok(root.userData.fil.keys.Hello);
});

test('a pose keyed at a time keys the bones it changed, from the clip’s own pose there; the model keeps its pose', () => {
  const root = rig(MIXAMO, [1, 0]);
  const rest = poseOf(root);
  const anims = { current: [] };
  const ctx = { root, anims };
  applyOp(ctx, { t: 'clipNew', name: 'Reach', seconds: 2 });
  const step = applyOp(ctx, {
    t: 'keyPose',
    clip: 'Reach',
    time: 1,
    do: [{ t: 'aim', bone: 'rightUpperArm', dir: [0, 1, 0] }],
  });
  const keyed = Object.keys(root.userData.fil.keys.Reach.tracks);
  assert.deepEqual(keyed, ['bone:RightArm']);
  assert.deepEqual(poseOf(root), rest);
  assert.deepEqual(step.clips, ['Reach']);
  assert.throws(
    () => applyOp(ctx, { t: 'keyPose', clip: 'Reach', time: 1, do: [] }),
    /changed no bones/,
  );
});

test('a bone a pose names is keyed though another moved, so a held arm holds', () => {
  const root = rig(MIXAMO, [1, 0]);
  const anims = { current: [] };
  const ctx = { root, anims };
  applyOp(ctx, { t: 'clipNew', name: 'Wave', seconds: 2 });
  const pose = (time, fore) =>
    applyOp(ctx, {
      t: 'keyPose',
      clip: 'Wave',
      time,
      do: [
        { t: 'aim', bone: 'rightUpperArm', dir: [-0.7, 0.7, 0] },
        { t: 'aim', bone: 'rightForearm', dir: fore },
      ],
    });
  pose(0.3, [0, 1, 0]);
  pose(1.5, [-0.6, 0.8, 0]);
  const tracks = root.userData.fil.keys.Wave.tracks;
  assert.deepEqual(
    tracks['bone:RightArm'].keys.map((k) => k.t),
    [0.3, 1.5],
  );
  assert.deepEqual(
    tracks['bone:RightForeArm'].keys.map((k) => k.t),
    [0.3, 1.5],
  );
  applyOp(ctx, {
    t: 'keyPose',
    clip: 'Wave',
    time: 2,
    do: [{ t: 'resetBone', bone: 'rightUpperArm' }],
  });
  const a = tracks['bone:RightArm'].keys;
  assert.deepEqual(
    a[0].v.slice(0, 4),
    root.userData.fil.keys.Wave.tracks['bone:RightArm'].keys[1].v.slice(0, 4),
  );
  applyOp(ctx, { t: 'clipNew', name: 'Rest', seconds: 2 });
  applyOp(ctx, {
    t: 'keyPose',
    clip: 'Rest',
    time: 0,
    do: [{ t: 'posePreset', preset: 'rest' }],
  });
  assert.ok(Object.keys(root.userData.fil.keys.Rest.tracks).length > 4);
  assert.throws(
    () => applyOp(ctx, { t: 'keyPose', clip: 'Rest', time: 1, do: [] }),
    /changed no bones/,
  );
  assert.match(model3dRules(), /keys the bones those commands name or change/);
});

test('the agent keys pose to pose: an arm raised at one key holds through the keys after it until one moves it', () => {
  const root = rig(MIXAMO, [1, 0]);
  const anims = { current: [] };
  const ctx = { root, anims };
  const keys = (hold) => {
    const name = hold ? 'Held' : 'Slid';
    applyOp(ctx, { t: 'clipNew', name, seconds: 2 });
    applyOp(ctx, {
      t: 'keyPose',
      clip: name,
      time: 0,
      do: [{ t: 'posePreset', preset: 'rest' }],
      bones: 'all',
      hold: undefined,
    });
    applyOp(ctx, {
      t: 'keyPose',
      clip: name,
      time: 0.35,
      do: [
        { t: 'aim', bone: 'rightUpperArm', dir: [-0.8, 0.6, 0] },
        { t: 'aim', bone: 'rightForearm', dir: [-0.2, 1, 0] },
      ],
      hold,
    });
    for (const [time, x] of [
      [0.65, -0.75],
      [0.95, 0.35],
      [1.25, -0.75],
      [1.55, 0.35],
    ])
      applyOp(ctx, {
        t: 'keyPose',
        clip: name,
        time,
        do: [{ t: 'aim', bone: 'rightForearm', dir: [x, 1, 0] }],
        hold,
      });
    applyOp(ctx, {
      t: 'keyPose',
      clip: name,
      time: 2,
      do: [{ t: 'posePreset', preset: 'rest' }],
      bones: 'all',
    });
    return root.userData.fil.keys[name].tracks['bone:RightArm'].keys;
  };
  assert.deepEqual(
    keys(undefined).map((k) => k.t),
    [0, 0.35, 2],
  );
  const held = keys(true);
  assert.deepEqual(
    held.map((k) => k.t),
    [0, 0.35, 0.65, 0.95, 1.25, 1.55, 2],
  );
  for (const k of held.slice(2, 6))
    assert.deepEqual(k.v.slice(0, 4), held[1].v.slice(0, 4));
  const ids = new Set();
  assert.equal(
    cleanAgentOps(
      [
        {
          op: 'key_pose',
          clip: 'Wave',
          time: 1,
          do: [{ op: 'aim', bone: 'rightForearm', direction: [0, 1, 0] }],
        },
      ],
      ids,
    ).ops[0].hold,
    true,
  );
  assert.equal(
    cleanAgentOps(
      [
        {
          op: 'key_pose',
          clip: 'Wave',
          time: 1,
          do: [],
          bones: ['rightForearm'],
        },
      ],
      ids,
    ).ops[0].hold,
    undefined,
  );
  assert.match(
    model3dRules(),
    /pose to pose: a bone keyed before and not since holds/,
  );
});

test('parts, lights and the camera are keyed too: parts in the clip, lights and the camera beside it', () => {
  const root = rig(MIXAMO, [1, 0]);
  const box = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  box.userData.fid = 'p1';
  root.add(box);
  root.userData.fil = {
    look: {
      lights: [
        {
          id: 'l1',
          kind: 'sun',
          name: 'Key',
          strength: 1,
          around: 0,
          height: 45,
          color: '#ffffff',
        },
      ],
    },
  };
  const anims = { current: [] };
  const ctx = { root, anims };
  applyOp(ctx, { t: 'clipNew', name: 'Show', seconds: 2 });
  applyOp(ctx, { t: 'key', clip: 'Show', kind: 'part', target: 'p1', time: 0 });
  box.position.set(0, 2, 0);
  applyOp(ctx, {
    t: 'key',
    clip: 'Show',
    kind: 'part',
    target: 'p1',
    time: 2,
    ease: 'linear',
  });
  applyOp(ctx, {
    t: 'key',
    clip: 'Show',
    kind: 'light',
    target: 'l1',
    time: 0,
    ease: 'linear',
  });
  applyOp(ctx, {
    t: 'key',
    clip: 'Show',
    kind: 'light',
    target: 'l1',
    time: 2,
    value: [5, 90, 10, 1, 0, 0],
  });
  applyOp(ctx, {
    t: 'key',
    clip: 'Show',
    kind: 'camera',
    time: 0,
    value: [0, 1, 3, 0, 1, 0],
    ease: 'linear',
  });
  applyOp(ctx, {
    t: 'key',
    clip: 'Show',
    kind: 'camera',
    time: 2,
    value: [3, 1, 0, 0, 1, 0],
  });
  assert.throws(
    () => applyOp(ctx, { t: 'key', clip: 'Show', kind: 'camera', time: 1 }),
    /camera’s key needs/,
  );
  const clip = anims.current[0];
  assert.ok(clip.tracks.some((t) => t.name === `${box.uuid}.position`));
  const data = root.userData.fil.keys.Show;
  assert.equal(lightsAt(data, 1).l1.strength, 3);
  assert.equal(lightsAt(data, 2).l1.color, '#ff0000');
  assert.deepEqual(cameraAt(data, 1).position, [1.5, 1, 1.5]);
  box.position.set(0, 0, 0);
  const stop = playAt(root, clip, 2);
  assert.ok(Math.abs(box.position.y - 2) < 1e-5);
  stop();
});

test('speed, a seamless loop and in place change a clip as asked', () => {
  const root = rig(MIXAMO, [1, 0]);
  const t = [0, 0.5, 1];
  const q = (deg) =>
    new Quaternion()
      .setFromAxisAngle(new Vector3(1, 0, 0), (deg * Math.PI) / 180)
      .toArray();
  const walk = new AnimationClip('Walk', 1, [
    new QuaternionKeyframeTrack('LeftUpLeg.quaternion', t, [
      ...q(0),
      ...q(30),
      ...q(10),
    ]),
    new VectorKeyframeTrack(
      'Hips.position',
      t,
      [0, 1, 0, 0.1, 1.05, 0.5, 0, 1, 1],
    ),
  ]);
  const fast = speedClip(walk, 2);
  assert.equal(fast.duration, 0.5);
  assert.deepEqual(Array.from(fast.tracks[0].times), [0, 0.25, 0.5]);
  const loop = loopClip(walk, 0.3);
  const lt = loop.tracks[0];
  const n = lt.times.length;
  assert.ok(
    new Quaternion()
      .fromArray(lt.values, (n - 1) * 4)
      .angleTo(new Quaternion().fromArray(lt.values, 0)) < 1e-6,
    'it ends where it starts',
  );
  const hp = loop.tracks[1].values;
  assert.ok(Math.abs(hp[(loop.tracks[1].times.length - 1) * 3 + 2] - 1) < 1e-6);
  const { clip: still, travel } = inPlaceClip(root, walk);
  assert.equal(travel, 1);
  const sv = still.tracks[1].values;
  assert.deepEqual([sv[0], sv[2], sv[6], sv[8]], [0, 0, 0, 0]);
  assert.ok(
    Math.abs(sv[3] - 0.1) < 1e-6 && Math.abs(sv[4] - 1.05) < 1e-6,
    'its sway and bounce stay',
  );
  assert.throws(
    () => inPlaceClip(root, new AnimationClip('Wave', 1, [])),
    /already in place/,
  );
});

test('a clip layered over another takes the masked bones from the layer and the rest from the base', () => {
  const root = rig(MIXAMO, [1, 0]);
  assert.ok(
    maskBones(root, 'upper').has('LeftArm') &&
      !maskBones(root, 'upper').has('LeftUpLeg'),
  );
  assert.ok(
    maskBones(root, 'lower').has('Hips') &&
      !maskBones(root, 'lower').has('Head'),
  );
  assert.deepEqual([...maskBones(root, 'right_arm')].sort(), [
    'RightArm',
    'RightForeArm',
    'RightHand',
    'RightHandMiddle1',
    'RightShoulder',
  ]);
  const q = (deg, axis = [1, 0, 0]) =>
    new Quaternion()
      .setFromAxisAngle(new Vector3(...axis), (deg * Math.PI) / 180)
      .toArray();
  const walk = new AnimationClip('Walk', 1, [
    new QuaternionKeyframeTrack(
      'LeftUpLeg.quaternion',
      [0, 1],
      [...q(20), ...q(-20)],
    ),
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 1],
      [...q(10), ...q(-10)],
    ),
  ]);
  const wave = new AnimationClip('Wave', 0.5, [
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 0.5],
      [...q(80, [0, 0, 1]), ...q(80, [0, 0, 1])],
    ),
    new QuaternionKeyframeTrack(
      'LeftUpLeg.quaternion',
      [0, 0.5],
      [...q(90), ...q(90)],
    ),
  ]);
  const both = layerClips(root, walk, wave, { mask: 'upper' });
  assert.equal(both.name, 'Walk + Wave');
  assert.equal(both.duration, 1);
  const by = (n) => both.tracks.find((t) => t.name === n);
  assert.ok(
    new Quaternion()
      .fromArray(by('LeftArm.quaternion').values, 0)
      .angleTo(new Quaternion().fromArray(q(80, [0, 0, 1]))) < 1e-3,
  );
  assert.ok(
    new Quaternion()
      .fromArray(by('LeftUpLeg.quaternion').values, 0)
      .angleTo(new Quaternion().fromArray(q(20))) < 1e-3,
  );
  const add = layerClips(root, walk, wave, { mask: 'upper', mode: 'additive' });
  const a0 = new Quaternion().fromArray(
    add.tracks.find((t) => t.name === 'LeftArm.quaternion').values,
    0,
  );
  assert.ok(
    a0.angleTo(
      new Quaternion()
        .fromArray(q(10))
        .multiply(new Quaternion().fromArray(q(80, [0, 0, 1]))),
    ) < 1e-3,
  );
});

test('a clip retargets from a T-pose Mixamo rig to an A-pose Tripo rig, each limb pointing as the source’s does', () => {
  const src = rig(MIXAMO, [1, 0]);
  const tgt = rig(TRIPO, [0.72, -0.69]);
  const S = skeletonOf(src);
  const turn = (b, d) => {
    aimBone(src, b, d);
    return S.roles[b].quaternion.toArray();
  };
  const restS = poseOf(src);
  const upL = turn('leftUpperArm', [0, 1, 0]);
  const fwdR = turn('rightUpperArm', [0, 0, 1]);
  for (const [n, v] of Object.entries(restS))
    S.byName.get(n).quaternion.fromArray(v);
  const clip = new AnimationClip('Cheer', 1, [
    new QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      [0, 1],
      [...restS.LeftArm, ...upL],
    ),
    new QuaternionKeyframeTrack(
      'RightArm.quaternion',
      [0, 1],
      [...restS.RightArm, ...fwdR],
    ),
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, 1, 0, 0, 1, 0.5]),
  ]);
  const out = retargetClip(src, clip, tgt, 'Cheer');
  assert.ok(out.tracks.some((t) => t.name === 'L_Upperarm.quaternion'));
  const T = skeletonOf(tgt);
  const stop = playAt(tgt, out, 1);
  near(dir(T, 'leftUpperArm', 'leftForearm'), new Vector3(0, 1, 0));
  near(dir(T, 'rightUpperArm', 'rightForearm'), new Vector3(0, 0, 1));
  near(W(T.roles.hips), new Vector3(0, 1, 0.5));
  stop();
  const stop0 = playAt(tgt, out, 0);
  near(dir(T, 'leftUpperArm', 'leftForearm'), new Vector3(1, 0, 0));
  stop0();
  assert.throws(
    () => retargetClip(src, clip, new Scene()),
    /don’t share enough bones/,
  );
});

test('the agent’s timeline and clip commands are checked and taught', () => {
  const ids = new Set(['p1']);
  const out = cleanAgentOps(
    [
      { op: 'new_clip', name: 'Wave hello', seconds: 2 },
      {
        op: 'key_pose',
        clip: 'Wave hello',
        time: 0.5,
        do: [
          { op: 'aim', bone: 'rightUpperArm', direction: [0, 1, 0] },
          { op: 'pose', preset: 'nope' },
        ],
        ease: 'inout',
      },
      {
        op: 'key_part',
        clip: 'Wave hello',
        time: 1,
        part: 'p1',
        position: [0, 1, 0],
      },
      {
        op: 'key_light',
        clip: 'Wave hello',
        time: 1,
        light: 'l1',
        strength: 4,
        color: '#ff8800',
      },
      {
        op: 'key_camera',
        clip: 'Wave hello',
        time: 0,
        position: [0, 1.5, 3],
        target: [0, 1, 0],
      },
      { op: 'delete_key', clip: 'Wave hello', time: 1, part: 'p1' },
      {
        op: 'move_key',
        clip: 'Wave hello',
        time: 0.5,
        to: 0.7,
        bone: 'rightUpperArm',
      },
      {
        op: 'ease_key',
        clip: 'Wave hello',
        time: 0.7,
        bone: 'rightUpperArm',
        ease: 'bouncy',
      },
      { op: 'clip_length', clip: 'Wave hello', seconds: 3 },
      { op: 'editable', clip: 'Walk' },
      { op: 'speed', clip: 'Walk', speed: 1.5 },
      { op: 'loop_fix', clip: 'Walk' },
      { op: 'in_place', clip: 'Walk' },
      {
        op: 'layer',
        base: 'Walk',
        over: 'Wave hello',
        mask: 'right_arm',
        mode: 'override',
        weight: 1,
      },
      { op: 'retarget', from: 'X Bot', clip: 'Wave', name: 'Wave' },
      {
        op: 'timeline',
        clip: 'Walk',
        time: 0.4,
        playing: false,
        open: true,
        speed: 0.5,
      },
      { op: 'add_model', name: 'Chair' },
    ],
    ids,
  );
  const t = out.ops.map((o) => o.t);
  assert.deepEqual(t, [
    'clipNew',
    'keyPose',
    'key',
    'key',
    'key',
    'keyDel',
    'keyMove',
    'clipLength',
    'clipKeys',
    'clipSpeed',
    'clipLoop',
    'clipInPlace',
    'clipLayer',
    'retarget',
    'addModel',
  ]);
  assert.deepEqual(out.ops[1].do, [
    { t: 'aim', bone: 'rightUpperArm', dir: [0, 1, 0] },
  ]);
  assert.deepEqual(out.ops[3].value, undefined);
  assert.equal(out.ops[3].strength, 4);
  assert.deepEqual(out.ops[4].value, [0, 1.5, 3, 0, 1, 0]);
  assert.deepEqual(out.timeline, {
    clip: 'Walk',
    time: 0.4,
    playing: false,
    open: true,
    speed: 0.5,
  });
  const rules = model3dRules(2);
  for (const s of [
    '"op":"new_clip"',
    '"op":"key_pose"',
    '"op":"key_part"',
    '"op":"key_light"',
    '"op":"key_camera"',
    '"op":"delete_key"',
    '"op":"move_key"',
    '"op":"ease_key"',
    '"op":"editable"',
    '"op":"speed"',
    '"op":"loop_fix"',
    '"op":"in_place"',
    '"op":"layer"',
    '"op":"retarget"',
    '"op":"timeline"',
    '"op":"add_model"',
  ])
    assert.ok(rules.includes(s), s);
});
