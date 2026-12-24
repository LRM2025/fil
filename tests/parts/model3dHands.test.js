import test from 'node:test';
import assert from 'node:assert/strict';
import {
  curlFingers,
  handFrame,
  handWords,
  heldRadius,
} from '../../src/backend/model3d/hands.js';

const near = (a, b, e = 0.002) => Math.abs(a - b) <= e;
function hand({ mitten = false } = {}) {
  const pts = [];
  const put = (x, y, z) => pts.push(x, y, z);
  for (let y = 0; y >= -0.05; y -= 0.005)
    for (let z = -0.022; z <= 0.022; z += 0.004)
      for (const x of [-0.005, 0.005]) put(x, y, z);
  const fingers = mitten
    ? [[-0.02, 0.02, -0.1]]
    : [
        [-0.022, -0.014, -0.085],
        [-0.008, 0, -0.098],
        [0.006, 0.014, -0.1],
        [0.02, 0.028, -0.094],
      ];
  for (const [z0, z1, tip] of fingers)
    for (let y = -0.052; y >= tip; y -= 0.004)
      for (let z = z0; z <= z1 + 1e-6; z += mitten ? 0.001 : 0.002)
        for (const x of [-0.004, 0.004]) put(x, y, z);
  if (!mitten)
    for (let y = -0.02; y >= -0.058; y -= 0.004)
      for (let z = 0.036; z <= 0.044; z += 0.004)
        for (const x of [0.002, 0.01]) put(x, y, z);
  return new Float32Array(pts);
}
const ids = (pos) => Array.from({ length: pos.length / 3 }, (_, i) => i);
const WRIST = [0, 0, 0];
const HIPS = [0.2, -0.05, 0];

test('a hand’s axes, from its own points: the way its fingers run, across its knuckles, out of its palm', () => {
  const f = handFrame(hand(), WRIST, HIPS, [0, 1]);
  assert.ok(f.way[1] < -0.95, `way ${f.way}`);
  assert.ok(f.across[2] > 0.95, `across ${f.across}`);
  assert.ok(f.palm[0] > 0.95, `palm ${f.palm}`);
  assert.ok(f.grip[0] > 0.005 && f.grip[0] < 0.03, `grip ${f.grip}`);
  assert.ok(f.grip[1] < -0.03 && f.grip[1] > -0.07, `grip ${f.grip}`);
  const words = handWords(f);
  assert.deepEqual(Object.keys(words), ['grip', 'across', 'handle', 'guard']);
  assert.ok(
    words.handle > 0.004 && words.handle < 0.01,
    `handle ${words.handle}`,
  );
  const pts = hand();
  let edge = 0;
  for (let i = 0; i < pts.length; i += 3)
    edge = Math.max(
      edge,
      Math.abs(
        [0, 1, 2].reduce(
          (a, k) => a + (pts[i + k] - f.grip[k]) * f.across[k],
          0,
        ),
      ),
    );
  assert.ok(
    words.guard >= edge + 2 * (f.reach - f.handle) * 0.9 &&
      words.guard < edge + 0.05,
    `guard ${words.guard}, the hand's edge ${edge}`,
  );
  assert.ok(words.across[2] > 0.9);
  assert.equal(handFrame([0, 0, 0, 1, 1, 1], WRIST), null);
  assert.deepEqual(handWords(null), {});
});

