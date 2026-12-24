import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import { applyOps, describeClip } from '../../src/backend/video/ops.js';
import { applyReply } from '../../src/backend/video/agent.js';
import { dashAt, pulseAt, shadeStops } from '../../src/backend/video/shapes.js';
import {
  eyeOf,
  mapPoint,
  perspOf,
  tiltCss,
  tiltMatrix,
} from '../../src/backend/video/tilt.js';
import { layersFrom } from '../../src/backend/video/sceneLayers.js';
import {
  layersAsk,
  openAll,
  wantsLayers,
} from '../../src/backend/video/layersQueue.js';

const F = E.frameOf('16:9');
const near = (a, b, d, msg) =>
  assert.ok(Math.abs(a - b) <= d, `${msg || ''} ${a} ≉ ${b}`);

test('glows and gradients take colours between, a gradient its angle; lines their dashes, travelling', () => {
  assert.deepEqual(
    shadeStops({ shape: 'grad', fill: '#ff0000', fill2: '#0000ff' }),
    [
      [0, '#ff0000'],
      [1, '#0000ff'],
    ],
  );
  assert.deepEqual(
    shadeStops({
      shape: 'glow',
      fill: '#1e3fd0',
      fill2: '#03050d',
      stops: [[0.45, '#0b1650']],
    }),
    [
      [0, '#1e3fd0'],
      [0.45, '#0b1650'],
      [1, '#03050d'],
    ],
  );
  assert.equal(shadeStops({ shape: 'glow', fill: '#ffffff' }).length, 3);
  assert.equal(dashAt({ dash: [60, 600] }, 0)[2], 0);
  near(
    dashAt({ dash: [60, 600, 100], pulse: 2 }, 1)[2],
    (((100 - 330) % 660) + 660) % 660,
    1e-9,
  );
  assert.equal(dashAt({ dash: [0, 600] }, 1), null);
  assert.equal(pulseAt({ pulse: 2, dash: [60, 600] }, 1), null);
  assert.ok(pulseAt({ pulse: 2 }, 1) > 0);
});

const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (A, B) =>
  A.map((_, i) =>
    [0, 1, 2, 3].reduce(
      (s, k) => s + A[Math.floor(i / 4) * 4 + k] * B[k * 4 + (i % 4)],
      0,
    ),
  );
const translate = (x, y) => Object.assign(I(), { 3: x, 7: y });
const perspective = (d) => Object.assign(I(), { 14: -1 / d });
const rotX = (deg) => {
  const a = (deg * Math.PI) / 180;
  return [
    1,
    0,
    0,
    0,
    0,
    Math.cos(a),
    -Math.sin(a),
    0,
    0,
    Math.sin(a),
    Math.cos(a),
    0,
    0,
    0,
    0,
    1,
  ];
};
const rotY = (deg) => {
  const a = (deg * Math.PI) / 180;
  return [
    Math.cos(a),
    0,
    Math.sin(a),
    0,
    0,
    1,
    0,
    0,
    -Math.sin(a),
    0,
    Math.cos(a),
    0,
    0,
    0,
    0,
    1,
  ];
};
const cssMatrix = (css) => {
  let M = I();
  for (const [, fn, args] of css.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.split(',').map((x) => parseFloat(x));
    const m =
      fn === 'translate'
        ? translate(v[0], v[1])
        : fn === 'perspective'
          ? perspective(v[0])
          : fn === 'rotateX'
            ? rotX(v[0])
            : rotY(v[0]);
    M = mul(M, m);
  }
  return M;
};
const through = (M, x, y) => {
  const w = M[12] * x + M[13] * y + M[15];
  return [(M[0] * x + M[1] * y + M[3]) / w, (M[4] * x + M[5] * y + M[7]) / w];
};

