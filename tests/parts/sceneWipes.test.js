import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import {
  animName,
  normAnim,
  wipeBox,
  wipeRect,
  wipesBoth,
} from '../../src/backend/video/anims.js';
import { poseAt } from '../../src/backend/video/frame.js';
import { applyOps, describeClip } from '../../src/backend/video/ops.js';
import { layersFrom } from '../../src/backend/video/sceneLayers.js';
import { sceneSampler } from '../../src/backend/video/sceneSampler.js';

const F = E.frameOf('16:9');
const near = (a, b, d = 1e-3) => assert.ok(Math.abs(a - b) <= d, `${a} ≉ ${b}`);
const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const frames = (n, looksAt) =>
  Array.from({ length: n }, (_, i) => ({ t: i / 30, looks: looksAt(i / 30) }));
const boxAt = (path, order, x, y, w, h, more = {}) => ({
  path,
  order,
  x,
  y,
  s: 1,
  rot: 0,
  op: 1,
  blur: 0,
  bb: [x - w / 2, y - h / 2, x + w / 2, y + h / 2],
  box: { w, h, fill: '#3d63ff', rad: 12 },
  ...more,
});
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

test('a Wipe uncovers it from the side it says, and goes out to it', () => {
  assert.deepEqual(wipeBox(undefined, 0.25), [0, 0, 0.25, 1]);
  assert.deepEqual(wipeBox('right', 0.25), [0.75, 0, 1, 1]);
  assert.deepEqual(wipeBox('top', 0.25), [0, 0, 1, 0.25]);
  assert.deepEqual(wipeBox('bottom', 0.25), [0, 0.75, 1, 1]);
  assert.deepEqual(wipeBox('middle', 0.5), [0.25, 0.25, 0.75, 0.75]);
  assert.deepEqual(wipesBoth([0, 0, 1, 0.5], [0.5, 0, 1, 1]), [0.5, 0, 1, 0.5]);
  assert.equal(
    normAnim({ k: 'in', type: 'wipe', dur: 0.5, from: 'top' }).from,
    'top',
  );
  assert.equal(
    normAnim({ k: 'in', type: 'wipe', dur: 0.5, from: 'left' }).from,
    undefined,
  );
  assert.equal(
    normAnim({ k: 'in', type: 'wipe', dur: 0.5, from: 'corner' }).from,
    undefined,
  );
  assert.equal(
    normAnim({ k: 'in', type: 'rise', dur: 0.5, from: 'top' }).from,
    undefined,
  );
  assert.equal(
    animName({ k: 'in', type: 'wipe', from: 'top' }),
    'Wipe from the top',
  );
  assert.equal(
    animName({ k: 'out', type: 'wipe', from: 'bottom', by: 'word' }),
    'Wipe to the bottom by word',
  );
  const c = {
    id: 'b',
    kind: 'shape',
    shape: 'rect',
    at: 0,
    dur: 3,
    w: 400,
    h: 200,
    anims: [{ k: 'in', type: 'wipe', dur: 1, from: 'top', ease: 'linear' }],
  };
  const P = poseAt(c, 0.5, F);
  near(P.reveal, 0.5);
  assert.deepEqual(P.wipe, [0, 0, 1, 0.5]);
  assert.deepEqual(wipeRect(P, -200, -100, 400, 200), [-200, -100, 400, 100]);
  assert.deepEqual(
    wipeRect({ reveal: 0.25 }, 0, 0, 400, 200),
    [0, 0, 100, 200],
  );
});

test('agents wipe from a side, and are told which', () => {
  const e = {
    ...E.newEdit(),
    tracks: [{ id: 's1', kind: 'shape' }, ...E.newEdit().tracks],
    clips: [
      {
        id: 'bb',
        kind: 'shape',
        shape: 'rect',
        track: 's1',
        at: 0,
        dur: 4,
        w: 200,
        h: 100,
      },
    ],
  };
  const { edit, results } = applyOps(e, [
    {
      op: 'set',
      clip: 'bb',
      set: {
        animations: [
          { when: 'in', style: 'wipe', from: 'bottom' },
          { when: 'out', style: 'wipe', from: 'right' },
        ],
      },
    },
  ]);
  assert.ok(results[0].ok, results[0].error);
  assert.deepEqual(
    E.clipOf(edit, 'bb').anims.map((a) => a.from),
    ['bottom', 'right'],
  );
  assert.deepEqual(
    describeClip(E.clipOf(edit, 'bb')).animations.map((a) => a.from),
    ['bottom', 'right'],
  );
  for (const bad of [
    { when: 'in', style: 'rise', from: 'top' },
    { when: 'in', style: 'wipe', from: 'corner' },
  ])
    assert.match(
      applyOps(edit, [{ op: 'set', clip: 'bb', set: { animations: [bad] } }])
        .results[0].error,
      /wipe's side/,
    );
});

