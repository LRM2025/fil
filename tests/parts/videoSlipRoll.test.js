import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import * as C from '../../src/backend/video/captions.js';
import * as CH from '../../src/backend/video/chapterMarks.js';
import {
  rollAt,
  rollCut,
  rollMate,
  rollRoom,
  slipClip,
  slipRoom,
  whyNoSlip,
} from '../../src/backend/video/slipRoll.js';
import { withSplit } from '../../src/backend/video/splits.js';
import { applyOps } from '../../src/backend/video/ops.js';

function film() {
  let e = E.newEdit();
  [e] = E.addItems(e, [
    { kind: 'video', asset: 'a', name: 'Walk in', len: 10 },
    { kind: 'video', asset: 'b', name: 'Talk', len: 10 },
    { kind: 'image', asset: 'c', name: 'Card' },
  ]);
  const [a, b, c] = e.clips;
  e = E.patchClip(e, a.id, {
    in: 2,
    keys: {
      opacity: [
        [1, 0.5],
        [3, 1],
      ],
    },
  });
  e = E.trimStory(e, a.id, 'end', 6);
  e = E.patchClip(e, b.id, { in: 3, trans: { type: 'dissolve', dur: 0.5 } });
  e = E.trimStory(e, b.id, 'end', 12);
  return {
    e,
    a: E.clipOf(e, a.id),
    b: E.clipOf(e, b.id),
    c: E.clipOf(e, c.id),
  };
}
const where = (e, id) => {
  const c = E.clipOf(e, id);
  return [c.at, c.dur, c.in || 0];
};

test('slip: another part of the file in the same place, as far as the file goes', () => {
  const { e, a, b, c } = film();
  assert.deepEqual(slipRoom(e, a), [-2, 2]);
  const x = slipClip(e, a.id, 1.5);
  assert.deepEqual(where(x, a.id), [0, 6, 3.5]);
  for (const o of [b, c]) assert.deepEqual(where(x, o.id), where(e, o.id));
  assert.deepEqual(E.clipOf(x, a.id).keys, a.keys);
  assert.deepEqual(where(slipClip(e, a.id, -5), a.id), [0, 6, 0]);
  assert.deepEqual(where(slipClip(e, a.id, 5), a.id), [0, 6, 4]);
  const fast = E.setSpeed(e, b.id, 2);
  assert.deepEqual(slipRoom(fast, E.clipOf(fast, b.id)), [-3, 1]);
  assert.match(whyNoSlip(e, c), /Only a video or a sound/);
  assert.match(
    whyNoSlip(
      E.patchClip(e, a.id, { freeze: 4 }),
      E.clipOf(E.patchClip(e, a.id, { freeze: 4 }), a.id),
    ),
    /freeze frame/,
  );
  const locked = E.patchTrack(e, a.track, { lock: true });
  assert.match(whyNoSlip(locked, E.clipOf(locked, a.id)), /locked/);
  assert.deepEqual(slipRoom(locked, E.clipOf(locked, a.id)), [0, 0]);
});

test('slip keeps a J or L cut’s sound: no slipping past the file it carries over', () => {
  const { e, a, b } = film();
  const j = withSplit(e, b.id, 1);
  assert.equal(E.clipOf(j, b.id).split, 1);
  assert.deepEqual(slipRoom(j, E.clipOf(j, b.id)), [-2, 1]);
  const l = withSplit(e, b.id, -1.5);
  assert.deepEqual(slipRoom(l, E.clipOf(l, a.id)), [-2, 0.5]);
});

test('slip: the captions’ words stay on their speech, and chapters where they were', () => {
  const { e, b } = film();
  const track = {
    v: 1,
    words: {
      b: [
        ['First', 4, 4.4],
        ['then', 7, 7.3],
      ],
    },
  };
  let x = { ...e, cap: { on: true, file: 'f1' } };
  const said = (ed, w) => {
    const cue = C.cuesOf(ed, track).find((q) =>
      q.words.some((x) => x.text === w),
    );
    return cue?.words.find((x) => x.text === w).t0;
  };
  assert.equal(said(x, 'First'), 7);
  [x] = CH.addChapter(x, 6, 'Talk');
  const y = slipClip(x, b.id, 1);
  assert.equal(said(y, 'First'), 6);
  assert.equal(said(y, 'then'), 9);
  assert.equal(CH.followChapters(x, y).chapters[1].at, 6);
});

test('roll: the cut moves, one clip longer as the other gets shorter, nothing else moving', () => {
  const { e, a, b, c } = film();
  assert.deepEqual(rollRoom(e, a, b), [-3, 2]);
  const x = rollCut(e, b.id, 1);
  assert.deepEqual(where(x, a.id), [0, 7, 2]);
  assert.deepEqual(where(x, b.id), [7, 5, 4]);
  assert.deepEqual(where(x, c.id), where(e, c.id));
  assert.deepEqual(E.clipOf(x, b.id).trans, b.trans);
  assert.equal(E.cutsOf(x)[0].at, 7);
  const y = rollCut(e, b.id, -10);
  assert.deepEqual(where(y, a.id), [0, 3, 2]);
  assert.deepEqual(where(y, b.id), [3, 9, 0]);
  assert.equal(rollAt(e, b.track, 6.05, 0.1).b.id, b.id);
  assert.equal(rollAt(e, b.track, 7, 0.1), null);
  assert.equal(rollMate(e, b.id).id, a.id);
  assert.equal(rollMate(e, a.id), null);
});

test('roll keeps a J or L cut’s sound, a picture has no end, and a locked lane doesn’t roll', () => {
  const { e, a, b, c } = film();
  const j = withSplit(e, b.id, 1);
  assert.deepEqual(rollRoom(j, E.clipOf(j, a.id), E.clipOf(j, b.id)), [-2, 2]);
  const l = withSplit(e, b.id, -1.5);
  assert.deepEqual(
    rollRoom(l, E.clipOf(l, a.id), E.clipOf(l, b.id)),
    [-3, 0.5],
  );
  assert.deepEqual(rollRoom(e, b, c), [-5.9, 1]);
  const locked = E.patchTrack(e, a.track, { lock: true });
  assert.deepEqual(
    rollRoom(locked, E.clipOf(locked, a.id), E.clipOf(locked, b.id)),
    [0, 0],
  );
});

test('agents slip and roll, told when the files had less room', () => {
  const { e, a, b, c } = film();
  const r = applyOps(e, [
    { op: 'slip', clip: a.id, by: 1 },
    { op: 'slip', clip: b.id, from: 0 },
    { op: 'roll', clip: b.id, by: 0.5 },
    { op: 'roll', clip: c.id, by: 4 },
    { op: 'slip', clip: c.id, by: 1 },
    { op: 'roll', clip: a.id, by: 1 },
  ]);
  assert.deepEqual(
    r.results.map((x) => x.ok),
    [true, true, true, true, false, false],
  );
  assert.equal(r.results[0].from, 3);
  assert.equal(r.results[1].from, 0);
  assert.equal(r.results[2].cut, 6.5);
  assert.match(
    r.results[3].notes[0],
    /room to roll -5.4 to 2.9 s, so it rolled 2.9 s/,
  );
  assert.match(r.results[4].error, /can’t slip: Only a video or a sound/);
  assert.match(r.results[5].error, /no cut to roll/);
});
