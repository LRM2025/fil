import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chartUvs,
  grabScene,
  packCharts,
} from '../../src/backend/model3d/pageGrab.js';
import {
  codeName,
  grabCode,
  grabNote,
  lookFromGrab,
  lookLight,
  loopTrack,
  nameAt,
  namesWord,
  partNames,
  sceneFromGrab,
  wordsOf,
} from '../../src/backend/model3d/pageScene.js';

test('a part is named as the page’s code named it', () => {
  const lines = [
    'const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 72), potMat);',
    '  const NP = 45, perlite = new THREE.InstancedMesh(perliteGeo, perliteMat, NP);',
    '    this.leftArm = new THREE.Group();',
    'scene.add(new THREE.HemisphereLight(0xf4f1ea, 0x8a8070, 0.3));',
    'const mesh = (g, m) => new THREE.Mesh(g, m);',
    'const lid = mesh(box, red);',
    'if (a == new Thing()) {}',
  ];
  assert.equal(nameAt(lines, 1, lines[0].indexOf('new') + 1), 'pot');
  assert.equal(nameAt(lines, 1, lines[0].indexOf('Mesh') + 1), 'pot');
  assert.equal(nameAt(lines, 2, lines[1].indexOf('new') + 1), 'perlite');
  assert.equal(nameAt(lines, 3, lines[2].indexOf('new') + 1), 'leftArm');
  assert.equal(nameAt(lines, 4, lines[3].indexOf('new') + 1), '');
  assert.equal(nameAt(lines, 7, lines[6].indexOf('new') + 1), '');
  assert.equal(
    codeName(
      [
        [5, lines[4].indexOf('new') + 1],
        [6, lines[5].indexOf('mesh') + 1],
      ],
      lines,
    ),
    'Lid',
  );
  assert.equal(wordsOf('potMesh'), 'Pot');
  assert.equal(wordsOf('leftArm'), 'Left arm');
  assert.equal(wordsOf('LEAF_2'), 'Leaf 2');
  assert.equal(wordsOf('group'), 'Group');
});

test('names made in a loop are numbered, the page’s own too', () => {
  const lines = [
    'const stem = new THREE.Group();',
    'const leaf = new THREE.Mesh(g, m);',
    'const ball = new THREE.Mesh(g, m);',
  ];
  const at = (l) => [[l, 14]];
  const nodes = [
    { type: 'group', from: at(1) },
    { type: 'mesh', geo: 0, from: at(2) },
    { type: 'group', from: at(1) },
    { type: 'mesh', geo: 0, from: at(2) },
    { type: 'mesh', geo: 0, from: at(3) },
    { type: 'mesh', geo: 1, name: 'Lid' },
    { type: 'mesh', geo: 1 },
    { type: 'inst', geo: 1 },
    { type: 'mesh', geo: 1, name: 'Petal' },
    { type: 'mesh', geo: 1, name: 'Petal' },
  ];
  const geos = [{ kind: 'BufferGeometry' }, { kind: 'BoxGeometry' }];
  assert.deepEqual(partNames(nodes, geos, lines), [
    'Stem 1',
    'Leaf 1',
    'Stem 2',
    'Leaf 2',
    'Ball',
    'Lid',
    'Box',
    'Box copies',
    'Petal 1',
    'Petal 2',
  ]);
});

test('lights become the look’s, as bright where they land', () => {
  const sun = lookLight(
    {
      type: 'DirectionalLight',
      color: 0xfff0dc,
      intensity: 2.6,
      p: [3.5, 7, 4],
      target: [0, 1.4, 0],
      cast: true,
    },
    [0, 1, 0],
    1.5,
    'Key',
  );
  assert.equal(sun.kind, 'sun');
  assert.equal(sun.name, 'Key');
  assert.equal(sun.color, '#fff0dc');
  assert.equal(sun.strength, 2.6);
  assert.equal(sun.around, Math.round((Math.atan2(3.5, 4) * 180) / Math.PI));
  assert.ok(sun.height > 40 && sun.height < 50);
  assert.equal(sun.shadow, true);
  const sky = lookLight(
    {
      type: 'HemisphereLight',
      color: 0xf4f1ea,
      ground: 0x8a8070,
      intensity: 0.3,
      p: [0, 1, 0],
    },
    [0, 0, 0],
    1,
    '',
  );
  assert.deepEqual(
    [sky.kind, sky.name, sky.ground, sky.strength],
    ['fill', 'Sky light', '#8a8070', 0.3],
  );
  const pt = lookLight(
    { type: 'PointLight', color: 0xffffff, intensity: 32, p: [0, 4, 0] },
    [0, 0, 0],
    2,
    '',
  );
  assert.deepEqual(
    [pt.kind, pt.distance, pt.strength, pt.height],
    ['point', 2, 2, 90],
  );
});

