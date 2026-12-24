import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
  Quaternion,
  Vector3,
} from 'three';
import {
  bindMotions,
  createPartMotions,
  inPartWithMotions,
  keepMotions,
  motionNamed,
  motionsFromFile,
  motionsOf,
  motionsToSave,
  setMotions,
} from '../../src/backend/model3d/partMotions.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

function person(name, fid) {
  const m = new MeshStandardMaterial();
  const g = new Group();
  g.name = name;
  g.userData.fid = fid;
  const arm = new Mesh(new BoxGeometry(0.1, 0.6, 0.1), m);
  arm.name = 'arm-left';
  arm.position.set(0.3, 1.2, 0);
  const leg = new Mesh(new BoxGeometry(0.12, 0.8, 0.12), m);
  leg.name = 'leg-left';
  leg.position.set(0.1, 0.4, 0);
  g.add(arm, leg);
  return g;
}
const fileClips = () => {
  const q = (deg) =>
    new Quaternion()
      .setFromAxisAngle(new Vector3(1, 0, 0), (deg * Math.PI) / 180)
      .toArray();
  return [
    new AnimationClip('Walk', 1, [
      new QuaternionKeyframeTrack(
        'arm-left.quaternion',
        [0, 0.5, 1],
        [...q(-30), ...q(30), ...q(-30)],
      ),
      new QuaternionKeyframeTrack(
        'leg-left.quaternion',
        [0, 0.5, 1],
        [...q(25), ...q(-25), ...q(25)],
      ),
    ]),
    new AnimationClip('Idle', 2, [
      new QuaternionKeyframeTrack(
        'arm-left.quaternion',
        [0, 2],
        [...q(0), ...q(0)],
      ),
    ]),
    new AnimationClip('Wave', 1, [
      new VectorKeyframeTrack(
        'arm-left.position',
        [0, 1],
        [0.3, 1.2, 0, 0.3, 1.5, 0],
      ),
    ]),
  ];
};
const angle = (o) =>
  (new Vector3(0, 1, 0)
    .applyQuaternion(o.quaternion)
    .angleTo(new Vector3(0, 1, 0)) *
    180) /
  Math.PI;

test('two people from one file each keep and play their own motions, the others still', () => {
  const root = new Group();
  const a = person('Walker 1', 'p10');
  const b = person('Walker 2', 'p11');
  root.add(a, b);
  keepMotions(a, fileClips());
  keepMotions(b, fileClips());
  assert.deepEqual(
    motionsOf(a).map((c) => c.name),
    ['Walk', 'Idle', 'Wave'],
  );
  assert.ok(
    motionsOf(a)[0].tracks.every((t) =>
      a.getObjectByProperty('uuid', t.name.split('.')[0]),
    ),
  );
  assert.ok(inPartWithMotions(a.children[0]) && !inPartWithMotions(root));
  assert.equal(motionNamed(a, 'walk').name, 'Walk');
  assert.equal(motionNamed(a, 'wav').name, 'Wave');
  applyOps({ root }, [{ t: 'partMotion', id: 'p10', clip: 'walk' }]);
  const play = createPartMotions(root);
  assert.equal(play.count, 1);
  play.at(0.1);
  assert.ok(angle(a.getObjectByName('arm-left')) > 5, 'its arm swings');
  assert.ok(angle(b.getObjectByName('arm-left')) < 1e-6, 'the other stands');
  const off = applyOps({ root }, [{ t: 'partMotion', id: 'p10', off: true }]);
  assert.match(off.facts.join(' '), /stands still/);
  play.reset();
  assert.equal(play.count, 0);
  assert.ok(angle(a.getObjectByName('arm-left')) < 1e-6, 'back as it was made');
  assert.equal(
    applyOps({ root }, [{ t: 'partMotion', id: 'p10', clip: 'Backflip' }])
      .count,
    0,
  );
  const plain = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  plain.userData.fid = 'p12';
  root.add(plain);
  assert.equal(
    applyOps({ root }, [{ t: 'partMotion', id: 'p12', clip: 'Walk' }]).count,
    0,
  );
});

