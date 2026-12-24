import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boxOnCanvas,
  filterCanvas,
  filterSteps,
  giveCanvas,
  layerRegion,
  stepsReach,
  takeCanvas,
} from '../../src/backend/canvasFilter.js';
import { EFFECTS, cssOf, newEffect } from '../../src/backend/effects.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-3, `${a} is near ${b}`);
const through = ({ matrix: m }, [r, g, b]) =>
  [0, 4, 8].map((i) => m[i] * r + m[i + 1] * g + m[i + 2] * b + m[i + 3]);

test('every effect a filter can write, a canvas with none can make', () => {
  for (const def of EFFECTS.filter((e) => e.css)) {
    const css = cssOf([newEffect(def.id)], { pixels: false });
    assert.ok(css, def.id);
    assert.ok(filterSteps(css).length, def.id);
  }
});

test('blur and shadows come out in the filter’s order and lengths', () => {
  const css = cssOf(
    [
      { t: 'blur', b: 10 },
      { t: 'drop_shadow', x: 4, y: 20, b: 6, c: '#ff0000', o: 50 },
      { t: 'glow', c: '#00ffff', b: 26, o: 100 },
    ],
    { k: 0.5 },
  );
  assert.deepEqual(filterSteps(css), [
    { blur: 5 },
    { x: 2, y: 10, blur: 3, colour: 'rgba(255, 0, 0, 0.5)' },
    { x: 0, y: 0, blur: 13, colour: 'rgba(0, 255, 255, 1)' },
  ]);
});

test('a layer’s shadow turns and flips with it, as the filter’s does', () => {
  const [st] = filterSteps(
    cssOf([{ t: 'drop_shadow', x: 0, y: 10, b: 0, c: '#000000', o: 100 }], {
      rot: 90,
      flipY: true,
    }),
  );
  close(st.x, 10);
  close(st.y, 0);
});

test('an outline is four sharp shadows', () => {
  const steps = filterSteps(cssOf([{ t: 'outline', c: '#ffffff', s: 3 }]));
  assert.deepEqual(
    steps.map((s) => [s.x, s.y, s.blur]),
    [
      [3, 0, 0],
      [-3, 0, 0],
      [0, 3, 0],
      [0, -3, 0],
    ],
  );
});

test('colours work out as a CSS filter’s do', () => {
  const one = (css, rgb) => through(filterSteps(css)[0], rgb);
  assert.deepEqual(
    one('brightness(150%)', [0.2, 0.4, 0.8]).map((v) => +v.toFixed(3)),
    [0.3, 0.6, 1.2],
  );
  assert.deepEqual(
    one('contrast(200%)', [0.25, 0.5, 0.75]).map((v) => +v.toFixed(3)),
    [0, 0.5, 1],
  );
  assert.deepEqual(
    one('invert(100%)', [0.2, 0.5, 1]).map((v) => +v.toFixed(3)),
    [0.8, 0.5, 0],
  );
  assert.deepEqual(
    one('invert(50%)', [0.2, 0.5, 1]).map((v) => +v.toFixed(3)),
    [0.5, 0.5, 0.5],
  );
  for (const v of one('grayscale(100%)', [1, 0, 0])) close(v, 0.2126);
  for (const v of one('saturate(0%)', [1, 0, 0])) close(v, 0.213);
  for (const css of [
    'brightness(100%)',
    'contrast(100%)',
    'saturate(100%)',
    'hue-rotate(0deg)',
    'grayscale(0%)',
    'sepia(0%)',
    'invert(0%)',
  ]) {
    one(css, [0.2, 0.4, 0.8]).forEach((v, i) => close(v, [0.2, 0.4, 0.8][i]));
  }
  one('hue-rotate(360deg)', [0.2, 0.4, 0.8]).forEach((v, i) =>
    close(v, [0.2, 0.4, 0.8][i]),
  );
});

test('a filter it doesn’t know, or none, makes nothing', () => {
  assert.deepEqual(filterSteps(''), []);
  assert.deepEqual(filterSteps(null), []);
  assert.deepEqual(filterSteps('url(#x)'), []);
});

test('how far effects reach adds up, since each works on what the last made', () => {
  assert.equal(stepsReach(filterSteps('blur(10px)')), 30);
  assert.equal(stepsReach(filterSteps('brightness(150%)')), 0);
  assert.equal(
    stepsReach(
      filterSteps('blur(10px) drop-shadow(3px 4px 2px rgba(0, 0, 0, 1))'),
    ),
    30 + 5 + 6,
  );
});

