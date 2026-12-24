import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuaternionKeyframeTrack,
  Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import {
  changedWords,
  isSeed,
  normalSettings,
  randomSeed,
  settingsOf,
  valuesOf,
  withSettings,
} from '../../src/backend/model3d/sourceSettings.js';
import {
  baseOf,
  editsOf,
  markGrown,
  regrowStep,
} from '../../src/backend/model3d/regrow.js';
import { applyOps, ensureIds } from '../../src/backend/model3d/scene.js';
import { sceneFromGrab } from '../../src/backend/model3d/pageScene.js';

const PAGE = `<!doctype html><html><head>
<script type="application/json" id="fil-settings">{"seed": {"value": 42, "min": 1, "max": 99999, "label": "Seed"}, "leaves": {"value": 11, "min": 3, "max": 20, "label": "Leaves"}, "leafSize": {"value": 1, "min": 0.5, "max": 1.6, "step": 0.05}, "potColor": {"value": "#B5623C", "label": "Pot"}, "spin": {"value": true}, "style": {"value": "lush", "options": ["lush", "sparse"]}, "bad name": {"value": 1}, "note": {"value": "hello"}}</script>
</head><body><script type="module">const S = 1;</script></body></html>`;

test('a page’s settings are read, checked and written back', () => {
  const s = settingsOf(PAGE);
  assert.deepEqual(Object.keys(s), [
    'seed',
    'leaves',
    'leafSize',
    'potColor',
    'spin',
    'style',
  ]);
  assert.deepEqual(s.seed, {
    kind: 'number',
    value: 42,
    min: 1,
    max: 99999,
    step: 1,
    label: 'Seed',
  });
  assert.equal(s.leafSize.label, 'Leaf size');
  assert.equal(s.leafSize.step, 0.05);
  assert.deepEqual([s.potColor.kind, s.potColor.value], ['color', '#b5623c']);
  assert.equal(s.spin.kind, 'boolean');
  assert.deepEqual(s.style.options, ['lush', 'sparse']);
  assert(isSeed('seed', s.seed) && !isSeed('leaves', s.leaves));
  const v = valuesOf(s, {
    leaves: 40,
    leafSize: 1.234,
    potColor: 'red',
    spin: false,
    style: 'nope',
  });
  assert.deepEqual(v, {
    seed: 42,
    leaves: 20,
    leafSize: 1.25,
    potColor: '#b5623c',
    spin: false,
    style: 'lush',
  });
  const out = withSettings(PAGE, { leaves: 15, seed: 7, potColor: '#2E5E8A' });
  const again = settingsOf(out);
  assert.deepEqual(
    [
      again.leaves.value,
      again.seed.value,
      again.potColor.value,
      again.leaves.label,
    ],
    [15, 7, '#2e5e8a', 'Leaves'],
  );
  assert(
    out.endsWith(
      '<body><script type="module">const S = 1;</script></body></html>',
    ),
  );
  const tricky = withSettings(
    PAGE.replace('"lush", "sparse"', '"lush", "\\u003c/script\\u003e"'),
    { style: '</script>' },
  );
  assert.equal(settingsOf(tricky).style.value, '</script>');
  assert.equal(tricky.split('</script>').length - 1, 2);
  assert.equal(
    withSettings('<p>no settings</p>', { a: 1 }),
    '<p>no settings</p>',
  );
  assert.deepEqual(
    settingsOf(
      '<script id="fil-settings" type="application/json">{oops</script>',
    ),
    {},
  );
  assert.deepEqual(normalSettings([1, 2]), {});
  const seeds = new Set(
    Array.from({ length: 20 }, (_, i) =>
      randomSeed(s.seed, 42, () => (i * 0.137) % 1),
    ),
  );
  assert(![...seeds].some((x) => x < 1 || x > 99999 || x === 42));
  assert.equal(
    changedWords(s, { ...valuesOf(s), seed: 9, spin: false }, valuesOf(s)),
    'Seed 9, Spin off',
  );
});

