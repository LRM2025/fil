import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import { applyOps, describeClip } from '../../src/backend/video/ops.js';
import { animLook, normAnim } from '../../src/backend/video/anims.js';
import { easeFn } from '../../src/backend/video/eases.js';
import {
  drawn,
  fitRun,
  missOf,
  motionOf,
} from '../../src/backend/video/sceneMotion.js';
import { layersFrom, withLayers } from '../../src/backend/video/sceneLayers.js';

const F = E.frameOf('16:9');
const WHOLE = { x: 0.06 * F.w, y: 0.05 * F.h };
const ts = Array.from({ length: 90 }, (_, i) => i / 30);
const ease = (name) => easeFn(name);
const near = (a, b, d, msg) =>
  assert.ok(Math.abs(a - b) <= d, `${msg || ''} ${a} ≉ ${b}`);

test('an in or out moves, sizes and blurs as strong as it’s set, faded or not, and a loop starts where it’s set', () => {
  const rise = animLook(
    { k: 'in', type: 'rise', dur: 1, amt: 2, fade: false, ease: 'linear' },
    0.25,
    5,
  );
  near(rise.dy, 1.5, 1e-9);
  assert.equal(rise.op, 1);
  near(
    animLook({ k: 'in', type: 'rise', dur: 1, ease: 'linear' }, 0.25, 5).op,
    0.25,
    1e-9,
  );
  near(
    animLook({ k: 'in', type: 'pop', dur: 1, amt: 0.5, ease: 'linear' }, 0, 5)
      .s,
    0.8,
    1e-9,
  );
  near(
    animLook({ k: 'out', type: 'blur', dur: 1, amt: 0.5, ease: 'linear' }, 5, 5)
      .blur,
    18,
    1e-9,
  );
  near(
    animLook({ k: 'loop', type: 'float', dur: 2, ph: 0.25 }, 0, 5).dy,
    -0.35,
    1e-9,
  );
  assert.deepEqual(normAnim({ k: 'in', type: 'rise', amt: 2, fade: false }), {
    k: 'in',
    type: 'rise',
    dur: 0.5,
    amt: 2,
    fade: false,
  });
  assert.deepEqual(normAnim({ k: 'in', type: 'wipe', fade: false, ph: 0.5 }), {
    k: 'in',
    type: 'wipe',
    dur: 0.5,
  });
  assert.deepEqual(normAnim({ k: 'loop', type: 'float', ph: 0.75 }), {
    k: 'loop',
    type: 'float',
    dur: 2.4,
    ph: 0.75,
  });
  let edit = {
    ...E.newEdit(),
    clips: [{ id: 'aa', track: 't1', kind: 'text', at: 0, dur: 4, text: 'Hi' }],
  };
  const { edit: e, results } = applyOps(edit, [
    {
      op: 'set',
      clip: 'aa',
      set: {
        animations: [
          { when: 'in', style: 'left', strength: 1.5, fade: false },
          { when: 'while', style: 'float', start: 0.75 },
        ],
      },
    },
  ]);
  assert.ok(
    results.every((r) => r.ok),
    JSON.stringify(results),
  );
  assert.deepEqual(describeClip(E.clipOf(e, 'aa')).animations, [
    { when: 'in', style: 'left', duration: 0.5, strength: 1.5, fade: false },
    { when: 'while', style: 'float', duration: 2.4, start: 0.75 },
  ]);
});

test('a run’s start, length and ease are found, even one that slows to a stop long before it ends', () => {
  const f = ease('cubic-bezier(0.16, 1, 0.3, 1)');
  const qs = ts.map((t) => f(Math.min(1, Math.max(0, (t - 0.4) / 0.6))));
  const e = qs.findIndex((q) => q > 0.997);
  const run = fitRun(ts, qs, 12, e, ts.length - 1);
  assert.equal(run.ease, 'cubic-bezier(0.16, 1, 0.3, 1)');
  near(run.at, 0.4, 0.006);
  near(run.dur, 0.6, 0.02);
});

