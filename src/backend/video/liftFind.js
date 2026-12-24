import { edgesOf, EDGE_W } from '../clipsBubble.js';
import { mediabunny } from './media.js';

/* Where a camera burned into a recording is (lift.js), found in the tab from
   the recording's own frames, with no model. A burned-in camera doesn't move:
   its outline stays in the same place from frame to frame, a straight-sided
   box with round corners or a circle, whatever goes on either side of it, and
   what's inside it is alive (someone talking), where a screen's own panels
   stand still. So: the steps between neighbouring pixels (clipsBubble.js) that
   stay put across frames read over the clip, the box or circle with most of
   its outline on them and something moving inside, nearer a corner and smaller
   counting for more. Its size is then read again from sharper frames, and each
   frame says whether the outline is there, for a camera in only part of a
   clip. It can be wrong: the stage lets people drag it right. */

// A step between neighbours this big (0–1) is an edge.
const STEP = 0.05;
// Its outline along at least this much of a side, or round a circle.
const SIDE_MIN = 0.72,
  CIRCLE_MIN = 0.68;
// ...and few steps a little way off (a textured picture is thick with them).
const THIN = 0.25;
// How much of each end of a side a round corner may take.
const SIDE_END = 0.22;
// A camera's size: at least this much of the frame, at most that.
const AREA_MIN = 0.005,
  AREA_MAX = 0.4;
// Grey levels a frame apart (of 255) that mean something inside is alive.
const ALIVE = 1.2;
// A circle this much there (0–1) is whole: a camera's, never a face's.
const CRISP = 0.95;
// Below this, what's found isn't worth offering.
const SURE = 0.46;
// In this many of the frames read, a step counts as staying: most of them
// first (a film's own edges drift off, a camera's don't), then fewer, for a
// camera in only part of the clip.
const STAYS = [0.6, 0.3];

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r4 = (n) => Math.round(n * 10000) / 10000;

function maps(frames, W, H, stays) {
  const n = frames.length;
  const onX = new Uint8Array(W * H),
    onY = new Uint8Array(W * H);
  const count = (a, b, up) => {
    for (let i = 0; i < a.length; i++) if (a[i] > STEP) b[i] += up;
  };
  for (const f of frames) {
    const E = edgesOf(f, W, H, W / H);
    count(E.gx, onX, 1);
    count(E.gy, onY, 1);
  }
  const need = Math.max(2, Math.ceil(n * stays));
  for (let i = 0; i < onX.length; i++) {
    onX[i] = onX[i] >= need ? 1 : 0;
    onY[i] = onY[i] >= need ? 1 : 0;
  }
  // How much each pixel changes from frame to frame, summed from the top left.
  const sum = new Float64Array((W + 1) * (H + 1));
  if (n > 1) {
    const grey = (f, i) =>
      (f[i * 4] * 77 + f[i * 4 + 1] * 150 + f[i * 4 + 2] * 29) / 256;
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let d = 0;
        for (let k = 1; k < n; k++)
          d += Math.abs(grey(frames[k], i) - grey(frames[k - 1], i));
        row += d / (n - 1);
        sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
      }
    }
  }
  return { onX, onY, sum };
}

/** Where `frames` (RGBA pixels, `W` × `H`) have a camera burned in, in shares
    of the picture: { box: [x0, y0, x1, y1], shape: 'circle' | 'round', r (a
    round box's corners, a share of its short side), score }, or null. */
