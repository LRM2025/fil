import test from 'node:test';
import assert from 'node:assert/strict';
import { docSpots, pointOf } from '../../src/backend/docSpot.js';

test('documents are kept where they were left, the oldest forgotten past 300', () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  let now = 1;
  const kept = docSpots(
    () => storage,
    () => now++,
  );
  assert.equal(kept.get('doc'), null);
  const spot = {
    ratio: 0.4,
    head: 'Chapter 10',
    nth: 0,
    index: 60,
    into: 0.25,
  };
  kept.set('doc', spot);
  assert.deepEqual(
    { ...kept.get('doc'), at: undefined },
    { ...spot, at: undefined },
  );
  kept.set('', spot);
  kept.set('bad', { ratio: NaN });
  assert.equal(kept.get('bad'), null);
  for (let i = 0; i < 305; i++) kept.set('d' + i, { ratio: 0.1 });
  assert.equal(kept.get('doc'), null);
  assert.equal(kept.get('d4'), null);
  assert.equal(kept.get('d5').ratio, 0.1);
  assert.equal(Object.keys(JSON.parse(data.get('fil.docSpots'))).length, 300);
  data.set('fil.docSpots', 'nope');
  assert.equal(kept.get('d5'), null);
  const off = docSpots(() => {
    throw new Error('disabled');
  });
  assert.equal(off.get('doc'), null);
  off.set('doc', spot);
});

test('an editor opening where a document was left puts its caret at that block', () => {
  assert.deepEqual(
    pointOf({ ratio: 0.4, head: 'Chapter 10', nth: 1, index: 60, into: 0.2 }),
    {
      text: 'Chapter 10',
      nth: 1,
      index: 60,
      offset: 0,
    },
  );
  assert.equal(
    pointOf({ ratio: 0.4, head: 'x'.repeat(300), nth: 0, index: 7 }).text,
    null,
  );
  assert.equal(pointOf({ ratio: 0 }), null);
  assert.equal(pointOf(null), null);
});
