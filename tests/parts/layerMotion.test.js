import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTION,
  LEAD,
  TAIL,
  easeOf,
  poseOf,
  packPose,
  unpackPose,
  startOf,
  withStart,
  startsOf,
  tracksOf,
  lengthOf,
  frameAt,
  turnCss,
  withPreset,
  withTrack,
  savedMotion,
  clockOf,
} from '../../src/backend/layerMotion.js';

const W = 1000,
  H = 800;
const layer = (id, p = {}) => ({
  id,
  type: 'image',
  asset: id,
  name: id,
  x: 0,
  y: 0,
  w: W,
  h: H,
  ...p,
});
function split() {
  const items = [
    layer('original', { hidden: true }),
    layer('bg'),
    layer('fox'),
    layer('cup'),
    layer('leaf'),
  ];
  return withStart({ of: 'original', w: W, h: H, items, runs: [] });
}
const move = (c, id, p) => ({
  ...c,
  items: c.items.map((it) => (it.id === id ? { ...it, ...p } : it)),
});
const near = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('eases start at 0 and end at 1', () => {
  for (const name of ['out', 'in', 'inOut', 'linear', 'spring']) {
    near(easeOf(name)(0), 0);
    near(easeOf(name)(1), 1);
  }
  assert.ok(easeOf('out')(0.5) > 0.5);
  assert.ok(easeOf('in')(0.5) < 0.5);
  near(easeOf('inOut')(0.5), 0.5);
  assert.ok(Math.max(...[0.3, 0.4, 0.5].map(easeOf('spring'))) > 1);
  assert.equal(easeOf('nonsense'), easeOf('out'));
});

test('poses pack small and unpack the same', () => {
  const it = layer('a', {
    x: 10.123,
    y: -4,
    w: 300,
    h: 200,
    rot: 12.5,
    opacity: 0.5,
    flipX: true,
  });
  const p = poseOf(it);
  assert.deepEqual(unpackPose(packPose(p)), { ...p, x: 10.12 });
  assert.deepEqual(packPose(poseOf(layer('b'))), [0, 0, W, H]);
  assert.deepEqual(packPose(poseOf(layer('c', { rot: 5 }))), [0, 0, W, H, 5]);
  const t = { id: 't', type: 'text', text: 'Hi', x: 5, y: 6, size: 40 };
  assert.deepEqual(packPose(poseOf(t)), [5, 6, 40, 0]);
});

test('a split starts where its layers are, and nothing moves until they do', () => {
  const c = split();
  assert.deepEqual(Object.keys(c.motion.from), [
    'original',
    'bg',
    'fox',
    'cup',
    'leaf',
  ]);
  assert.deepEqual(tracksOf(c), []);
  assert.equal(lengthOf(tracksOf(c)), 0);
});

test('moved layers go one by one, top first, a moment apart', () => {
  let c = split();
  c = move(c, 'fox', { x: 100 });
  c = move(c, 'leaf', { y: -50 });
  const tr = tracksOf(c);
  assert.deepEqual(
    tr.map((t) => [t.id, t.kind]),
    [
      ['leaf', 'move'],
      ['fox', 'move'],
    ],
  );
  assert.equal(tr[0].start, LEAD);
  near(tr[1].start, LEAD + MOTION.gap);
  assert.equal(tr[1].dur, MOTION.dur);
  near(lengthOf(tr), LEAD + MOTION.gap + MOTION.dur + TAIL);
  const all = tracksOf({ ...c, motion: withPreset(c.motion, { seq: 'all' }) });
  assert.deepEqual(
    all.map((t) => t.start),
    [LEAD, LEAD],
  );
});

test('hidden layers stay out; new layers come in', () => {
  let c = split();
  c = move(c, 'cup', { hidden: true, x: 40 });
  c = {
    ...c,
    items: [
      ...c.items,
      { id: 'txt', type: 'text', text: 'Fall', x: 10, y: 10, size: 50 },
    ],
  };
  assert.deepEqual(
    tracksOf(c).map((t) => [t.id, t.kind]),
    [['txt', 'in']],
  );
});

test('a layer goes from where it started to where it is', () => {
  let c = split();
  c = move(c, 'fox', { x: 200, y: 100, w: 500, h: 400 });
  const st = startsOf(c),
    tr = tracksOf(c, st);
  const at = (t) => frameAt(c, tr, st, t).find((it) => it.id === 'fox');
  near(at(0).x, 0);
  near(at(0).w, W);
  assert.equal(
    at(10),
    c.items.find((it) => it.id === 'fox'),
  );
  const mid = at(tr[0].start + tr[0].dur / 2);
  const k = easeOf('out')(0.5);
  near(mid.x, 200 * k, 1e-6);
  near(mid.w, W + (500 - W) * k, 1e-6);
  const cx = mid.x + mid.w / 2,
    cy = mid.y + mid.h / 2;
  near((cx - W / 2) / (450 - W / 2), (cy - H / 2) / (300 - H / 2), 1e-9);
  assert.equal(
    at(0.5) && frameAt(c, tr, st, 0.5).find((it) => it.id === 'bg'),
    c.items.find((it) => it.id === 'bg'),
  );
});

test('a turned layer turns about the middle of its own pixels', () => {
  let c = split();
  const pivot = () => [0.25, 0.25];
  const turned = { rot: 90 };
  const f = { x: 0, y: 0, w: W, h: H };
  const d = [(0.25 - 0.5) * W, (0.25 - 0.5) * H];
  const cx = 250 - -d[1],
    cy = 200 - d[0];
  c = move(c, 'cup', { ...turned, x: cx - f.w / 2, y: cy - f.h / 2 });
  const st = startsOf(c),
    tr = tracksOf(c, st);
  for (const p of [0.25, 0.5, 0.75]) {
    const it = frameAt(c, tr, st, tr[0].start + tr[0].dur * p, { pivot }).find(
      (x) => x.id === 'cup',
    );
    const a = (it.rot * Math.PI) / 180;
    const [dx, dy] = [it.sx * (0.25 - 0.5) * it.w, it.sy * (0.25 - 0.5) * it.h];
    near(it.x + it.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), 250, 1e-6);
    near(it.y + it.h / 2 + dx * Math.sin(a) + dy * Math.cos(a), 200, 1e-6);
    assert.ok(it.rot > 0 && it.rot < 90);
  }
});

