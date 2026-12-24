import test from 'node:test';
import assert from 'node:assert/strict';
import { frameOf } from '../../src/backend/video/edit.js';
import {
  LAYERS_MAX,
  colourKeysOf,
  layersFrom,
} from '../../src/backend/video/sceneLayers.js';
import { motionOf } from '../../src/backend/video/sceneMotion.js';
import { sceneSampler } from '../../src/backend/video/sceneSampler.js';
import { easeFn, mixColor } from '../../src/backend/video/eases.js';

const F = frameOf('16:9');
const T = (raw, more = {}) => ({
  text: raw,
  raw,
  font: 'Geist',
  size: 60,
  weight: 500,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  sp: 15,
  lh: 1.04,
  align: 'left',
  w: 300,
  ew: 300,
  eh: 62,
  dx: 0,
  dy: 0,
  ...more,
});
const out = easeFn('out');
const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const frames = (n, looksAt) =>
  Array.from({ length: n }, (_, i) => ({ t: i / 30, looks: looksAt(i / 30) }));
const word = (path, order, x, y, text, more = {}) => ({
  path,
  order,
  x,
  y,
  s: 1,
  rot: 0,
  op: 1,
  blur: 0,
  bb: [x - 150, y - 31, x + 150, y + 31],
  text,
  ...more,
});

test('colours change as keyframes, mixed as Fil mixes them', () => {
  const ts = Array.from({ length: 31 }, (_, i) => i / 30);
  const cs = ts.map((t) =>
    mixColor('#8a8e96', '#f3f4f5', out(ramp(t, 0.3, 0.7))),
  );
  const k = colourKeysOf(ts, cs);
  assert.equal(k.length, 2);
  assert.deepEqual([k[0][0], k[0][1], k[1][1]], [0.3, '#8a8e96', '#f3f4f5']);
  assert.ok(Math.abs(k[1][0] - 0.7) <= 0.07, `${k[1][0]}`);
  assert.match(k[0][2], /^(out|cubic-bezier)/);
  assert.equal(
    colourKeysOf(
      ts,
      ts.map(() => '#a3abff'),
    ),
    '#a3abff',
  );
  const back = colourKeysOf(
    ts,
    ts.map((t) => mixColor('#000000', '#ff0000', t < 0.5 ? t * 2 : 2 - t * 2)),
  );
  assert.ok(back.length >= 3 && back.some(([, c]) => c === '#ff0000'));
});

test('a word that changes colour is a layer with colour keyframes; one that changes weight stays', () => {
  const fs = frames(45, (t) => [
    word(
      '0.0',
      0,
      600,
      300,
      T('Months', {
        color: mixColor('#8a8e96', '#f3f4f5', out(ramp(t, 0.5, 1))),
      }),
    ),
    word('0.1', 1, 600, 600, T('Bold', { weight: t < 0.5 ? 400 : 700 })),
  ]);
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  const [months] = got.layers.filter((l) => l.order === 0);
  assert.equal(months.clip.color, '#8a8e96');
  const [a, b] = months.clip.keys.color;
  assert.deepEqual(
    [months.clip.keys.color.length, a[0], a[1], b[1]],
    [2, 0.5, '#8a8e96', '#f3f4f5'],
  );
  assert.ok(Math.abs(b[0] - 1) <= 0.07, `${b[0]}`);
  assert.equal(whys.get('0.1'), 'its look changes');
});

test('a label twice, one fading in over the other, is one layer of the two', () => {
  const fs = frames(60, (t) => [
    word('0.7.0', 0, 400, 500, T('Day 1', { color: '#8a8e96' }), {
      op: out(ramp(t, 0, 0.3)),
    }),
    word('0.7.1', 1, 400, 500, T('Day 1', { color: '#f3f4f5' }), {
      op: out(ramp(t, 0.6, 0.9)) * (1 - 0.9 * ramp(t, 1.4, 1.8)),
    }),
  ]);
  const got = layersFrom(fs, { F });
  assert.equal(got.layers.length, 1);
  const [day] = got.layers;
  assert.equal(day.clip.text, 'Day 1');
  const colours = day.clip.keys.color.map(([, c]) => c);
  assert.equal(colours[0], '#8a8e96');
  assert.ok(colours.includes('#f3f4f5'));
  assert.ok(day.clip.anims.some((a) => a.k === 'in' && a.type === 'fade'));
  assert.deepEqual(got.hide.sort(), ['t:0.7.0', 't:0.7.1']);
});