test('a layer’s canvas holds what can show, and no more', () => {
  assert.deepEqual(
    layerRegion({ x: 100, y: 100, w: 50, h: 20 }, 10, 800, 500),
    { x: 90, y: 90, w: 70, h: 40 },
  );
  assert.deepEqual(
    layerRegion({ x: -500, y: 400, w: 1000, h: 500 }, 10, 800, 500),
    { x: -10, y: 390, w: 520, h: 120 },
  );
  assert.deepEqual(layerRegion({ x: -40, y: 0, w: 30, h: 30 }, 20, 800, 500), {
    x: -20,
    y: -20,
    w: 30,
    h: 70,
  });
  assert.equal(layerRegion({ x: -40, y: 0, w: 30, h: 30 }, 5, 800, 500), null);
  assert.equal(layerRegion({ x: 900, y: 0, w: 30, h: 30 }, 5, 800, 500), null);
  assert.equal(layerRegion({ x: 0, y: -90, w: 30, h: 30 }, 5, 800, 500), null);
  assert.deepEqual(
    layerRegion({ x: 0, y: 0, w: 4096, h: 4096 }, 30, 4096, 4096),
    { x: 0, y: 0, w: 4096, h: 4096 },
  );
});

test('a blur after a shadow doesn’t shadow it a second time', () => {
  const drawn = [];
  const canvas = () => {
    const c = { width: 8, height: 8 };
    const ctx = {
      canvas: c,
      shadowColor: 'transparent',
      save() {},
      restore() {},
      setTransform() {},
      clearRect() {},
      putImageData() {},
      getImageData: () => ({ data: new Uint8ClampedArray(8 * 8 * 4) }),
      drawImage() {
        drawn.push(ctx.shadowColor);
      },
    };
    c.getContext = () => ctx;
    return c;
  };
  const had = globalThis.document;
  globalThis.document = { createElement: canvas };
  try {
    const out = filterCanvas(
      canvas(),
      filterSteps(
        'drop-shadow(18px 10px 10px rgba(0, 255, 96, 0.9)) blur(2px)',
      ),
    );
    assert.ok(out);
  } finally {
    globalThis.document = had;
  }
  assert.equal(
    drawn.filter((s) => s !== 'transparent').length,
    1,
    drawn.join(' | '),
  );
});

test('an amount can be a number or a percentage, and a turn is degrees', () => {
  const [a] = filterSteps('saturate(1.25)');
  const [b] = filterSteps('saturate(125%)');
  assert.deepEqual(a.matrix, b.matrix);
  assert.deepEqual(
    filterSteps('blur(4px) saturate(1.25)').map((s) =>
      s.matrix ? 'colour' : s.blur,
    ),
    [4, 'colour'],
  );
  through(filterSteps('hue-rotate(360deg)')[0], [0.2, 0.4, 0.8]).forEach(
    (v, i) => close(v, [0.2, 0.4, 0.8][i]),
  );
});

test('a layer’s box on the canvas allows for how it’s scaled and turned', () => {
  assert.deepEqual(
    boxOnCanvas({ x: 10, y: 20, w: 30, h: 40 }, 0, {
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 5,
      f: 6,
    }),
    { x: 25, y: 46, w: 60, h: 80 },
  );
  assert.deepEqual(
    boxOnCanvas({ x: 10, y: 20, w: 30, h: 40 }, 5, {
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      e: 0,
      f: 0,
    }),
    { x: 5, y: 15, w: 40, h: 50 },
  );
  const r = boxOnCanvas({ x: 0, y: 0, w: 30, h: 10 }, 0, {
    a: 0,
    b: 1,
    c: -1,
    d: 0,
    e: 0,
    f: 0,
  });
  assert.deepEqual([r.x, r.y, r.w, r.h], [-10, 0, 10, 30]);
});

test('a glow as wide as the picture doesn’t make its canvas many times the size', () => {
  const r = layerRegion({ x: 0, y: 0, w: 800, h: 500 }, 3000, 800, 500);
  assert.deepEqual(r, { x: -200, y: -200, w: 1200, h: 900 });
});

test('a video’s canvases are used again, and a large one’s memory let go of', () => {
  const made = [];
  const had = globalThis.document;
  globalThis.document = {
    createElement: () => {
      const ctx = {
        resets: 0,
        reset() {
          ctx.resets += 1;
        },
      };
      const c = { width: 0, height: 0, getContext: () => ctx };
      made.push(c);
      return c;
    },
  };
  try {
    for (let i = 0; i < 6; i++) takeCanvas(1, 1);
    made.length = 0;
    const a = takeCanvas(100, 50);
    giveCanvas(a);
    const b = takeCanvas(100, 50);
    assert.equal(b, a);
    assert.equal(made.length, 1);
    assert.equal(b.getContext().resets, 1);
    const big = takeCanvas(8000, 8000);
    giveCanvas(big);
    assert.deepEqual([big.width, big.height], [0, 0]);
    giveCanvas(b);
  } finally {
    globalThis.document = had;
  }
});