export function findCamera(frames, W, H) {
  if (!frames.length) return null;
  for (const stays of STAYS) {
    const got = findWith(frames, W, H, stays);
    if (got) return got;
  }
  return null;
}
function findWith(frames, W, H, stays, sideMin = SIDE_MIN) {
  const { onX, onY, sum } = maps(frames, W, H, stays);
  const at = (m, x, y) =>
    x >= 0 && y >= 0 && x < W && y < H ? m[y * W + x] : 0;
  // How much changes inside a rectangle, a pixel, frame to frame.
  const busy = (x0, y0, x1, y1) => {
    const [a, b, c, d] = [
      clamp(Math.floor(x0), 0, W),
      clamp(Math.floor(y0), 0, H),
      clamp(Math.ceil(x1), 0, W),
      clamp(Math.ceil(y1), 0, H),
    ];
    const area = (c - a) * (d - b);
    if (area <= 0) return 0;
    return (
      (sum[d * (W + 1) + c] -
        sum[b * (W + 1) + c] -
        sum[d * (W + 1) + a] +
        sum[b * (W + 1) + a]) /
      area
    );
  };
  // What makes a place likely, whatever its outline: something alive inside,
  // more than round it; near a corner; not too big.
  const likely = (x0, y0, x1, y1) => {
    const pad = 6;
    const inside = busy(
      x0 + (x1 - x0) * 0.15,
      y0 + (y1 - y0) * 0.15,
      x1 - (x1 - x0) * 0.15,
      y1 - (y1 - y0) * 0.15,
    );
    const around = (() => {
      const whole =
        busy(x0 - pad, y0 - pad, x1 + pad, y1 + pad) *
        (x1 - x0 + 2 * pad) *
        (y1 - y0 + 2 * pad);
      const hole = busy(x0, y0, x1, y1) * (x1 - x0) * (y1 - y0);
      return (
        Math.max(0, whole - hole) /
        Math.max(
          1,
          (x1 - x0 + 2 * pad) * (y1 - y0 + 2 * pad) - (x1 - x0) * (y1 - y0),
        )
      );
    })();
    const alive = clamp(inside / ALIVE, 0, 1);
    if (alive < 0.2) return 0;
    const apart =
      0.6 + 0.4 * clamp((inside - around) / Math.max(inside, 1), 0, 1);
    const cx = (x0 + x1) / 2 / W,
      cy = (y0 + y1) / 2 / H;
    const corner =
      Math.hypot(Math.min(cx, 1 - cx), Math.min(cy, 1 - cy)) / Math.SQRT1_2;
    const area = ((x1 - x0) * (y1 - y0)) / (W * H);
    return (
      Math.sqrt(alive) * apart * (1 - 0.45 * corner) * (area > 0.2 ? 0.6 : 1)
    );
  };
  const found = [];
  const keep = (c) => found.push(c);

  // Boxes: lines of steps that stay, down each column and across each row.
  const dn = new Uint16Array((W + 1) * (H + 1)),
    ac = new Uint16Array((W + 1) * (H + 1));
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++)
      dn[(y + 1) * (W + 1) + x] =
        dn[y * (W + 1) + x] +
        (at(onX, x - 1, y) || at(onX, x, y) || at(onX, x + 1, y) ? 1 : 0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      ac[y * (W + 1) + x + 1] =
        ac[y * (W + 1) + x] +
        (at(onY, x, y - 1) || at(onY, x, y) || at(onY, x, y + 1) ? 1 : 0);
  // The share of rows y0–y1 where column x steps, and of columns x0–x1 where
  // row y does. The frame's own edge is as good as a line.
  const col = (x, y0, y1) =>
    x <= 0 || x >= W - 1
      ? 1
      : (dn[(y1 + 1) * (W + 1) + x] - dn[y0 * (W + 1) + x]) / (y1 - y0 + 1);
  const row = (y, x0, x1) =>
    y <= 0 || y >= H - 1
      ? 1
      : (ac[y * (W + 1) + x1 + 1] - ac[y * (W + 1) + x0]) / (x1 - x0 + 1);
  const lines = (n, long, run) => {
    const out = [];
    for (let k = 0; k < n; k++) {
      let most = 0,
        now = 0;
      for (let j = 0; j < long; j++) {
        now = run(k, j) ? now + 1 : 0;
        most = Math.max(most, now);
      }
      if (most >= Math.max(8, long * 0.07)) out.push([k, most]);
    }
    return out
      .sort((a, b) => b[1] - a[1])
      .slice(0, 130)
      .map((l) => l[0]);
  };
  const cols = [
    ...new Set([
      0,
      W - 1,
      ...lines(
        W,
        H,
        (x, y) => at(onX, x - 1, y) || at(onX, x, y) || at(onX, x + 1, y),
      ),
    ]),
  ].sort((a, b) => a - b);
  const rows = [
    ...new Set([
      0,
      H - 1,
      ...lines(
        H,
        W,
        (y, x) => at(onY, x, y - 1) || at(onY, x, y) || at(onY, x, y + 1),
      ),
    ]),
  ].sort((a, b) => a - b);
  // Thin: fewer steps a little way off on one side of it, at least.
  const OFF = 4;
  const colThin = (x, y0, y1) =>
    x <= 0 ||
    x >= W - 1 ||
    col(x, y0, y1) -
      Math.min(
        x - OFF > 0 ? col(x - OFF, y0, y1) : 1,
        x + OFF < W - 1 ? col(x + OFF, y0, y1) : 1,
      ) >=
      THIN;
  const rowThin = (y, x0, x1) =>
    y <= 0 ||
    y >= H - 1 ||
    row(y, x0, x1) -
      Math.min(
        y - OFF > 0 ? row(y - OFF, x0, x1) : 1,
        y + OFF < H - 1 ? row(y + OFF, x0, x1) : 1,
      ) >=
      THIN;
  for (const l of cols)
    for (const r of cols) {
      const w = r - l;
      if (w < W * 0.05 || w > W * 0.7) continue;
      const ix = Math.round(w * SIDE_END);
      for (const t of rows) {
        const topOn = row(t, l + ix, r - ix);
        if (topOn < sideMin) continue;
        for (const b of rows) {
          const h = b - t;
          if (h < H * 0.08 || w / h > 2.6 || w / h < 0.42) continue;
          const area = (w * h) / (W * H);
          if (area < AREA_MIN || area > AREA_MAX) continue;
          const iy = Math.round(h * SIDE_END);
          const edge = Math.min(
            topOn,
            row(b, l + ix, r - ix),
            col(l, t + iy, b - iy),
            col(r, t + iy, b - iy),
          );
          if (edge < sideMin) continue;
          // (The frame's edges can't make up most of its outline.)
          const flush = [l <= 0, r >= W - 1, t <= 0, b >= H - 1].filter(
            Boolean,
          ).length;
          if (flush > 2) continue;
          if (
            !rowThin(t, l + ix, r - ix) ||
            !rowThin(b, l + ix, r - ix) ||
            !colThin(l, t + iy, b - iy) ||
            !colThin(r, t + iy, b - iy)
          )
            continue;
          const score = edge * edge * likely(l, t, r, b) * 0.8 ** flush;
          if (score <= 0) continue;
          keep({ l, t, r, b, area: w * h, score, edge, flush, shape: 'round' });
        }
      }
    }

  // Circles, by trying them: a little of each round its outline first.
  const ANGLES = 40;
  const dirs = Array.from({ length: ANGLES }, (_, i) => [
    Math.cos((i / ANGLES) * 2 * Math.PI),
    Math.sin((i / ANGLES) * 2 * Math.PI),
  ]);
  const onCircle = (cx, cy, r, step = 1) => {
    let got = 0;
    for (let i = 0; i < ANGLES; i += step) {
      const [c, s] = dirs[i];
      let hit = false;
      for (let d = -1; d <= 1 && !hit; d++) {
        const x = Math.round(cx + c * (r + d)),
          y = Math.round(cy + s * (r + d));
        hit =
          (Math.abs(c) >= 0.38 && at(onX, x, y) === 1) ||
          (Math.abs(s) >= 0.38 && at(onY, x, y) === 1);
      }
      if (hit) got++;
    }
    return got / (ANGLES / step);
  };
  // A box with round corners has nothing on a circle's diagonals.
  const diagonals = (cx, cy, r) => {
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      let got = 0;
      for (let a = 25; a <= 65; a += 10) {
        const c = sx * Math.cos((a * Math.PI) / 180),
          s = sy * Math.sin((a * Math.PI) / 180);
        for (let d = -1; d <= 1; d++) {
          const x = Math.round(cx + c * (r + d)),
            y = Math.round(cy + s * (r + d));
          if (at(onX, x, y) === 1 || at(onY, x, y) === 1) {
            got++;
            break;
          }
        }
      }
      if (got < 2) return false;
    }
    return true;
  };
  const rMin = Math.round(H * 0.06),
    rMax = Math.round(H * 0.34);
  for (let r = rMin; r <= rMax; r += 1) {
    const area = (Math.PI * r * r) / (W * H);
    if (area < AREA_MIN || area > AREA_MAX) continue;
    for (let cy = r - 2; cy <= H - r + 2; cy += 2)
      for (let cx = r - 2; cx <= W - r + 2; cx += 2) {
        if (onCircle(cx, cy, r, 5) < 0.5) continue;
        const edge = onCircle(cx, cy, r);
        if (edge < CIRCLE_MIN) continue;
        if (
          edge -
            Math.min(
              onCircle(cx, cy, r + OFF),
              onCircle(cx, cy, Math.max(2, r - OFF)),
            ) <
            THIN ||
          !diagonals(cx, cy, r)
        )
          continue;
        const score = edge * edge * likely(cx - r, cy - r, cx + r, cy + r);
        if (score <= 0) continue;
        keep({
          l: cx - r,
          t: cy - r,
          r: cx + r,
          b: cy + r,
          area: 4 * r * r,
          score,
          edge,
          flush: 0,
          shape: 'circle',
        });
      }
  }
  if (!found.length) return null;
  let best = found.reduce((a, c) =>
    c.score > a.score + 0.03 ||
    (c.score > a.score - 0.03 && c.area > a.area * 1.02)
      ? c
      : a,
  );
  // A face is about round too, and a camera has a face in it: what's found
  // inside a clear outline, not much bigger, is what's in the camera, so the
  // largest such outline it is. (The outer of a border's lines, too.)
  const holds = (a, b) =>
    a !== b &&
    a.flush <= b.flush &&
    a.l <= b.l + 1 &&
    a.t <= b.t + 1 &&
    a.r >= b.r - 1 &&
    a.b >= b.b - 1;
  const was = best;
  if (was.score < SURE) return null;
  // (Itself worth offering, and truly round it: on real recordings a still
  // room inside a camera, or a soft shadow out from it, draws outlines too.)
  for (const c of found)
    if (
      holds(c, was) &&
      goesRound(c, was, W, H) &&
      c.score >= SURE &&
      c.edge >= 0.85 &&
      c.area <= was.area * 6 &&
      c.area > best.area
    )
      best = c;
  const box = [best.l / W, best.t / H, best.r / W, best.b / H].map((n) =>
    r4(clamp(n, 0, 1)),
  );
  const out = {
    box,
    shape: best.shape,
    score: Math.round(best.score * 100) / 100,
  };
  if (best.shape === 'round') out.r = cornersOf(best, onX, onY, W, H);
  return out;
}

