import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  Scene,
} from 'three';
import {
  BUDGETS,
  EFFECTS,
  EFFECT_ORDER,
  LIGHTINGS,
  SHADES,
  SKIES,
  STYLES,
  agentLookPatch,
  applyLookPatch,
  lookBrief,
  lookOf,
  normalLook,
} from '../../src/backend/model3d/look.js';
import { applyOp, statsOf } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dOfReply, model3dRules } from '../../server/model3dChat.js';

test('a model without a look shows as the editor did before: Studio', () => {
  const l = normalLook(undefined);
  assert.equal(l.lighting, 'studio');
  assert.deepEqual(
    l.lights.map((x) => [x.id, x.kind, x.strength]),
    [
      ['l1', 'fill', 0.6],
      ['l2', 'sun', 1.4],
    ],
  );
  assert.equal(l.sky, 'studio');
  assert.equal(l.tone, 'neutral');
  assert.equal(l.background.kind, 'none');
  assert.deepEqual(l.effects, {});
  assert.deepEqual(normalLook({ lights: [] }).lights, []);
});

test('a look from a file is put in range, wrong values left as they start', () => {
  const l = normalLook({
    lighting: 'nope',
    exposure: 99,
    tone: 'sepia',
    background: { kind: 'gradient', color: 'red', color2: '#ABCDEF' },
    lights: [
      { id: 'l7', kind: 'spot', strength: 400, angle: 1, color: '#FF0000' },
      { id: 'l7', kind: 'laser' },
    ],
    effects: {
      bloom: { strength: 9 },
      fake: { on: true },
      dither: { palette: 'rainbow', scale: 3 },
    },
  });
  assert.equal(l.lighting, 'custom');
  assert.equal(l.exposure, 4);
  assert.equal(l.tone, 'neutral');
  assert.equal(l.background.color, '#2a2b33');
  assert.equal(l.background.color2, '#abcdef');
  assert.deepEqual(
    l.lights.map((x) => [x.id, x.kind, x.strength, x.angle, x.color]),
    [
      ['l7', 'spot', 20, 5, '#ff0000'],
      ['l2', 'sun', 1, 30, '#ffffff'],
    ],
  );
  assert.deepEqual(Object.keys(l.effects), ['bloom', 'dither']);
  assert.equal(l.effects.bloom.strength, 3);
  assert.equal(l.effects.bloom.on, true);
  assert.equal(l.effects.dither.palette, 'mono');
  assert.equal(l.effects.dither.scale, 3);
});

test('a lighting preset sets its lights, sky, exposure and tone; a change after makes it custom', () => {
  const golden = applyLookPatch(undefined, { lighting: 'golden' });
  assert.equal(golden.lighting, 'golden');
  assert.equal(golden.sky, 'sunset');
  assert.equal(golden.tone, 'agx');
  assert.equal(golden.lights.length, LIGHTINGS.golden.lights.length);
  assert.ok(golden.lights.some((l) => l.shadow));
  assert.equal(
    applyLookPatch(undefined, { lighting: 'night', exposure: 1.3 }).lighting,
    'night',
  );
  const brighter = applyLookPatch(golden, { exposure: 1.4 });
  assert.equal(brighter.lighting, 'custom');
  assert.equal(brighter.exposure, 1.4);
  assert.equal(golden.exposure, LIGHTINGS.golden.exposure);
});

test('lights are added with the next free id, changed and taken away', () => {
  let l = applyLookPatch(undefined, {
    light: { add: 'spot', color: '#ff8800' },
  });
  assert.deepEqual(
    l.lights.map((x) => x.id),
    ['l1', 'l2', 'l3'],
  );
  assert.equal(l.lights[2].kind, 'spot');
  assert.equal(l.lights[2].color, '#ff8800');
  assert.equal(l.lights[2].strength, 2);
  l = applyLookPatch(l, { light: { id: 'l1', remove: true } });
  l = applyLookPatch(l, { light: { add: 'point' } });
  assert.deepEqual(
    l.lights.map((x) => `${x.id}:${x.kind}`),
    ['l2:sun', 'l3:spot', 'l1:point'],
  );
  l = applyLookPatch(l, { light: { id: 'l2', around: -500, shadow: true } });
  assert.equal(l.lights[0].around, -140);
  assert.equal(
    applyLookPatch(l, { light: { id: 'l2', around: 315 } }).lights[0].around,
    -45,
  );
  assert.equal(
    normalLook({ skyRotation: 270, day: { around: 200 } }).skyRotation,
    -90,
  );
  assert.equal(normalLook({ day: { around: 200 } }).day.around, -160);
  assert.equal(l.lights[0].shadow, true);
  l = applyLookPatch(l, { light: { add: 'fill', shadow: true } });
  assert.equal(l.lights.at(-1).shadow, false);
});