test('curled, its fingers go round the handle toward the palm, the palm stays where it is', () => {
  const pos = hand();
  const was = pos.slice();
  const f = handFrame(pos, WRIST, HIPS, [0, 1]);
  const moved = curlFingers(pos, ids(pos), f);
  assert.ok(moved > 50, `moved ${moved}`);
  for (let i = 0; i < pos.length; i += 3) {
    if (was[i + 1] > f.knuckle[1] + 0.001)
      assert.ok(
        near(pos[i], was[i], 1e-6) &&
          near(pos[i + 1], was[i + 1], 1e-6) &&
          near(pos[i + 2], was[i + 2], 1e-6),
      );
  }
  const tip = (p) => {
    let best = null;
    for (let i = 0; i < p.length; i += 3)
      if (near(was[i + 2], 0.01, 0.005) && (!best || was[i + 1] < best[1]))
        best = [p[i], was[i + 1], p[i + 2], p[i + 1]];
    return best;
  };
  const t = tip(pos);
  assert.ok(t[0] > 0.012, `reached toward the palm: x ${t[0]}`);
  assert.ok(
    t[3] > t[1] + 0.012,
    `up from where it hung: ${t[3]} against ${t[1]}`,
  );
  for (let i = 0; i < pos.length; i += 3) {
    if (was[i + 1] >= f.knuckle[1] - 0.002 || Math.abs(was[i]) > 0.0041)
      continue;
    const r = Math.hypot(pos[i] - f.grip[0], pos[i + 1] - f.grip[1]);
    assert.ok(
      r > f.reach * 0.4 && r < f.reach * 1.6,
      `${r} against ${f.reach}`,
    );
  }
  assert.ok(pos.every(Number.isFinite));
  const still = hand();
  curlFingers(still, ids(still), f, { amount: 0 });
  still.forEach((v, i) => assert.ok(near(v, hand()[i], 1e-6)));
});

test('what’s well out on the palm’s side is the thumb: it stays, over the handle, not crushed into it', () => {
  const pos = hand();
  const f = handFrame(pos, WRIST, HIPS, [0, 1]);
  const out = f.knuckle.map(
    (v, k) => v + f.way[k] * 0.01 + f.palm[k] * f.reach * 1.05,
  );
  const with1 = new Float32Array([...pos, ...out]);
  const n = with1.length / 3 - 1;
  curlFingers(with1, [...ids(pos), n], f);
  for (let k = 0; k < 3; k++) assert.ok(near(with1[n * 3 + k], out[k], 1e-6));
});

test('keep leaves the finger next to the thumb straight, and says when fingers can’t be told apart', () => {
  const pos = hand();
  const was = pos.slice();
  const f = handFrame(pos, WRIST, HIPS, [0, 1]);
  curlFingers(pos, ids(pos), f, { keep: 'index' });
  const [index, others] = [
    [0, 0],
    [0, 0],
  ];
  for (let i = 0; i < pos.length; i += 3) {
    const moved =
      Math.hypot(
        pos[i] - was[i],
        pos[i + 1] - was[i + 1],
        pos[i + 2] - was[i + 2],
      ) > 1e-5;
    const z = was[i + 2];
    if (was[i + 1] > f.knuckle[1] - 0.012) continue;
    const c = z >= 0.02 && z <= 0.028 ? index : z < 0.016 ? others : null;
    if (c) ((c[0] += moved ? 1 : 0), c[1]++);
  }
  assert.ok(index[1] > 10 && index[0] === 0, `the index: ${index}`);
  assert.ok(others[1] > 30 && others[0] === others[1], `the others: ${others}`);
  const m = hand({ mitten: true });
  const fm = handFrame(m, WRIST, HIPS, [0, 1]);
  assert.throws(
    () => curlFingers(m, ids(m), fm, { keep: 'index' }),
    /can’t be told apart/,
  );
});

test('a hand held out in front: its thumb’s side is up, and it curls the same', () => {
  const flat = hand();
  const pos = new Float32Array(flat.length);
  for (let i = 0; i < flat.length; i += 3)
    ((pos[i] = flat[i]),
      (pos[i + 1] = flat[i + 2]),
      (pos[i + 2] = -flat[i + 1]));
  const f = handFrame(pos, [0, 0, 0], [0.2, -0.3, 0], [0, 1]);
  assert.ok(f.way[2] > 0.95, `way ${f.way}`);
  assert.ok(f.across[1] > 0.9, `across ${f.across}`);
  assert.ok(f.palm[0] > 0.9, `palm ${f.palm}`);
  const was = pos.slice();
  assert.ok(curlFingers(pos, ids(pos), f, { keep: 'index' }) > 30);
  let kept = 0;
  for (let i = 0; i < pos.length; i += 3)
    if (
      was[i + 2] > 0.065 &&
      was[i + 1] >= 0.02 &&
      was[i + 1] <= 0.028 &&
      near(pos[i], was[i], 1e-6)
    )
      kept++;
  assert.ok(kept > 10, `kept ${kept}`);
});

