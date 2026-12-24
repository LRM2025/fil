import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURSORS,
  CURSOR_STYLES,
  CURSOR_COLOURS,
  COLOUR_NAMES,
  colourOf,
  cursorLook,
  cursorSvg,
  drawCursor,
  styleOf,
  takesColour,
} from '../../src/backend/video/cursors.js';
import {
  SCREEN_LOOK,
  fxOf,
  pressAt,
} from '../../src/backend/video/screenFx.js';

test('a new screen take’s cursor is the Mac’s, three times its size', () => {
  assert.equal(SCREEN_LOOK.cz, 3);
  const fx = fxOf({ rec: 'screen' });
  assert.equal(fx.cz, 3);
  assert.equal(fx.cst, 'mac');
  assert.equal(fxOf({ rec: 'screen', cz: 1.5, cst: 'touch' }).cst, 'touch');
  assert.equal(fxOf({ rec: 'screen', cst: 'nope' }).cst, 'mac');
  assert.equal(fxOf({ rec: 'screen', cz: 99 }).cz, 5);
});

test('the Mac’s cursors: a black arrow with a white edge, white hands with a black edge', () => {
  const arrow = cursorLook('arrow');
  assert.deepEqual(
    arrow.layers.map((l) => l.fill || l.stroke),
    ['#ffffff', '#000000'],
  );
  const hand = cursorLook('pointer');
  assert.deepEqual(
    hand.layers.slice(0, 2).map((l) => l.fill || l.stroke),
    ['#000000', '#ffffff'],
  );
  assert.ok(hand.layers[2]?.d, 'its creases');
  for (const name of Object.keys(CURSORS))
    assert.ok(cursorLook(name).layers.length >= 2, name);
  assert.equal(cursorLook('wat').hot, CURSORS.arrow.hot);
});

test('every style draws every shape, a colour only where it takes one', () => {
  assert.equal(CURSOR_STYLES[0][0], 'mac');
  assert.equal(CURSOR_COLOURS.length, COLOUR_NAMES.length);
  for (const [id] of CURSOR_STYLES)
    for (const name of Object.keys(CURSORS)) {
      const svg = cursorSvg(name, 32, id, '#ff453a');
      assert.match(svg, /^<svg[^>]+viewBox="0 0 32 32"/, `${id} ${name}`);
      assert.equal(
        svg.includes('#ff453a'),
        takesColour(id),
        `${id} ${name} colour`,
      );
    }
  assert.equal(cursorLook('arrow', 'white').layers[1].fill, '#ffffff');
  assert.notEqual(
    cursorLook('arrow', 'classic').layers[0].d,
    cursorLook('arrow').layers[0].d,
  );
  assert.equal(cursorLook('arrow', 'windows').layers[1].fill, '#ffffff');
  for (const s of ['touch', 'dot', 'ring'])
    assert.ok(cursorLook('text', s).round, s);
  assert.equal(
    cursorLook('pointer', 'pointer', '#ffffff').layers[0].stroke,
    '#111111',
  );
  assert.equal(styleOf('wat'), 'mac');
  assert.equal(colourOf('red'), CURSOR_COLOURS[0]);
  assert.equal(colourOf('#BF5AF2'), '#bf5af2');
  assert.match(
    cursorSvg('arrow', 36, 'mac', null, true),
    /viewBox="-3\.8 -0\.7 26 26"/,
  );
});

test('drawing a cursor: its edge under it, at its size round its hot spot', () => {
  globalThis.Path2D ||= class {
    constructor(d) {
      this.d = d;
    }
    arc() {}
  };
  const calls = [];
  const ctx = new Proxy(
    { getTransform: () => ({ a: 2, b: 0 }) },
    {
      get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])),
      set: (o, k, v) => {
        calls.push(['=' + String(k), v]);
        return true;
      },
    },
  );
  drawCursor(ctx, 'pointer', 100, 50, 2, 1);
  const order = calls
    .map((c) => c[0])
    .filter((k) => k === 'fill' || k === 'stroke');
  assert.deepEqual(
    order.slice(0, 2),
    ['stroke', 'fill'],
    'edge first, then the hand',
  );
  assert.ok(
    calls.some((c) => c[0] === 'scale' && Math.abs(c[1] - 2 * 0.72) < 1e-9),
    'a hand drawn at the Mac’s size',
  );
  calls.length = 0;
  drawCursor(ctx, 'arrow', 0, 0, 1, 1, { style: 'touch', press: 1 });
  assert.ok(
    calls.some((c) => c[0] === 'scale' && Math.abs(c[1] - 0.8) < 1e-9),
    'a touch pressed in',
  );
});

test('a touch presses in as it clicks, then lets go', () => {
  const data = {
    v: 1,
    w: 100,
    h: 100,
    pts: [0, 0, 0, 1000, 10, 10],
    shapes: [],
    clicks: [[500, 10, 10, 0]],
    ups: [],
  };
  assert.equal(pressAt(data, 0.4), 0);
  assert.ok(pressAt(data, 0.53) > 0.4);
  assert.ok(pressAt(data, 0.56) > 0.99);
  assert.ok(pressAt(data, 0.7) < 1 && pressAt(data, 0.7) > 0);
  assert.equal(pressAt(data, 0.9), 0);
});
