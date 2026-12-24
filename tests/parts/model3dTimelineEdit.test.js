import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { applyOps } from '../../src/backend/model3d/scene.js';
import {
  createTimeline,
  markerTime,
  normalTimeline,
  shiftKeys,
  timelineOf,
  timelineWords,
  valueAt,
} from '../../src/backend/model3d/timeline.js';
import {
  PRESETS,
  presetKeys,
} from '../../src/backend/model3d/timelinePresets.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
const times = (tl, id) => tl.tracks[id].keys.map((k) => k.t);
function scene() {
  const root = new Scene();
  const ctx = { root, models: new Map(), anims: { current: [] } };
  const box = applyOps(ctx, [
    { t: 'add', shape: 'box', p: [0, 0.5, 0], color: '#3366ff', name: 'Box' },
  ]).ids[0];
  const ball = applyOps(ctx, [
    { t: 'add', shape: 'sphere', p: [2, 1, 0], color: '#ffffff', name: 'Ball' },
  ]).ids[0];
  return { root, ctx, box, ball };
}

test('keys moved and stretched together: one landing on another replaces it, never before the start', () => {
  const { root, ctx, box, ball } = scene();
  const pos = `part:${box}:position`;
  const op = `part:${ball}:opacity`;
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 0,
      value: [0, 0, 0],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 1,
      value: [1, 0, 0],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 2,
      value: [2, 0, 0],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: ball,
      prop: 'opacity',
      time: 1,
      value: 0,
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: ball,
      prop: 'opacity',
      time: 1.5,
      value: 1,
    },
  ]);
  const moved = applyOps(ctx, [
    {
      t: 'tlShift',
      keys: [
        { kind: 'part', target: box, prop: 'position', time: 1 },
        { kind: 'part', target: box, prop: 'position', time: 2 },
        { kind: 'part', target: ball, prop: 'opacity', time: 1 },
      ],
      by: 1,
    },
  ]);
  assert.equal(moved.skipped?.length || 0, 0);
  let tl = timelineOf(root);
  assert.deepEqual(times(tl, pos), [0, 2, 3]);
  assert.deepEqual(
    tl.tracks[pos].keys.map((k) => k.v[0]),
    [0, 1, 2],
  );
  assert.deepEqual(
    tl.tracks[op].keys.map((k) => [k.t, k.v]),
    [
      [1.5, 1],
      [2, 0],
    ],
  );
  assert.equal(tl.length, 4);
  applyOps(ctx, [
    {
      t: 'tlShift',
      keys: [
        { kind: 'part', target: ball, prop: 'opacity', time: 1.5 },
        { kind: 'part', target: ball, prop: 'opacity', time: 2 },
      ],
      by: -5,
    },
  ]);
  assert.deepEqual(times(timelineOf(root), op), [0, 0.5]);
  applyOps(ctx, [
    {
      t: 'tlShift',
      from: 0,
      to: 4,
      kind: 'part',
      target: box,
      scale: 2,
      pivot: 0,
    },
  ]);
  tl = timelineOf(root);
  assert.deepEqual(times(tl, pos), [0, 4, 6]);
  assert.deepEqual(times(tl, op), [0, 0.5]);
  assert.equal(tl.length, 6);
  applyOps(ctx, [
    {
      t: 'tlShift',
      keys: [{ kind: 'part', target: box, prop: 'position', time: 4 }],
      by: 2,
    },
  ]);
  tl = timelineOf(root);
  assert.deepEqual(
    tl.tracks[pos].keys.map((k) => [k.t, k.v[0]]),
    [
      [0, 0],
      [6, 1],
    ],
  );
  const none = applyOps(ctx, [{ t: 'tlShift', from: 10, to: 11, by: 1 }]);
  assert.match(none.skipped[0].why, /no keys there/);
  const before = JSON.stringify(timelineOf(root));
  const step = applyOps(ctx, [{ t: 'tlShift', from: 0, to: 6, by: 0.5 }]);
  step.undo();
  assert.equal(JSON.stringify(timelineOf(root)), before);
});

test('shiftKeys stretches a motion block with its keys', () => {
  const tl = normalTimeline({
    tracks: {
      'motion:scene:clip': {
        kind: 'motion',
        target: 'scene',
        prop: 'clip',
        keys: [{ t: 1, v: { clip: 'Walk', len: 2, speed: 1 } }],
      },
    },
  });
  const out = shiftKeys(tl, [{ id: 'motion:scene:clip', t: 1 }], {
    scale: 1.5,
    pivot: 0,
  });
  assert.deepEqual(
    out.tracks['motion:scene:clip'].keys.map((k) => [k.t, k.v.len]),
    [[1.5, 3]],
  );
  assert.equal(out.length, 4.5);
});

