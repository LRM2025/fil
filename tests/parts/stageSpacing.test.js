import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paddingBands,
  paddingChange,
  dragged,
  trackEdges,
  resizedTracks,
} from '../../src/backend/design/stageSpacing.js';

test('padding bands sit inside the frame, each growing inward', () => {
  const b = paddingBands({ rect: [10, 20, 100, 200], pad: [4, 8, 12, 16] });
  assert.deepEqual(
    b.map((x) => [x.key, x.rect, x.sign]),
    [
      ['pad-top', [10, 20, 100, 4], 1],
      ['pad-right', [102, 20, 8, 200], -1],
      ['pad-bottom', [10, 208, 100, 12], -1],
      ['pad-left', [10, 20, 16, 200], 1],
    ],
  );
  assert.deepEqual(paddingBands(null), []);
});

test('a drag changes its side, with Shift its opposite too, with Alt all four', () => {
  assert.deepEqual(paddingChange('padding-top', 12), { 'padding-top': '12px' });
  assert.deepEqual(paddingChange('padding-left', 12, { both: true }), {
    'padding-left': '12px',
    'padding-right': '12px',
  });
  assert.deepEqual(
    Object.keys(paddingChange('padding-top', 12, { all: true })).length,
    4,
  );
});

test('a value stays whole, and never under nothing', () => {
  assert.equal(dragged(10, 2.6), 13);
  assert.equal(dragged(10, -40), 0);
});

test('a grid’s lines sit in the gaps between its columns', () => {
  assert.deepEqual(trackEdges(100, [200, 200, 200], 24), [
    { i: 0, x: 300, mid: 312 },
    { i: 1, x: 524, mid: 536 },
  ]);
  assert.deepEqual(trackEdges(0, [100], 10), []);
});

test('columns trade room and stay fractions, so the grid still fills its width', () => {
  assert.equal(resizedTracks([200, 200, 200], 0, 100), '3fr 1fr 2fr');
  assert.equal(
    resizedTracks([100, 100], 0, 500),
    '7.33fr 1fr'.replace('7.33', String(Math.round((176 / 24) * 100) / 100)),
  );
  assert.equal(resizedTracks([100, 100], 5, 10), null);
});