test('bound before the library tidies its names, a part keeps its motions; in the file they come back to their part', () => {
  const file = person('Blocky man', null);
  const own = bindMotions(file, fileClips());
  file.children.forEach((c, i) => (c.name = i ? 'Blue' : 'Skin'));
  const root = new Group();
  const part = new Group();
  part.userData.fid = 'p20';
  for (const c of [...file.children]) part.add(c);
  root.add(part);
  setMotions(part, own);
  applyOps({ root }, [{ t: 'partMotion', id: 'p20', clip: 'Walk', speed: 2 }]);
  const play = createPartMotions(root);
  play.at(0.05);
  assert.ok(angle(part.getObjectByName('Skin')) > 5);
  const saved = motionsToSave(root);
  assert.deepEqual(
    saved.map((c) => c.name),
    ['p20|Walk', 'p20|Idle', 'p20|Wave'],
  );
  const mine = new AnimationClip('Jump', 1, []);
  const asLoaded = saved.map(
    (c) =>
      new AnimationClip(
        c.name,
        c.duration,
        c.tracks.map((t) =>
          Object.assign(t.clone(), {
            name: t.name.replace(
              /^[^.]+/,
              (u) => root.getObjectByProperty('uuid', u).name,
            ),
          }),
        ),
      ),
  );
  setMotions(part, []);
  const rest = motionsFromFile(root, [mine, ...asLoaded]);
  assert.deepEqual(
    rest.map((c) => c.name),
    ['Jump'],
  );
  assert.deepEqual(
    motionsOf(part).map((c) => c.name),
    ['Walk', 'Idle', 'Wave'],
  );
});

test('the agent walks a person from one place to another, turned to face the way, and is taught it', () => {
  const ids = new Set(['p10']);
  const out = cleanAgentOps(
    [
      {
        op: 'walk',
        part: 'p10',
        from: [-5, 0.16, -10],
        to: [-5, 0.16, 2],
        time: 0,
        seconds: 8,
      },
    ],
    ids,
  );
  assert.deepEqual(out.ops, [
    { t: 'partMotion', id: 'p10', clip: 'Walk' },
    {
      t: 'tlKey',
      kind: 'part',
      target: 'p10',
      prop: 'rotation',
      time: 0,
      value: [0, 0, 0],
      ease: 'step',
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: 'p10',
      prop: 'position',
      time: 0,
      value: [-5, 0.16, -10],
      ease: 'linear',
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: 'p10',
      prop: 'position',
      time: 8,
      value: [-5, 0.16, 2],
      ease: 'linear',
    },
  ]);
  assert.deepEqual(
    cleanAgentOps(
      [
        {
          op: 'walk',
          part: 'p10',
          from: [4, 0, 0],
          to: [-4, 0, 0],
          seconds: 5,
          motion: 'Run',
        },
      ],
      ids,
    ).ops[1].value,
    [0, -90, 0],
  );
  assert.deepEqual(
    cleanAgentOps(
      [{ op: 'part_motion', part: 'p10', motion: 'Idle', speed: 9 }],
      ids,
    ).ops,
    [{ t: 'partMotion', id: 'p10', clip: 'Idle', speed: 4 }],
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'part_motion', part: 'p10', motion: 'none' }], ids)
      .ops,
    [{ t: 'partMotion', id: 'p10', off: true }],
  );
  const rules = model3dRules();
  assert.match(
    rules,
    /\{"op":"walk","part":"p12","from":\[x,y,z\],"to":\[x,y,z\]/,
  );
  assert.match(rules, /\{"op":"part_motion","part":"p12"/);
});

test('a scene for a video is written from a few picks, or picked ready, for the agent to build', async () => {
  const { SCENE_EXAMPLES, scenePromptText } =
    await import('../../src/backend/model3d/scenePrompt.js');
  assert.equal(
    scenePromptText(),
    'A low-poly city street at golden hour, buildings on both sides, two people walking toward the camera, a taxi passing, the camera pushing in slowly for 7 s, wide (16:9). Build it as a scene for a video and render its guide.',
  );
  assert.equal(
    scenePromptText({
      place: 'plaza',
      time: 'night',
      people: 'none',
      traffic: 'none',
      move: 'orbit',
      seconds: 8,
      frame: '9:16',
    }),
    'A low-poly small city plaza at night, its windows and shop signs lit, shops round it, the camera orbiting slowly for 8 s, tall for a phone (9:16). Build it as a scene for a video and render its guide.',
  );
  assert.ok(
    SCENE_EXAMPLES.every((s) =>
      /^A low-poly .+ for \d+ s, .+\. Build it as a scene for a video and render its guide\.$/.test(
        s,
      ),
    ),
  );
});