test('motion in a scene reads as Fil’s own animations: in, out, loops; what they don’t say stays for keyframes', () => {
  const out = ease('cubic-bezier(0.22, 1, 0.36, 1)');
  const q = (t, at, dur) => out(Math.min(1, Math.max(0, (t - at) / dur)));
  const easeIn = ease('cubic-bezier(0.42, 0, 1, 1)');
  const away = (t) => easeIn(Math.min(1, Math.max(0, (t - 2.2) / 0.5)));
  const series = {
    y: ts.map((t) => 100 + 40 * (1 - q(t, 0.2, 0.8)) + 60 * away(t)),
    opacity: ts.map((t) => q(t, 0.2, 0.8) * (1 - away(t))),
    scale: ts.map((t) => 0.8 + 0.2 * q(t, 0.2, 0.8)),
  };
  const len = 3;
  const got = motionOf(ts, series, { units: WHOLE, len });
  assert.deepEqual(got.left, {});
  assert.equal(got.base.y, 100);
  assert.equal(got.base.opacity, 1);
  const by = (k, type) => got.anims.find((a) => a.k === k && a.type === type);
  const rise = by('in', 'rise');
  assert.equal(rise.fade, undefined);
  near(rise.amt, 40 / WHOLE.y, 0.01);
  assert.equal(rise.ease, 'cubic-bezier(0.22, 1, 0.36, 1)');
  near(rise.at, 0.2, 0.01);
  near(rise.dur, 0.8, 0.03);
  const pop = by('in', 'pop');
  assert.equal(pop.fade, false);
  near(pop.amt, 0.5, 0.01);
  const drop = by('out', 'drop');
  near(drop.amt, 60 / WHOLE.y, 0.01);
  near(drop.at, len - 2.7, 0.02);
  assert.equal(by('in', 'fade'), undefined);
  const back = drawn(got.base, got.anims, ts, len, WHOLE);
  for (const p of Object.keys(series))
    assert.ok(missOf(back[p], series[p]) < 1.2, p);
  const loops = motionOf(
    ts,
    {
      scale: ts.map(
        (t) => 1 + (0.04 * (1 - Math.cos((2 * Math.PI * t) / 1.5))) / 2,
      ),
      y: ts.map((t) => 200 - 8 - 8 * Math.cos((2 * Math.PI * t) / 2) * -1),
      rot: ts.map((t) => (360 * t) / 2.5),
    },
    { units: WHOLE, len },
  );
  assert.deepEqual(loops.left, {});
  const L = Object.fromEntries(loops.anims.map((a) => [a.type, a]));
  near(L.pulse.dur, 1.5, 0.05);
  near(L.pulse.amt, 0.5, 0.02);
  near(L.float.dur, 2, 0.05);
  near(L.float.ph, 0.75, 0.02);
  near(L.spin.dur, 2.5, 0.01);
  const wander = motionOf(
    ts,
    { x: ts.map((t) => 50 * Math.sin(t * 3) + 20 * Math.sin(t * 7.3)) },
    { units: WHOLE, len },
  );
  assert.ok(wander.left.x);
});