test('effects are added with their settings, changed, taken off, and replaced by a style', () => {
  let l = applyLookPatch(undefined, {
    effect: { type: 'bloom', strength: 1.5 },
  });
  assert.deepEqual(l.effects.bloom, {
    on: true,
    strength: 1.5,
    radius: 0.4,
    threshold: 0.8,
  });
  l = applyLookPatch(l, { effect: { type: 'bloom', on: false } });
  assert.equal(l.effects.bloom.on, false);
  assert.equal(l.effects.bloom.strength, 1.5);
  l = applyLookPatch(l, { style: 'pixel' });
  assert.deepEqual(Object.keys(l.effects), ['pixelate', 'dither']);
  assert.equal(l.effects.dither.palette, 'pico');
  l = applyLookPatch(l, { effect: { type: 'dither', remove: true } });
  assert.deepEqual(Object.keys(l.effects), ['pixelate']);
  assert.deepEqual(applyLookPatch(l, { style: 'none' }).effects, {});
  assert.deepEqual(
    applyLookPatch(undefined, { style: 'terminal' }).background.kind,
    'color',
  );
  assert.equal(
    applyLookPatch(undefined, { style: 'pixel' }).background.kind,
    'none',
  );
  for (const [k, s] of Object.entries(STYLES)) {
    const got = applyLookPatch(undefined, { style: k }).effects;
    assert.equal(Object.keys(got).length, s.effects.length, k);
    for (const [t, e] of s.effects)
      for (const [p, v] of Object.entries(e))
        assert.equal(got[t][p], v, `${k} ${t}.${p}`);
  }
  const lens = EFFECT_ORDER.map((t) => !!EFFECTS[t].lens);
  assert.equal(lens.indexOf(false), lens.lastIndexOf(true) + 1);
});

test("the agent's look commands are checked into patches", () => {
  assert.deepEqual(
    agentLookPatch({
      op: 'lighting',
      preset: 'neon',
      exposure: 9,
      toneMapping: 'agx',
      background: { kind: 'gradient', color: '#112233', color2: 'blue' },
      floorShadow: true,
    }),
    {
      lighting: 'neon',
      exposure: 4,
      tone: 'agx',
      background: { kind: 'gradient', color: '#112233' },
      floor: { shadow: true },
    },
  );
  assert.equal(agentLookPatch({ op: 'lighting', preset: 'disco' }), null);
  assert.deepEqual(
    agentLookPatch({
      op: 'light',
      add: 'spot',
      strength: 50,
      around: 90,
      color: '#FFAA00',
    }),
    { light: { add: 'spot', strength: 20, around: 90, color: '#ffaa00' } },
  );
  assert.deepEqual(agentLookPatch({ op: 'light', id: 'l2', remove: true }), {
    light: { id: 'l2', remove: true },
  });
  assert.equal(agentLookPatch({ op: 'light', id: 'key', strength: 2 }), null);
  assert.equal(agentLookPatch({ op: 'light', id: 'l2' }), null);
  assert.deepEqual(
    agentLookPatch({
      op: 'effect',
      type: 'dither',
      palette: 'gameboy',
      scale: 99,
      dark: 'nope',
    }),
    { effect: { type: 'dither', palette: 'gameboy', scale: 8 } },
  );
  assert.deepEqual(
    agentLookPatch({ op: 'effect', type: 'bloom', remove: true, strength: 2 }),
    { effect: { type: 'bloom', remove: true } },
  );
  assert.equal(agentLookPatch({ op: 'effect', type: 'lensflare' }), null);
  assert.deepEqual(agentLookPatch({ op: 'effects', preset: 'crt' }), {
    style: 'crt',
  });
  assert.equal(agentLookPatch({ op: 'effects', preset: 'vaporwave' }), null);
});

