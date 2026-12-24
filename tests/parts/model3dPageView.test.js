import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_FILL, pageView } from '../../src/backend/model3d/shots.js';

const PHONE = 390 / 844;
const PHONES = [PHONE, 430 / 932];
const TABLET = 768 / 1024;
const DESKTOP = 1440 / 900;
const V = Math.tan((17.5 * Math.PI) / 180);
const corners = ([cx, cy, cz], [sx, sy, sz]) => {
  const out = [];
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5])
      for (const z of [-0.5, 0.5])
        out.push(cx + x * sx, cy + y * sy, cz + z * sz);
  return out;
};
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const unit = (a) => a.map((v) => v / Math.hypot(...a));
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function seen(view, points, aspect) {
  const back = unit(sub(view.position, view.target));
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) {
    const p = sub(points.slice(i, i + 3), view.position);
    const depth = -dot(p, back);
    assert.ok(depth > 0, 'in front of the camera');
    const x = dot(p, right) / depth / (V * aspect);
    const y = dot(p, up) / depth / V;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return {
    w: (x1 - x0) / 2,
    h: (y1 - y0) / 2,
    most: Math.max(-x0, x1, -y0, y1),
  };
}
function turned(view, deg) {
  const a = (deg * Math.PI) / 180;
  const [x, y, z] = sub(view.position, view.target);
  return {
    position: [
      view.target[0] + x * Math.cos(a) + z * Math.sin(a),
      view.target[1] + y,
      view.target[2] - x * Math.sin(a) + z * Math.cos(a),
    ],
    target: view.target,
  };
}
const limiting = (s) => Math.max(s.w, s.h);
const ring = (r, [cx, cy, cz] = [0, 0, 0], y = 0.02, n = 72) => {
  const out = [];
  for (let i = 0; i < n; i++)
    for (const h of [-y, y])
      out.push(
        cx + r * Math.cos((i / n) * 2 * Math.PI),
        cy + h,
        cz + r * Math.sin((i / n) * 2 * Math.PI),
      );
  return out;
};

test('a tall character fills about 88% of a phone’s height, as a wide stage does its width', () => {
  const person = [
    [0, 0.9, 0],
    [0.5, 1.8, 0.35],
  ];
  for (const aspect of PHONES) {
    const s = seen(pageView(...person, aspect), corners(...person), aspect);
    assert.ok(Math.abs(s.h - PAGE_FILL) < 0.03, `height ${s.h}`);
    assert.ok(s.w < s.h);
    assert.ok(s.most <= 1);
  }
  const stage = [
    [0, 0.5, 0],
    [4, 1, 1],
  ];
  for (const aspect of PHONES) {
    const v = pageView(...stage, aspect);
    const s = seen(v, corners(...stage), aspect);
    assert.ok(s.w > 0.84 && s.w < 0.9, `width ${s.w}`);
    assert.ok(s.most <= 1);
  }
});

test('a phone’s picture is larger than it was: a heavy scene’s box, about 80% of the width before', () => {
  const box = [
    [0, 0.6, 0],
    [1.6, 1.2, 1.4],
  ];
  const v = pageView(...box, PHONE);
  const now = limiting(seen(v, corners(...box), PHONE));
  assert.ok(now >= 0.84, `now ${now}`);
  const was = limiting(
    seen(
      {
        position: v.target.map(
          (t, i) => t + ((v.position[i] - t) / v.distance) * v.reach,
        ),
        target: v.target,
      },
      corners(...box),
      PHONE,
    ),
  );
  assert.ok(was < 0.81, `was ${was}`);
});