test('a tilt seen from its own camera: its distance and the point it looks from, the outline where the clip is drawn', () => {
  const P = { rx: 18, ry: -32, persp: 900, eye: [-300, 120] };
  const mid = [1300, 400];
  const [ex, ey] = eyeOf(P, F, mid);
  near(ex, F.w / 2 - 300 - 1300, 1e-9);
  const H = tiltMatrix(P.rx, P.ry, mid[0], mid[1], perspOf(P, F), ex, ey);
  const M = cssMatrix(tiltCss(P, F, 1, mid));
  for (const [u, v] of [
    [-200, -120],
    [200, -120],
    [200, 120],
    [-200, 120],
    [0, 0],
  ]) {
    const [hx, hy] = mapPoint(H, mid[0] + u, mid[1] + v);
    const [cx, cy] = through(M, u, v);
    near(hx, mid[0] + cx, 1e-6);
    near(hy, mid[1] + cy, 1e-6);
  }
  assert.deepEqual(eyeOf({ rx: 10 }, F, mid), [0, 0]);
  near(perspOf({}, F), 1.2 * F.w, 1e-9);
  const [mx, my] = mapPoint(H, ...mid);
  near(mx, mid[0], 1e-9);
  near(my, mid[1], 1e-9);
});

const T = (raw, more = {}) => ({
  text: raw,
  raw,
  font: 'Inter',
  size: 40,
  weight: 600,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  sp: 10,
  lh: 1.2,
  align: 'left',
  w: 200,
  ew: 600,
  eh: 48,
  dx: -200,
  dy: 0,
  ...more,
});
const frames = Array.from({ length: 60 }, (_, i) => {
  const t = i / 30;
  const q = Math.min(1, Math.max(0, (t - 0.5) / 0.5));
  return {
    t,
    looks: [
      {
        path: '0',
        order: 0,
        x: 400,
        y: 300,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [200, 200, 600, 400],
        box: {
          w: 400,
          h: 200,
          fill: '#101420',
          rad: 20,
          shades: [
            {
              shape: 'grad',
              ang: 135,
              fill: '#ff6a3d',
              fill2: '#7c3aed',
              stops: [],
            },
            {
              shape: 'glow',
              gc: [0.3, 0.3],
              gr: [0.7, 0.9],
              fill: '#ffffff59',
              fill2: '#ffffff00',
              stops: [[0.5, '#ffffff00']],
            },
          ],
        },
      },
      {
        path: '1',
        order: 1,
        x: 1400,
        y: 300,
        s: 1.05,
        rot: 0,
        op: 1,
        blur: 0,
        rx: 10,
        ry: 30 - 20 * (t / 2),
        persp: 1000,
        eye: [0, 0],
        bb: [1200, 200, 1600, 400],
        box: { w: 400, h: 200, fill: '#1b2340', rad: 24 },
      },
      {
        path: '2',
        order: 2,
        x: 0,
        y: 0,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [100, 700, 700, 800],
        kind: 'line',
        pts: [
          [100, 750],
          [700, 750],
        ],
        stroke: '#7d93ff',
        sw: 4,
        drawn: 1,
        dash: [60, 600, (((660 - 330 * t) % 660) + 660) % 660],
        cap: 'butt',
      },
      {
        path: '3',
        order: 3,
        x: 1200,
        y: 750,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [900, 726, 1500, 774],
        inset: [0, 600 * (1 - q), 0, 0],
        text: T('Revealed'),
      },
      {
        path: '4',
        order: 4,
        x: 1600,
        y: 900,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [1500, 850, 1700, 950],
        box: { w: 200, h: 100, fill: '#3d63ff', rad: 20 },
        fx: [{ t: 'glow', c: '#4f74ff', b: 24, o: 80 }],
      },
      {
        path: '5',
        order: 5,
        x: 300,
        y: 950,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [250, 925, 350, 975],
        box: { w: 100, h: 50, fill: t < 1 ? '#ff0000' : '#00ff00' },
      },
      {
        path: '6',
        order: 6,
        x: 800,
        y: 950,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [700, 900, 900, 1000],
        box: { w: 200, h: 100, fill: '#222222' },
      },
      {
        path: '7',
        order: 7,
        x: 0,
        y: 0,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [650, 940, 950, 960],
        kind: 'line',
        pts: [
          [650, 950],
          [950, 950],
        ],
        stroke: '#ffffff',
        sw: 4,
        drawn: 1,
        dash: [10, 20, (t * t * 300) % 30],
      },
    ],
  };
});