test('cleanAgentOps makes look commands scene ops and keeps the view mode', () => {
  const out = cleanAgentOps(
    [
      { op: 'lighting', preset: 'golden' },
      { op: 'effect', type: 'bloom', strength: 0.6 },
      { op: 'effects', preset: 'nope' },
      { op: 'view', mode: 'wire' },
    ],
    new Set(['p1']),
  );
  assert.deepEqual(out.ops, [
    { t: 'look', patch: { lighting: 'golden' } },
    { t: 'look', patch: { effect: { type: 'bloom', strength: 0.6 } } },
  ]);
  assert.deepEqual(out.view, { mode: 'wire' });
  assert.equal(
    cleanAgentOps([{ op: 'view', mode: 'thermal' }], new Set()).view,
    undefined,
  );
});

test("a reply's 3D edit carries look changes as steps and a view to show", () => {
  const e = model3dOfReply(
    {
      to: 2,
      summary: 'Golden hour, pixel art',
      commands: JSON.stringify([
        { op: 'lighting', preset: 'golden' },
        { op: 'effects', preset: 'pixel' },
        { op: 'view', mode: 'rendered' },
      ]),
      code: [],
    },
    { node: 'n1', ids: new Set(['p1']) },
  );
  assert.deepEqual(e.steps, [
    { op: { t: 'look', patch: { lighting: 'golden' } } },
    { op: { t: 'look', patch: { style: 'pixel' } } },
  ]);
  assert.deepEqual(e.view, { mode: 'rendered' });
  assert.deepEqual(
    model3dOfReply(
      {
        to: 2,
        summary: '',
        commands: '[{"op":"view","mode":"wire"}]',
        code: [],
      },
      { node: 'n1', ids: new Set() },
    ).view,
    { mode: 'wire' },
  );
});

test('the 3D rules teach the look commands', () => {
  const rules = model3dRules(2);
  for (const s of [
    '"op":"lighting"',
    '"op":"light"',
    '"op":"effect"',
    '"op":"effects"',
    '"op":"view"',
    'golden',
    'dither (palette: mono|gameboy|pico|cga|duo',
  ])
    assert.ok(rules.includes(s), s);
  assert.ok(rules.includes('golden: l1 Sun (sun), l2 Sky (fill)'));
  assert.ok(rules.includes('studio: l1 Fill (fill), l2 Key (sun)'));
});

test('the look op keeps the look in the file, beside the rest, undone and made again', () => {
  const root = new Scene();
  root.userData.fil = { roles: { walk: 'Walk' } };
  const step = applyOp({ root }, { t: 'look', patch: { lighting: 'night' } });
  assert.equal(lookOf(root).lighting, 'night');
  assert.deepEqual(root.userData.fil.roles, { walk: 'Walk' });
  assert.equal(
    JSON.parse(JSON.stringify(root.userData.fil)).look.lighting,
    'night',
  );
  step.undo();
  assert.equal(lookOf(root).lighting, 'studio');
  assert.equal(root.userData.fil.look, undefined);
  step.redo();
  assert.equal(lookOf(root).lighting, 'night');
});

test("the agent reads the look without what's as it starts", () => {
  const b = lookBrief(
    applyLookPatch(undefined, {
      lighting: 'dramatic',
      effect: { type: 'grain' },
    }),
  );
  assert.equal(b.lighting, 'dramatic');
  assert.deepEqual(b.background, { kind: 'none' });
  assert.ok('angle' in b.lights[0] && !('ground' in b.lights[0]));
  assert.equal(b.effects.grain.amount, 0.25);
});