/** Whether outline `c` goes round outline `b` (findWith's, in pixels of a
    `W` × `H` picture) as a camera's goes round what's in it. A circle's middle
    can be off its bounds' middle, so a circle must hold all of `b`; round a
    whole, crisp circle (a face's never is) only a ring round the same
    middle; round a box, only a border's outer line, as far out all round:
    one side further out is a soft shadow's or the screen's. */
export function goesRound(c, b, W, H) {
  const [cx, cy, cr] = [(c.l + c.r) / 2, (c.t + c.b) / 2, (c.r - c.l) / 2 + 1];
  const [bx, by] = [(b.l + b.r) / 2, (b.t + b.b) / 2];
  if (c.shape === 'circle' && b.shape === 'circle')
    return b.edge >= CRISP
      ? Math.hypot(bx - cx, by - cy) <= 2
      : Math.hypot(bx - cx, by - cy) + (b.r - b.l) / 2 <= cr;
  if (c.shape === 'circle') {
    // (A box's corners as far in as their rounding.)
    const k = Math.min(b.r - b.l, b.b - b.t) * 0.07;
    return [
      [b.l + k, b.t + k],
      [b.r - k, b.t + k],
      [b.l + k, b.b - k],
      [b.r - k, b.b - k],
    ].every(([x, y]) => Math.hypot(x - cx, y - cy) <= cr);
  }
  if (b.shape !== 'round') return true;
  const out = [b.l - c.l, b.t - c.t, c.r - b.r, c.b - b.b].filter(
    (_, i) => ![c.l <= 0, c.t <= 0, c.r >= W - 1, c.b >= H - 1][i],
  );
  return !out.length || Math.max(...out) - Math.min(...out) <= 2;
}