test('flips turn over on the way, and turns take the short way round', () => {
  let c = split();
  c = move(c, 'leaf', { flipX: true, rot: -170 });
  c = {
    ...c,
    motion: {
      ...c.motion,
      from: {
        ...c.motion.from,
        leaf: packPose({ ...poseOf(layer('leaf')), rot: 170 }),
      },
    },
  };
  const st = startsOf(c),
    tr = tracksOf(c, st);
  const it = frameAt(c, tr, st, tr[0].start + tr[0].dur / 2, {}).find(
    (x) => x.id === 'leaf',
  );
  assert.ok(it.sx < 1 && it.sx > -1);
  assert.ok(it.rot > 170 && it.rot < 190, `rot ${it.rot}`);
  assert.match(turnCss(it), /^rotate\([\d.]+deg\) scale\(-?[\d.]+, 1\)$/);
  assert.equal(turnCss(layer('x', { rot: 10 })), 'rotate(10deg)');
});

test('a layer coming in fades up into place', () => {
  let c = split();
  c = {
    ...c,
    items: [...c.items, layer('star', { x: 10, y: 20, w: 100, h: 100 })],
  };
  const st = startsOf(c),
    tr = tracksOf(c, st);
  const at = (t) => frameAt(c, tr, st, t).find((it) => it.id === 'star');
  assert.equal(at(0).opacity, 0);
  assert.ok(at(0).y > 20);
  const mid = at(tr[0].start + tr[0].dur / 2);
  assert.ok(mid.opacity > 0 && mid.opacity < 1);
  assert.equal(at(99).y, 20);
});

test('a text layer grows from its size', () => {
  let c = split();
  const text = { id: 't', type: 'text', text: 'Hi', x: 100, y: 100, size: 40 };
  c = withStart({ ...c, items: [...c.items, text] });
  c = move(c, 't', { size: 80, x: 50, y: 60 });
  const frame = (it) => ({
    x: it.x,
    y: it.y,
    w: it.size * 2,
    h: it.size * 1.15,
  });
  const st = startsOf(c),
    tr = tracksOf(c, st);
  const at = (t) =>
    frameAt(c, tr, st, t, { frame }).find((it) => it.id === 't');
  near(at(0).size, 40);
  near(at(0).x, 100);
  near(at(0).y, 100);
  const mid = at(tr[0].start + tr[0].dur / 2);
  assert.ok(mid.size > 40 && mid.size < 80);
});

test('compositions from before the timeline start their split layers filling the picture', () => {
  const c = {
    w: W,
    h: H,
    items: [
      layer('original', { hidden: true }),
      layer('bg'),
      layer('fox', { x: 100, w: W / 2, h: H / 2 }),
      { id: 't', type: 'text', text: 'Hi', x: 0, y: 0, size: 30 },
    ],
    runs: [],
  };
  const st = startsOf(c);
  assert.deepEqual(st.get('fox'), {
    x: 0,
    y: 0,
    w: W,
    h: H,
    rot: 0,
    op: 1,
    fx: 1,
    fy: 1,
  });
  assert.equal(st.has('t'), false);
  assert.deepEqual(
    tracksOf(c, st).map((t) => [t.id, t.kind]),
    [
      ['t', 'in'],
      ['fox', 'move'],
    ],
  );
});

test('a bar of its own stays until the preset changes', () => {
  let c = move(split(), 'fox', { x: 10 });
  c = { ...c, motion: withTrack(c.motion, 'fox', 2.123, 0.01) };
  const [t] = tracksOf(c);
  assert.deepEqual([t.start, t.dur, t.own], [2.12, 0.1, true]);
  c = { ...c, motion: withPreset(c.motion, { ease: 'spring' }) };
  assert.equal(c.motion.t, undefined);
  assert.equal(c.motion.ease, 'spring');
  assert.ok(c.motion.from.fox);
  assert.equal(tracksOf(c)[0].own, false);
});

test('what is kept: only the layers still there, and no defaults', () => {
  const c = split();
  const m = {
    ...withTrack(c.motion, 'fox', 1, 1),
    seq: 'one',
    ease: 'in',
    dur: MOTION.dur,
  };
  const items = c.items.filter((it) => it.id !== 'cup');
  const out = savedMotion(m, items);
  assert.deepEqual(Object.keys(out).sort(), ['ease', 'from', 't']);
  assert.deepEqual(Object.keys(out.from), ['original', 'bg', 'fox', 'leaf']);
  assert.equal(savedMotion(undefined, items), undefined);
  assert.equal(savedMotion({ seq: 'one' }, items), undefined);
  const many = Array.from({ length: 12 }, (_, i) =>
    layer('layer' + i, { x: 123.456, y: 654.321, rot: 33.3, opacity: 0.5 }),
  );
  assert.ok(
    JSON.stringify(savedMotion({ from: startOf(many) }, many)).length < 1200,
  );
});

test('the clock reads minutes, seconds and tenths', () => {
  assert.equal(clockOf(0), '0:00.0');
  assert.equal(clockOf(4.24), '0:04.2');
  assert.equal(clockOf(61.96), '1:02.0');
  assert.equal(clockOf(-1), '0:00.0');
});
