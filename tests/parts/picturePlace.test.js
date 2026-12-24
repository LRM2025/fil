import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cropWindow,
  cropsAcross,
  cropsAtAll,
  cropsDown,
  parsePlace,
  placeAt,
  placeValue,
  windowRect,
} from '../../src/backend/design/picturePlace.js';

test('object-position reads as CSS reads it', () => {
  assert.deepEqual(parsePlace(''), { x: 50, y: 50 });
  assert.deepEqual(parsePlace('50% 50%'), { x: 50, y: 50 });
  assert.deepEqual(parsePlace('12.5% 80%'), { x: 12.5, y: 80 });
  assert.deepEqual(parsePlace('center'), { x: 50, y: 50 });
  assert.deepEqual(parsePlace('left'), { x: 0, y: 50 });
  assert.deepEqual(parsePlace('top'), { x: 50, y: 0 });
  assert.deepEqual(parsePlace('right bottom'), { x: 100, y: 100 });
  assert.deepEqual(parsePlace('top left'), { x: 0, y: 0 });
  assert.deepEqual(parsePlace('bottom 25%'), { x: 25, y: 100 });
  assert.deepEqual(parsePlace('12px 4px'), { x: 50, y: 50 });
  assert.deepEqual(parsePlace('-20% 140%'), { x: 0, y: 100 });
});

test('it is written in whole percents', () => {
  assert.equal(placeValue({ x: 12.4, y: 80.6 }), '12% 81%');
});

test('a box shows the part of the picture cover leaves', () => {
  const tall = cropWindow([1000, 1000], [500, 1000]);
  assert.deepEqual(tall, { w: 0.5, h: 1 });
  assert.ok(cropsAcross(tall) && !cropsDown(tall));
  const wide = cropWindow([1000, 1000], [1000, 500]);
  assert.deepEqual(wide, { w: 1, h: 0.5 });
  assert.ok(cropsDown(wide) && !cropsAcross(wide));
  assert.ok(!cropsAtAll(cropWindow([2048, 2048], [523, 523])));
  assert.ok(!cropsAtAll(cropWindow([2048, 2048], [523, 522])));
  assert.equal(cropWindow([0, 0], [100, 100]), null);
  assert.equal(cropWindow([100, 100], null), null);
});

test('the window sits where the place puts it', () => {
  const win = { w: 0.5, h: 1 };
  assert.deepEqual(windowRect(win, { x: 0, y: 50 }), {
    left: 0,
    top: 0,
    width: 0.5,
    height: 1,
  });
  assert.deepEqual(windowRect(win, { x: 100, y: 50 }), {
    left: 0.5,
    top: 0,
    width: 0.5,
    height: 1,
  });
  assert.deepEqual(windowRect(win, { x: 50, y: 50 }), {
    left: 0.25,
    top: 0,
    width: 0.5,
    height: 1,
  });
});

test('dragging centres the window on the pointer, within the picture', () => {
  const win = { w: 0.5, h: 1 };
  assert.deepEqual(placeAt(win, 0.5, 0.5), { x: 50, y: 50 });
  assert.deepEqual(placeAt(win, 0.25, 0.5), { x: 0, y: 50 });
  assert.deepEqual(placeAt(win, 0.75, 0.5), { x: 100, y: 50 });
  assert.deepEqual(placeAt(win, -1, 0.5), { x: 0, y: 50 });
  assert.deepEqual(placeAt(win, 2, 0.5), { x: 100, y: 50 });
});

test('a side that is not cut keeps its place', () => {
  assert.deepEqual(placeAt({ w: 0.5, h: 1 }, 0.5, 0.1, { x: 20, y: 30 }), {
    x: 50,
    y: 30,
  });
  assert.deepEqual(placeAt({ w: 1, h: 0.5 }, 0.1, 0.5, { x: 20, y: 30 }), {
    x: 20,
    y: 50,
  });
});