// How round box `b`'s corners are, a share of its short side: the arc with most
// of it on the steps that stay.
function cornersOf(b, onX, onY, W, H) {
  const short = Math.min(b.r - b.l, b.b - b.t);
  let most = -1,
    best = 0;
  const on = (x, y) => {
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        if (
          x + i >= 0 &&
          y + j >= 0 &&
          x + i < W &&
          y + j < H &&
          (onX[(y + j) * W + x + i] || onY[(y + j) * W + x + i])
        )
          return true;
    return false;
  };
  for (let k = 0; k <= 10; k++) {
    const rad = (k / 20) * short;
    let got = 0,
      n = 0;
    for (const [qx, qy, sx, sy] of [
      [b.l + rad, b.t + rad, -1, -1],
      [b.r - rad, b.t + rad, 1, -1],
      [b.l + rad, b.b - rad, -1, 1],
      [b.r - rad, b.b - rad, 1, 1],
    ])
      for (let a = 1; a < 8; a++) {
        const th = (a / 8) * (Math.PI / 2);
        n++;
        if (
          on(
            Math.round(qx + sx * Math.cos(th) * rad),
            Math.round(qy + sy * Math.sin(th) * rad),
          )
        )
          got++;
      }
    if (got / n > most + 0.04) {
      most = got / n;
      best = k / 20;
    }
  }
  return Math.round(best * 100) / 100;
}

/** How much of outline `cam` (findCamera's) frame `f` (RGBA, `W` × `H`) shows
    (0–1): whether it's there then. */