test('the real points frame it closer than its box: a round stage isn’t held back by its box’s corners', () => {
  const box = [
    [0, 0.02, 0],
    [4, 0.04, 4],
  ];
  const points = ring(2);
  const byBox = pageView(...box, PHONE);
  const byPoints = pageView(...box, PHONE, points);
  assert.ok(
    byPoints.distance < byBox.distance * 0.85,
    `${byPoints.distance} ${byBox.distance}`,
  );
  const s = seen(byPoints, points, PHONE);
  assert.ok(s.w > 0.84 && s.w < 0.92, `width ${s.w}`);
  assert.ok(s.most <= 1);
});

test('nothing reaches the window’s edge at any turn it starts in, nor as it’s turned', () => {
  const scenes = [
    [
      [0, 0.9, 0],
      [0.5, 1.8, 0.35],
    ],
    [
      [0, 0.5, 0],
      [4, 1, 1],
    ],
    [
      [0, 0.5, 0],
      [1, 1, 4],
    ],
    [
      [0, 1, 0],
      [3, 2, 3],
    ],
    [
      [2, -1, 3],
      [0.2, 6, 0.2],
    ],
    [
      [0, 0.02, 0],
      [10, 0.04, 0.2],
    ],
    [
      [0, 0.02, 0],
      [0.2, 0.04, 10],
    ],
  ];
  for (const box of scenes)
    for (const aspect of [...PHONES, TABLET, 1, DESKTOP, 21 / 9]) {
      const v = pageView(...box, aspect);
      for (let deg = 0; deg < 360; deg += 15) {
        const s = seen(turned(v, deg), corners(...box), aspect);
        assert.ok(
          s.most <= 1.001,
          `${JSON.stringify(box)} at ${aspect.toFixed(2)}, ${deg}°: ${s.most}`,
        );
      }
      assert.ok(
        seen(v, corners(...box), aspect).most <= 0.95,
        `${JSON.stringify(box)} at ${aspect.toFixed(2)}`,
      );
    }
});

test('what it spans is in the middle of the window, however it’s drawn from above', () => {
  const box = [
    [0, 0.9, 0],
    [0.5, 1.8, 0.35],
  ];
  for (const aspect of [PHONE, TABLET, DESKTOP]) {
    const v = pageView(...box, aspect);
    const pts = corners(...box);
    const s = seen(v, pts, aspect);
    assert.ok(
      Math.abs(s.most - limiting(s)) < 0.01,
      `${s.most} ${limiting(s)}`,
    );
  }
});

test('landscape and desktop fill no less than they did, and the box is never past the window', () => {
  for (const box of [
    [
      [0, 0.9, 0],
      [0.5, 1.8, 0.35],
    ],
    [
      [0, 0.5, 0],
      [4, 1, 1],
    ],
    [
      [0, 1, 0],
      [3, 2, 3],
    ],
  ])
    for (const aspect of [TABLET, DESKTOP, 16 / 9, 21 / 9]) {
      const v = pageView(...box, aspect);
      assert.ok(
        v.distance <= v.reach * (aspect > 2 ? 1.08 : 1),
        `${JSON.stringify(box)} at ${aspect}: ${v.distance} > ${v.reach}`,
      );
      assert.ok(seen(v, corners(...box), aspect).most <= 1);
    }
});

test('its reach is the distance as it was, so a scene’s own first camera sees the same near and far', () => {
  const across = Math.hypot(1.6, 1.4) / 2;
  const v = (35 * Math.PI) / 360;
  const h = Math.atan(Math.tan(v) * PHONE);
  const old =
    Math.max(((1.2 / 2) * 1.15) / Math.tan(v), (across * 1.1) / Math.tan(h)) +
    across;
  assert.ok(
    Math.abs(pageView([0, 0.6, 0], [1.6, 1.2, 1.4], PHONE).reach - old) < 1e-9,
  );
});

test('an empty scene is seen from somewhere, and looks at its middle', () => {
  const v = pageView([1, 2, 3], [0, 0, 0], PHONE);
  assert.deepEqual(v.target, [1, 2, 3]);
  assert.ok(v.distance > 0);
  assert.ok(v.position.every(Number.isFinite));
});
