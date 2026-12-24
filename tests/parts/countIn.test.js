import test from 'node:test';
import assert from 'node:assert/strict';

import {
  originalAt,
  originalPictures,
  pictureAt,
  stretchOf,
} from '../../src/backend/video/rerecord.js';
import { fileAt } from '../../src/backend/video/speedMap.js';

const edit = {
  clips: [
    { id: 'vo', kind: 'audio', asset: 'vo-1', at: 9, dur: 8 },
    {
      id: 'cam',
      kind: 'video',
      rec: 'cam',
      asset: 'take-1',
      at: 25,
      dur: 5,
      in: 1.5,
    },
    {
      id: 'fast',
      kind: 'video',
      asset: 'film',
      at: 40,
      dur: 4,
      in: 10,
      speed: 2,
    },
    {
      id: 'scene',
      kind: 'video',
      asset: 'scene:intro',
      html: { t: {} },
      at: 0,
      dur: 5,
    },
  ],
};

test('the original’s pictures: each video it says again, a take as it was or a clip', () => {
  const one = (rr) => originalPictures(edit, rr);
  assert.deepEqual(
    one({
      a: 25,
      b: 30,
      from: [{ kind: 'video', asset: 'take-0', at: 25, dur: 5, in: 0 }],
    }),
    [{ asset: 'take-0', at: 25, dur: 5, in: 0, speed: 1 }],
  );
  assert.deepEqual(one({ a: 25, b: 30, from: ['vo', 'cam'] }), [
    { asset: 'take-1', at: 25, dur: 5, in: 1.5, speed: 1 },
  ]);
  assert.deepEqual(one({ a: 40, b: 44, from: ['fast'] }), [
    { asset: 'film', at: 40, dur: 4, in: 10, speed: 2 },
  ]);
  assert.deepEqual(one({ a: 0, b: 30, from: ['vo'] }), []);
  assert.deepEqual(one({ a: 0, b: 5, from: ['scene'] }), []);
  assert.deepEqual(one({ a: 0, b: 5, from: ['gone'] }), []);
  assert.deepEqual(one(null), []);
  const [o] = one({ a: 40, b: 44, from: ['fast'] });
  assert.equal(originalAt(o, 39), 10);
  assert.equal(originalAt(o, 41), 12);
  assert.equal(originalAt(o, 50), 18);
  const ramp = {
    id: 'r',
    kind: 'video',
    asset: 'take-r',
    at: 10,
    dur: 6,
    in: 1,
    keys: {
      speed: [
        [0, 1],
        [3, 2, 'linear'],
      ],
    },
  };
  const [p] = originalPictures(
    { clips: [ramp] },
    { a: 10, b: 16, from: ['r'] },
  );
  assert.deepEqual(p.keys, ramp.keys);
  assert.ok(Math.abs(originalAt(p, 13) - fileAt(ramp, 3)) < 1e-9);
  assert.ok(Math.abs(originalAt(p, 15) - fileAt(ramp, 5)) < 1e-9);
  assert.ok(originalAt(p, 15) - originalAt(p, 14) > 1.5, 'faster at the end');
});

test('a take cut in pieces shows the piece playing, whichever was picked first; a part only its own', () => {
  const cut = {
    ratio: '16:9',
    tracks: [{ id: 'v1', kind: 'video' }],
    clips: [
      {
        id: 'p1',
        kind: 'video',
        track: 'v1',
        asset: 'take',
        at: 0,
        dur: 4,
        in: 0,
      },
      {
        id: 'p2',
        kind: 'video',
        track: 'v1',
        asset: 'take',
        at: 4,
        dur: 5,
        in: 6,
      },
      {
        id: 'p3',
        kind: 'video',
        track: 'v1',
        asset: 'take',
        at: 9,
        dur: 6,
        in: 14,
      },
    ],
  };
  for (const picked of [
    ['p1', 'p2', 'p3'],
    ['p3', 'p1', 'p2'],
  ]) {
    const st = stretchOf(cut, picked);
    const list = originalPictures(cut, st);
    assert.deepEqual(
      list.map((o) => o.at),
      [0, 4, 9],
    );
    for (const t of [1, 3.9, 5, 8, 12, 14.5]) {
      const truth = cut.clips.find((c) => t >= c.at && t < c.at + c.dur);
      const o = pictureAt(list, t);
      assert.equal(
        Math.round(originalAt(o, t) * 100) / 100,
        Math.round((truth.in + t - truth.at) * 100) / 100,
        `t=${t}`,
      );
      assert.ok(t < o.at + o.dur, `playing at ${t}`);
    }
  }
  const part = { a: 9.5, b: 13, from: stretchOf(cut, ['p1', 'p2', 'p3']).from };
  assert.deepEqual(
    originalPictures(cut, part).map((o) => o.at),
    [9],
  );
  assert.equal(originalAt(pictureAt(originalPictures(cut, part), 10), 10), 15);
  assert.equal(
    pictureAt(
      [
        { at: 2, dur: 1 },
        { at: 5, dur: 1 },
      ],
      0,
    ).at,
    2,
  );
  assert.equal(
    pictureAt(
      [
        { at: 2, dur: 1 },
        { at: 5, dur: 1 },
      ],
      4,
    ).at,
    2,
  );
  assert.equal(pictureAt([], 4), null);
});