const T = (raw, w, more = {}) => ({
  text: raw,
  raw,
  font: 'Inter',
  size: 60,
  weight: 600,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  lh: 1.2,
  align: 'center',
  w,
  dx: 0,
  dy: 0,
  sp: 15,
  ...more,
});
const WORDS = [
  ['Make', 150],
  ['it', 40],
  ['move', 160],
];
const lefts = [];
WORDS.reduce((x, [, w]) => (lefts.push(x), x + w + 15), 700);
const frames = Array.from({ length: 60 }, (_, i) => {
  const t = i / 30;
  const up = ease('cubic-bezier(0.22, 1, 0.36, 1)');
  return {
    t,
    looks: [
      ...WORDS.map(([word, w], j) => {
        const q = up(Math.min(1, Math.max(0, (t - 0.1 - 0.08 * j) / 0.6)));
        return {
          path: '0.' + j,
          order: j,
          x: lefts[j] + w / 2,
          y: 300 + 30 * (1 - q),
          s: 1,
          rot: 0,
          op: q,
          blur: 0,
          bb: [lefts[j], 260, lefts[j] + w, 360],
          text: T(word, w),
        };
      }),
      ...(t >= 1
        ? [
            {
              path: '1',
              order: 3,
              x: 300,
              y: 800,
              s: 1,
              rot: 0,
              op: 1,
              blur: 0,
              bb: [200, 750, 400, 850],
              box: { w: 200, h: 100, fill: '#222222', sw: 0, rad: 0 },
            },
          ]
        : []),
      ...(t < 0.9
        ? [
            {
              path: '2',
              order: 4,
              x: 300,
              y: 800,
              s: 1,
              rot: 0,
              op: 1,
              blur: 0,
              bb: [200, 750, 400, 850],
              box: { w: 200, h: 100, fill: '#333333', sw: 0, rad: 0 },
            },
          ]
        : []),
    ],
  };
});

test('words that play one after another are one clip played by word', () => {
  const got = layersFrom(frames, { F });
  const words = got.layers.filter((l) => l.kind === 'text');
  assert.equal(words.length, 1);
  const c = words[0].clip;
  assert.equal(c.text, 'Make it move');
  assert.equal(c.keys, undefined);
  assert.equal(c.anims.length, 1);
  const a = c.anims[0];
  assert.equal(a.type, 'rise');
  assert.equal(a.by, 'word');
  near(a.gap, 0.08, 0.01);
  near(a.amt, 30 / 36, 0.02);
  near(c.x + F.w / 2, (700 + lefts[2] + 160) / 2, 0.5);
  assert.deepEqual(got.hide.slice(0, 3), ['t:0.0', 't:0.1', 't:0.2']);
  const apart = frames.map((f) => ({
    ...f,
    looks: f.looks.map((l) =>
      l.path === '0.2'
        ? {
            ...l,
            x: l.x + 40,
            bb: [l.bb[0] + 40, l.bb[1], l.bb[2] + 40, l.bb[3]],
          }
        : l,
    ),
  }));
  assert.equal(
    layersFrom(apart, { F }).layers.filter((l) => l.kind === 'text').length,
    3,
  );
});

test('layers share lanes where they don’t meet, in the order the page draws them', () => {
  const got = layersFrom(frames, { F });
  const edit0 = {
    ...E.newEdit(),
    clips: [
      {
        id: 'sc',
        track: 'v1',
        kind: 'video',
        at: 0,
        dur: 2,
        asset: 'f1',
        html: {},
        name: 'Scene',
      },
    ],
  };
  const { edit, ids } = withLayers(edit0, 'sc', got);
  const lane = (id) => E.clipOf(edit, id).track;
  const boxes = ids.filter((id) => E.clipOf(edit, id).kind === 'shape');
  assert.equal(boxes.length, 2);
  assert.equal(lane(boxes[0]), lane(boxes[1]));
  assert.equal(new Set(ids.map(lane)).size, 2);
  const both = {
    ...got,
    layers: got.layers.map((l) =>
      l.kind === 'shape' ? { ...l, from: 0, dur: 2 } : l,
    ),
  };
  const { edit: e2, ids: ids2 } = withLayers(edit0, 'sc', both);
  assert.equal(new Set(ids2.map((id) => E.clipOf(e2, id).track)).size, 3);
  const order = (e, id) =>
    e.tracks.findIndex((t) => t.id === E.clipOf(e, id).track);
  const [b1, b2] = ids2.filter((id) => E.clipOf(e2, id).kind === 'shape');
  assert.ok(order(e2, b2) < order(e2, b1));
});
