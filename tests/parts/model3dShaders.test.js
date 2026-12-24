import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderLib,
  Vector3,
} from 'three';
import {
  BG_SHADERS,
  BG_SHADER_ORDER,
  PART_SHADERS,
  PART_SHADER_ORDER,
  SHADER_OBJECTS,
  SHADER_OBJECT_ORDER,
  agentBgShader,
  agentPartShader,
  bgShaderParams,
  normalBgShader,
  normalPartShader,
  normalShaders,
  partShaderParams,
  patchBgShader,
  patchPartShader,
} from '../../src/backend/model3d/shaderKinds.js';
import {
  bgShaderMaterial,
  partShadersFrame,
  tuneBgShader,
  wearsShader,
  withoutPartShaders,
} from '../../src/backend/model3d/shaderLib.js';
import {
  agentLookPatch,
  applyLookPatch,
  lookBrief,
  normalLook,
} from '../../src/backend/model3d/look.js';
import {
  lookWords,
  sceneData,
  sceneModule,
} from '../../src/backend/model3d/codeExport.js';
import {
  applyOp,
  ensureIds,
  summarize,
  worldBox,
} from '../../src/backend/model3d/scene.js';
import { SHAPE_KINDS } from '../../src/backend/model3d/shapeKinds.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

test('a background shader is kept with every field there and in range', () => {
  assert.deepEqual(normalBgShader(undefined), {
    type: 'aurora',
    colors: ['#030716', '#2bf0a8', '#8b5cff'],
    glow: 1,
    speed: 1,
    scale: 1,
  });
  const s = normalBgShader({
    type: 'mesh',
    colors: ['#FF0000', 'red', null],
    swirl: 9,
    speed: -1,
    scale: 'big',
  });
  assert.deepEqual(s, {
    type: 'mesh',
    colors: ['#ff0000', '#6d2fd1', '#ff5fa2', '#ffb36b'],
    swirl: 1,
    speed: 0,
    scale: 1,
  });
  assert.equal(normalBgShader({ type: 'nope' }).type, 'aurora');
  for (const k of BG_SHADER_ORDER) {
    assert.ok(
      BG_SHADERS[k].colors.length >= 2 && BG_SHADERS[k].colors.length <= 4,
      k,
    );
    assert.deepEqual(
      bgShaderParams(k)
        .slice(-2)
        .map((x) => x.k),
      ['speed', 'scale'],
    );
  }
});

test('a change keeps the rest; another type starts from its own colours', () => {
  const now = normalBgShader({
    type: 'aurora',
    colors: ['#000000', '#111111', '#222222'],
    speed: 2,
  });
  assert.deepEqual(patchBgShader(now, { colors: [null, '#ff00ff'] }).colors, [
    '#000000',
    '#ff00ff',
    '#222222',
  ]);
  assert.equal(patchBgShader(now, { scale: 3 }).speed, 2);
  const lava = patchBgShader(now, { type: 'lava', blobs: 4 });
  assert.deepEqual(lava, {
    type: 'lava',
    colors: ['#1a0602', '#ff3b1f', '#ffb347'],
    blobs: 4,
    speed: 1,
    scale: 1,
  });
});

test('the look keeps a shader background in the file, and the agent reads it only when it shows', () => {
  let look = applyLookPatch(undefined, {
    background: { kind: 'shader', shader: { type: 'synthwave', speed: 0.5 } },
  });
  assert.equal(look.background.kind, 'shader');
  assert.equal(look.background.shader.type, 'synthwave');
  assert.equal(look.background.shader.speed, 0.5);
  assert.deepEqual(normalLook(JSON.parse(JSON.stringify(look))), look);
  assert.deepEqual(lookBrief(look).background, {
    kind: 'shader',
    shader: look.background.shader,
  });
  look = applyLookPatch(look, {
    background: { kind: 'color', color: '#101010' },
  });
  assert.equal(look.background.shader.type, 'synthwave');
  assert.deepEqual(lookBrief(look).background, {
    kind: 'color',
    color: '#101010',
    color2: '#101014',
    blur: 0.4,
  });
  assert.equal(
    normalLook({ background: { kind: 'gradient' } }).background.shader.type,
    'aurora',
  );
});