test('the look: tone, exposure, environment, background and ground', () => {
  const g = {
    lights: [
      {
        type: 'DirectionalLight',
        color: 0xffffff,
        intensity: 2,
        p: [0, 5, 5],
        target: [0, 0, 0],
        cast: true,
        from: [[1, 13]],
      },
    ],
    renderer: { tone: 4, exposure: 1.2, clear: 0, clearAlpha: 1 },
    scene: {
      background: 0xd8d3cb,
      environment: true,
      envIntensity: 0.45,
      fog: { color: 0xd8d3cb },
    },
  };
  const look = lookFromGrab(g, {
    centre: [0, 1, 0],
    radius: 1.5,
    ground: { color: '#cdc7be', rough: 0.95, size: 8 },
    lines: ['const key = new THREE.DirectionalLight(0xffffff, 2);'],
  });
  assert.equal(look.tone, 'aces');
  assert.equal(look.exposure, 1.2);
  assert.equal(look.sky, 'studio');
  assert.equal(look.skyStrength, 0.45);
  assert.deepEqual(
    [look.background.kind, look.background.color],
    ['color', '#d8d3cb'],
  );
  assert.deepEqual(
    [
      look.backdrop.kind,
      look.backdrop.color,
      look.backdrop.material,
      look.backdrop.fade,
    ],
    ['ground', '#cdc7be', 'matte', 0.75],
  );
  assert.equal(look.lights[0].name, 'Key');
  assert.equal(look.floor.shadow, false);
});

test('a motion read a loop and a second long ends where it starts', () => {
  const fps = 10,
    seconds = 2,
    fade = 1;
  const frames = (seconds + fade) * fps;
  const values = new Float32Array((frames + 1) * 10);
  for (let f = 0; f <= frames; f++) {
    const a = f * 0.05;
    values.set(
      [Math.sin(f / 3), 0, 0, 0, Math.sin(a / 2), 0, Math.cos(a / 2), 1, 1, 1],
      f * 10,
    );
  }
  const out = loopTrack(values, { fps, seconds, fade });
  assert.equal(out.length, (seconds * fps + 1) * 10);
  const first = out.slice(0, 10),
    last = out.slice(seconds * fps * 10);
  for (let j = 0; j < 10; j++)
    assert.ok(Math.abs(first[j] - last[j]) < 1e-5, `value ${j} loops`);
  assert.ok(Math.abs(out[15 * 10] - values[15 * 10]) < 1e-6);
  for (let i = 0; i <= seconds * fps; i++)
    assert.ok(
      Math.abs(Math.hypot(...out.slice(i * 10 + 3, i * 10 + 7)) - 1) < 1e-5,
    );
});

test('charts lay a folded surface flat without overlaps between them', () => {
  const pos = [],
    idx = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const a = (Math.PI * i) / N;
    pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1);
  }
  for (let i = 0; i < N; i++)
    idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const ch = chartUvs(Float32Array.from(pos), Uint32Array.from(idx), 2);
  assert.ok(ch.charts.length >= 2, 'split where it turns');
  assert.equal(ch.index.length, idx.length);
  for (const v of ch.map) assert.ok(v < pos.length / 3);
  for (const c of ch.charts)
    for (let v = c.from; v < c.to; v++)
      assert.ok(
        ch.uv[v * 2] >= -1e-6 &&
          ch.uv[v * 2] <= c.w + 1e-6 &&
          ch.uv[v * 2 + 1] <= c.h + 1e-6,
      );
  for (const c of ch.charts)
    assert.ok(
      [c.w, c.h].some((d) => Math.abs(d - 2) < 0.01),
      `${c.w} × ${c.h}`,
    );
  const pk = packCharts(ch.charts, 0.01);
  ch.charts.forEach((a, i) => {
    const [x, y] = pk.places[i];
    assert.ok(
      x >= 0 &&
        y >= 0 &&
        x + a.w <= pk.size + 1e-9 &&
        y + a.h <= pk.size + 1e-9,
    );
    ch.charts.forEach((b, j) => {
      if (j <= i) return;
      const [u, w] = pk.places[j];
      assert.ok(
        x + a.w <= u || u + b.w <= x || y + a.h <= w || w + b.h <= y,
        `charts ${i} and ${j} apart`,
      );
    });
  });
});

test('the capture runs in the page as its own source', () => {
  const src = grabCode();
  assert.ok(src.startsWith('(t, o) => ('));
  const fn = new Function('return ' + src)();
  assert.equal(typeof fn, 'function');
  for (const f of [grabScene, chartUvs, packCharts])
    assert.ok(src.includes(f.toString().slice(0, 60)));
});