export function outlineIn(f, W, H, cam) {
  const E = edgesOf(f, W, H, W / H);
  const [x0, y0, x1, y1] = [
    cam.box[0] * W,
    cam.box[1] * H,
    cam.box[2] * W,
    cam.box[3] * H,
  ];
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const pts = [];
  if (cam.shape === 'circle') {
    const r = (x1 - x0) / 2;
    for (let i = 0; i < 48; i++)
      pts.push([
        cx + Math.cos((i / 48) * 2 * Math.PI) * r,
        cy + Math.sin((i / 48) * 2 * Math.PI) * r,
      ]);
  } else {
    const ix = (x1 - x0) * SIDE_END,
      iy = (y1 - y0) * SIDE_END;
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      pts.push(
        [x0 + ix + u * (x1 - x0 - 2 * ix), y0],
        [x0 + ix + u * (x1 - x0 - 2 * ix), y1],
        [x0, y0 + iy + u * (y1 - y0 - 2 * iy)],
        [x1, y0 + iy + u * (y1 - y0 - 2 * iy)],
      );
    }
  }
  let got = 0,
    n = 0;
  for (const [px, py] of pts) {
    const x = Math.round(px),
      y = Math.round(py);
    // (Not one on the frame's own edge.)
    if (x <= 1 || y <= 1 || x >= W - 2 || y >= H - 2) continue;
    n++;
    let hit = false;
    for (let j = -2; j <= 2 && !hit; j++)
      for (let i = -2; i <= 2 && !hit; i++)
        hit =
          E.gx[(y + j) * W + x + i] > STEP || E.gy[(y + j) * W + x + i] > STEP;
    if (hit) got++;
  }
  return n ? got / n : 0;
}

/** Which of the moments `looks` ([{ t, on }], `on` its outline's share,
    outlineIn's, in order) a camera shows at, as stretches [[a, b], …] of those
    moments' times, a lone miss between two moments it shows counted as
    showing; its whole length (one stretch) when it's nearly always there. */
export function stretchesOf(looks) {
  if (!looks.length) return [];
  const peak = [...looks].map((l) => l.on).sort((a, b) => b - a)[
    Math.floor(looks.length / 4)
  ];
  const line = Math.max(0.5, peak * 0.75);
  const on = looks.map((l) => l.on >= line);
  for (let i = 1; i + 1 < on.length; i++)
    if (!on[i] && on[i - 1] && on[i + 1]) on[i] = true;
  for (let i = 1; i + 1 < on.length; i++)
    if (on[i] && !on[i - 1] && !on[i + 1]) on[i] = false;
  if (on.filter(Boolean).length >= on.length * 0.85)
    return [[looks[0].t, looks.at(-1).t]];
  const out = [];
  on.forEach((v, i) => {
    if (!v) return;
    if (i && on[i - 1]) out.at(-1)[1] = looks[i].t;
    else out.push([looks[i].t, looks[i].t]);
  });
  return out;
}

// Grey levels (of 255) what's inside a camera can differ from what's usually
// there, on average, and still be it.
const INSIDE = 34;
// What's inside outline `cam` in frame `f` (RGBA, `W` × `H`), very small: 6 × 6
// grey levels.
function insideOf(f, W, H, cam) {
  const [x0, y0, x1, y1] = [
    cam.box[0] * W,
    cam.box[1] * H,
    cam.box[2] * W,
    cam.box[3] * H,
  ];
  const px = (x1 - x0) * 0.14,
    py = (y1 - y0) * 0.14;
  const out = [];
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 6; i++) {
      let s = 0,
        n = 0;
      for (
        let y = Math.floor(y0 + py + (j / 6) * (y1 - y0 - 2 * py));
        y < y0 + py + ((j + 1) / 6) * (y1 - y0 - 2 * py);
        y++
      )
        for (
          let x = Math.floor(x0 + px + (i / 6) * (x1 - x0 - 2 * px));
          x < x0 + px + ((i + 1) / 6) * (x1 - x0 - 2 * px);
          x++
        ) {
          const q = (clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)) * 4;
          s += (f[q] * 77 + f[q + 1] * 150 + f[q + 2] * 29) / 256;
          n++;
        }
      out.push(n ? s / n : 0);
    }
  return out;
}

/** A camera in frames `frames` (RGBA, `W` × `H`, at `times` in order):
    { cam, looks, parts }, `cam` findCamera's, `looks` how much of its outline
    each frame shows and `parts` where it shows, stretchesOf's. Seen for only
    part of them, it's found again from those frames alone: it's clearer. Null
    when there's none. */
