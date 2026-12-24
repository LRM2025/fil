import test from 'node:test';
import assert from 'node:assert/strict';
import {
  edgesOf,
  bubbleIn,
  screenIn,
  bubbleSpans,
  sameBubble,
  middle,
  movedIn,
  agreedLook,
  keepsShape,
  shapeOf,
  usualShape,
  newSeen,
  lookDue,
  followLook,
} from '../../src/backend/clipsBubble.js';
import { frameAt, bubbleSplit, restack } from '../../src/backend/videoClips.js';

const W = 320,
  H = 180;
function frame({
  bubble = null,
  face = [40, 85],
  page = 0.1,
  desk = null,
  above = null,
  hands = null,
} = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rnd = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const put = (x, y, [r, g, b]) => d.set([r, g, b, 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const onPage = x >= page * W && y >= 6 && y < H - 6;
      const word = onPage && y % 7 === 3 && x % 23 < 15 && rnd() < 0.9;
      put(
        x,
        y,
        onPage ? (word ? [90, 90, 90] : [250, 250, 250]) : [22, 32, 84],
      );
    }
  if (bubble && above != null) {
    for (let y = above; y < bubble[1]; y++)
      for (let x = 0; x <= 110; x++)
        put(x, y, y === above ? [60, 60, 60] : [198, 214, 222]);
  }
  if (bubble) {
    const [x0, y0, x1, y1] = bubble;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        put(x, y, desk != null && y >= desk ? [120, 100, 80] : [198, 214, 222]);
  }
  if (bubble && hands != null) {
    const [x0, , x1, y1] = bubble;
    for (let y = hands; y < y1; y++)
      for (let x = x0 + 1; x < x1; x++)
        if (x % 7)
          put(x, y, [140 + rnd() * 100, 110 + rnd() * 90, 100 + rnd() * 80]);
  }
  const [cx, cy] = face;
  for (let y = cy - 30; y <= cy + 30; y++)
    for (let x = cx - 22; x <= cx + 22; x++) {
      const k = ((x - cx) / 22) ** 2 + ((y - cy) / 30) ** 2;
      if (k > 1) continue;
      const hair = y < cy - 12;
      const n = rnd() * 70;
      put(x, y, hair ? [30 + n, 25 + n, 20 + n] : [200 - n, 160 - n, 135 - n]);
    }
  return edgesOf(d, W, H, 16 / 9);
}
const shot = {
  start: 0,
  end: 60,
  screen: true,
  faces: [{ x: 'left', cx: 0.18, box: [340, 90, 575, 270], size: 'close' }],
  screen_box: [60, 246, 921, 984],
  camera_box: [80, 16, 908, 321],
};
const p = { s: 0, e: 60, at: 0, ...frameAt([shot], 1) };

test('a camera bubble is found by its border, small or big, inside the reading’s bigger window', () => {
  assert.equal(p.fit, 'stack');
  const small = bubbleIn(frame({ bubble: [7, 45, 74, 135] }), p);
  assert.ok(small, 'found');
  const [x0, y0, x1, y1] = small.win;
  assert.ok(
    x0 > 7 / W && x0 < 0.045 && x1 < 74 / W && x1 > 0.2,
    `across ${x0}–${x1}`,
  );
  assert.ok(
    y0 > 45 / H && y0 < 0.33 && y1 < 135 / H && y1 > 0.66,
    `down ${y0}–${y1}`,
  );
  assert.ok(
    small.edge[2] >= 74 / W && small.edge[0] <= 7 / W,
    'its edge is past its border',
  );
  const big = bubbleIn(frame({ bubble: [7, 26, 103, 154] }), p);
  assert.ok(
    big.win[2] > 0.28 &&
      big.win[2] < 103 / W &&
      big.win[1] < 0.22 &&
      big.win[3] > 0.78,
    `big ${big.win}`,
  );
  assert.equal(sameBubble(small, big), false);
  assert.equal(
    sameBubble(small, bubbleIn(frame({ bubble: [7, 45, 74, 135] }), p)),
    true,
  );
  assert.equal(
    bubbleIn(frame({ face: [120, 85] }), { ...p, x: 0.375, y: 0.47 }),
    null,
  );
  const read = {
    ...shot,
    faces: [{ x: 'left', cx: 0.125, box: [330, 70, 611, 184], size: 'close' }],
    camera_box: [250, 21, 748, 231],
  };
  const grown = bubbleIn(frame({ bubble: [7, 19, 103, 161] }), {
    s: 0,
    e: 60,
    at: 0,
    ...frameAt([read], 1),
  });
  assert.ok(
    grown && grown.win[1] < 0.18 && grown.win[3] > 0.82 && grown.win[2] > 0.28,
    `grown ${grown?.win}`,
  );
});

test('a desk’s edge straight across the bubble isn’t taken for its bottom: the box it closes off is the wrong shape', () => {
  const got = bubbleIn(
    frame({ bubble: [7, 45, 74, 135], face: [40, 75], desk: 108 }),
    p,
  );
  assert.ok(got, 'found');
  assert.ok(
    got.win[3] > 0.66 && got.win[3] < 135 / H,
    `its bottom is the bubble's, not the desk's (${got.win[3]}, desk at ${(108 / H).toFixed(2)})`,
  );
  assert.ok(got.win[1] < 0.33, `top ${got.win[1]}`);
});

test('a line above a bubble whose top is lost against a panel isn’t its top: the bubble’s sides don’t run on to it', () => {
  const got = bubbleIn(
    frame({ bubble: [7, 45, 74, 135], face: [40, 85], above: 25 }),
    p,
  );
  assert.ok(!got || got.win[1] > 40 / H, `not up at the line (${got?.win})`);
});

test('hands across a bubble’s bottom aren’t taken for its border: its bottom stays at the border’s own lines', () => {
  const got = bubbleIn(frame({ bubble: [7, 45, 74, 135], hands: 112 }), p);
  const plain = bubbleIn(frame({ bubble: [7, 45, 74, 135] }), p);
  assert.ok(got, 'found');
  assert.ok(
    Math.abs(got.win[3] - plain.win[3]) < 0.012,
    `its bottom is where it is without the hands (${got.win[3]} vs ${plain.win[3]})`,
  );
});

test('the bubble shown is what most of its looks show, so one a little tight doesn’t stick', () => {
  const small = [0.031, 0.298, 0.216, 0.707];
  assert.deepEqual(
    middle([
      small,
      [0.034, 0.298, 0.219, 0.64],
      small,
      [0.031, 0.299, 0.219, 0.702],
      small,
    ]),
    [0.031, 0.298, 0.216, 0.707],
  );
  assert.deepEqual(middle([small]), small);
  assert.equal(middle([]), null);
});

test('the preview sees a bubble shrinking by its sides moving in together, not one side’s pixel', () => {
  const big = [0.031, 0.2, 0.306, 0.789];
  assert.equal(movedIn([0.031, 0.244, 0.266, 0.75], big), 3);
  assert.equal(movedIn([0.031, 0.2, 0.306, 0.783], big), 0);
  assert.equal(movedIn(big, big), 0);
  assert.equal(movedIn([0.031, 0.19, 0.32, 0.8], big), -1);
  assert.equal(movedIn([0.031, 0.25, 0.26, 0.8], big), -1);
});

test('the preview takes a shrink on the frame after its first look and follows it frame by frame; one odd box isn’t taken', () => {
  const screen = [0.334, 0.133, 0.977, 0.917];
  const big = { win: [0.031, 0.2, 0.306, 0.789], edge: null, screen };
  const at = (win) => ({ win, edge: null, screen });
  const seen = newSeen();
  followLook(seen, big);
  assert.deepEqual(seen.bubble.win, big.win);
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 8].map((f) => lookDue(seen, f)),
    [true, false, false, false, true, false, true],
  );
  followLook(seen, at([0.031, 0.22, 0.29, 0.77]));
  assert.notDeepEqual(seen.bubble.win, [0.031, 0.22, 0.29, 0.77]);
  assert.equal(seen.bubble.win[3], big.win[3]);
  assert.equal(lookDue(seen, 1), true);
  followLook(seen, at([0.031, 0.235, 0.276, 0.755]));
  assert.deepEqual(seen.bubble.win, [0.031, 0.235, 0.276, 0.755]);
  followLook(seen, at([0.031, 0.25, 0.262, 0.74]));
  assert.deepEqual(seen.bubble.win, [0.031, 0.25, 0.262, 0.74]);
  assert.equal(lookDue(seen, 3), true);
  followLook(seen, at([0.031, 0.25, 0.262, 0.74]));
  assert.equal(seen.inward, 0);
  assert.deepEqual(
    [1, 2, 3, 4].map((f) => lookDue(seen, f)),
    [false, false, false, true],
  );
  const fresh = newSeen();
  followLook(fresh, big);
  followLook(fresh, at([0.031, 0.23, 0.29, 0.76]));
  followLook(fresh, at([0.031, 0.238, 0.313, 0.755]));
  assert.equal(fresh.inward, 2);
  assert.deepEqual(fresh.bubble.win, big.win);
  followLook(fresh, at([0.031, 0.243, 0.31, 0.752]));
  assert.deepEqual(fresh.bubble.win, [0.031, 0.243, 0.31, 0.752]);
  followLook(fresh, at([0.031, 0.26, 0.35, 0.73]));
  assert.equal(fresh.inward, 0);
  const small = seen.bubble.win;
  followLook(seen, at([0.06, 0.3, 0.24, 0.7]));
  assert.equal(lookDue(seen, 1), true);
  followLook(seen, at(small));
  assert.deepEqual(seen.bubble.win, small);
  assert.equal(lookDue(seen, 2), false);
});