test('the agent sets a shader background by its name and settings, checked', () => {
  assert.deepEqual(agentBgShader('plasma'), { type: 'plasma' });
  assert.deepEqual(
    agentBgShader({
      type: 'cells',
      colors: ['#00ff00', 'nope'],
      edge: 5,
      speed: 2,
    }),
    { type: 'cells', colors: ['#00ff00', null], edge: 1, speed: 2 },
  );
  assert.equal(agentBgShader({ type: 'nope' }), null);
  assert.deepEqual(
    agentLookPatch({
      op: 'lighting',
      background: { shader: { type: 'nebula', stars: 0.9 } },
    }),
    { background: { shader: { type: 'nebula', stars: 0.9 }, kind: 'shader' } },
  );
  const out = cleanAgentOps(
    [{ op: 'lighting', background: { kind: 'shader', shader: 'aurora' } }],
    new Set(),
  );
  assert.deepEqual(out.ops, [
    {
      t: 'look',
      patch: { background: { kind: 'shader', shader: { type: 'aurora' } } },
    },
  ]);
  const rules = model3dRules(2);
  assert.ok(rules.includes('none|color|gradient|sky|shader'));
  for (const k of BG_SHADER_ORDER)
    assert.ok(rules.includes(`${k} (${BG_SHADERS[k].label}:`), k);
});

test('each preset has its shader, and its colours and settings reach it', () => {
  for (const k of BG_SHADER_ORDER) {
    const m = bgShaderMaterial(k);
    assert.match(m.fragmentShader, /vec3 shade\(vec2 p, vec2 uv, float t\)/, k);
    const s = normalBgShader({
      type: k,
      colors: BG_SHADERS[k].colors.map(() => '#ff8000'),
      scale: 2,
    });
    tuneBgShader(m, s, 3, 640, 480);
    assert.deepEqual(m.uniforms.uC0.value.toArray(), [1, 128 / 255, 0]);
    assert.equal(m.uniforms.uScale.value, 2);
    assert.equal(m.uniforms.uTime.value, 3);
    assert.equal(m.uniforms.uA.value, BG_SHADERS[k].params[0]?.v ?? 0);
    m.dispose();
  }
  assert.notEqual(
    bgShaderMaterial('plasma').fragmentShader,
    bgShaderMaterial('lava').fragmentShader,
  );
});