export function cameraIn(frames, W, H, times) {
  let cam = findCamera(frames, W, H);
  if (!cam) return null;
  // How much of its outline each frame shows; none where what's inside it
  // isn't what's usually there: a camera's room stays, but something passing
  // behind it can draw a line where its outline goes.
  const read = (c) => {
    const looks = frames.map((f, i) => ({
      t: times[i],
      on: outlineIn(f, W, H, c),
    }));
    const thumbs = frames.map((f) => insideOf(f, W, H, c));
    const top = [...looks].map((l) => l.on).sort((a, b) => b - a)[
      Math.floor(looks.length / 4)
    ];
    const usual = thumbs.filter((_, i) => looks[i].on >= top * 0.9);
    const mid = thumbs[0].map(
      (_, k) => usual.map((u) => u[k]).sort((a, b) => a - b)[usual.length >> 1],
    );
    return looks.map((l, i) => ({
      ...l,
      on:
        thumbs[i].reduce((sum, v, k) => sum + Math.abs(v - mid[k]), 0) /
          mid.length >
        INSIDE
          ? 0
          : l.on,
    }));
  };
  let looks = read(cam);
  let parts = stretchesOf(looks);
  const whole = (list) =>
    list.length === 1 && list[0][0] === times[0] && list[0][1] === times.at(-1);
  if (parts.length && !whole(parts)) {
    const [a, b] = parts.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
    const some = frames.filter((_, i) => times[i] >= a && times[i] <= b);
    const again =
      some.length >= 3 ? findWith(some, W, H, STAYS[0], SIDE_MIN - 0.1) : null;
    if (again) {
      cam = again;
      looks = read(cam);
      parts = stretchesOf(looks);
    }
  }
  return { cam, looks, parts, whole: whole(parts) };
}

/** Whether what's round box `cam` in frames `list` (RGBA, `W` × `H`) is mostly
    flat runs, as a screen's panels are, and not a film's texture: its fill then
    follows straight lines through. */
export function flatRound(list, W, H, cam) {
  const [x0, y0, x1, y1] = [
    cam.box[0] * W,
    cam.box[1] * H,
    cam.box[2] * W,
    cam.box[3] * H,
  ];
  const out = 3;
  const pts = [];
  for (let x = x0 - out; x < x1 + out; x += 2)
    pts.push([x, y0 - out], [x, y1 + out]);
  for (let y = y0 - out; y < y1 + out; y += 2)
    pts.push([x0 - out, y], [x1 + out, y]);
  const of = (f) => {
    let flat = 0,
      n = 0;
    for (let i = 0; i + 2 < pts.length; i += 2) {
      const [a, b] = [pts[i], pts[i + 2]];
      if (
        a[0] < 0 ||
        a[1] < 0 ||
        a[0] >= W ||
        a[1] >= H ||
        b[0] < 0 ||
        b[1] < 0 ||
        b[0] >= W ||
        b[1] >= H
      )
        continue;
      const p = (Math.round(a[1]) * W + Math.round(a[0])) * 4,
        q = (Math.round(b[1]) * W + Math.round(b[0])) * 4;
      n++;
      if (
        Math.abs(f[p] - f[q]) +
          Math.abs(f[p + 1] - f[q + 1]) +
          Math.abs(f[p + 2] - f[q + 2]) <=
        3
      )
        flat++;
    }
    return n ? flat / n : 0;
  };
  // (The frame in the middle of them: one mid-move says little.)
  return list.map(of).sort((a, b) => a - b)[list.length >> 1] ?? 0;
}
/** How far past outline `cam` a soft shadow reaches on frame `f` (RGBA, `W` ×
    `H`), as a share of its width, on a flat ground: bubbles float on one, and
    the fill has to cover it or it stays as a smudge. 0 when there's none. */
export function shadowOf(f, W, H, cam) {
  const [x0, y0, x1, y1] = [
    cam.box[0] * W,
    cam.box[1] * H,
    cam.box[2] * W,
    cam.box[3] * H,
  ];
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const far = Math.round(W * 0.05);
  const grey = (x, y) => {
    const q =
      (clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 4;
    return (f[q] * 77 + f[q + 1] * 150 + f[q + 2] * 29) / 256;
  };
  // Out from the outline along many rays, each against its own far end.
  const rays = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    const c = Math.cos(a),
      n = Math.sin(a);
    // Where the ray leaves the box or circle.
    const r =
      cam.shape === 'circle'
        ? (x1 - x0) / 2
        : Math.min(
            Math.abs(c) > 1e-3 ? (x1 - x0) / 2 / Math.abs(c) : Infinity,
            Math.abs(n) > 1e-3 ? (y1 - y0) / 2 / Math.abs(n) : Infinity,
          );
    const [ex, ey] = [cx + c * (r + far), cy + n * (r + far)];
    if (ex < 0 || ey < 0 || ex >= W || ey >= H) continue;
    rays.push({ c, n, r, end: grey(ex, ey) });
  }
  if (rays.length < 12) return 0;
  let reach = 0;
  for (let d = 2; d < far; d += 2) {
    const dark = rays
      .map((q) => q.end - grey(cx + q.c * (q.r + d), cy + q.n * (q.r + d)))
      .sort((a, b) => a - b)[rays.length >> 1];
    if (dark < SHADOW) break;
    reach = d;
  }
  return reach ? r4((reach + 2) / W) : 0;
}
// Grey levels darker than further out, in most directions, is a shadow.
const SHADOW = 2;