test('a style sets the lights, sky, tone and effects it is made for, and stays when they change', () => {
  assert.equal(normalLook(undefined).shade, 'none');
  assert.equal(normalLook({ shade: 'watercolour' }).shade, 'none');
  let l = applyLookPatch(undefined, { shade: 'anime' });
  assert.equal(l.shade, 'anime');
  assert.equal(l.lighting, 'anime');
  assert.deepEqual(
    l.lights.map((x) => [x.id, x.name, x.kind]),
    [
      ['l1', 'Fill', 'fill'],
      ['l2', 'Key', 'sun'],
      ['l3', 'Rim', 'sun'],
    ],
  );
  assert.deepEqual(Object.keys(l.effects), ['outline', 'grade']);
  assert.ok(l.effects.grade.saturation > 0);
  assert.equal(normalLook(l).lighting, 'anime');
  l = applyLookPatch(l, { light: { id: 'l2', strength: 4 } });
  assert.equal(l.lighting, 'custom');
  assert.equal(l.shade, 'anime');
  const photo = applyLookPatch(undefined, { shade: 'photo' });
  assert.equal(photo.sky, 'hdri');
  assert.ok(SKIES[photo.sky]);
  assert.equal(photo.tone, 'aces');
  assert.ok(photo.lights.some((x) => x.shadow) && photo.floor.shadow);
  assert.deepEqual(Object.keys(photo.effects), ['ao']);
  const game = applyLookPatch(undefined, { shade: 'game' });
  assert.ok(
    game.effects.paint &&
      game.lights.find((x) => x.kind === 'fill').ground === '#c98c56',
  );
  assert.equal(
    applyLookPatch(undefined, { shade: 'photo', exposure: 1.4 }).exposure,
    1.4,
  );
  const back = applyLookPatch(applyLookPatch(undefined, { shade: 'game' }), {
    shade: 'none',
  });
  assert.equal(back.shade, 'none');
  assert.equal(back.lighting, 'studio');
  assert.deepEqual(back.effects, {});
  const kept = applyLookPatch(
    applyLookPatch(applyLookPatch(undefined, { shade: 'anime' }), {
      lighting: 'night',
    }),
    { shade: 'none' },
  );
  assert.equal(kept.lighting, 'night');
  assert.deepEqual(Object.keys(kept.effects), ['outline', 'grade']);
  for (const [k, sh] of Object.entries(SHADES)) {
    if (k === 'none') continue;
    const got = applyLookPatch(undefined, { shade: k });
    assert.equal(got.lights.length, sh.lights.length, k);
    for (const [t, e] of sh.effects)
      for (const [p, v] of Object.entries(e))
        assert.equal(got.effects[t][p], v, `${k} ${t}.${p}`);
  }
});

test('the agent sets a style by its name, kept beside the model and read back', () => {
  assert.deepEqual(agentLookPatch({ op: 'style', to: 'anime' }), {
    shade: 'anime',
  });
  assert.deepEqual(agentLookPatch({ op: 'style', to: 'none' }), {
    shade: 'none',
  });
  assert.equal(agentLookPatch({ op: 'style', to: 'claymation' }), null);
  const out = cleanAgentOps(
    [
      { op: 'style', to: 'photo' },
      { op: 'light', id: 'l1', strength: 2 },
    ],
    new Set(),
  );
  assert.deepEqual(out.ops, [
    { t: 'look', patch: { shade: 'photo' } },
    { t: 'look', patch: { light: { id: 'l1', strength: 2 } } },
  ]);
  const e = model3dOfReply(
    {
      to: 2,
      summary: 'Anime',
      commands: '[{"op":"style","to":"anime"}]',
      code: [],
    },
    { node: 'n1', ids: new Set() },
  );
  assert.deepEqual(e.steps, [{ op: { t: 'look', patch: { shade: 'anime' } } }]);
  const rules = model3dRules(2);
  assert.ok(rules.includes('{"op":"style","to":"none|anime|game|photo"}'));
  assert.ok(
    rules.includes('anime: l1 Fill (fill), l2 Key (sun), l3 Rim (sun)'),
  );
  const root = new Scene();
  const step = applyOp({ root }, { t: 'look', patch: { shade: 'game' } });
  assert.equal(
    JSON.parse(JSON.stringify(root.userData.fil)).look.shade,
    'game',
  );
  assert.equal(lookBrief(lookOf(root)).style, 'game');
  step.undo();
  assert.equal(lookOf(root).shade, 'none');
});

