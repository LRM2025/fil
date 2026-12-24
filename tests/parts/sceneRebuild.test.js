import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import { applyOps, describeClip } from '../../src/backend/video/ops.js';
import { normAnim } from '../../src/backend/video/anims.js';
import { easeFn } from '../../src/backend/video/eases.js';
import { poseAt } from '../../src/backend/video/frame.js';
import { motionOf } from '../../src/backend/video/sceneMotion.js';
import { layersFrom } from '../../src/backend/video/sceneLayers.js';

const F = E.frameOf('16:9');
const WHOLE = { x: 0.06 * F.w, y: 0.05 * F.h };
const near = (a, b, d, msg) =>
  assert.ok(Math.abs(a - b) <= d, `${msg || ''} ${a} ≉ ${b}`);
const T = (raw, w, more = {}) => ({
  text: raw,
  raw,
  font: 'Inter',
  size: 80,
  weight: 600,
  italic: false,
  upper: false,
  color: '#ffffff',
  ls: 0,
  lh: 1,
  align: 'center',
  w,
  dx: 0,
  dy: 0,
  sp: 22,
  ...more,
});
const out = easeFn('cubic-bezier(0.22, 1, 0.36, 1)'),
  inn = easeFn('cubic-bezier(0.42, 0, 1, 1)');
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const LETTERS = [
  ['A', 50, 0],
  ['B', 48, 1],
  ['C', 52, 3],
  ['D', 54, 4],
];
const lefts = [];
LETTERS.reduce(
  (x, [ch, w], j) => (lefts.push(x), x + w + (j === 1 ? 22 : 0)),
  800,
);
const letterFrames = Array.from({ length: 60 }, (_, i) => {
  const t = i / 30;
  const gone = 1 - inn(clamp01((t - 1.4) / 0.4));
  return {
    t,
    looks: LETTERS.map(([ch, w, place], j) => {
      const q = out(clamp01((t - 0.1 - 0.05 * place) / 0.5));
      return {
        path: '0.' + j,
        order: j,
        x: lefts[j] + w / 2,
        y: 500,
        s: 1,
        rot: 0,
        op: q * gone,
        blur: 12 * (1 - q),
        bb: [lefts[j], 460, lefts[j] + w, 540],
        text: T(ch, w),
      };
    }),
  };
});

test('letters staggered spaces and all are one clip by letter that counts its spaces; an out they all do at once is the whole text’s', () => {
  const got = layersFrom(letterFrames, { F });
  const words = got.layers.filter((l) => l.kind === 'text');
  assert.equal(words.length, 1);
  const c = words[0].clip;
  assert.equal(c.text, 'AB CD');
  const a = c.anims.find((x) => x.k === 'in' && x.type === 'blur');
  assert.equal(a.by, 'letter');
  assert.equal(a.spaces, true);
  near(a.gap, 0.05, 0.006);
  const o = c.anims.find((x) => x.k === 'out');
  assert.equal(o.type, 'fade');
  assert.equal(o.by, 'all');
  assert.equal(o.gap, undefined);
  assert.equal(o.spaces, undefined);
  assert.equal(
    normAnim({ k: 'in', type: 'blur', by: 'letter', spaces: true }).spaces,
    true,
  );
  assert.equal(
    normAnim({ k: 'in', type: 'blur', by: 'word', spaces: true }).spaces,
    undefined,
  );
});

const C = [400, 300];
const STROKES = [
  [
    [0, -40],
    [0, 40],
  ],
  [
    [-40, 0],
    [40, 0],
  ],
  [
    [-28, -28],
    [28, 28],
  ],
];
const iconFrames = Array.from({ length: 45 }, (_, i) => {
  const t = i / 30;
  const q = out(clamp01((t - 0.2) / 0.5));
  const k = 0.6 + 0.4 * q;
  return {
    t,
    looks: [
      ...STROKES.map((pts, j) => {
        const ps = pts.map(([x, y]) => [C[0] + x * k, C[1] + y * k]);
        return {
          path: '0.' + j,
          order: j,
          x: 0,
          y: 0,
          s: 1,
          rot: 0,
          op: q,
          blur: 0,
          bb: [C[0] - 40 * k, C[1] - 40 * k, C[0] + 40 * k, C[1] + 40 * k],
          kind: 'line',
          pts: ps,
          stroke: '#d97757',
          sw: 9 * k,
          drawn: 1,
          cap: 'round',
        };
      }),
      {
        path: '1',
        order: 3,
        x: 1000,
        y: 700,
        s: 1,
        rot: 0,
        op: 1,
        blur: 0,
        bb: [800, 660, 1200, 740],
        box: { w: 400, h: 80, fill: '#0d1224', rad: 14 },
        text: T('Claude Code', 220, {
          size: 33,
          align: 'left',
          dx: 40,
          kids: true,
        }),
      },
    ],
  };
});