// At least this much flat round it is a screen's (measured on real frames:
// screens 0.62 and up, films 0.52 and down).
const FLAT = 0.6;

/** Outline `cam` sharper, from frames `list` (RGBA, `W` × `H`, wider than
    those it was found in): each side (or a circle's middle and size) moved a
    little to where the steps that stay are strongest, out to the far side of a
    border's lines. */
export function sharper(list, W, H, cam) {
  const { onX, onY } = maps(list, W, H, 0.6);
  const reach = Math.round(W * 0.008);
  const [x0, y0, x1, y1] = [
    cam.box[0] * W,
    cam.box[1] * H,
    cam.box[2] * W,
    cam.box[3] * H,
  ];
  if (cam.shape === 'circle') {
    const on = (x, y, c, s) =>
      (Math.abs(c) >= 0.38 && onX[y * W + x]) ||
      (Math.abs(s) >= 0.38 && onY[y * W + x]);
    const score = (cx, cy, r) => {
      let got = 0;
      for (let i = 0; i < 72; i++) {
        const c = Math.cos((i / 72) * 2 * Math.PI),
          s = Math.sin((i / 72) * 2 * Math.PI);
        const x = Math.round(cx + c * r),
          y = Math.round(cy + s * r);
        if (x > 0 && y > 0 && x < W && y < H && on(x, y, c, s)) got++;
      }
      return got;
    };
    let best = { n: -1 };
    const c0 = (x0 + x1) / 2,
      c1 = (y0 + y1) / 2,
      r0 = (x1 - x0) / 2;
    for (let r = r0 - reach; r <= r0 + reach; r += 1)
      for (let dy = -reach; dy <= reach; dy += 1)
        for (let dx = -reach; dx <= reach; dx += 1) {
          const n = score(c0 + dx, c1 + dy, r);
          // (Of two as good, the larger.)
          if (n > best.n || (n === best.n && r > best.r))
            best = { n, cx: c0 + dx, cy: c1 + dy, r };
        }
    if (best.n < 72 * 0.5) return cam;
    return {
      ...cam,
      box: [
        (best.cx - best.r) / W,
        (best.cy - best.r) / H,
        (best.cx + best.r) / W,
        (best.cy + best.r) / H,
      ].map((n) => r4(clamp(n, 0, 1))),
    };
  }
  const iy = Math.round((y1 - y0) * SIDE_END),
    ix = Math.round((x1 - x0) * SIDE_END);
  const colOn = (x) => {
    let n = 0;
    for (let y = Math.round(y0) + iy; y <= y1 - iy; y++)
      if (x >= 0 && x < W && onX[y * W + x]) n++;
    return n / Math.max(1, y1 - y0 - 2 * iy);
  };
  const rowOn = (y) => {
    let n = 0;
    for (let x = Math.round(x0) + ix; x <= x1 - ix; x++)
      if (y >= 0 && y < H && onY[y * W + x]) n++;
    return n / Math.max(1, x1 - x0 - 2 * ix);
  };
  // The nearest of the strongest lines to where it was (a screen has others a
  // little way off), then out to its far side.
  const side = (k, of, out) => {
    const at0 = Math.round(k);
    // Twice as far when there's none that near: a side found in the small
    // frames can sit on a soft shadow's faint outer edge.
    let most = 0,
      far = reach;
    for (let d = -far; d <= far; d++) most = Math.max(most, of(at0 + d));
    if (most < 0.5) {
      far = reach * 2;
      for (let d = -far; d <= far; d++) most = Math.max(most, of(at0 + d));
    }
    if (most < 0.5) return k;
    let at = at0;
    for (let n = 0; n <= far; n++) {
      if (of(at0 + n * out) >= most - 0.12) {
        at = at0 + n * out;
        break;
      }
      if (of(at0 - n * out) >= most - 0.12) {
        at = at0 - n * out;
        break;
      }
    }
    for (let n = 0; n < 2 && of(at + out) >= 0.6; n++) at += out;
    return at;
  };
  const [l, r, t, b] = [
    side(x0, colOn, -1),
    side(x1, colOn, 1),
    side(y0, rowOn, -1),
    side(y1, rowOn, 1),
  ];
  // Its corners read again too, sharper.
  return {
    ...cam,
    box: [l / W, t / H, r / W, b / H].map((n) => r4(clamp(n, 0, 1))),
    r: cornersOf({ l, t, r, b }, onX, onY, W, H),
  };
}

