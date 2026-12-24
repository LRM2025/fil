import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canvasLook,
  linkPath,
  TINTS,
} from '../../src/backend/canvasSettings.js';

const nums = (d) => d.match(/-?[\d.]+/g).map(Number);

test('a canvas without settings gets the defaults', () => {
  const look = { bg: 'dots', color: null, links: 'curved', snap: true };
  assert.deepEqual(canvasLook({}), look);
  assert.deepEqual(canvasLook({ settings: {} }), look);
  assert.deepEqual(canvasLook(undefined), look);
});

test('known settings are kept and unknown ones fall back', () => {
  assert.deepEqual(
    canvasLook({
      settings: { bg: 'lines', color: 'blue', links: 'angled', snap: false },
    }),
    { bg: 'lines', color: 'blue', links: 'angled', snap: false },
  );
  assert.deepEqual(
    canvasLook({
      settings: { bg: 'stripes', color: 'toString', links: 'zigzag' },
    }),
    { bg: 'dots', color: null, links: 'curved', snap: true },
  );
  assert.equal(canvasLook({ settings: { color: null } }).color, null);
  for (const k of Object.keys(TINTS))
    assert.equal(canvasLook({ settings: { color: k } }).color, k);
});

test('curved links keep their shape', () => {
  assert.equal(
    linkPath([0, 0], [300, 100]),
    'M0.0 0.0C150.0 0.0 150.0 100.0 300.0 100.0',
  );
  assert.equal(
    linkPath([0, 0], [20, 60], 'curved'),
    'M0.0 0.0C48.0 0.0 -28.0 60.0 20.0 60.0',
  );
});

test('straight links are a cubic on the line, so they can still wobble', () => {
  const d = linkPath([0, 0], [300, 90], 'straight');
  assert.match(d, /^M[^C]+C[^C]+$/);
  const c = nums(d);
  assert.equal(c.length, 8);
  for (let i = 0; i < 8; i += 2)
    assert.ok(Math.abs(c[i + 1] - c[i] * 0.3) < 0.1, d);
});

test('angled links turn at halfway with rounded corners', () => {
  const d = linkPath([0, 0], [200, 100], 'angled');
  assert.equal(
    d,
    'M0.0 0.0H88.0Q100.0 0.0 100.0 12.0V88.0Q100.0 100.0 112.0 100.0H200.0',
  );
  assert.notEqual(nums(d).length, 8);
  assert.equal(
    linkPath([0, 100], [200, 0], 'angled'),
    'M0.0 100.0H88.0Q100.0 100.0 100.0 88.0V12.0Q100.0 0.0 112.0 0.0H200.0',
  );
  assert.equal(
    linkPath([0, 0], [200, 0], 'angled'),
    'M0.0 0.0H100.0V0.0H200.0',
  );
});