test('boxes a clip-path uncovers from the top, the bottom or the right are wiped on from there', () => {
  const fs = frames(45, (t) => {
    const q = ramp(t, 0.3, 0.8);
    return [
      boxAt('0', 0, 400, 300, 300, 200, { inset: [0, 0, 200 * (1 - q), 0] }),
      boxAt('1', 1, 900, 300, 300, 200, { inset: [200 * (1 - q), 0, 0, 0] }),
      boxAt('2', 2, 1400, 300, 300, 200, { inset: [0, 0, 0, 300 * (1 - q)] }),
      boxAt('3', 3, 900, 800, 300, 200, {
        inset: [0, 300 * (1 - q), 200 * (1 - q), 0],
      }),
    ];
  });
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  const wipe = (o) =>
    got.layers
      .find((l) => l.order === o)
      ?.clip.anims?.find((a) => a.type === 'wipe');
  assert.deepEqual(
    [0, 1, 2].map((o) => wipe(o)?.from),
    ['top', 'bottom', 'right'],
  );
  near(wipe(0).at, 0.3, 0.04);
  near(wipe(0).dur, 0.5, 0.04);
  assert.equal(whys.get('3'), 'cut on more sides');
});

test('a card wiped on from the top as it drops into place: its drop, and a Wipe in its own box', () => {
  const fs = frames(45, (t) => {
    const q = ramp(t, 0.2, 0.8),
      y = 400 + 120 * q;
    return [
      boxAt('0', 0, 960, y, 400, 240, {
        win: [700, y - 120, 1220, y - 120 + 240 * q],
        rect: [760, y - 120, 1160, y + 120],
      }),
    ];
  });
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  const [card] = got.layers;
  assert.ok(card, whys.get('0'));
  const wipe = card.clip.anims.find((a) => a.type === 'wipe');
  assert.equal(wipe.from, 'top');
  near(wipe.at, 0.2, 0.04);
  const ys = card.clip.keys?.y || [];
  const drop = card.clip.anims.find((a) => a.type === 'drop');
  assert.ok(
    drop || (ys.length >= 2 && Math.abs(ys.at(-1)[1] - ys[0][1] - 120) < 2),
    JSON.stringify(card.clip),
  );
});

test('letters a window passes at its own pace stay apart; joined, a wipe keeps its side', () => {
  const L = [
    ['F', 0, 0.3, 0.9],
    ['i', 1, 0.2, 0.5],
    ['l', 2, 0.1, 0.2],
  ];
  const letter = (path, k, x, y, ch, cut) => ({
    path,
    order: k,
    x,
    y,
    s: 1,
    rot: 0,
    op: 1,
    blur: 0,
    bb: [x - 30, y - 31, x + 30, y + 31],
    inset: [0, 0, 0, cut],
    text: T(ch, { w: 60, ew: 60 }),
  });
  const fs = frames(45, (t) => [
    ...L.map(([ch, k, a, b]) =>
      letter('0.' + k, k, 800 + k * 60, 500, ch, 60 * (1 - ramp(t, a, b))),
    ),
    ...['o', 'k'].map((ch, k) =>
      letter(
        '1.' + k,
        3 + k,
        800 + k * 60,
        800,
        ch,
        60 * (1 - ramp(t, 0.2 + k * 0.1, 0.6 + k * 0.1)),
      ),
    ),
  ]);
  const got = layersFrom(fs, { F });
  const side = (l) => l.clip.anims.find((a) => a.type === 'wipe').from;
  const name = got.layers.filter((l) => l.order < 3);
  assert.equal(name.length, 3);
  assert.ok(name.every((l) => side(l) === 'right'));
  const ok = got.layers.filter((l) => l.order >= 3);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].clip.text, 'ok');
  assert.equal(side(ok[0]), 'right');
});

test('a part sized more one way than the other stays; a dot smaller than a shape keeps its size', () => {
  const fs = frames(30, () => [
    {
      path: '0',
      order: 0,
      x: 600,
      y: 300,
      s: 1,
      rot: 0,
      op: 1,
      blur: 0,
      bb: [450, 269, 750, 331],
      str: 1.1,
      text: T('Squashed'),
    },
    {
      path: '1',
      order: 1,
      x: 600,
      y: 600,
      s: 1,
      rot: 0,
      op: 1,
      blur: 0,
      bb: [450, 569, 750, 631],
      str: 1.004,
      text: T('Barely'),
    },
    {
      path: '2',
      order: 2,
      x: 1200,
      y: 600,
      s: 2.8,
      rot: 0,
      op: 1,
      blur: 0,
      bb: [1198, 598, 1202, 602],
      kind: 'shape',
      shape: 'ellipse',
      w: 1.4,
      h: 1.4,
      fill: '#ffffffb3',
    },
  ]);
  const whys = new Map();
  const got = layersFrom(fs, { F, whys });
  assert.equal(whys.get('0'), 'stretched');
  assert.ok(got.layers.some((l) => l.order === 1));
  const dot = got.layers.find((l) => l.order === 2).clip;
  assert.deepEqual([dot.w, dot.h], [4, 4]);
  near(dot.scale * dot.w, 2.8 * 1.4, 0.01);
  const src = sceneSampler.toString();
  assert.match(src, /split\(\/\\s\+round\\s\+\/\)/);
  assert.match(src, /calc\\\(/);
  assert.match(src, /str: Math\.hypot\(m\.a, m\.b\)/);
});