test('a bubble keeps its shape as it grows and shrinks; a box that changes it doesn’t take over', () => {
  const small = [0.031, 0.298, 0.216, 0.707],
    big = [0.03, 0.2, 0.306, 0.79],
    tall = [0.034, 0.187, 0.219, 0.713];
  assert.equal(keepsShape(big, small), true);
  assert.equal(keepsShape(small, big), true);
  assert.equal(keepsShape(tall, small, shapeOf(small)), false);
  assert.equal(
    keepsShape(
      small,
      tall,
      usualShape([shapeOf(small), shapeOf(small), shapeOf(tall)]),
    ),
    true,
  );
  assert.equal(keepsShape(small, tall), false);
  assert.equal(keepsShape(null, small), true);
});

test('Keep carries a piece’s bubble on to the next, as the preview does: a piece showing only an odd box keeps it', async () => {
  const small = {
      win: [0.031, 0.298, 0.216, 0.707],
      edge: [0.02, 0.27, 0.23, 0.74],
      screen: null,
    },
    tall = {
      win: [0.034, 0.187, 0.219, 0.713],
      edge: [0.02, 0.17, 0.23, 0.74],
      screen: null,
    };
  const q = { ...p, s: 100, e: 101.4 };
  const spans = await bubbleSpans(q, async () => tall, {
    before: { s: 90, e: 99, ...small },
    shapes: Array(20).fill(shapeOf(small.win)),
  });
  assert.deepEqual(
    spans.map((x) => x.win),
    [small.win],
  );
  assert.deepEqual(
    (await bubbleSpans(q, async () => tall)).map((x) => x.win),
    [tall.win],
  );
});