test('code made from a scene with a shader background says so', () => {
  const words = lookWords({
    background: { kind: 'shader', shader: { type: 'silk' } },
  });
  assert.match(
    words,
    /a moving Silk shader background \(#0b0b24, #3f5efb, #fc466b\), drawn by the runtime/,
  );
});

test('a part shader is kept with every field in range, or not at all', () => {
  assert.deepEqual(
    normalPartShader({
      type: 'lava',
      colors: ['#FF0000'],
      cracks: 4,
      speed: 9,
    }),
    {
      type: 'lava',
      colors: ['#ff0000', '#ff3d0a', '#ffcf5a'],
      cracks: 1,
      speed: 3,
      scale: 1,
    },
  );
  assert.equal(normalPartShader({ type: 'nope' }), null);
  assert.equal(normalPartShader(null), null);
  for (const k of PART_SHADER_ORDER) {
    assert.ok(
      PART_SHADERS[k].colors.length >= 1 && PART_SHADERS[k].colors.length <= 3,
      k,
    );
    assert.deepEqual(
      partShaderParams(k)
        .slice(-2)
        .map((x) => x.k),
      ['speed', 'scale'],
    );
  }
  assert.equal(patchPartShader(null, { colors: ['#ffffff'] }), null);
  assert.deepEqual(patchPartShader(null, { type: 'neon', width: 0.2 }), {
    type: 'neon',
    colors: ['#07070b', '#ff2bd6'],
    width: 0.2,
    speed: 1,
    scale: 1,
  });
  assert.deepEqual(
    patchPartShader(
      { type: 'neon', colors: ['#000000', '#00ff00'] },
      { colors: [null, '#0000ff'] },
    ).colors,
    ['#000000', '#0000ff'],
  );
  assert.deepEqual(patchPartShader({ type: 'neon' }, { type: 'xray' }), {
    type: 'xray',
    colors: ['#7fd4ff'],
    edge: 0.5,
    speed: 1,
    scale: 1,
  });
  assert.deepEqual(
    Object.keys(
      normalShaders({ p1: { type: 'foil' }, p2: { type: 'x' }, p3: null }),
    ),
    ['p1'],
  );
  assert.deepEqual(agentPartShader('marble'), { type: 'marble' });
  assert.deepEqual(
    agentPartShader({ type: 'stripes', count: 99, colors: ['#00ff00', 'red'] }),
    { type: 'stripes', colors: ['#00ff00', null], count: 40 },
  );
  assert.equal(agentPartShader({ type: 'nope' }), null);
});

const kit = () => {
  const shared = new MeshStandardMaterial({ color: '#808080' });
  const a = new Mesh(new BoxGeometry(1, 1, 1), shared);
  const b = new Mesh(new BoxGeometry(1, 1, 1), shared);
  a.name = 'Helmet';
  b.name = 'Cape';
  b.position.x = 3;
  const root = new Group();
  root.add(a, b);
  ensureIds(root);
  root.updateMatrixWorld(true);
  return { root, a, b, shared };
};

test('a part wears a shader as one step to undo, on materials of its own', () => {
  const { root, a, b } = kit();
  const id = a.userData.fid;
  const step = applyOp(
    { root },
    { t: 'shader', id, shader: { type: 'hologram', colors: ['#ff00aa'] } },
  );
  assert.match(step.fact, /Helmet wears the Hologram shader/);
  assert.equal(root.userData.fil.shaders[id].colors[0], '#ff00aa');
  assert.notEqual(
    a.material,
    b.material,
    'the cape keeps the material it shared',
  );
  applyOp({ root }, { t: 'shader', id, shader: { lines: 10 } });
  assert.equal(root.userData.fil.shaders[id].lines, 10);
  assert.equal(root.userData.fil.shaders[id].colors[0], '#ff00aa');
  assert.throws(
    () =>
      applyOp(
        { root },
        { t: 'shader', id: b.userData.fid, shader: { speed: 2 } },
      ),
    /Say which shader/,
  );
  assert.equal(
    summarize(root).parts.find((p) => p.id === id).shader.type,
    'hologram',
  );
  const off = applyOp({ root }, { t: 'shader', id, shader: null });
  assert.deepEqual(root.userData.fil.shaders, {});
  off.undo();
  assert.equal(root.userData.fil.shaders[id].type, 'hologram');
  step.undo();
  applyOp({ root }, { t: 'shader', id, shader: { type: 'foil' } });
  const dup = applyOp({ root }, { t: 'dup', id });
  assert.equal(root.userData.fil.shaders[dup.ids[0]].type, 'foil');
  dup.undo();
  assert.equal(root.userData.fil.shaders[dup.ids[0]], undefined);
});

test('shaders go on and come off the materials as the scene is drawn, and the file keeps them plain', async () => {
  const { root, a, b, shared } = kit();
  const [ida, idb] = [a.userData.fid, b.userData.fid];
  root.userData.fil = { shaders: { [ida]: { type: 'hologram' } } };
  partShadersFrame(root, 2);
  assert.notEqual(a.material, b.material);
  assert.ok(wearsShader(a.material) && !wearsShader(b.material));
  assert.equal(a.material.transparent, true, 'see-through');
  assert.equal(a.material.depthWrite, false);
  assert.equal(b.material.transparent, false);
  assert.ok(b.material === shared || a.material === shared);
  const sh = {
    uniforms: {},
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
  };
  a.material.onBeforeCompile(sh);
  assert.match(
    sh.fragmentShader,
    /void filShade\(vec3 p, vec3 n, vec3 v, float t, vec3 base\)/,
  );
  assert.match(sh.fragmentShader, /totalEmissiveRadiance = filGlow;/);
  assert.match(
    sh.fragmentShader,
    /if \(filRough >= 0\.0\) roughnessFactor = filRough;/,
  );
  assert.match(
    sh.vertexShader,
    /vFilP = \(uFilFrame \* vec4\(position, 1\.0\)\)\.xyz;/,
  );
  assert.match(sh.vertexShader, /vFilN = transformedNormal;/);
  assert.equal(
    sh.uniforms.uFilTime.value,
    2,
    'at a render’s time, at its speed',
  );
  assert.equal(a.material.customProgramCacheKey(), 'fil-part-hologram-true-5');
  const frame = sh.uniforms.uFilFrame.value;
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5])
      assert.ok(new Vector3(x, y, 0.5).applyMatrix4(frame).length() <= 1.0001);
  const seen = await withoutPartShaders(root, () => ({
    t: a.material.transparent,
    own: a.material.userData.filOwn,
  }));
  assert.deepEqual(seen, { t: false, own: undefined });
  assert.equal(a.material.transparent, true);
  for (const type of PART_SHADER_ORDER) {
    root.userData.fil = { shaders: { [ida]: { type } } };
    partShadersFrame(root);
    const p = {
      uniforms: {},
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };
    a.material.onBeforeCompile(p);
    assert.ok(p.fragmentShader.includes('filShade(vFilP / uFilScale'), type);
    assert.equal(a.material.transparent, !!PART_SHADERS[type].see, type);
  }
  const basic = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  basic.userData.fid = 'pb';
  root.add(basic);
  root.userData.fil = { shaders: { pb: { type: 'neon' } } };
  partShadersFrame(root);
  const p = {
    uniforms: {},
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
  };
  basic.material.onBeforeCompile(p);
  assert.match(p.vertexShader, /vFilN = normalMatrix \* normal;/);
  assert.match(p.fragmentShader, /outgoingLight \+= filGlow;/);
  assert.ok(
    !wearsShader(a.material) &&
      !a.material.transparent &&
      a.material.depthWrite &&
      !a.material.userData.filOwn,
  );
  root.userData.fil = { shaders: {} };
  partShadersFrame(root);
  assert.ok(
    !wearsShader(basic.material) &&
      !Object.hasOwn(basic.material, 'onBeforeCompile'),
  );
});

