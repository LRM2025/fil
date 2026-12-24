import test from 'node:test';
import assert from 'node:assert/strict';
import { sharpStep } from '../../src/backend/imageSteps.js';

test('a canvas tile draws a picture as sharp as the screen shows it', () => {
  assert.equal(sharpStep(320, 1, 1), null);
  assert.deepEqual(sharpStep(320, 1, 2), { size: 1280, w: 1280 });
  assert.deepEqual(sharpStep(320, 1.5, 2), { size: 1280, w: 1280 });
  assert.deepEqual(sharpStep(320, 2, 2), { size: 'full', w: 2500 });
  assert.deepEqual(sharpStep(320, 8, 2), { size: 'full', w: 2500 });
  assert.equal(sharpStep(320, 0.5, 2), null);
});

test('a picture never steps back down, and off the canvas follows its size', () => {
  assert.equal(sharpStep(320, 1, 2, 1280), null);
  assert.equal(sharpStep(320, 0.75, 2, 2500), null);
  assert.deepEqual(sharpStep(320, 3, 2, 1280), { size: 'full', w: 2500 });
  assert.equal(sharpStep(400, null, 1), null);
  assert.deepEqual(sharpStep(900, null, 2), { size: 'full', w: 2500 });
});