test('a capture becomes a model: parts, ground, camera, look, motion', async () => {
  const quad = {
    id: 0,
    kind: 'PlaneGeometry',
    position: {
      k: 3,
      a: Float32Array.from([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]),
    },
    normal: null,
    uv: null,
    color: null,
    index: Uint32Array.from([0, 2, 1, 0, 3, 2]),
    groups: [],
  };
  const box = {
    ...quad,
    id: 1,
    kind: 'BoxGeometry',
    position: {
      k: 3,
      a: Float32Array.from([
        -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0.5, -0.5, 1, 0.5,
      ]),
    },
  };
  const lines = [
    'const floor = new THREE.Mesh(a, b);',
    'const pot = new THREE.Mesh(a, b);',
    'const plant = new THREE.Group();',
    'const NP = 3, perlite = new THREE.InstancedMesh(a, b, NP);',
  ];
  const at = (l) => [[l, lines[l - 1].indexOf('new') + 1]];
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const g = {
    title: 'Monstera',
    nodes: [
      {
        id: 0,
        parent: -1,
        type: 'mesh',
        geo: 0,
        mat: 0,
        from: at(1),
        p: [0, 0, 0],
        q: [0, 0, 0, 1],
        s: [40, 1, 40],
        visible: true,
        cast: false,
        receive: true,
      },
      {
        id: 1,
        parent: -1,
        type: 'mesh',
        geo: 1,
        mat: 1,
        from: at(2),
        p: [0, 0, 0],
        q: [0, 0, 0, 1],
        s: [1, 1, 1],
        visible: true,
        cast: true,
        receive: true,
      },
      {
        id: 2,
        parent: -1,
        type: 'group',
        from: at(3),
        p: [0, 0, 0],
        q: [0, 0, 0, 1],
        s: [1, 1, 1],
        visible: true,
      },
      {
        id: 3,
        parent: 2,
        type: 'inst',
        geo: 1,
        mat: 1,
        from: at(4),
        p: [0, 1, 0],
        q: [0, 0, 0, 1],
        s: [1, 1, 1],
        visible: true,
        count: 3,
        matrices: Float32Array.from(
          [0, 1, 2].flatMap((i) => [...id, i * 0.1, 0, 0, 1]),
        ),
      },
    ],
    geos: [quad, box],
    mats: [
      {
        id: 0,
        type: 'MeshStandardMaterial',
        color: 0xcdc7be,
        roughness: 0.95,
        maps: {},
      },
      {
        id: 1,
        type: 'MeshPhongMaterial',
        color: 0xb5623c,
        shininess: 30,
        maps: {},
      },
    ],
    texs: [],
    lights: [
      {
        type: 'DirectionalLight',
        color: 0xffffff,
        intensity: 2.6,
        p: [3, 7, 4],
        target: [0, 1, 0],
        cast: true,
      },
    ],
    baked: [],
    motion: {
      fps: 10,
      seconds: 1,
      fade: 0.5,
      tracks: [
        {
          node: 2,
          values: Float32Array.from(
            { length: 16 * 10 },
            (_, k) =>
              [
                0,
                0,
                0,
                0,
                Math.sin(Math.floor(k / 10) * 0.02),
                0,
                Math.cos(Math.floor(k / 10) * 0.02),
                1,
                1,
                1,
              ][k % 10],
          ),
        },
      ],
    },
    camera: { p: [4.3, 3.1, 5.3], q: [-0.2, 0.35, 0.08, 0.91], fov: 40 },
    renderer: { tone: 4, exposure: 1, shadows: true, clear: 0, clearAlpha: 1 },
    scene: {
      background: 0xd8d3cb,
      environment: true,
      envIntensity: 0.45,
      fog: { color: 0xd8d3cb, near: 9, far: 24 },
    },
    left: { lines: 2 },
  };
  const { root, animations, facts } = await sceneFromGrab(g, {
    html: lines.join('\n'),
    name: 'Monstera',
  });
  const names = [];
  root.traverse((o) => o !== root && names.push(o.name));
  assert.deepEqual(names, ['Pot', 'Plant', 'Perlite']);
  const perlite = root.getObjectByName('Perlite');
  assert.equal(perlite.geometry.attributes.position.count, 12);
  assert.ok(root.getObjectByName('Pot').material.roughness > 0.2);
  const fil = root.userData.fil;
  assert.equal(fil.look.backdrop.kind, 'ground');
  assert.equal(fil.look.backdrop.color, '#cdc7be');
  assert.equal(fil.cameras[0].name, 'Its view');
  assert.ok(root.getObjectByName('Pot').userData.fid);
  assert.equal(animations[0].name, 'Loop');
  assert.equal(
    animations[0].tracks[0].name,
    root.getObjectByName('Plant').uuid + '.quaternion',
  );
  assert.deepEqual(fil.events, [
    {
      id: 'e1',
      on: 'start',
      actions: [{ do: 'clip', name: 'Loop', loop: true }],
    },
  ]);
  assert.equal(facts.parts, 2);
  assert.equal(facts.motion, 1);
  const note = grabNote(facts, 'Monstera');
  assert.match(
    note,
    /^Opened from the Three\.js scene “Monstera”: 2 parts, what it moves as the motion Loop \(1 s\)\./,
  );
  assert.match(note, /Not brought over: 2 lines, fog\./);
  assert.match(
    grabNote(
      { ...facts, baked: [namesWord(['Leaf 3', 'Leaf 1', 'Leaf 2'])] },
      'Monstera',
    ),
    /2 parts, what its own shader draws on Leaf 1–3 baked into a picture, what it moves/,
  );
  assert.equal(namesWord(['Pot']), 'Pot');
  assert.equal(namesWord(['Lid', 'Box', 'Cap']), 'Lid and 2 more');
});
