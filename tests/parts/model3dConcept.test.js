import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import {
  alikeOf,
  backgroundOf,
  compareShapes,
  figureMask,
  figuresOf,
  normalShape,
  viewLine,
  viewNames,
  widthsOf,
} from '../../src/backend/model3d/concept.js';
import { applyOps } from '../../src/backend/model3d/scene.js';
import { cleanAgentOps } from '../../server/model3d.js';
import {
  model3dEditorText,
  model3dOfReply,
  model3dRules,
  VIEW_FILES,
} from '../../server/model3dChat.js';

const BG = [205, 205, 203];
function picture(w, h, rects, bg = BG) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) px.set([...bg, 255], p * 4);
  for (const [x0, y0, x1, y1, c] of rects)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) px.set([...c, 255], (y * w + x) * 4);
  return px;
}
const BLUE = [40, 70, 160];
const GREY = [120, 120, 124];
const RED = [170, 30, 30];
const tpose = (cx, y, s, c = GREY, arms = 0.9) => [
  [cx - s * 0.06, y, cx + s * 0.06, y + s * 0.13, c],
  [
    Math.round(cx - (s * arms) / 2),
    y + Math.round(s * 0.16),
    Math.round(cx + (s * arms) / 2),
    y + Math.round(s * 0.22),
    c,
  ],
  [
    cx - Math.round(s * 0.12),
    y + Math.round(s * 0.13),
    cx + Math.round(s * 0.12),
    y + Math.round(s * 0.55),
    c,
  ],
  [
    cx - Math.round(s * 0.11),
    y + Math.round(s * 0.55),
    cx - Math.round(s * 0.02),
    y + s,
    c,
  ],
  [
    cx + Math.round(s * 0.02),
    y + Math.round(s * 0.55),
    cx + Math.round(s * 0.11),
    y + s,
    c,
  ],
];
const profile = (cx, y, s, c = GREY) => [
  [
    cx - Math.round(s * 0.06),
    y,
    cx + Math.round(s * 0.06),
    y + Math.round(s * 0.13),
    c,
  ],
  [
    cx - Math.round(s * 0.08),
    y + Math.round(s * 0.13),
    cx + Math.round(s * 0.08),
    y + s,
    c,
  ],
];

test('a plain border is the background; a busy one or a see-through one says so', () => {
  assert.deepEqual(
    backgroundOf(picture(60, 40, [[20, 10, 40, 30, BLUE]]), 60, 40),
    BG,
  );
  assert.equal(
    backgroundOf(picture(60, 40, [[0, 0, 60, 20, BLUE]]), 60, 40),
    null,
  );
  const clear = new Uint8ClampedArray(60 * 40 * 4);
  assert.deepEqual(backgroundOf(clear, 60, 40), [-1, -1, -1]);
});

test('a turnaround’s three views are found left to right, a label under one left out, a white shirt on white kept', () => {
  const w = 900,
    h = 400;
  const shirt = [205, 205, 203];
  const rects = [
    ...tpose(150, 40, 300, BLUE),
    [140, 120, 160, 160, shirt],
    ...profile(450, 40, 300),
    ...tpose(750, 40, 300),
    [700, 372, 800, 384, [20, 20, 20]],
  ];
  const px = picture(w, h, rects);
  const mask = figureMask(px, w, h, backgroundOf(px, w, h));
  assert.equal(
    mask[130 * w + 150],
    1,
    'the shirt inside the figure stays figure',
  );
  assert.equal(mask[5 * w + 5], 0);
  const figs = figuresOf(mask, w, h);
  assert.equal(figs.length, 3);
  assert.deepEqual(viewNames(figs.length), ['front', 'right', 'back']);
  assert.equal(figs[0].x0, 15);
  assert.equal(figs[0].x1, 285);
  assert.equal(figs[0].y0, 40);
  assert.equal(figs[0].y1, 340);
  assert.equal(figs[2].y1, 340);
  assert.ok(figs[1].x1 - figs[1].x0 < 60, 'the profile is narrow');
});

test('a pale figure close to the background stays whole, and a soft vignette is still background', () => {
  const w = 300,
    h = 300;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = Math.round(
        216 - (16 * Math.max(Math.abs(x - 150), Math.abs(y - 150))) / 150,
      );
      px.set([v, v, v, 255], (y * w + x) * 4);
    }
  for (let y = 60; y < 260; y++)
    for (let x = 110; x < 190; x++)
      px.set([236, 234, 236, 255], (y * w + x) * 4);
  const mask = figureMask(px, w, h, backgroundOf(px, w, h));
  assert.equal(mask[150 * w + 150], 1, 'the robe is figure');
  assert.equal(mask[61 * w + 111], 1, 'its edge too');
  assert.equal(
    mask[150 * w + 60],
    0,
    'the vignette near the middle is background',
  );
  const figs = figuresOf(mask, w, h);
  assert.equal(figs.length, 1);
  assert.deepEqual(
    [figs[0].x0, figs[0].x1, figs[0].y0, figs[0].y1],
    [110, 190, 60, 260],
  );
});

test('a face close-up beside the views is left out, and four views are named as Fil’s turnarounds draw them', () => {
  const w = 1200,
    h = 400;
  const rects = [
    ...tpose(130, 40, 300),
    ...profile(400, 40, 300),
    ...tpose(650, 40, 300),
    ...profile(900, 40, 300),
    [1080, 60, 1160, 150, GREY],
  ];
  const px = picture(w, h, rects);
  const figs = figuresOf(figureMask(px, w, h, backgroundOf(px, w, h)), w, h);
  assert.equal(figs.length, 4);
  assert.deepEqual(viewNames(4), ['front', 'right', 'back', 'left']);
  assert.deepEqual(viewNames(1), ['front']);
  assert.deepEqual(viewNames(2), ['front', 'back']);
});