test('the agent puts a shader on a part or takes it off, and the rules list every one', () => {
  const out = cleanAgentOps(
    [
      {
        op: 'shader',
        part: 'p3',
        shader: { type: 'lava', colors: ['#000000'], cracks: 0.8, speed: 0.5 },
      },
      { op: 'shader', part: 'p4', shader: 'none' },
      { op: 'shader', part: 'p5', shader: { type: 'nope' } },
      { op: 'shader', part: 'p9', shader: 'foil' },
    ],
    new Set(['p3', 'p4', 'p5']),
  );
  assert.deepEqual(out.ops, [
    {
      t: 'shader',
      id: 'p3',
      shader: { type: 'lava', colors: ['#000000'], cracks: 0.8, speed: 0.5 },
    },
    { t: 'shader', id: 'p4', shader: null },
  ]);
  const rules = model3dRules(2);
  assert.ok(rules.includes('{"op":"shader","part":"p3"'));
  for (const k of PART_SHADER_ORDER)
    assert.ok(rules.includes(`${k} (${PART_SHADERS[k].label}`), k);
});

test('code made from a scene keeps its parts’ shaders, a part’s own alone', () => {
  const fil = { shaders: { p3: { type: 'foil' }, p4: { type: 'water' } } };
  const all = sceneData(fil);
  assert.deepEqual(Object.keys(all.shaders), ['p3', 'p4']);
  assert.equal(all.shaders.p3.bands, 3);
  assert.deepEqual(Object.keys(sceneData(fil, (id) => id === 'p4').shaders), [
    'p4',
  ]);
  assert.equal(sceneData({ shaders: {} }).shaders, undefined);
  const mod = sceneModule(all, { parts: { p3: 'Helmet', p4: 'Pool' } });
  assert.match(
    mod,
    /Shaders on its parts: Helmet \(Holographic foil\), Pool \(Water\)\./,
  );
});

test('Add › Shaders: every object is a shape wearing a shader, its settings the shape’s', () => {
  const seen = new Map();
  for (const k of PART_SHADER_ORDER)
    for (const x of PART_SHADERS[k].params) {
      assert.ok(
        !seen.has(x.k) || seen.get(x.k) === k,
        `${x.k} in ${k} and ${seen.get(x.k)}`,
      );
      seen.set(x.k, k);
    }
  for (const k of SHADER_OBJECT_ORDER) {
    const o = SHADER_OBJECTS[k];
    assert.ok(SHAPE_KINDS[o.shape], k);
    for (const p of Object.keys(o.params))
      assert.ok(SHAPE_KINDS[o.shape].params[p], `${k}: ${p}`);
    assert.ok(normalPartShader(o.shader), k);
    assert.ok(o.is && o.label, k);
  }
});