function grip(f, r) {
  const pts = [];
  const side = [f.palm, f.way];
  for (let s = -0.03; s <= 0.03; s += 0.003)
    for (let a = 0; a < 16; a++) {
      const [c, n] = [
        Math.cos((a / 16) * Math.PI * 2) * r,
        Math.sin((a / 16) * Math.PI * 2) * r,
      ];
      pts.push(
        ...[0, 1, 2].map(
          (k) => f.grip[k] + f.across[k] * s + side[0][k] * c + side[1][k] * n,
        ),
      );
    }
  return pts;
}

test('a grip held thicker than the hand expects: the fingers close round it, not through it, and the thumb lies on it', () => {
  const pos = hand();
  const f = handFrame(pos, WRIST, HIPS, [0, 1]);
  const r = f.handle * 1.6;
  assert.ok(
    near(heldRadius(grip(f, r), f), r, r * 0.05),
    `${heldRadius(grip(f, r), f)} against ${r}`,
  );
  assert.equal(heldRadius([0.5, 0.5, 0.5, 0.6, 0.6, 0.6], f), 0);
  const was = hand();
  const inside = (p, rr) => {
    let n = 0;
    for (let i = 0; i < p.length; i += 3) {
      if (was[i + 1] > f.knuckle[1] - 0.004) continue;
      const d = [0, 1, 2].map((k) => p[i + k] - f.grip[k]);
      const s = d[0] * f.across[0] + d[1] * f.across[1] + d[2] * f.across[2];
      if (Math.hypot(...d.map((x, k) => x - f.across[k] * s)) < rr * 0.9) n++;
    }
    return n;
  };
  const plain = hand();
  curlFingers(plain, ids(plain), f);
  const fitted = hand();
  curlFingers(fitted, ids(fitted), f, { fit: r });
  assert.ok(
    inside(plain, r) > 0,
    'the plain curl closes inside the thicker grip',
  );
  assert.equal(
    inside(fitted, r),
    0,
    'fitted, nothing of the hand is inside it',
  );
  const thumb = f.knuckle.map(
    (v, k) => v + f.palm[k] * f.reach * 1.0 + f.way[k] * 0.002,
  );
  const with1 = new Float32Array([...hand(), ...thumb]);
  const n = with1.length / 3 - 1;
  curlFingers(with1, [n], f, { fit: r });
  const d = [0, 1, 2].map((k) => with1[n * 3 + k] - f.grip[k]);
  const s = d[0] * f.across[0] + d[1] * f.across[1] + d[2] * f.across[2];
  assert.ok(
    Math.hypot(...d.map((x, k) => x - f.across[k] * s)) >= r * 0.99,
    'the thumb clears the grip',
  );
  const thumb2 = f.knuckle.map(
    (v, k) => v + f.palm[k] * f.reach * 1.2 + f.way[k] * 0.002,
  );
  const with2 = new Float32Array([...hand(), ...thumb2]);
  curlFingers(with2, [n], f, { fit: r });
  const d2 = [0, 1, 2].map((k) => with2[n * 3 + k] - f.grip[k]);
  const s2 = d2[0] * f.across[0] + d2[1] * f.across[1] + d2[2] * f.across[2];
  const off2 = Math.hypot(...d2.map((x, k) => x - f.across[k] * s2));
  assert.ok(
    off2 >= r + (f.reach - f.handle) * 1.5,
    `the thumb lies over the fingers: ${off2} against ${r} and a finger ${2 * (f.reach - f.handle)}`,
  );
});
