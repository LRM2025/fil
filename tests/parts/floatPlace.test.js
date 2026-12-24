import test from 'node:test';
import assert from 'node:assert/strict';
import { barPlace, placeBy } from '../../src/backend/design/floatPlace.js';

const VIEW = { width: 1440, height: 900 };
const BAR = [600, 40];

test('the bar goes over the layer, centred on it, when there’s room', () => {
  const at = barPlace(
    { left: 200, top: 300, width: 400, height: 100 },
    [1000, 800],
    BAR,
  );
  assert.equal(at.away, 'up');
  assert.equal(at.top, 300 - 36 - 40);
  assert.equal(at.left, 100);
});

test('under the layer when there’s no room over it, and kept in the stage', () => {
  const at = barPlace(
    { left: 0, top: 30, width: 200, height: 100 },
    [1000, 800],
    BAR,
  );
  assert.equal(at.away, 'down');
  assert.equal(at.top, 30 + 100 + 32);
  assert.equal(at.left, 8);
});

test('a layer taller than the view: the bar at its top, over it', () => {
  const at = barPlace(
    { left: 100, top: -200, width: 600, height: 1400 },
    [1000, 800],
    BAR,
  );
  assert.equal(at.top, 8);
  assert.equal(at.left, 100);
});

test('its popovers open on the side away from the selection', () => {
  const by = {
    bar: { top: 400, bottom: 440, left: 300, right: 900 },
    away: 'up',
  };
  assert.deepEqual(placeBy(by, { left: 500, top: 400 }, 280, 300, VIEW), {
    left: 494,
    top: 92,
  });
  assert.deepEqual(
    placeBy({ ...by, away: 'down' }, { left: 500, top: 400 }, 280, 300, VIEW),
    { left: 494, top: 448 },
  );
});

test('no room there: beside the selection in the stage, else over it', () => {
  const by = {
    bar: { top: 100, bottom: 140, left: 300, right: 900 },
    away: 'up',
    sel: { left: 320, right: 700, top: 176, bottom: 400 },
    area: { left: 280, right: 1120 },
  };
  assert.deepEqual(placeBy(by, { left: 600, top: 100 }, 280, 480, VIEW), {
    left: 712,
    top: 176,
  });
  const narrow = {
    ...by,
    bar: { top: 100, bottom: 140, left: 360, right: 660 },
  };
  assert.deepEqual(placeBy(narrow, { left: 600, top: 100 }, 280, 480, VIEW), {
    left: 712,
    top: 100,
  });
  const wide = {
    ...by,
    sel: { left: 300, right: 1100, top: 176, bottom: 400 },
  };
  assert.deepEqual(placeBy(wide, { left: 600, top: 100 }, 280, 480, VIEW), {
    left: 594,
    top: 148,
  });
});

test('a popover from one of the bar’s opens beside it', () => {
  const by = { beside: { left: 800, right: 1092, top: 50, bottom: 330 } };
  assert.deepEqual(placeBy(by, { left: 820, top: 100 }, 260, 400, VIEW), {
    left: 1100,
    top: 88,
  });
  const right = { beside: { left: 1100, right: 1392, top: 50, bottom: 330 } };
  assert.equal(
    placeBy(right, { left: 1120, top: 100 }, 260, 400, VIEW).left,
    1100 - 260 - 8,
  );
});