test('Stats counts what ships: visible meshes, their triangles, materials, textures and draw calls', () => {
  const root = new Scene();
  const tex = new DataTexture(new Uint8Array(512 * 256 * 4), 512, 256);
  tex.generateMipmaps = true;
  const mat = new MeshStandardMaterial({ map: tex });
  const a = new Mesh(new BoxGeometry(1, 1, 1), mat);
  const b = new Mesh(new BoxGeometry(1, 1, 1), [
    new MeshStandardMaterial(),
    mat,
  ]);
  const hidden = new Mesh(
    new BoxGeometry(1, 1, 1, 4, 4, 4),
    new MeshStandardMaterial(),
  );
  hidden.visible = false;
  root.add(a, b, hidden);
  const s = statsOf(root);
  assert.equal(s.meshes, 2);
  assert.equal(s.triangles, 24);
  assert.equal(s.vertices, 48);
  assert.equal(s.materials, 2);
  assert.equal(s.drawCalls, 1 + 6);
  assert.equal(s.textures, 1);
  assert.equal(s.maxTexture, 512);
  assert.equal(s.textureBytes, Math.round((512 * 256 * 4 * 4) / 3));
  assert.deepEqual(statsOf(null).meshes, 0);
  for (const x of Object.values(BUDGETS))
    assert.ok(x.triangles > 0 && x.texture > 0);
});

test('a floor reflection and fog are off until they are on, in range, and kept', () => {
  for (const l of [
    normalLook(undefined),
    normalLook({ lights: [] }),
    lookOf(new Scene()),
  ]) {
    assert.equal(l.reflection.on, false);
    assert.equal(l.fog.on, false);
  }
  const l = normalLook({
    reflection: { on: true, strength: 9, blur: -2, fade: 'x' },
    fog: { on: true, color: 'blue', height: 99, thickness: 2 },
  });
  assert.deepEqual(l.reflection, {
    on: true,
    strength: 1,
    blur: 0,
    fade: normalLook(undefined).reflection.fade,
  });
  assert.deepEqual(l.fog, {
    on: true,
    color: normalLook(undefined).fog.color,
    height: 4,
    thickness: 1,
  });
  const now = applyLookPatch(undefined, {
    reflection: { on: true, blur: 0.2 },
    fog: { on: true, color: '#223344', height: 0.8 },
  });
  assert.equal(now.reflection.blur, 0.2);
  assert.equal(
    now.reflection.strength,
    normalLook(undefined).reflection.strength,
  );
  assert.equal(now.fog.height, 0.8);
  assert.deepEqual(normalLook(JSON.parse(JSON.stringify(now))), now);
  const lit = applyLookPatch(now, {
    lighting: 'golden',
    exposure: 1.2,
    effect: { type: 'bloom' },
  });
  assert.deepEqual(lit.reflection, now.reflection);
  assert.deepEqual(lit.fog, now.fog);
});

test('a fog turned on over something light starts light, unless it says its colour', () => {
  const dark = normalLook(undefined).fog.color;
  const over = (backdrop, background) =>
    applyLookPatch(normalLook({ backdrop, background }), { fog: { on: true } })
      .fog.color;
  assert.equal(over({ kind: 'none' }, { kind: 'none' }), dark);
  assert.equal(over({ kind: 'ground', color: '#15171e' }), dark);
  assert.notEqual(over({ kind: 'sweep', color: '#d6d3cd' }), dark);
  assert.notEqual(
    over({ kind: 'none' }, { kind: 'color', color: '#f2f2f2' }),
    dark,
  );
  assert.equal(
    applyLookPatch(
      normalLook({ backdrop: { kind: 'sweep', color: '#ffffff' } }),
      { fog: { on: true, color: '#112233' } },
    ).fog.color,
    '#112233',
  );
  const mine = applyLookPatch(
    normalLook({
      backdrop: { kind: 'sweep', color: '#ffffff' },
      fog: { color: '#334455' },
    }),
    { fog: { on: true } },
  );
  assert.equal(mine.fog.color, '#334455');
});