test('a word rising from behind its line in a card that zooms rises from behind its edge', () => {
  const fs = frames(60, (t) => {
    const k = 0.95 + 0.05 * (t / 2);
    const at = (x, y) => [800 + (x - 800) * k, 400 + (y - 400) * k];
    const via = [...at(600, 300), ...at(1000, 500)];
    const [x, y] = at(700, 420 + 150 * (1 - out(ramp(t, 0.5, 1))));
    const rect = [x - 150 * k, y - 31 * k, x + 150 * k, y + 31 * k];
    const cut = rect[3] > via[3] + 1;
    const bb = cut
      ? rect[1] < via[3]
        ? [rect[0], rect[1], rect[2], via[3]]
        : null
      : rect;
    return [
      {
        path: '0.3.0',
        order: 0,
        x,
        y,
        s: k,
        rot: 0,
        op: 1,
        blur: 0,
        bb,
        via,
        ...(cut ? { win: via, rect } : {}),
        text: T('Rise'),
      },
    ];
  });
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  assert.equal(got.layers.length, 1, whys.get('0.3.0'));
  const c = got.layers[0].clip;
  const rise = c.anims.find((a) => a.type === 'rise');
  assert.equal(rise.k, 'in');
  assert.ok(rise.mask > 0.6 && rise.mask < 1, `mask ${rise.mask}`);
  assert.ok(c.keys.scale.length >= 2);
  assert.deepEqual(got.hide, ['t:0.3.0']);
});

test('words changing their letter spacing keep it as keyframes', () => {
  const fs = frames(45, (t) => {
    const ls = 6 - 6 * out(ramp(t, 0.5, 1));
    return [
      word(
        '0.2',
        0,
        700,
        500,
        T('Tighten', { ls, w: 300 + 7 * ls, ew: 300 + 7 * ls }),
      ),
    ];
  });
  const [l] = layersFrom(fs, { F }).layers;
  assert.equal(l.clip.ls, 6);
  assert.equal(l.clip.keys.ls.at(-1)[1], 0);
});

test('a move further than an animation can go is keyframes', () => {
  const ts = Array.from({ length: 60 }, (_, i) => i / 30);
  const u = { x: 0.06 * F.w, y: 0.05 * F.h };
  const far = motionOf(
    ts,
    { x: ts.map((t) => 1500 * (1 - out(ramp(t, 0.2, 0.8)))) },
    { units: u, len: 2 },
  );
  assert.deepEqual(far.anims, []);
  assert.ok(far.left.x);
  const near = motionOf(
    ts,
    { x: ts.map((t) => 500 * (1 - out(ramp(t, 0.2, 0.8)))) },
    { units: u, len: 2 },
  );
  assert.equal(near.anims[0].type, 'right');
});

test('the layers kept are its words first, then the boxes drawn last', () => {
  const fs = frames(10, () => [
    word('w', 0, 300, 100, T('First')),
    ...Array.from({ length: LAYERS_MAX + 10 }, (_, i) => ({
      path: 'b' + i,
      order: i + 1,
      x: 40 + (i % 20) * 90,
      y: 400 + Math.floor(i / 20) * 90,
      s: 1,
      rot: 0,
      op: 1,
      blur: 0,
      bb: [
        10 + (i % 20) * 90,
        370 + Math.floor(i / 20) * 90,
        70 + (i % 20) * 90,
        430 + Math.floor(i / 20) * 90,
      ],
      box: { w: 60, h: 60, fill: '#333333' },
    })),
  ]);
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  assert.equal(got.layers.length, LAYERS_MAX);
  assert.ok(got.layers.some((l) => l.clip.text === 'First'));
  assert.equal(whys.get('b0'), 'past the most layers');
  assert.ok(got.hide.includes('b:b' + (LAYERS_MAX + 9)));
});

test('a box that is only a line round its words covers only that line', () => {
  const fs = frames(10, () => [
    word('0.0', 0, 700, 500, T('Inside')),
    {
      path: '0.1',
      order: 1,
      x: 700,
      y: 500,
      s: 1,
      rot: 0,
      op: 1,
      blur: 0,
      bb: [450, 400, 950, 600],
      box: { w: 500, h: 200, stroke: '#a2abff', sw: 2, rad: 12 },
    },
    { path: '0.2', order: 2, keep: 'inset', op: 1, bb: [930, 380, 970, 420] },
  ]);
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  assert.equal(whys.get('0.1'), 'under something that stays');
  assert.ok(got.layers.some((l) => l.clip.text === 'Inside'));
});

test('a scene’s colours are read in any space, its dashes in its own lengths', () => {
  const src = sceneSampler.toString();
  assert.match(src, /\(color\|oklch\|oklab\|lch\|lab\|hsla\?\|hwb\)/);
  assert.match(src, /getAttribute\('pathLength'\)/);
  assert.match(src, /\[raw, s\.font, s\.letterSpacing, s\.wordSpacing\]/);
  assert.match(src, /const framed =/);
});