const mat = (c) => new MeshStandardMaterial({ color: c, roughness: 0.5 });
function plant(stems, shift = 0) {
  const root = new Scene();
  const pot = new Mesh(new BoxGeometry(1, 1, 1), mat('#b5623c'));
  pot.name = 'Pot';
  root.add(pot);
  const p = new Group();
  p.name = 'Plant';
  root.add(p);
  for (let i = 1; i <= stems; i++) {
    const st = new Group();
    st.name = `Stem_${i}`;
    st.position.set(i * 0.1 + shift, 1, 0);
    const tube = new Mesh(
      new BoxGeometry(0.05, 1 + i * 0.1 + shift, 0.05),
      mat('#557f38'),
    );
    tube.name = `Tube_${i}`;
    const leaf = new Mesh(
      new SphereGeometry(0.3 + shift, 8, 6),
      mat('#3f8f3a'),
    );
    leaf.name = `Leaf_${i}`;
    leaf.position.set(0, 1 + shift, 0);
    st.add(tube, leaf);
    p.add(st);
  }
  markGrown(root);
  return root;
}
const find = (root, name) => root.getObjectByName(name);

test('Regrow puts the new growth in and keeps what was changed by hand', () => {
  const root = plant(3);
  root.userData.fil = {
    look: { tone: 'aces' },
    source: {
      kind: 'three',
      asset: 'a1',
      name: 'Monstera',
      settings: settingsOf(PAGE),
      values: { leaves: 3 },
      base: baseOf(root),
    },
  };
  ensureIds(root);
  const ids = Object.fromEntries(
    ['Pot', 'Stem_1', 'Leaf_1', 'Leaf_2', 'Tube_2'].map((n) => [
      n,
      find(root, n).userData.fid,
    ]),
  );
  find(root, 'Leaf_1').position.y += 0.2;
  find(root, 'Pot').material.color.set('#336699');
  find(root, 'Tube_2').visible = false;
  find(root, 'Leaf_3').removeFromParent();
  find(root, 'Stem_1').name = 'Main stem';
  const tube1 = find(root, 'Tube_1');
  tube1.geometry = new BoxGeometry(0.2, 2, 0.2);
  const sign = new Mesh(new BoxGeometry(0.4, 0.2, 0.05), mat('#ffffff'));
  sign.name = 'Sign';
  find(root, 'Stem_2').add(sign);
  const ball = new Mesh(new SphereGeometry(0.1), mat('#ff0000'));
  ball.name = 'Ball';
  root.add(ball);
  ensureIds(root);
  assert.deepEqual(
    Object.keys(editsOf(find(root, 'Pot'), root.userData.fil.source.base.Pot)),
    ['mat'],
  );
  assert.deepEqual(
    Object.keys(
      editsOf(
        find(root, 'Main stem'),
        root.userData.fil.source.base['Plant/Stem_1'],
      ),
    ),
    ['named'],
  );

  const grown = plant(4, 0.05);
  const loop = new AnimationClip('Loop', 2, [
    new QuaternionKeyframeTrack(
      'Leaf_2.quaternion',
      [0, 2],
      [0, 0, 0, 1, 0, 0.1, 0, 0.995],
    ),
  ]);
  const other = new AnimationClip('Wave', 1, []);
  const oldLoop = new AnimationClip('Loop', 2, []);
  const anims = { current: [oldLoop, other] };
  const models = new Map([
    [
      'k',
      {
        root: grown,
        animations: [loop],
        source: { values: { leaves: 4 }, base: baseOf(grown) },
      },
    ],
  ]);
  const newPot = find(grown, 'Pot');
  const newLeaf1 = find(grown, 'Leaf_1').position.clone();
  const step = applyOps({ root, models, anims }, [{ t: 'regrow', key: 'k' }]);
  assert.equal(step.count, 1);
  assert.match(step.facts[0], /^Regrown: /);

  const pot = find(root, 'Pot');
  assert.equal(pot.userData.fid, ids.Pot, 'the same part, its id kept');
  assert.equal(pot.geometry, newPot.geometry);
  assert.equal(pot.material.color.getHexString(), '336699', 'its colour kept');
  const leaf1 = find(root, 'Leaf_1');
  assert.equal(leaf1.userData.fid, ids.Leaf_1);
  assert(
    leaf1.position.distanceTo(newLeaf1.clone().add(new Vector3(0, 0.2, 0))) <
      1e-6,
    'moved by hand, on top of the new place',
  );
  assert.equal(find(root, 'Tube_2').visible, false);
  assert.equal(
    find(root, 'Leaf_3'),
    undefined,
    'deleted by hand stays deleted',
  );
  assert(find(root, 'Tube_3'));
  assert.equal(find(root, 'Main stem').userData.fid, ids.Stem_1);
  assert.equal(
    tube1.geometry.parameters.width,
    0.2,
    'reshaped by hand keeps its shape',
  );
  assert.equal(sign.parent, find(root, 'Stem_2'));
  assert.equal(ball.parent, root);
  const st4 = find(root, 'Stem_4');
  assert(st4 && find(root, 'Leaf_4') && find(root, 'Leaf_4').parent === st4);
  const all = [];
  root.traverse((o) => o.userData.fid && all.push(o.userData.fid));
  assert.equal(new Set(all).size, all.length, 'no two parts share an id');
  assert.deepEqual(
    anims.current.map((c) => c.name),
    ['Wave', 'Loop'],
  );
  assert.equal(
    anims.current[1].tracks[0].name,
    find(root, 'Leaf_2').uuid + '.quaternion',
  );
  assert.deepEqual(root.userData.fil.source.values, { leaves: 4 });
  assert.equal(root.userData.fil.look.tone, 'aces');

  step.undo();
  assert.equal(find(root, 'Stem_4'), undefined);
  assert.notEqual(find(root, 'Pot').geometry, newPot.geometry);
  assert(Math.abs(find(root, 'Leaf_1').position.y - 1.2) < 1e-6);
  assert.deepEqual(anims.current, [oldLoop, other]);
  assert.deepEqual(root.userData.fil.source.values, { leaves: 3 });
  step.redo();
  assert(find(root, 'Stem_4'));
  assert.equal(find(root, 'Pot').geometry, newPot.geometry);
});