test('the same outline is alike; arms out against arms down is not, and says where', () => {
  const w = 400,
    h = 400;
  const shapeOf = (rects) => {
    const px = picture(w, h, rects);
    const mask = figureMask(px, w, h, backgroundOf(px, w, h));
    const [f] = figuresOf(mask, w, h);
    return normalShape(mask, w, f, px);
  };
  const a = shapeOf(tpose(200, 40, 300, BLUE));
  const b = shapeOf(tpose(200, 40, 300, BLUE));
  assert.equal(alikeOf(a, b), 1);
  assert.deepEqual(compareShapes(a, b, { body: true }).words, []);
  const c = shapeOf(tpose(200, 40, 300, BLUE, 0.3));
  const out = compareShapes(a, c, { body: true });
  assert.ok(out.alike < 0.7, `alike ${out.alike}`);
  assert.match(out.words[0], /narrower about the (shoulders|face and neck)/);
  const wa = widthsOf(a);
  assert.ok(Math.abs(wa[2] - 0.9) < 0.05, `arm span ${wa[2]}`);
  assert.match(
    viewLine('front', out),
    /^front, \d+% alike: the model is narrower/,
  );
});

test('a colour the concept has and the model hasn’t is named, with both colours', () => {
  const w = 400,
    h = 400;
  const shapeOf = (rects) => {
    const px = picture(w, h, rects);
    const mask = figureMask(px, w, h, backgroundOf(px, w, h));
    const [f] = figuresOf(mask, w, h);
    return normalShape(mask, w, f, px);
  };
  const scarf = (c) => [...tpose(200, 40, 300), [170, 79, 230, 100, c]];
  const out = compareShapes(shapeOf(scarf(RED)), shapeOf(scarf(GREY)), {
    body: true,
  });
  assert.ok(
    out.words.some((x) =>
      /about the (face and neck|shoulders) the concept has red \(#[0-9a-f]{6}\) and the model doesn't/.test(
        x,
      ),
    ),
    out.words.join(' | '),
  );
  const back = compareShapes(shapeOf(scarf(GREY)), shapeOf(scarf(BLUE)), {
    body: true,
  });
  assert.ok(
    back.words.some((x) =>
      /the model has blue \(#[0-9a-f]{6}\) and the concept doesn't/.test(x),
    ),
    back.words.join(' | '),
  );
  const same = compareShapes(
    shapeOf(tpose(200, 40, 300, [120, 120, 120])),
    shapeOf(tpose(200, 40, 300, [140, 140, 140])),
    { body: true },
  );
  assert.deepEqual(same.words, []);
});

test('pinning a concept is one step to undo, kept beside the model; null takes it off', () => {
  const root = new Group();
  root.userData.fil = { look: { a: 1 } };
  const step = applyOps({ root }, [
    {
      t: 'reference',
      ref: {
        src: 'facet:asset/abc',
        name: 'Hero turnaround.png',
        corner: false,
      },
    },
  ]);
  assert.equal(step.count, 1);
  assert.deepEqual(root.userData.fil.reference, {
    src: 'facet:asset/abc',
    name: 'Hero turnaround.png',
    corner: false,
  });
  assert.deepEqual(root.userData.fil.look, { a: 1 });
  step.undo();
  assert.equal(root.userData.fil.reference, undefined);
  step.redo();
  applyOps({ root }, [{ t: 'reference', ref: null }]);
  assert.equal(root.userData.fil.reference, undefined);
});

test('the agent pins the picture sent, one by name, or none; the reply carries it, and print_check too', () => {
  const ids = new Set(['p1']);
  assert.deepEqual(
    cleanAgentOps([{ op: 'reference', picture: 'attached' }], ids).reference,
    { picture: 'attached' },
  );
  assert.deepEqual(
    cleanAgentOps(
      [{ op: 'reference', picture: 'Hero sheet', corner: false }],
      ids,
    ).reference,
    { picture: 'Hero sheet', corner: false },
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'reference', picture: 'none' }], ids).reference,
    { picture: 'none' },
  );
  assert.deepEqual(
    cleanAgentOps([{ op: 'reference', corner: true }], ids).reference,
    { corner: true },
  );
  assert.equal(cleanAgentOps([{ op: 'reference' }], ids).reference, undefined);
  const e = model3dOfReply(
    {
      to: 1,
      summary: 'Pinned',
      commands: JSON.stringify([
        { op: 'reference', picture: 'attached' },
        { op: 'print_check', height: 120 },
      ]),
      code: [],
    },
    { node: 'n', ids },
  );
  assert.deepEqual(e.reference, { picture: 'attached' });
  assert.equal(e.printCheck.height, 120);
});

test('the review is the fifth picture a check sends, and the agent is told what it is and how to work from it', () => {
  assert.deepEqual(VIEW_FILES.slice(0, 5), [
    'view.jpg',
    'view2.jpg',
    'view3.jpg',
    'front.jpg',
    'review.jpg',
  ]);
  const text = model3dEditorText({
    n: { name: 'Hero' },
    k: 3,
    scene: { parts: [] },
    shown: ['view', 'view2', 'view3', 'front', 'review'],
    check: 1,
  });
  assert.match(
    text,
    /5\) the concept it's matched against: its views in the top row/,
  );
  const rules = model3dRules();
  assert.match(rules, /\{"op":"reference","picture":"attached"\}/);
  assert.match(rules, /the biggest difference first/);
});