test('a part’s keys copied onto another part, the first where it says', () => {
  const { root, ctx, box, ball } = scene();
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 1,
      value: [0, 0, 0],
      ease: 'out',
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 2,
      value: [0, 1, 0],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'color',
      time: 2,
      value: '#ff0000',
    },
  ]);
  applyOps(ctx, [{ t: 'tlCopy', from: box, to: ball, at: 0.5 }]);
  const tl = timelineOf(root);
  assert.deepEqual(
    tl.tracks[`part:${ball}:position`].keys.map((k) => [k.t, k.v[1], k.e]),
    [
      [0.5, 0, 'out'],
      [1.5, 1, 'inout'],
    ],
  );
  assert.equal(tl.tracks[`part:${ball}:color`].keys[0].t, 1.5);
  applyOps(ctx, [
    { t: 'tlCopy', from: box, range: [1.5, 2], props: ['position'], at: 3 },
  ]);
  assert.deepEqual(times(timelineOf(root), `part:${box}:position`), [1, 2, 3]);
  const none = applyOps(ctx, [{ t: 'tlCopy', from: ball, range: [5, 6] }]);
  assert.match(none.skipped[0].why, /has no keys there/);
});

test('presets put a whole movement on a part, from how it is there', () => {
  const now = {
    position: [0, 1, 0],
    rotation: [0, 30, 0],
    scale: [2, 2, 2],
    opacity: 0.8,
  };
  assert.deepEqual(
    presetKeys('fade_in', now).map((k) => [k.prop, k.t, k.v]),
    [
      ['opacity', 0, 0],
      ['opacity', 0.6, 0.8],
    ],
  );
  assert.deepEqual(
    presetKeys('pop', now).map((k) => k.v),
    [
      [0.02, 0.02, 0.02],
      [2, 2, 2],
    ],
  );
  assert.match(presetKeys('pop', now)[0].e, /^cubic-bezier/);
  assert.deepEqual(presetKeys('spin', now, { length: 2 }).at(-1), {
    prop: 'rotation',
    t: 2,
    v: [0, 390, 0],
    e: 'inout',
  });
  const bounce = presetKeys('bounce', now, { size: 1 });
  assert.equal(Math.max(...bounce.map((k) => k.v[1])), 1.4);
  assert.deepEqual(bounce.at(-1).v, [0, 1, 0]);
  assert.deepEqual(presetKeys('nope', now), []);
  for (const name of Object.keys(PRESETS))
    assert.ok(presetKeys(name, now).length >= 2, name);

  const { root, ctx, box } = scene();
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'scale',
      time: 0,
      value: [1, 1, 1],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'scale',
      time: 1.2,
      value: [3, 3, 3],
    },
  ]);
  const made = applyOps(ctx, [
    { t: 'tlPreset', target: box, preset: 'pop', time: 1 },
  ]);
  assert.equal(made.skipped?.length || 0, 0);
  const tl = timelineOf(root);
  assert.deepEqual(
    tl.tracks[`part:${box}:scale`].keys.map((k) => k.t),
    [0, 1, 1.5],
  );
  const at1 = valueAt(
    {
      ...tl.tracks[`part:${box}:scale`],
      keys: [
        { t: 0, v: [1, 1, 1], e: 'inout' },
        { t: 1.2, v: [3, 3, 3], e: 'inout' },
      ],
    },
    1,
  );
  assert.ok(
    near(
      tl.tracks[`part:${box}:scale`].keys[2].v[0],
      Math.round(at1[0] * 1e4) / 1e4,
    ),
  );
  applyOps(ctx, [
    { t: 'tlPreset', target: box, preset: 'fade_in', time: 2, length: 1 },
  ]);
  assert.deepEqual(
    timelineOf(root).tracks[`part:${box}:opacity`].keys.map((k) => [k.t, k.v]),
    [
      [2, 0],
      [3, 1],
    ],
  );
  const bad = applyOps(ctx, [
    { t: 'tlPreset', target: box, preset: 'wobble', time: 0 },
  ]);
  assert.match(bad.skipped[0].why, /no preset wobble/);
});

