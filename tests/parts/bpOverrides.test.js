import test from 'node:test';
import assert from 'node:assert/strict';
import {
  overridesAt,
  overrideMarks,
  resetAt,
  overriddenAt,
  hiddenAtBp,
  clearDisplayRules,
} from '../../src/backend/design/bpOverrides.js';
import { buildSheet, parseSheet } from '../../src/backend/design/cssValues.js';

test('breakpoint overrides are found and reset from any breakpoint', () => {
  const css = buildSheet({
    wide: {},
    tablet: {
      'fd-a': { 'font-size': '40px', 'padding-top': '8px' },
      'fd-b': { color: 'red' },
    },
    phone: { 'fd-a': { 'font-size': '32px' } },
  });
  const sheet = parseSheet(css);
  assert.deepEqual(overridesAt(sheet, ['fd-a'], 'tablet'), [
    ['font-size', '40px'],
    ['padding-top', '8px'],
  ]);
  assert.deepEqual(
    overrideMarks(sheet, ['fd-a'], ['font-size'], 'base').map((m) => [
      m.id,
      m.vals,
    ]),
    [
      ['tablet', [['font-size', '40px']]],
      ['phone', [['font-size', '32px']]],
    ],
  );
  assert.deepEqual(
    overrideMarks(sheet, ['fd-a'], ['font-size'], 'tablet').map((m) => m.id),
    ['phone'],
  );
  assert.deepEqual(overrideMarks(sheet, ['fd-a'], ['color'], 'base'), []);
  assert.deepEqual(overriddenAt(sheet, ['fd-a']), ['tablet', 'phone']);
  assert.deepEqual(overriddenAt(sheet, ['fd-b']), ['tablet']);
  assert.deepEqual(overriddenAt(sheet, [null]), []);

  const one = resetAt(sheet, ['fd-a'], 'tablet', ['font-size']);
  assert.deepEqual(one.tablet['fd-a'], { 'padding-top': '8px' });
  assert.deepEqual(one.phone['fd-a'], { 'font-size': '32px' });
  assert.equal(sheet.tablet['fd-a']['font-size'], '40px');
  const all = resetAt(sheet, ['fd-a'], 'tablet');
  assert.equal(all.tablet['fd-a'], undefined);
  assert.deepEqual(all.tablet['fd-b'], { color: 'red' });
  assert.ok(!/fd-a \{ font-size: 40px/.test(buildSheet(all)));
  assert.equal(resetAt(sheet, ['fd-b'], 'phone'), null);
  assert.equal(resetAt(sheet, ['fd-a'], 'tablet', ['color']), null);
});

test('a layer hidden at one size: its own rule, then what wider sizes hand down', () => {
  const sheet = parseSheet(
    buildSheet({
      wide: {},
      tablet: { 'fd-a': { display: 'none' } },
      phone: { 'fd-b': { display: 'none' }, 'fd-c': { display: 'flex' } },
    }),
  );
  assert.equal(hiddenAtBp(sheet, ['fd-b'], 'phone'), true);
  assert.equal(hiddenAtBp(sheet, ['fd-b'], 'tablet'), false);
  assert.equal(hiddenAtBp(sheet, ['fd-b'], 'base'), false);
  assert.equal(hiddenAtBp(sheet, ['fd-a'], 'phone'), true);
  assert.equal(hiddenAtBp(sheet, ['fd-a'], 'base'), false);
  assert.equal(hiddenAtBp(sheet, ['fd-c'], 'base', true), true);
  assert.equal(hiddenAtBp(sheet, ['fd-c'], 'tablet', true), true);
  assert.equal(hiddenAtBp(sheet, ['fd-c'], 'phone', true), false);
  assert.equal(hiddenAtBp(sheet, [null], 'phone', true), true);
  assert.equal(hiddenAtBp(null, ['fd-a'], 'phone'), false);
});

test('every size clears each display rule and leaves the rest', () => {
  const sheet = parseSheet(
    buildSheet({
      wide: {},
      tablet: { 'fd-a': { display: 'none', color: 'red' } },
      phone: { 'fd-a': { display: 'flex' } },
    }),
  );
  const model = clearDisplayRules(sheet, ['fd-a']);
  assert.deepEqual(model.tablet['fd-a'], { color: 'red' });
  assert.equal(model.phone['fd-a'], undefined);
  assert.equal(
    clearDisplayRules(
      parseSheet(buildSheet({ wide: {}, phone: { 'fd-a': { color: 'red' } } })),
      ['fd-a'],
    ),
    null,
  );
});
