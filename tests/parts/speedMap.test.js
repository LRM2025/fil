import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/backend/video/speedMap.js';
import { easeFn } from '../../src/backend/video/eases.js';

const clip = (o) => ({
  id: 'a',
  kind: 'video',
  track: 'v1',
  asset: 'f',
  at: 10,
  dur: 6,
  in: 2,
  len: 60,
  ...o,
});
function slowSum(list, from, to) {
  const ks = list.slice().sort((a, b) => a[0] - b[0]);
  const at = (x) => {
    if (x <= ks[0][0]) return ks[0][1];
    if (x >= ks.at(-1)[0]) return ks.at(-1)[1];
    for (let i = 0; i < ks.length - 1; i++) {
      const [t0, v0, e] = ks[i],
        [t1, v1] = ks[i + 1];
      if (x >= t0 && x <= t1) {
        const p = t1 > t0 ? (x - t0) / (t1 - t0) : 1;
        return e === 'hold'
          ? v0
          : Math.max(0.25, Math.min(4, v0 + (v1 - v0) * easeFn(e)(p)));
      }
    }
  };
  const n = 200000;
  let s = 0;
  for (let i = 0; i < n; i++) s += at(from + ((to - from) * (i + 0.5)) / n);
  return (s * (to - from)) / n;
}

test('at one speed, file times are exactly the sums they always were', () => {
  for (const speed of [undefined, 0.25, 0.5, 1.5, 2, 3, 4, 1.37]) {
    const c = clip({ speed, sd: 0.12 });
    const sp = c.speed || 1;
    for (const lt of [-1, 0, 0.1, 1 / 3, 2.5, 6, 7.2]) {
      assert.equal(
        S.fileAt(c, lt),
        (c.in || 0) + lt * sp,
        `fileAt ${speed} ${lt}`,
      );
      assert.equal(
        S.soundAt(c, lt),
        (c.in || 0) - (c.sd || 0) * sp + lt * sp,
        `soundAt ${speed} ${lt}`,
      );
      const f = (c.in || 0) + lt * sp;
      assert.equal(
        S.timeAt(c, f),
        (f - (c.in || 0)) / sp,
        `timeAt ${speed} ${lt}`,
      );
      assert.equal(S.speedAt(c, lt), sp);
    }
    assert.equal(S.fileSpan(c), c.dur * sp);
    assert.equal(S.ramped(c), false);
    assert.equal(S.rampKey(c), '');
  }
});

test('a ramp adds its speed up, for every ease, both ways round', () => {
  const eases = [
    undefined,
    'linear',
    'in',
    'out',
    'hold',
    'cubic-bezier(0.34, 1.56, 0.64, 1)',
    'cubic-bezier(0.2, 0.9, 0.1, 1)',
    'spring(300, 20, 1)',
    'spring(600, 15, 1)',
  ];
  for (const e of eases) {
    const keys = [
      [0.5, 1, e],
      [2, 3, e],
      [4.5, 0.5, e],
      [5.5, 2],
    ];
    const c = clip({ keys: { speed: keys } });
    assert.equal(S.ramped(c), true);
    for (const lt of [-0.7, 0, 0.3, 0.5, 1.1, 2, 3.33, 4.5, 5, 5.5, 6, 8]) {
      const want = 2 + (lt >= 0 ? slowSum(keys, 0, lt) : -slowSum(keys, lt, 0));
      assert.ok(
        Math.abs(S.fileAt(c, lt) - want) < 2e-3,
        `${e} at ${lt}: ${S.fileAt(c, lt)} vs ${want}`,
      );
      assert.ok(
        Math.abs(S.timeAt(c, S.fileAt(c, lt)) - lt) < 1e-7,
        `${e} back at ${lt}`,
      );
    }
    let was = -Infinity;
    for (let lt = -1; lt <= 7; lt += 0.01) {
      const f = S.fileAt(c, lt);
      assert.ok(f > was, `${e} goes on at ${lt}`);
      was = f;
    }
  }
});

test('named eases are added up exactly, and their speeds are keys.js’s', () => {
  for (const e of [undefined, 'linear', 'in', 'out']) {
    const keys = [
      [0, 1, e],
      [2, 3],
    ];
    const c = clip({ in: 0, keys: { speed: keys } });
    const want = slowSum(keys, 0, 2);
    assert.ok(
      Math.abs(S.fileAt(c, 2) - want) < 1e-6,
      `${e}: ${S.fileAt(c, 2)} vs ${want}`,
    );
    for (const p of [0.1, 0.5, 0.9])
      assert.ok(Math.abs(S.speedAt(c, 2 * p) - (1 + 2 * easeFn(e)(p))) < 1e-12);
  }
});

test('keyframes outside the clip, in any order, and tiny gaps', () => {
  const keys = [
    [-2, 1],
    [3, 3],
    [9, 1],
  ];
  const a = clip({ keys: { speed: keys } });
  const b = clip({ keys: { speed: keys.slice().reverse() } });
  for (const lt of [0, 1, 3, 6]) {
    assert.ok(Math.abs(S.fileAt(a, lt) - (2 + slowSum(keys, 0, lt))) < 2e-3);
    assert.equal(S.fileAt(a, lt), S.fileAt(b, lt), 'order doesn’t matter');
  }
  const one = clip({ keys: { speed: [[4, 2]] } });
  assert.ok(Math.abs(S.fileAt(one, 3) - 8) < 1e-12);
  assert.equal(S.speedAt(one, 0), 2);
  const jump = clip({
    keys: {
      speed: [
        [1, 1],
        [1, 4],
      ],
    },
  });
  assert.ok(Math.abs(S.fileAt(jump, 2) - (2 + 1 + 4)) < 1e-12);
  assert.ok(Math.abs(S.timeAt(jump, 3) - 1) < 1e-9);
  const tiny = clip({
    keys: {
      speed: [
        [1, 1],
        [1.001, 4],
      ],
    },
  });
  assert.ok(Math.abs(S.fileAt(tiny, 2) - (2 + 1 + 0.0025 + 4 * 0.999)) < 1e-9);
  assert.ok(Math.abs(S.timeAt(tiny, S.fileAt(tiny, 1.0005)) - 1.0005) < 1e-9);
  const wild = clip({
    keys: {
      speed: [
        [0, 10],
        [2, 0],
        ['x', 3],
        [3, null],
      ],
    },
  });
  assert.equal(S.speedAt(wild, 0), 4);
  assert.equal(S.speedAt(wild, 2), 0.25);
  const short = clip({
    dur: 0.1,
    keys: {
      speed: [
        [0, 1, 'linear'],
        [0.1, 3],
      ],
    },
  });
  assert.ok(Math.abs(S.fileSpan(short) - 0.2) < 1e-12);
});