test('a bubble that changes size mid-piece cuts it there, within a fifth of a second; an odd frame is ignored', async () => {
  const small = {
      win: [0.03, 0.3, 0.22, 0.7],
      edge: [0.015, 0.24, 0.24, 0.76],
    },
    big = { win: [0.03, 0.2, 0.306, 0.79], edge: [0.015, 0.13, 0.347, 0.87] };
  const odd = { win: [0.03, 0.38, 0.18, 0.58], edge: [0.02, 0.37, 0.19, 0.59] };
  const look = async (t) =>
    t < 4.03
      ? big
      : t < 21.6
        ? Math.abs(t - 12.6) < 0.5
          ? odd
          : Math.abs(t - 15.6) < 0.5
            ? null
            : small
        : big;
  const spans = await bubbleSpans(p, look);
  assert.deepEqual(
    spans.map((s) => s.win),
    [big.win, small.win, big.win],
  );
  assert.ok(
    Math.abs(spans[0].e - 4.03) < 0.2 && Math.abs(spans[1].e - 21.6) < 0.2,
    `cuts at ${spans[0].e} and ${spans[1].e}`,
  );
  assert.deepEqual([spans[0].s, spans.at(-1).e], [0, 60]);
  const clip = bubbleSplit(
    {
      pieces: [
        { s: 100, e: 102, at: 0, fit: 'crop', x: 0.3 },
        { ...p, s: 0, e: 60, at: 2 },
      ],
      words: [],
    },
    [null, spans],
  );
  assert.equal(clip.pieces.length, 4);
  assert.deepEqual(clip.pieces[0], {
    s: 100,
    e: 102,
    at: 0,
    fit: 'crop',
    x: 0.3,
  });
  const [, a, b, c] = clip.pieces;
  assert.deepEqual([a.s, a.at, b.at - b.s, c.e], [0, 2, 2, 60]);
  assert.deepEqual([a.win, b.win, c.win], [big.win, small.win, big.win]);
  assert.ok(
    b.face[0] >= 0.03 &&
      b.face[2] <= 0.22 &&
      b.face[1] >= 0.3 &&
      b.face[3] <= 0.7,
    'inside the small bubble',
  );
  assert.deepEqual([a.screen[0], b.screen[0]], [0.347, 0.246]);
  assert.deepEqual(
    bubbleSplit({ pieces: [p] }, [await bubbleSpans(p, async () => null)])
      .pieces,
    [p],
  );
});

