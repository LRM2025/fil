import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ROLES,
  blended,
  contrastChip,
  isLargeText,
  readableColor,
} from '../../src/backend/design/a11y.js';
import { contrast } from '../../src/backend/siteCheck.js';

test('colours behind blend on the page’s white', () => {
  assert.deepEqual(blended([]), [255, 255, 255]);
  assert.deepEqual(blended(['rgb(0, 0, 0)']), [0, 0, 0]);
  assert.deepEqual(
    blended(['rgba(0, 0, 0, 0.5)']).map(Math.round),
    [128, 128, 128],
  );
  assert.deepEqual(
    blended(['rgba(0, 0, 0, 0.5)', 'rgb(255, 0, 0)']).map(Math.round),
    [128, 0, 0],
  );
});

test('large text is 24px, or 18.66px bold', () => {
  assert.ok(isLargeText(24, 400));
  assert.ok(isLargeText(19, 700));
  assert.ok(!isLargeText(19, 400));
  assert.ok(!isLargeText(16, 800));
});

test('how it’s graded', () => {
  assert.equal(
    contrastChip({ color: 'rgb(0, 0, 0)', behind: [] }).grade,
    'AAA',
  );
  assert.equal(contrastChip({ color: 'rgb(0, 0, 0)', behind: [] }).ratio, 21);
  const aa = contrastChip({
    color: 'rgb(118, 118, 118)',
    behind: ['rgb(255, 255, 255)'],
  });
  assert.equal(aa.grade, 'AA');
  assert.equal(aa.ratio, 4.5);
  const low = contrastChip({ color: 'rgb(170, 170, 170)', behind: [] });
  assert.equal(low.grade, 'Low');
  assert.equal(low.need, 4.5);
  assert.equal(
    contrastChip({ color: 'rgb(140, 140, 140)', behind: [], size: 32 }).grade,
    'AA',
  );
  assert.equal(
    contrastChip({ color: 'rgb(140, 140, 140)', behind: [], size: 14 }).grade,
    'Low',
  );
  assert.equal(
    contrastChip({ color: 'rgb(140, 140, 140)', behind: [], size: 32 }).need,
    3,
  );
});

test('it says nothing when it can’t be said', () => {
  assert.equal(
    contrastChip({ color: 'rgb(0, 0, 0)', behind: null }),
    null,
    'a picture behind',
  );
  assert.equal(
    contrastChip({ color: 'rgba(0, 0, 0, 0)', behind: [] }),
    null,
    'see-through words',
  );
  assert.equal(contrastChip({ color: 'nope', behind: [] }), null);
  assert.equal(contrastChip({ color: undefined, behind: [] }), null);
});

test('a see-through colour counts as it shows', () => {
  const half = contrastChip({ color: 'rgba(0, 0, 0, 0.5)', behind: [] });
  assert.deepEqual(half.fg, [128, 128, 128]);
  assert.equal(half.grade, 'Low');
});

test('the fix reaches AA', () => {
  const low = contrastChip({
    color: 'rgb(170, 170, 170)',
    behind: ['rgb(255, 255, 255)'],
  });
  const hex = readableColor(low);
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  assert.ok(contrast(rgb, low.bg) >= 4.5, hex);
});

test('the roles are ones ARIA has', () => {
  assert.ok(ROLES.includes('button') && ROLES.includes('navigation'));
  assert.equal(new Set(ROLES).size, ROLES.length);
});
