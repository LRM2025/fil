import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MASK_LONG,
  dabsAlong,
  maskSize,
  maskValue,
} from '../../src/backend/layerMasks.js';

test('a mask pixel shows by its lightness and its alpha', () => {
  assert.equal(maskValue(255, 255, 255, 255), 255);
  assert.equal(maskValue(0, 0, 0, 255), 0);
  assert.equal(maskValue(255, 255, 255, 0), 0);
  assert.equal(maskValue(255, 255, 255, 128), 128);
  assert.equal(maskValue(128, 128, 128, 255), 128);
});

test('a new mask is made to its frame’s shape', () => {
  assert.deepEqual(maskSize(800, 400), [MASK_LONG, MASK_LONG / 2]);
  assert.deepEqual(maskSize(100, 400), [MASK_LONG / 4, MASK_LONG]);
  assert.deepEqual(maskSize(1, 100000), [1, MASK_LONG]);
});

test('a stroke is stamped evenly, carried on from where it stopped', () => {
  const one = dabsAlong([0, 0], [10, 0], 4);
  assert.deepEqual(one.dabs, [
    [0, 0],
    [4, 0],
    [8, 0],
  ]);
  assert.equal(one.left, 2);
  const two = dabsAlong([10, 0], [20, 0], 4, one.left);
  assert.deepEqual(two.dabs, [
    [12, 0],
    [16, 0],
    [20, 0],
  ]);
  assert.equal(two.left, 4);
  assert.equal(dabsAlong([3, 3], [3, 3], 4).dabs.length, 1);
});