test('Keep shows the smaller bubble while it grows or shrinks, with no piece of its own for a look caught halfway', async () => {
  const small = {
      win: [0.031, 0.298, 0.216, 0.707],
      edge: [0.006, 0.228, 0.25, 0.789],
    },
    big = {
      win: [0.031, 0.2, 0.306, 0.789],
      edge: [0.006, 0.117, 0.347, 0.889],
    };
  const resize = (a, b, t0, t1) => async (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    return {
      win: a.win.map((n, i) => n + (b.win[i] - n) * k),
      edge: a.edge.map((n, i) => n + (b.edge[i] - n) * k),
    };
  };
  const shrunk = await bubbleSpans(
    { ...p, s: 0, e: 20 },
    resize(big, small, 11.3, 11.8),
  );
  assert.deepEqual(
    shrunk.map((s) => s.win),
    [big.win, small.win],
  );
  assert.ok(
    shrunk[0].e >= 11.29 && shrunk[0].e < 11.55,
    `small from where it starts shrinking (${shrunk[0].e})`,
  );
  const grown = await bubbleSpans(
    { ...p, s: 0, e: 10 },
    resize(small, big, 1.6, 2.1),
  );
  assert.deepEqual(
    grown.map((s) => s.win),
    [small.win, big.win],
  );
  assert.ok(
    grown[0].e > 1.85 && grown[0].e <= 2.15,
    `big once it's grown (${grown[0].e})`,
  );
  const ending = await bubbleSpans(
    { ...p, s: 0, e: 4 },
    resize(big, small, 3.1, 3.6),
  );
  assert.deepEqual(
    ending.map((s) => s.win),
    [big.win, small.win],
  );
  assert.ok(
    ending[0].e >= 3.09 && ending[0].e < 3.4,
    `small from ${ending[0].e}`,
  );
});

test('a tile’s still takes the bubble two looks agree on, not one look’s odd box', () => {
  const right = {
      win: [0.031, 0.298, 0.216, 0.707],
      edge: null,
      screen: [0.25, 0, 1, 1],
    },
    desk = {
      win: [0.031, 0.298, 0.216, 0.518],
      edge: null,
      screen: [0.25, 0, 1, 1],
    };
  const near = { ...right, win: [0.031, 0.298, 0.216, 0.702] };
  assert.deepEqual(
    agreedLook([
      { t: 1, got: right },
      { t: 2, got: desk },
      { t: 3, got: near },
    ]),
    { t: 1, got: right },
  );
  assert.deepEqual(
    agreedLook([
      { t: 1, got: desk },
      { t: 2, got: right },
      { t: 3, got: right },
    ]).t,
    2,
  );
  assert.equal(
    agreedLook([
      { t: 1, got: right },
      { t: 2, got: desk },
      { t: 3, got: null },
    ]),
    null,
  );
  assert.equal(agreedLook([{ t: 1, got: right }]), null);
  assert.equal(
    agreedLook([
      { t: 1, got: { win: null, edge: null, screen: [0.25, 0, 1, 1] } },
      { t: 2, got: { win: null, edge: null, screen: [0.25, 0, 1, 1] } },
    ]),
    null,
  );
});

function desk({ win = [112, 14, 310, 165], dim = false } = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  let seed = 3;
  const rnd = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const [x0, y0, x1, y1] = win;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const word = y % 7 === 3 && x % 23 < 15 && rnd() < 0.9;
      let c;
      if (dim)
        c = inside
          ? word && y > y0 + 8
            ? [60, 60, 60]
            : [252, 252, 252]
          : word
            ? [70, 70, 70]
            : [147, 147, 147];
      else if (inside)
        c =
          y < y0 + 6 ? [232, 232, 234] : word ? [90, 90, 90] : [250, 250, 250];
      else {
        const far = Math.max(x0 - x, x - x1, y0 - y, y - y1, 0);
        const shade = far < 6 ? 0.6 + far / 15 : 1;
        const n = rnd() * 8;
        c = [10 + n, (90 - y / 4) * shade + n, (150 - y / 6) * shade + n];
      }
      d.set([...c, 255], (y * W + x) * 4);
    }
  return edgesOf(d, W, H, 16 / 9);
}