const stage = () => {
  const box = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
  box.position.y = 1;
  box.name = 'Statue';
  const root = new Group();
  root.add(box);
  ensureIds(root);
  root.updateMatrixWorld(true);
  return { root, box };
};
const near = (a, b, d = 1e-3) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`);

test('a shader object goes under, around, over or beside what’s there, as one step', () => {
  const { root } = stage();
  const floor = applyOp(
    { root },
    { t: 'shaderObject', object: 'floor', unit: 0.5 },
  );
  const f = root.children.at(-1);
  assert.equal(f.userData.shaderObject, 'floor');
  assert.equal(f.userData.shape, 'plane');
  assert.equal(root.userData.fil.shaders[f.userData.fid].type, 'grid');
  assert.ok(
    f.userData.shapeParams.width >= 3 &&
      f.userData.shapeParams.width === f.userData.shapeParams.depth,
  );
  const fb = worldBox(f);
  near(fb.getCenter(new Vector3()).x, 0);
  assert.ok(fb.min.y > 0 && fb.min.y < 0.01);
  assert.match(
    floor.fact,
    /Floor \(p\d+\): a plane wearing the Grid shader, under everything/,
  );
  applyOp({ root }, { t: 'shaderObject', object: 'beam', unit: 0.5 });
  const beam = root.children.at(-1);
  near(beam.userData.shapeParams.height, 3);
  near(worldBox(beam).min.y, 0);
  applyOp({ root }, { t: 'shaderObject', object: 'fog', unit: 0.5 });
  const fog = root.children.at(-1);
  near(fog.userData.shapeParams.diameter, 2);
  assert.deepEqual(fog.scale.toArray(), [1, 0.4, 1]);
  near(worldBox(fog).min.y, 0);
  applyOp(
    { root },
    {
      t: 'shaderObject',
      object: 'portal',
      unit: 0.5,
      shader: { colors: [null, '#ff0000'] },
    },
  );
  const portal = root.children.at(-1);
  const pb = worldBox(portal);
  assert.ok(pb.min.x > 0.5 && pb.min.x < 0.7, `beside: ${pb.min.x}`);
  near(pb.min.y, 0);
  near(pb.getSize(new Vector3()).y, 0.7);
  assert.equal(
    root.userData.fil.shaders[portal.userData.fid].colors[1],
    '#ff0000',
  );
  const orb = applyOp(
    { root },
    {
      t: 'shaderObject',
      object: 'orb',
      unit: 0.5,
      p: [-3, 0, 2],
      name: 'Energy',
      shader: { type: 'lava' },
    },
  );
  const o = root.children.at(-1);
  near(worldBox(o).min.y, 0.175);
  near(worldBox(o).getCenter(new Vector3()).x, -3);
  assert.equal(o.name, 'Energy');
  assert.equal(root.userData.fil.shaders[o.userData.fid].type, 'lava');
  orb.undo();
  assert.ok(!o.parent && !root.userData.fil.shaders[o.userData.fid]);
  orb.redo();
  assert.ok(
    o.parent &&
      root.userData.fil.shaders[o.userData.fid].type === 'lava' &&
      o.userData.shaderObject === 'orb',
  );
  assert.throws(
    () => applyOp({ root }, { t: 'shaderObject', object: 'constructor' }),
    /Shader objects are panel, orb/,
  );
  floor.undo();
  assert.ok(!f.parent);
});

test('see-through shaders cast no shadow, and a shader knows its part’s box', () => {
  const { root, box } = stage();
  const id = box.userData.fid;
  root.userData.fil = { shaders: { [id]: { type: 'fog' } } };
  partShadersFrame(root, 1);
  assert.ok(box.customDepthMaterial && box.customDistanceMaterial, 'no shadow');
  const sh = {
    uniforms: {},
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  };
  box.material.onBeforeCompile(sh);
  assert.match(
    sh.fragmentShader,
    /vec3 filBox\(\) \{ return vFilP \/ max\(uFilHalf, vec3\(1e-4\)\); \}/,
  );
  const half = sh.uniforms.uFilHalf.value;
  const r = Math.hypot(0.5, 1, 0.5);
  near(half.x, 0.5 / r);
  near(half.y, 1 / r);
  root.userData.fil = { shaders: { [id]: { type: 'portal' } } };
  partShadersFrame(root, 1);
  assert.ok(!box.customDepthMaterial && !box.customDistanceMaterial);
  root.userData.fil = { shaders: { [id]: { type: 'beam' } } };
  partShadersFrame(root, 1);
  assert.ok(box.customDepthMaterial);
  root.userData.fil = { shaders: {} };
  partShadersFrame(root, 1);
  assert.ok(!box.customDepthMaterial, 'casts once it’s off');
});

test('the agent adds a shader object, and the rules list each', () => {
  const out = cleanAgentOps(
    [
      {
        op: 'add_shader_object',
        object: 'portal',
        name: 'Gate',
        position: [1, 0, 2],
        shader: { colors: ['#000000', '#00ff00'], twist: 0.9 },
      },
      { op: 'add_shader_object', object: 'fog' },
      { op: 'add_shader_object', object: 'nope' },
      { op: 'add_shader_object', object: 'toString' },
    ],
    new Set(),
  );
  assert.deepEqual(out.ops, [
    {
      t: 'shaderObject',
      object: 'portal',
      name: 'Gate',
      p: [1, 0, 2],
      shader: { colors: ['#000000', '#00ff00'], twist: 0.9 },
    },
    { t: 'shaderObject', object: 'fog' },
  ]);
  const rules = model3dRules(2);
  assert.ok(rules.includes('{"op":"add_shader_object","object":"floor"'));
  for (const k of SHADER_OBJECT_ORDER)
    assert.ok(rules.includes(`${k} (${SHADER_OBJECTS[k].is}:`), k);
});