test('markers: added, named apart, moved, renamed, taken off; stretched with the keys; seeked to by name', () => {
  const { root, ctx, box } = scene();
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 0,
      value: [0, 0, 0],
    },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 4,
      value: [4, 0, 0],
    },
    { t: 'tlMark', do: 'add', time: 1 },
    { t: 'tlMark', do: 'add', time: 3, name: 'Land' },
    { t: 'tlMark', do: 'add', time: 2, name: 'land' },
  ]);
  assert.deepEqual(timelineOf(root).markers, [
    { t: 1, name: 'Marker 1' },
    { t: 2, name: 'land 2' },
    { t: 3, name: 'Land' },
  ]);
  applyOps(ctx, [
    { t: 'tlMark', do: 'move', marker: 'Land', to: 3.5 },
    { t: 'tlMark', do: 'name', time: 1, name: 'Lift' },
    { t: 'tlMark', do: 'del', marker: 'land 2' },
  ]);
  let tl = timelineOf(root);
  assert.deepEqual(tl.markers, [
    { t: 1, name: 'Lift' },
    { t: 3.5, name: 'Land' },
  ]);
  assert.equal(markerTime(tl, 'LAND'), 3.5);
  assert.equal(markerTime(tl, 'nope'), null);
  applyOps(ctx, [{ t: 'tlMark', do: 'move', marker: 'Lift', to: 3.5 }]);
  assert.deepEqual(timelineOf(root).markers, [{ t: 3.5, name: 'Lift' }]);
  applyOps(ctx, [{ t: 'tlSet', set: { length: 2, stretch: true } }]);
  assert.deepEqual(timelineOf(root).markers, [{ t: 1.75, name: 'Lift' }]);
  applyOps(ctx, [{ t: 'tlSet', set: { length: 1 } }]);
  assert.equal(timelineOf(root).markers, undefined);
  applyOps(ctx, [
    { t: 'tlSet', set: { length: 4 } },
    {
      t: 'tlKey',
      kind: 'part',
      target: box,
      prop: 'position',
      time: 4,
      value: [4, 0, 0],
    },
    { t: 'tlMark', do: 'add', time: 2, name: 'Middle' },
  ]);
  const p = createTimeline(root);
  p.seek('middle');
  assert.equal(p.time, 2);
  p.seek('nowhere');
  assert.equal(p.time, 2);
  tl = timelineOf(root);
  assert.deepEqual(timelineWords(tl).markers, ['Middle at 2']);
  const bad = applyOps(ctx, [
    { t: 'tlMark', do: 'move', marker: 'Gone', to: 1 },
  ]);
  assert.match(bad.skipped[0].why, /no marker Gone/);
  p.stop();
});

test('the agent puts presets on, moves, stretches and copies keys, and marks times', () => {
  const ids = new Set(['p3', 'p5']);
  const { ops } = cleanAgentOps(
    [
      {
        op: 'scene_preset',
        part: 'p3',
        preset: 'bounce',
        time: 1,
        seconds: 0.8,
        timeline: 'Intro',
      },
      { op: 'scene_preset', part: 'p3', preset: 'wobble' },
      {
        op: 'scene_shift_keys',
        from: 1,
        to: 3,
        part: 'p3',
        by: 0.5,
        stretch: 2,
      },
      { op: 'scene_shift_keys', by: -1 },
      {
        op: 'scene_copy_keys',
        part: 'p3',
        onto: 'p5',
        from: 0,
        to: 2,
        at: 0.2,
        props: ['position', 'nope'],
      },
      { op: 'scene_marker', time: 2, name: 'Logo in' },
      { op: 'scene_marker', marker: 'Logo in', to: 2.5 },
      { op: 'scene_marker', marker: 'Logo in', name: 'Logo' },
      { op: 'scene_marker', marker: 'Logo', delete: true },
    ],
    ids,
    { viewer: { around: 0, height: 20, distance: 4, target: [0, 1, 0] } },
  );
  assert.deepEqual(ops, [
    {
      t: 'tlPreset',
      target: 'p3',
      preset: 'bounce',
      time: 1,
      length: 0.8,
      tl: 'Intro',
    },
    {
      t: 'tlShift',
      kind: 'part',
      target: 'p3',
      from: 1,
      to: 3,
      by: 0.5,
      scale: 2,
      pivot: 1,
    },
    { t: 'tlShift', by: -1 },
    {
      t: 'tlCopy',
      from: 'p3',
      to: 'p5',
      range: [0, 2],
      at: 0.2,
      props: ['position'],
    },
    { t: 'tlMark', do: 'add', time: 2, name: 'Logo in' },
    { t: 'tlMark', do: 'move', marker: 'Logo in', to: 2.5 },
    { t: 'tlMark', do: 'name', marker: 'Logo in', name: 'Logo' },
    { t: 'tlMark', do: 'del', marker: 'Logo' },
  ]);
  const rules = model3dRules();
  for (const w of [
    'scene_preset',
    'scene_shift_keys',
    'scene_copy_keys',
    'scene_marker',
    'fade_in|fade_out|pop|spin|bounce',
  ])
    assert.ok(rules.includes(w), w);
});