test('a screen drawn a little out is pulled in to its window, clear of the wallpaper round it', () => {
  const got = screenIn(desk(), [0.3, 0.03, 1, 0.97]);
  assert.ok(got, 'moved');
  const [x0, y0, x1, y1] = got;
  assert.ok(x0 > 115 / W && x0 <= 119 / W, `left ${x0}`);
  assert.ok(y0 > 14 / H && y0 <= 17 / H, `top ${y0}`);
  assert.ok(x1 < 308 / W && x1 >= 304 / W, `right ${x1}`);
  assert.ok(y1 < 166 / H && y1 >= 163 / H, `bottom ${y1}`);
  const top = screenIn(desk({ win: [0, 9, 319, 179] }), [0.3, 0, 1, 1]);
  assert.deepEqual([top[0], top[2], top[3]], [0.3, 1, 1]);
  assert.ok(top[1] > 9 / H && top[1] <= 12 / H, `top ${top[1]}`);
  assert.equal(screenIn(desk(), [0.4, 0.15, 0.95, 0.9]), null);
  assert.equal(
    screenIn(desk({ win: [150, 40, 280, 140] }), [0.3, 0, 1, 1]),
    null,
  );
});

test('a dialog over a dimmed page keeps the whole page', () => {
  assert.equal(
    screenIn(desk({ dim: true, win: [105, 40, 290, 150] }), [0.3, 0, 1, 1]),
    null,
  );
});

test('the screen found in the frames frames a stacked piece, and cuts it where the window changes much', async () => {
  const big = {
    win: [0.03, 0.2, 0.306, 0.79],
    edge: [0.015, 0.13, 0.347, 0.87],
  };
  assert.deepEqual(
    restack(p, { ...big, screen: [0.35, 0.083, 0.975, 0.917] }).screen,
    [0.35, 0.083, 0.975, 0.917],
  );
  assert.deepEqual(
    restack(p, { win: null, edge: null, screen: [0.2, 0.1, 0.9, 0.9] }).screen,
    [0.321, 0.1, 0.9, 0.9],
  );
  assert.deepEqual(
    restack(p, { win: null, edge: null, screen: [0.6, 0.1, 0.7, 0.9] }).screen,
    p.screen,
  );
  const spans = await bubbleSpans(p, async (t) => ({
    ...big,
    screen: t < 10 ? null : [0.352, 0.083, 0.975, 0.917],
  }));
  assert.equal(spans.length, 2);
  assert.ok(Math.abs(spans[0].e - 10) < 0.2, `cut at ${spans[0].e}`);
  assert.deepEqual(
    [spans[0].screen, spans[1].screen],
    [null, [0.352, 0.083, 0.975, 0.917]],
  );
  const clip = bubbleSplit(
    { pieces: [{ ...p, s: 0, e: 60, at: 0 }], words: [] },
    [spans],
  );
  assert.deepEqual(
    clip.pieces.map((x) => [x.s, x.e, x.screen]),
    [[0, 60, [0.352, 0.083, 0.975, 0.917]]],
  );
  const small = [0.45, 0.15, 0.9, 0.85];
  const two = bubbleSplit(
    { pieces: [{ ...p, s: 0, e: 60, at: 0 }], words: [] },
    [
      await bubbleSpans(p, async (t) => ({
        ...big,
        screen: t < 10 ? null : small,
      })),
    ],
  );
  assert.deepEqual(
    two.pieces.map((x) => x.screen),
    [[0.347, 0.06, 0.984, 0.921], small],
  );
  const other = [0.36, 0.1, 0.95, 0.9];
  const zoom = await bubbleSpans(p, async (t) => ({
    ...big,
    screen: t < 20 ? null : t < 20.9 ? small : other,
  }));
  assert.deepEqual(
    zoom.map((x) => x.screen),
    [null, other],
  );
  assert.ok(Math.abs(zoom[0].e - 20.9) < 0.2, `cut at ${zoom[0].e}`);
});