// A clip's stretch of its file is looked at this many times, about.
const LOOKS = 24;
// The stretch's ends are narrowed down this far (seconds).
const NEAR = 0.2;

/** Where clip `c` (of file `store`'s) has a camera burned in: findCamera's,
    in shares of its picture, with `spans` (seconds of its file it shows, none
    when it's there throughout) and `lines` (what's round it is a screen's flat
    panels); null when none's found. `{ failed: true }` when the file can't be
    read here. */
export async function cameraInClip(store, c) {
  const blob = await store.blob(c.asset);
  const mb = await mediabunny();
  const input = new mb.Input({
    source: new mb.BlobSource(blob),
    formats: mb.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return { failed: true };
    const iw = await track.getDisplayWidth(),
      ih = await track.getDisplayHeight();
    const W = EDGE_W,
      H = Math.max(16, Math.round((W * ih) / iw));
    const sink = new mb.CanvasSink(track, { width: W, height: H, fit: 'fill' });
    const pixels = (wc, w, h) =>
      wc.canvas
        .getContext('2d', { willReadFrequently: true })
        .getImageData(0, 0, w, h)
        .data.slice();
    const sp = c.speed || 1;
    const a = c.in || 0,
      b = a + c.dur * sp;
    const times = Array.from(
      { length: LOOKS },
      (_, i) => a + ((i + 0.5) / LOOKS) * (b - a),
    );
    const frames = [];
    const seen = [];
    let k = 0;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      if (wc) {
        frames.push(pixels(wc, W, H));
        seen.push(times[k]);
      }
      k++;
    }
    const got = cameraIn(frames, W, H, seen);
    if (!got) return null;
    const { cam: found, looks, parts, whole } = got;
    // Where it shows: each change narrowed down.
    const at = async (t) => {
      const wc = await sink.getCanvas(t);
      return wc ? outlineIn(pixels(wc, W, H), W, H, found) : 0;
    };
    const line = Math.max(0.5, Math.max(...looks.map((l) => l.on)) * 0.75);
    let spans = null;
    if (!whole && parts.length) {
      spans = [];
      for (const [p, q] of parts) {
        const narrow = async (off, on) => {
          while (Math.abs(on - off) > NEAR) {
            const m = (off + on) / 2;
            if ((await at(m)) >= line) on = m;
            else off = m;
          }
          return on;
        };
        const before = seen.filter((t) => t < p).at(-1),
          after = seen.find((t) => t > q);
        const from = before != null ? await narrow(before, p) : a;
        const to = after != null ? await narrow(after, q) : b;
        spans.push([
          Math.round(from * 1000) / 1000,
          Math.round(to * 1000) / 1000,
        ]);
      }
    }
    // Its size from sharper frames where it shows, and how flat it is round it.
    const X = Math.min(iw, W * 3),
      Y = Math.round((X * ih) / iw);
    const big = new mb.CanvasSink(track, { width: X, height: Y, fit: 'fill' });
    const span = spans?.[0] || [a, b];
    const sharp = [];
    for await (const wc of big.canvasesAtTimestamps(
      [0.2, 0.5, 0.8].map((u) => span[0] + u * (span[1] - span[0])),
    ))
      if (wc) sharp.push(pixels(wc, X, Y));
    const cam = sharp.length ? sharper(sharp, X, Y, found) : found;
    const flat = sharp.length ? flatRound(sharp, X, Y, cam) : 0;
    const lines = flat >= FLAT;
    return {
      ...cam,
      spans,
      lines,
      ...(lines && sharp.length
        ? { shadow: shadowOf(sharp[sharp.length >> 1], X, Y, cam) }
        : {}),
    };
  } finally {
    input.dispose?.();
  }
}

/** Where to start from with no camera found: a square near the bottom right
    corner of a picture `ar` wide over high, to drag onto it. */
export function guessBox(ar = 16 / 9) {
  const h = 0.28,
    w = h / ar;
  return [r4(0.98 - w), r4(0.98 - 0.03 * ar - h), 0.98, r4(0.98 - 0.03 * ar)];
}
