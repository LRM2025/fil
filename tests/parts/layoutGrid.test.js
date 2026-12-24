import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_DEFAULTS,
  cleanGrid,
  columnsOf,
  gridAt,
  gridsMeta,
  gridsOf,
  guidesMeta,
  guidesOf,
  rulerTicks,
  snapLines,
} from '../../src/backend/design/layoutGrid.js';

test('a page’s grids read and write as its fil:grid meta', () => {
  const g = gridsOf(
    'base 12 24 64 1200, tablet 8 20 32, phone 4 16 20, nonsense 1 2 3',
  );
  assert.deepEqual(g.base, { columns: 12, gutter: 24, margin: 64, max: 1200 });
  assert.deepEqual(g.tablet, { columns: 8, gutter: 20, margin: 32, max: 0 });
  assert.equal(g.nonsense, undefined);
  assert.equal(
    gridsMeta(g),
    'base 12 24 64 1200, tablet 8 20 32, phone 4 16 20',
  );
  assert.deepEqual(gridAt({}, 'phone'), GRID_DEFAULTS.phone);
  assert.deepEqual(
    cleanGrid({ columns: 99, gutter: -5, margin: 900, max: 100 }),
    { columns: 24, gutter: 0, margin: 400, max: 240 },
  );
  assert.equal(cleanGrid({ columns: 'x' }).columns, 12);
});

test('columns fill the frame between its margins, centred within the widest', () => {
  const cols = columnsOf({ columns: 4, gutter: 20, margin: 20, max: 0 }, 390);
  assert.equal(cols.length, 4);
  assert.equal(cols[0].x, 20);
  assert.equal(Math.round(cols.at(-1).x + cols.at(-1).w), 370);
  assert.ok(Math.abs(cols[1].x - (cols[0].x + cols[0].w + 20)) < 1e-9);
  const wide = columnsOf(
    { columns: 12, gutter: 24, margin: 64, max: 1200 },
    1440,
  );
  assert.equal(wide[0].x, 120);
  assert.equal(Math.round(wide.at(-1).x + wide.at(-1).w), 1320);
});

test('guides read and write as its fil:guides meta, each breakpoint its own', () => {
  const g = guidesOf('base x120 x1320 y640.5, phone x20 junk, large');
  assert.deepEqual(g.base, [
    { axis: 'x', at: 120 },
    { axis: 'x', at: 1320 },
    { axis: 'y', at: 640.5 },
  ]);
  assert.deepEqual(g.phone, [{ axis: 'x', at: 20 }]);
  assert.equal(g.large, undefined);
  assert.equal(guidesMeta(g), 'base x120 x1320 y640.5, phone x20');
  assert.equal(guidesMeta({ base: [] }), '');
});

test('layers snap to the columns’ edges and the guides', () => {
  const s = snapLines({
    grid: { columns: 2, gutter: 20, margin: 40, max: 0 },
    guides: [{ axis: 'y', at: 300 }],
    width: 400,
    height: 800,
  });
  assert.deepEqual(
    s.xs.map((x) => x.v),
    [40, 190, 210, 360],
  );
  assert.deepEqual(s.xs[0].r, [40, 0, 0, 800]);
  assert.deepEqual(s.ys, [{ v: 300, r: [0, 300, 400, 0] }]);
  assert.deepEqual(snapLines({ width: 400, height: 800 }), { xs: [], ys: [] });
});

test('a ruler labels round numbers far enough apart to read', () => {
  const { step, ticks } = rulerTicks(0, 1440, 0.5);
  assert.equal(step, 200);
  assert.deepEqual(ticks.slice(0, 3), [0, 200, 400]);
  assert.equal(rulerTicks(-30, 100, 4).step, 20);
  assert.ok(rulerTicks(0, 1e9, 0.0001).ticks.length <= 400);
});