test('its sound plays the file as its picture did sd seconds before', () => {
  const c = clip({
    sd: 0.2,
    keys: {
      speed: [
        [0, 1],
        [3, 2],
        [6, 1],
      ],
    },
  });
  for (const lt of [0.2, 1, 3.7, 6])
    assert.ok(Math.abs(S.soundAt(c, lt) - S.fileAt(c, lt - 0.2)) < 1e-12);
  assert.ok(Math.abs(S.soundTimeAt(c, S.soundAt(c, 2.5)) - 2.5) < 1e-9);
  assert.equal(S.soundSpeedAt(c, 3.2), S.speedAt(c, 3));
});

test('running out of its file, playing on and a part of a clip', () => {
  const c = clip({
    in: 50,
    keys: {
      speed: [
        [0, 1, 'linear'],
        [6, 3],
      ],
    },
  });
  assert.ok(Math.abs(S.fileSpan(c) - 12) < 1e-9);
  const over = S.overrun(c);
  assert.ok(over > 0.6 && over < 0.7, `runs out ${over} s before its end`);
  assert.equal(S.overrun(clip({ in: 50, keys: { speed: [[0, 1]] } })), 0);
  const x = clip({
    in: 0,
    keys: {
      speed: [
        [0, 1],
        [3, 3],
        [6, 1],
      ],
    },
  });
  const left = { ...x, dur: 2 };
  const right = S.partOf(x, 2, 4);
  assert.ok(S.playsOn(left, right));
  for (const lt of [0, 1, 3.9])
    assert.ok(Math.abs(S.fileAt(right, lt) - S.fileAt(x, lt + 2)) < 2e-3);
  const plain = clip({ speed: 2 });
  assert.deepEqual(S.partOf(plain, 1, 2), { ...plain, at: 11, dur: 2, in: 4 });
});

test('the playbackRate curve plays what fileAt says', () => {
  const RATE = 48000;
  for (const keys of [
    [
      [0, 1],
      [1.5, 2.5],
      [3, 1],
    ],
    [
      [0, 1, 'linear'],
      [1, 4],
      [2, 0.25, 'linear'],
      [3, 4],
    ],
    [
      [0, 1],
      [0.3, 4],
      [0.6, 1],
    ],
  ]) {
    const param = {
      value: 1,
      setValueCurveAtTime(vals, a, d) {
        this.curve = { vals, a, d };
      },
    };
    const c = clip({ in: 0, keys: { speed: keys } });
    S.putRate(param, c, 0, 3, (lt) => 5 + lt, 1, RATE);
    const { vals, a, d } = param.curve;
    const at = (t) => {
      const x = ((t - a) / d) * (vals.length - 1);
      const i = Math.max(0, Math.min(vals.length - 2, Math.floor(x)));
      return (
        vals[i] + (vals[i + 1] - vals[i]) * Math.min(1, Math.max(0, x - i))
      );
    };
    let pos = 0,
      most = 0;
    for (let s = 0; s < 3 * RATE; s += 128) {
      pos += (at(5 + s / RATE) * 128) / RATE;
      most = Math.max(most, Math.abs(pos - S.fileAt(c, (s + 128) / RATE)));
    }
    assert.ok(most < 5e-4, `${JSON.stringify(keys)}: ${most * 1000} ms off`);
  }
  const p2 = {
    value: 1,
    setValueCurveAtTime() {
      throw new Error('no curve');
    },
  };
  S.putRate(p2, clip({ speed: 1.5 }), 0, 3, (lt) => lt, 2);
  assert.equal(p2.value, 3);
});

test('a ramp made in one go', () => {
  const r = S.rampKeys('ramp', 1, 4);
  assert.deepEqual(r.keys, [
    [0, 1],
    [2, 2],
    [4, 1],
  ]);
  assert.ok(Math.abs(r.rate - 1.5) < 1e-9);
  assert.ok(Math.abs(S.rampKeys('up', 1, 4).rate - 1.5) < 1e-9);
  assert.deepEqual(S.rampKeys('down', 3, 2).keys, [
    [0, 4],
    [2, 3],
  ]);
  assert.equal(S.rampKeys('sideways', 1, 2), null);
});

test('the map is quick', () => {
  const c = clip({
    keys: {
      speed: [
        [0, 1, 'spring(600, 15, 1)'],
        [2, 3, 'cubic-bezier(0.2, 0.9, 0.1, 1)'],
        [4, 0.5],
        [6, 2],
      ],
    },
  });
  const t0 = performance.now();
  let s = 0;
  for (let i = 0; i < 100000; i++)
    s += S.timeAt(c, S.fileAt(c, (i % 600) / 100));
  const ms = performance.now() - t0;
  assert.ok(s > 0);
  assert.ok(ms < 1500, `${ms} ms`);
});