test('a smaller growth takes parts out, keeping hand-made ones in them', () => {
  const root = plant(3);
  root.userData.fil = { source: { base: baseOf(root), values: {} } };
  ensureIds(root);
  const note = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), mat('#ffffff'));
  note.name = 'Note';
  note.position.set(0.5, 0, 0);
  find(root, 'Leaf_3').add(note);
  root.updateMatrixWorld(true);
  const at = note.getWorldPosition(new Vector3());
  const step = regrowStep(
    {
      root,
      models: new Map([['k', { root: plant(2), animations: [], source: {} }]]),
    },
    { t: 'regrow', key: 'k' },
  );
  assert.equal(find(root, 'Stem_3'), undefined);
  assert.equal(
    note.parent,
    find(root, 'Plant'),
    'kept by the nearest part that stays',
  );
  root.updateMatrixWorld(true);
  assert(
    note.getWorldPosition(new Vector3()).distanceTo(at) < 1e-6,
    'where it was',
  );
  step.undo();
  assert.equal(note.parent, find(root, 'Leaf_3'));
});

test('a model opened from a page keeps where it came from', async () => {
  const quad = {
    id: 0,
    kind: 'BoxGeometry',
    position: { k: 3, a: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]) },
    normal: null,
    uv: null,
    color: null,
    index: null,
    groups: [],
  };
  const g = {
    title: 'Monstera',
    nodes: [
      {
        id: 0,
        parent: -1,
        type: 'mesh',
        geo: 0,
        mat: 0,
        name: 'Pot',
        p: [0, 0, 0],
        q: [0, 0, 0, 1],
        s: [1, 1, 1],
        visible: true,
      },
    ],
    geos: [quad],
    mats: [{ id: 0, type: 'MeshStandardMaterial', color: 0xb5623c, maps: {} }],
    texs: [],
    lights: [],
    baked: [],
    motion: null,
    camera: null,
    renderer: { tone: 4, exposure: 1 },
    scene: { background: null, environment: false, envIntensity: 1, fog: null },
    left: {},
  };
  const { root, facts } = await sceneFromGrab(g, {
    html: PAGE,
    name: 'Monstera',
    asset: 'asset-1',
  });
  const src = root.userData.fil.source;
  assert.deepEqual(
    [src.kind, src.asset, src.name, src.values.leaves, Object.keys(src.base)],
    ['three', 'asset-1', 'Monstera', 11, ['Pot']],
  );
  assert.equal(root.getObjectByName('Pot').userData.grown, 'Pot');
  assert.equal(facts.settings, 6);
  assert.equal(
    (await sceneFromGrab(g, { html: PAGE })).root.userData.fil.source,
    undefined,
  );
});