test('more of a scene splits: gradients, tilts, travelling dashes, wipes, its own glow', () => {
  const got = layersFrom(frames, { F });
  const byPath = (p) =>
    got.layers.filter((l) => l.order === p).map((l) => l.clip);
  const box = byPath(0);
  assert.deepEqual(
    box.map((c) => c.shape),
    ['rect', 'grad', 'glow'],
  );
  assert.equal(box[1].ang, 135);
  assert.deepEqual(box[2].gc, [0.3, 0.3]);
  assert.deepEqual(box[2].gr, [0.7, 0.9]);
  assert.deepEqual(box[2].stops, [[0.5, '#ffffff00']]);
  const [card] = byPath(1);
  assert.equal(card.persp, 1000);
  assert.deepEqual(card.eye, [0, 0]);
  assert.equal(card.rx, 10);
  assert.ok(card.keys.ry.length >= 2);
  const [line] = byPath(2);
  assert.deepEqual(line.dash.slice(0, 2), [60, 600]);
  near(line.pulse, 2, 0.01);
  assert.equal(line.cap, 'butt');
  const [words] = byPath(3);
  const wipe = words.anims.find((a) => a.type === 'wipe');
  near(wipe.at, 0.5, 0.04);
  near(wipe.dur, 0.5 / 3, 0.04);
  assert.deepEqual(byPath(4)[0].fx, [
    { t: 'glow', c: '#4f74ff', b: 24, o: 80 },
  ]);
  assert.deepEqual(byPath(5)[0].keys.fill, [
    [0.967, '#ff0000', 'linear'],
    [1, '#00ff00', 'linear'],
  ]);
  assert.deepEqual(byPath(7), []);
  assert.deepEqual(byPath(6), []);
  assert.ok(!got.hide.includes('b:6'));
  assert.equal(got.kept, 2);
});

test('agents open a scene as layers: in the editor at once, from elsewhere through the canvas’s queue', async () => {
  let edit = {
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
      { id: 'tt', track: 't1', kind: 'text', at: 0, dur: 2, text: 'Hi' },
    ],
  };
  const r = applyOps(edit, [
    { op: 'layers', clip: 'sc' },
    { op: 'layers', clip: 'tt' },
  ]);
  assert.equal(r.results[0].layers, 'sc');
  assert.match(r.results[1].error, /isn’t an HTML scene/);
  assert.equal(r.edit.clips.length, 2);
  assert.deepEqual(
    applyReply(edit, { commands: [{ op: 'layers', clip: 'sc' }] }).layers,
    ['sc'],
  );
  const ask = layersAsk(['sc', 'sc'], 'agent');
  assert.deepEqual(ask.clips, ['sc']);
  assert.ok(wantsLayers({ layers: ask }));
  assert.ok(
    !wantsLayers({
      layers: { ...ask, claim: { at: new Date().toISOString() } },
    }),
  );
  const got = layersFrom(frames, { F });
  const { withLayers } = await import('../../src/backend/video/sceneLayers.js');
  const out = await openAll(edit, ['sc', 'tt'], async () => got, withLayers);
  assert.equal(out.opened[0].layers, got.layers.length);
  assert.ok(out.edit.clips.length > 2);
  assert.match(out.opened[1].error, /HTML scene/);
  edit = {
    ...edit,
    clips: [
      ...edit.clips,
      {
        id: 'gg',
        track: 's1',
        kind: 'shape',
        shape: 'grad',
        at: 0,
        dur: 2,
        w: 400,
        h: 200,
      },
      {
        id: 'll',
        track: 's1',
        kind: 'shape',
        shape: 'line',
        at: 2,
        dur: 2,
        w: 400,
        stroke: '#fff',
        sw: 4,
      },
    ],
  };
  const set = applyOps(edit, [
    {
      op: 'set',
      clip: 'gg',
      set: {
        angle: 135,
        colors_between: [{ at: 0.4, color: '#123456' }],
        perspective: 900,
        look_from: { x: -200, y: 50 },
        tilt_y: 20,
      },
    },
    { op: 'set', clip: 'll', set: { dash: [20, 10], pulse: 1 } },
  ]);
  assert.ok(
    set.results.every((x) => x.ok),
    JSON.stringify(set.results),
  );
  const g = describeClip(E.clipOf(set.edit, 'gg'));
  assert.equal(g.angle, 135);
  assert.deepEqual(g.colors_between, [{ at: 0.4, color: '#123456' }]);
  assert.equal(g.perspective, 900);
  assert.deepEqual(g.look_from, { x: -200, y: 50 });
  assert.deepEqual(describeClip(E.clipOf(set.edit, 'll')).dash, [20, 10]);
});