test('the Stage preset brings its stage, and takes it away unless it was changed', () => {
  assert.ok(LIGHTINGS.stage.stage);
  for (const [k, pre] of Object.entries(LIGHTINGS))
    if (k !== 'stage') assert.equal(pre.stage, undefined, k);
  const on = applyLookPatch(undefined, { lighting: 'stage' });
  assert.equal(on.lighting, 'stage');
  assert.equal(on.reflection.on, true);
  assert.equal(on.fog.on, true);
  assert.equal(on.backdrop.kind, 'ground');
  assert.equal(on.background.kind, 'color');
  assert.ok(on.lights.some((l) => l.shadow));
  const off = applyLookPatch(on, { lighting: 'studio' });
  assert.equal(off.reflection.on, false);
  assert.equal(off.fog.on, false);
  assert.equal(off.backdrop.kind, 'none');
  assert.equal(off.background.kind, 'none');
  const kept = applyLookPatch(
    applyLookPatch(on, {
      fog: { height: 1.5 },
      backdrop: { color: '#332211' },
    }),
    { lighting: 'studio' },
  );
  assert.equal(kept.fog.on, true);
  assert.equal(kept.fog.height, 1.5);
  assert.equal(kept.backdrop.kind, 'ground');
  assert.equal(kept.reflection.on, false);
  assert.equal(
    applyLookPatch(undefined, {
      lighting: 'stage',
      reflection: { strength: 0.2 },
    }).reflection.strength,
    0.2,
  );
});

test("the agent's reflection and fog commands are checked into patches and read back", () => {
  assert.deepEqual(
    agentLookPatch({ op: 'reflection', strength: 7, blur: 0.25 }),
    { reflection: { on: true, strength: 1, blur: 0.25 } },
  );
  assert.deepEqual(agentLookPatch({ op: 'reflection', on: false }), {
    reflection: { on: false },
  });
  assert.deepEqual(
    agentLookPatch({
      op: 'fog',
      color: '#AABBCC',
      height: 0.6,
      thickness: 'lots',
    }),
    { fog: { on: true, color: '#aabbcc', height: 0.6 } },
  );
  assert.deepEqual(agentLookPatch({ op: 'fog', color: 'grey' }), {
    fog: { on: true },
  });
  const { ops } = cleanAgentOps(
    [
      { op: 'reflection', blur: 0.3 },
      { op: 'fog', height: 0.5 },
      { op: 'lighting', preset: 'stage' },
    ],
    new Set(),
  );
  assert.deepEqual(ops, [
    { t: 'look', patch: { reflection: { on: true, blur: 0.3 } } },
    { t: 'look', patch: { fog: { on: true, height: 0.5 } } },
    { t: 'look', patch: { lighting: 'stage' } },
  ]);
  const root = new Scene();
  assert.equal(lookBrief(root.userData.fil?.look).reflection, undefined);
  assert.equal(lookBrief(root.userData.fil?.look).fog, undefined);
  applyOp({ root }, ops[0]);
  applyOp({ root }, ops[1]);
  assert.equal(root.userData.fil.look.reflection.on, true);
  assert.equal(root.userData.fil.look.fog.height, 0.5);
  const brief = lookBrief(root.userData.fil.look);
  assert.equal(brief.reflection.blur, 0.3);
  assert.equal(brief.fog.height, 0.5);
  const rules = model3dRules();
  assert.match(rules, /"op":"reflection"/);
  assert.match(rules, /"op":"fog"/);
  assert.match(rules, /"preset":"[^"]*stage/);
});

test('a sweep reaches far past its own size to each side, so no view looks past its end', async () => {
  const { sweepGeometry } =
    await import('../../src/backend/model3d/lookRender.js');
  const g = sweepGeometry({ size: 6, distance: 1.6, height: 3, curve: 0.4 });
  g.computeBoundingBox();
  assert.ok(
    g.boundingBox.max.x >= 24 && g.boundingBox.min.x <= -24,
    `${g.boundingBox.max.x}`,
  );
  assert.ok(Math.abs(g.boundingBox.max.z - 6) < 1e-5);
  assert.ok(Math.abs(g.boundingBox.min.z + 1.6) < 1e-5);
  assert.ok(Math.abs(g.boundingBox.max.y - 3) < 1e-5);
});
