import test from 'node:test';
import assert from 'node:assert/strict';

import { newEdit, clipOf, frameOf } from '../../src/backend/video/edit.js';
import {
  cameraOf,
  keysOf,
  layersFrom,
  withLayers,
} from '../../src/backend/video/sceneLayers.js';
import { hiddenCss, cleanCustom } from '../../src/backend/video/scene.js';

import { easeFn } from '../../src/backend/video/eases.js';

const F = frameOf('16:9');
const T = (raw, more = {}) => ({
  text: raw,
  raw,
  font: 'Geist',
  size: 120,
  weight: 560,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  lh: 1.04,
  align: 'left',
  w: 300,
  dx: 0,
  dy: 0,
  ...more,
});

test('keyframes follow a move along its ease, or a curve of its own', () => {
  const ts = Array.from({ length: 31 }, (_, i) => i / 30);
  const out = easeFn('cubic-bezier(0.22, 1, 0.36, 1)');
  const k1 = keysOf(
    ts,
    ts.map((t) => 200 * out(t)),
    0.6,
  );
  assert.equal(k1.length, 2);
  assert.equal(k1[0][2], 'cubic-bezier(0.22, 1, 0.36, 1)');
  const own = easeFn('cubic-bezier(0.4, 0, 0.2, 1)');
  const k2 = keysOf(
    ts,
    ts.map((t) => 300 * own(t)),
    0.3,
  );
  assert.equal(k2.length, 2);
  assert.match(k2[0][2], /^cubic-bezier\(/);
  const vs = ts.map((t) =>
    t < 0.3
      ? 100 * out(t / 0.3)
      : t < 0.6
        ? 100
        : 100 - 100 * out((t - 0.6) / 0.4),
  );
  const k3 = keysOf(ts, vs, 0.6);
  assert.ok(k3.length <= 5, `${k3.length} keys`);
});

const push = (t) => 1 + 0.05 * Math.min(1, t / 2);
const rise = (t) =>
  t < 0.5 ? 1 : t > 1 ? 0 : 1 - easeFn('out')((t - 0.5) / 0.5);
const camFrames = Array.from({ length: 60 }, (_, i) => {
  const t = i / 30;
  const k = push(t);
  const at = (x, y) => [960 + k * (x - 960), 540 + k * (y - 540)];
  const y0 = 400 + 160 * rise(t);
  const [x, y] = at(700, y0);
  const win = [...at(560, 330), ...at(900, 470)];
  const rect = [...at(550, y0 - 62), ...at(850, y0 + 62)];
  const cut = rect[3] > win[3] + 1;
  const seenBox = cut
    ? [rect[0], rect[1], rect[2], Math.min(rect[3], win[3])]
    : rect;
  return {
    t,
    fulls: {
      0: [1, 0, 0, 1, 0, 0],
      '0.0': [k, 0, 0, k, 960 - 960 * k, 540 - 540 * k],
    },
    looks: [
      {
        path: '0',
        order: 0,
        x: 960,
        y: 540,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [0, 0, 1920, 1080],
        box: { w: 1920, h: 1080, fill: '#0b0c0e', rad: 0 },
      },
      {
        path: '0.0.0.0',
        order: 3,
        x,
        y,
        s: k,
        rot: 0,
        op: 1,
        blur: 0,
        bb: seenBox[3] > seenBox[1] ? seenBox : null,
        text: T('Done'),
        ...(cut ? { win, rect } : {}),
      },
    ],
  };
});

test('a scene’s camera is the group’s move, and a word behind its line rises from behind it', () => {
  const cam = cameraOf(camFrames, F);
  assert.equal(cam.path, '0.0');
  const w = cam.frames[59].looks[1];
  assert.ok(
    Math.abs(w.x - 700) < 0.01 &&
      Math.abs(w.y - 400) < 0.01 &&
      Math.abs(w.s - 1) < 1e-6,
  );
  const whys = new Map();
  const got = layersFrom(camFrames, { F, camera: true, whys });
  const word = got.layers.find((l) => l.kind === 'text');
  assert.ok(word, [...whys.values()].join(', '));
  assert.equal(word.clip.keys, undefined);
  const r = word.clip.anims.find((a) => a.type === 'rise');
  assert.equal(r.k, 'in');
  assert.ok(r.mask >= 0 && r.mask < 0.2, String(r.mask));
  assert.ok(Math.abs(r.at - 0.5) < 0.05, String(r.at));
  assert.ok(got.cam.keys.scale.length <= 3);
  assert.ok(Math.abs(got.cam.keys.scale.at(-1)[1] - push(59 / 30)) < 0.001);
  assert.ok(got.hide.includes('c:0.0'));
  assert.equal(
    hiddenCss(['c:0.0']),
    'body>:nth-child(1)>:nth-child(1){transform:none!important}',
  );
  assert.deepEqual(cleanCustom({ h: ['c:0.0', 'x:1'] }).h, ['c:0.0']);
  const edit = {
    ...newEdit(),
    clips: [
      {
        id: 'sc',
        track: 'v1',
        kind: 'video',
        at: 0,
        dur: 2,
        asset: 'f1',
        html: {},
        name: 'Hook',
      },
    ],
  };
  const { edit: e, group, ids } = withLayers(edit, 'sc', got);
  const g = clipOf(e, group);
  assert.ok(g.keys.scale.length >= 2);
  assert.equal(g.px, undefined);
  const lane = e.tracks.find(
    (t) =>
      t.id ===
      ids.map((id) => clipOf(e, id)).find((c) => c.kind === 'text').track,
  );
  assert.equal(lane.name, 'Done');
});

test('a camera that would show past the frame, dive into it, or move something outside it stays in the scene', () => {
  const out = camFrames.map((f) => ({
    ...f,
    fulls: { ...f.fulls, '0.0': [0.95, 0, 0, 0.95, 48, 27] },
  }));
  assert.equal(cameraOf(out, F), null);
  const dive = camFrames.map((f, i) => ({
    ...f,
    fulls: { ...f.fulls, '0.0': [1 + i, 0, 0, 1 + i, -960 * i, -540 * i] },
  }));
  assert.equal(cameraOf(dive, F), null);
  const beside = camFrames.map((f) => ({
    ...f,
    looks: [
      ...f.looks,
      {
        path: '1',
        order: 9,
        x: 100,
        y: 100,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [50, 80, 150, 120],
        text: T('Logo'),
      },
    ],
  }));
  assert.equal(cameraOf(beside, F), null);
  const plain = layersFrom(camFrames, { F });
  assert.equal(plain.cam, undefined);
  assert.ok(!plain.hide.some((h) => h.startsWith('c:')));
});

test('something that stays draws over a layer only where both are seen at once', () => {
  const box = (t) => ({
    path: '1',
    order: 2,
    keep: 'pseudo',
    op: t < 0.5 ? 1 : 0,
    bb: [100, 100, 500, 300],
  });
  const word = (t) => ({
    path: '0',
    order: 1,
    x: 300,
    y: 200,
    s: 1,
    rot: 0,
    op: t >= 0.5 ? 1 : 0,
    blur: 0,
    bb: [200, 160, 400, 240],
    text: T('Later'),
  });
  const fr = Array.from({ length: 30 }, (_, i) => ({
    t: i / 30,
    looks: [word(i / 30), box(i / 30)],
  }));
  assert.equal(layersFrom(fr, { F }).layers.length, 1);
  const both = fr.map((f) => ({
    ...f,
    looks: [
      { ...f.looks[0], op: 1 },
      { ...f.looks[1], op: 1 },
    ],
  }));
  const whys = new Map();
  assert.equal(layersFrom(both, { F, whys }).layers.length, 0);
  assert.equal(whys.get('0'), 'under something that stays');
});