test('an icon’s strokes that pop in together are one drawing; words beside an icon leave it to the scene', () => {
  const got = layersFrom(iconFrames, { F });
  const shapes = got.layers.filter(
    (l) => l.kind === 'shape' && l.clip.shape === 'pen',
  );
  assert.equal(shapes.length, 1);
  const d = shapes[0].clip;
  assert.equal(d.name, 'Drawing');
  assert.equal(d.pts.length, 3);
  assert.equal(d.sw, 9);
  near(d.w, 80, 0.5);
  const grows =
    (d.anims || []).some(
      (a) => a.k === 'in' && ['pop', 'zoom'].includes(a.type),
    ) || d.keys?.scale;
  assert.ok(grows, JSON.stringify(d));
  near(d.x + F.w / 2, C[0], 1);
  near(d.y + F.h / 2, C[1], 1);
  assert.ok(
    got.hide.includes('b:1') && got.hide.includes('t:1'),
    JSON.stringify(got.hide),
  );
  assert.ok(!got.hide.includes('v:1'));
});

test('a fade the scene ends during still fades to nothing', () => {
  const ts = Array.from({ length: 90 }, (_, i) => i / 30);
  const op = ts.map((t) => 1 - clamp01((t - 2.5) / 0.5));
  assert.ok(op.at(-1) > 0.05);
  const got = motionOf(ts, { opacity: op }, { units: WHOLE, len: 3 });
  const fade = got.anims.find((a) => a.k === 'out' && a.type === 'fade');
  assert.ok(fade, JSON.stringify(got));
  assert.equal(got.left.opacity, undefined);
});

test('words typed with a caret: a bar while they’re typed, blinking once they are', () => {
  const c = {
    id: 'w',
    kind: 'text',
    at: 1,
    dur: 5,
    text: 'Make it',
    anims: [normAnim({ k: 'in', type: 'type', dur: 1, at: 0.5, caret: true })],
  };
  assert.equal(c.anims[0].caret, true);
  assert.equal(poseAt(c, 1.2, F).caret, undefined);
  assert.equal(poseAt(c, 2, F).caret, true);
  assert.equal(poseAt(c, 2.7, F).caret, true);
  assert.equal(poseAt(c, 3.2, F).caret, false);
  assert.equal(
    poseAt({ ...c, anims: [normAnim({ k: 'in', type: 'type', dur: 1 })] }, 2, F)
      .caret,
    undefined,
  );
  assert.equal(
    normAnim({ k: 'out', type: 'type', caret: true }).caret,
    undefined,
  );
  assert.equal(
    normAnim({ k: 'in', type: 'fade', caret: true }).caret,
    undefined,
  );
});

test('agents set a caret, letters that count their spaces and how wide words run', () => {
  const edit = {
    ...E.newEdit(),
    clips: [
      {
        id: 'tt',
        track: 't1',
        kind: 'text',
        at: 0,
        dur: 4,
        text: 'Framer MCP',
      },
    ],
  };
  const r = applyOps(edit, [
    {
      op: 'set',
      clip: 'tt',
      set: {
        max_width: 1.2,
        animations: [
          { when: 'in', style: 'type', duration: 1.2, caret: true },
          {
            when: 'out',
            style: 'blur',
            by: 'letter',
            stagger: 0.05,
            count_spaces: true,
          },
        ],
      },
    },
  ]);
  assert.ok(
    r.results.every((x) => x.ok),
    JSON.stringify(r.results),
  );
  const c = E.clipOf(r.edit, 'tt');
  assert.equal(c.wrap, 1.2);
  assert.equal(c.anims[0].caret, true);
  assert.equal(c.anims[1].spaces, true);
  const d = describeClip(c);
  assert.equal(d.max_width, 1.2);
  assert.equal(d.animations[0].caret, true);
  assert.equal(d.animations[1].count_spaces, true);
});
