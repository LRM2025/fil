import test from 'node:test';
import assert from 'node:assert/strict';

import {
  newEdit,
  clipOf,
  parseTime,
  timecode,
  replaceEverywhere,
  clipsShowing,
} from '../../src/backend/video/edit.js';
import { applyOps } from '../../src/backend/video/ops.js';

test('a typed time is read as the transport shows it, or on from where it is', () => {
  assert.equal(parseTime('1:23'), 83);
  assert.equal(parseTime('83'), 83);
  assert.equal(parseTime(' 83 s '), 83);
  assert.equal(parseTime('1:02:03.5'), 3723.5);
  assert.equal(parseTime('0:04.12'), 4.12);
  assert.equal(parseTime('1,5'), 1.5);
  assert.equal(parseTime('+5', 10), 15);
  assert.equal(parseTime('-2.5', 10), 7.5);
  assert.equal(parseTime(timecode(83.4, 30)), 83.4);
  for (const bad of ['', 'abc', ':', '1:75', '1:2:3:4', '--1'])
    assert.equal(parseTime(bad), null, bad);
});

function cutUp() {
  const e = newEdit();
  const clip = (id, at, inn) => ({
    id,
    track: 'v1',
    kind: 'video',
    at,
    dur: 10,
    asset: 'take1',
    name: 'Take',
    in: inn,
    len: 600,
    ar: 16 / 9,
    crop: [0.1, 0, 0.9, 1],
    scale: 1.2,
    x: 40,
  });
  return {
    ...e,
    clips: [clip('c1', 0, 0), clip('c2', 10, 120), clip('c3', 20, 300)],
  };
}

test('a file replaced in every clip showing it keeps each one’s in-point, crop and size', () => {
  const e = cutUp();
  assert.deepEqual(
    clipsShowing(e, 'take1').map((c) => c.id),
    ['c1', 'c2', 'c3'],
  );
  const next = replaceEverywhere(e, 'take1', {
    kind: 'video',
    asset: 'take2',
    name: 'Take 2',
    len: 600,
  });
  for (const [id, inn] of [
    ['c1', 0],
    ['c2', 120],
    ['c3', 300],
  ]) {
    const c = clipOf(next, id);
    assert.equal(c.asset, 'take2');
    assert.equal(c.in || 0, inn, id);
    assert.deepEqual(c.crop, [0.1, 0, 0.9, 1]);
    assert.equal(c.scale, 1.2);
    assert.equal(c.at, clipOf(e, id).at);
  }
  const short = replaceEverywhere(e, 'take1', {
    kind: 'video',
    asset: 'take3',
    len: 200,
  });
  assert.equal(clipOf(short, 'c2').in, 120);
  assert.equal(clipOf(short, 'c3').in || 0, 0);
  const locked = {
    ...e,
    tracks: e.tracks.map((t) => (t.id === 'v1' ? { ...t, lock: true } : t)),
  };
  assert.equal(clipsShowing(locked, 'take1').length, 0);
});

test('edit_video’s replace does it everywhere, or keeps one clip’s in-point', () => {
  const item = (ref) =>
    ref.file === 'take2'
      ? { kind: 'video', asset: 'take2', name: 'Take 2', len: 600 }
      : null;
  const every = applyOps(
    cutUp(),
    [{ op: 'replace', clip: 'c2', file: 'take2', everywhere: true }],
    { item },
  );
  assert.deepEqual(every.results[0].clips, ['c1', 'c2', 'c3']);
  assert.ok(every.edit.clips.every((c) => c.asset === 'take2'));
  const one = applyOps(
    cutUp(),
    [{ op: 'replace', clip: 'c3', file: 'take2', keep_in: true }],
    { item },
  );
  assert.equal(clipOf(one.edit, 'c3').in, 300);
  assert.equal(clipOf(one.edit, 'c2').asset, 'take1');
  const plain = applyOps(
    cutUp(),
    [{ op: 'replace', clip: 'c3', file: 'take2' }],
    { item },
  );
  assert.equal(clipOf(plain.edit, 'c3').in || 0, 0);
});

test('a picture added over a camera lands on a lane above it, for as long as it shows', () => {
  const base = newEdit();
  const e = {
    ...base,
    tracks: [{ id: 'cam', kind: 'video' }, ...base.tracks],
    clips: [
      {
        id: 'scene',
        track: 'v1',
        kind: 'video',
        at: 0,
        dur: 20,
        asset: 'f1',
        len: 20,
      },
      {
        id: 'face',
        track: 'cam',
        kind: 'video',
        at: 4,
        dur: 6,
        asset: 'f2',
        len: 30,
      },
    ],
  };
  const item = (ref) =>
    ref.node === 'p1'
      ? { kind: 'image', asset: 'f4', node: 'p1', name: 'Golden hour' }
      : null;
  const byKind = applyOps(
    e,
    [{ op: 'add', node: 'p1', at: 4, lane: 'image' }],
    { item },
  );
  const low = clipOf(byKind.edit, byKind.results[0].clips[0]);
  const at = (ed, lane) => ed.tracks.findIndex((t) => t.id === lane);
  assert.ok(at(byKind.edit, low.track) > at(byKind.edit, 'cam'));
  const over = applyOps(e, [{ op: 'add', node: 'p1', over: 'face' }], { item });
  const pic = clipOf(over.edit, over.results[0].clips[0]);
  assert.ok(
    at(over.edit, pic.track) < at(over.edit, 'cam'),
    'above the camera',
  );
  assert.equal(over.edit.tracks.find((t) => t.id === pic.track).kind, 'image');
  assert.deepEqual([pic.at, pic.dur, pic.ov], [4, 6, true]);
  assert.equal(clipOf(over.edit, 'scene').at, 0, 'the story is as it was');
  const later = applyOps(
    e,
    [{ op: 'add', node: 'p1', over: 'face', at: 6, dur: 2 }],
    { item },
  );
  const pic2 = clipOf(later.edit, later.results[0].clips[0]);
  assert.deepEqual([pic2.at, pic2.dur], [6, 2]);
  assert.ok(at(later.edit, pic2.track) < at(later.edit, 'cam'));
});
