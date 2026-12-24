import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  featuresCss,
  featuresText,
  gradientTextStyles,
  hasNumeric,
  numberStyle,
  plainTextStyles,
  trimOf,
  trimStyles,
  withNumberStyle,
  withNumeric,
} from '../../src/backend/design/typeDetails.js';

test('numbers’ words go on and off together', () => {
  assert.equal(withNumeric('', 'slashed-zero', true), 'slashed-zero');
  assert.equal(
    withNumeric('tabular-nums', 'slashed-zero', true),
    'tabular-nums slashed-zero',
  );
  assert.equal(
    withNumeric('tabular-nums slashed-zero', 'slashed-zero', false),
    'tabular-nums',
  );
  assert.equal(withNumeric('slashed-zero', 'slashed-zero', false), '');
  assert.equal(
    withNumeric('stacked-fractions', 'diagonal-fractions', true),
    'diagonal-fractions',
  );
  assert.ok(hasNumeric('tabular-nums slashed-zero', 'slashed-zero'));
  assert.ok(!hasNumeric('normal', 'normal'));
});

test('the Numbers choice keeps the other words', () => {
  assert.equal(numberStyle('normal'), 'normal');
  assert.equal(numberStyle('slashed-zero tabular-nums'), 'tabular-nums');
  assert.equal(numberStyle('oldstyle-nums'), 'oldstyle-nums');
  assert.equal(
    withNumberStyle('slashed-zero tabular-nums', 'oldstyle-nums'),
    'slashed-zero oldstyle-nums',
  );
  assert.equal(withNumberStyle('tabular-nums', 'normal'), '');
});

test('a trim’s CSS, and reading it back', () => {
  assert.deepEqual(trimStyles('cap'), {
    'text-box-trim': 'trim-both',
    'text-box-edge': 'cap alphabetic',
  });
  assert.deepEqual(trimStyles('ex'), {
    'text-box-trim': 'trim-both',
    'text-box-edge': 'ex alphabetic',
  });
  assert.deepEqual(trimStyles('none'), {
    'text-box-trim': '',
    'text-box-edge': '',
  });
  assert.equal(trimOf('trim-both', 'cap alphabetic'), 'cap');
  assert.equal(trimOf('trim-both', 'ex alphabetic'), 'ex');
  assert.equal(trimOf('none', 'leading'), 'none');
  assert.equal(trimOf('', ''), 'none');
});

test('gradient words and back', () => {
  const g = gradientTextStyles('linear-gradient(90deg, red, blue)');
  assert.equal(g['background-image'], 'linear-gradient(90deg, red, blue)');
  assert.equal(g['background-clip'], 'text');
  assert.equal(g['-webkit-background-clip'], 'text');
  assert.equal(g.color, 'transparent');
  assert.equal(g['text-box-trim'], '');
  assert.equal(g['text-box-edge'], '');
  const p = plainTextStyles('#111');
  assert.equal(p.color, '#111');
  for (const k of [
    'background-image',
    'background-clip',
    '-webkit-background-clip',
  ])
    assert.equal(p[k], '');
});

test('features as typed, and as CSS', () => {
  assert.equal(featuresCss('ss01 cv11'), '"ss01", "cv11"');
  assert.equal(featuresCss('"ss01", ss01, toolong, tnum'), '"ss01", "tnum"');
  assert.equal(featuresCss('<x>; bad'), '');
  assert.equal(featuresText('"ss01", "cv11"'), 'ss01 cv11');
  assert.equal(featuresText('"ss01" 1, "cv11" off, \'kern\' on'), 'ss01 kern');
  assert.equal(featuresText('normal'), '');
});
