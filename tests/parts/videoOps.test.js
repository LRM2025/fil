import test from 'node:test';
import assert from 'node:assert/strict';
import { newEdit, lengthOf, clipOf } from '../../src/backend/video/edit.js';
import {
  applyOps,
  describeEdit,
  editLine,
  setClip,
} from '../../src/backend/video/ops.js';

const NODES = {
  s1: { kind: 'video', asset: 'f1', node: 's1', name: 'Shot 1', len: 5 },
  s2: { kind: 'video', asset: 'f2', node: 's2', name: 'Shot 2', len: 4 },
  s3: { kind: 'video', asset: 'f3', node: 's3', name: 'Shot 3', len: 6 },
  p1: { kind: 'image', asset: 'f4', node: 'p1', name: 'Golden hour' },
  song: { kind: 'audio', asset: 'f5', node: 'song', name: 'Score', len: 60 },
  title: {
    kind: 'text',
    text: 'Mira of the Dunes',
    node: 'title',
    name: 'Title',
  },
};
const item = (ref) =>
  ref.node
    ? NODES[ref.node]
      ? { ...NODES[ref.node] }
      : null
    : Object.values(NODES).find((n) => n.asset === ref.file) || null;
const run = (edit, ops) => applyOps(edit, ops, { item });
const scenes = (e) => describeEdit(e).scenes.map((id) => clipOf(e, id).node);

test('adding nodes makes a story: scenes in order, music under, words over', () => {
  const { edit, results } = run(newEdit(), [
    { op: 'add', nodes: ['s1', 's2', 's3', 'song', 'title'] },
  ]);
  assert.ok(results[0].ok);
  assert.deepEqual(scenes(edit), ['s1', 's2', 's3']);
  assert.equal(lengthOf(edit), 15);
  const d = describeEdit(edit);
  const song = d.clips.find((c) => c.kind === 'audio');
  assert.equal(song.duration, 15);
  assert.ok(song.fade_out > 0);
  assert.equal(
    d.clips.find((c) => c.kind === 'text').text,
    'Mira of the Dunes',
  );
  assert.equal(editLine(edit), '3 scenes · 15 s · 16:9');
});

test('one at a time: scenes go after the last, a scene at a time goes in at the cut', () => {
  let { edit } = run(newEdit(), [
    { op: 'add', node: 's1' },
    { op: 'add', node: 's2' },
  ]);
  assert.deepEqual(scenes(edit), ['s1', 's2']);
  ({ edit } = run(edit, [{ op: 'add', node: 'p1', at: 4.8 }]));
  assert.deepEqual(scenes(edit), ['s1', 'p1', 's2']);
  assert.equal(lengthOf(edit), 12);
  const p = describeEdit(edit).clips.find((c) => c.kind === 'image');
  const { edit: e2, results } = run(edit, [
    { op: 'add', text: 'Later that day', style: 'lower', over: p.id },
  ]);
  const w = clipOf(e2, results[0].clips[0]);
  assert.deepEqual([w.at, w.dur, w.pos], [p.start, p.duration, 'bl']);
});

test('reorder, move, trim, split and remove keep the story together', () => {
  let { edit, results } = run(newEdit(), [
    { op: 'add', nodes: ['s1', 's2', 's3'] },
  ]);
  const [a, b, c] = results[0].clips;
  ({ edit } = run(edit, [{ op: 'reorder', clips: [c, a, b] }]));
  assert.deepEqual(scenes(edit), ['s3', 's1', 's2']);
  assert.equal(lengthOf(edit), 15);
  ({ edit } = run(edit, [{ op: 'move', clip: b, at: 0 }]));
  assert.deepEqual(scenes(edit), ['s2', 's3', 's1']);
  ({ edit } = run(edit, [{ op: 'trim', clip: b, dur: 2 }]));
  assert.equal(lengthOf(edit), 13);
  ({ edit, results } = run(edit, [{ op: 'split', clip: c, at: 4 }]));
  assert.ok(results[0].ok);
  assert.equal(describeEdit(edit).scenes.length, 4);
  ({ edit } = run(edit, [{ op: 'remove', clip: results[0].clips[0] }]));
  assert.equal(lengthOf(edit), 9);
  ({ edit } = run(edit, [{ op: 'trim', clip: a, from: 1 }]));
  assert.equal(clipOf(edit, a).in, 1);
});

test('set changes looks in plain words; keyframes animate them', () => {
  let { edit, results } = run(newEdit(), [
    { op: 'add', nodes: ['s1', 's2', 'title'] },
  ]);
  const [a, b, t] = results[0].clips;
  ({ edit, results } = run(edit, [
    {
      op: 'set',
      clip: b,
      transition: 'dissolve',
      transition_duration: 0.8,
      motion: 'in',
      volume: 0.5,
    },
    {
      op: 'set',
      clip: t,
      font: 'Instrument Serif',
      size: 140,
      position: 'b',
      animate_in: 'type',
      capitals: true,
      background: '#000000b3',
    },
    { op: 'set', clip: a, rotation: 5, fit: 'fit', speed: 2 },
    { op: 'keyframe', clip: a, prop: 'scale', at: 0, value: 1 },
    { op: 'keyframe', clip: a, prop: 'scale', at: 2, value: 1.3, ease: 'out' },
  ]));
  assert.ok(
    results.every((r) => r.ok),
    JSON.stringify(results),
  );
  const d = describeEdit(edit);
  const B = d.clips.find((c) => c.id === b);
  assert.deepEqual(
    [B.transition, B.transition_duration, B.motion, B.volume],
    ['dissolve', 0.8, 'in', 0.5],
  );
  const T = d.clips.find((c) => c.id === t);
  assert.deepEqual(
    [T.font, T.size, T.position, T.animate_in, T.capitals, T.background],
    ['Instrument Serif', 140, 'b', 'type', true, '#000000b3'],
  );
  const A = d.clips.find((c) => c.id === a);
  assert.deepEqual(
    [A.rotation, A.fit, A.speed, A.duration],
    [5, 'fit', 2, 2.5],
  );
  assert.deepEqual(
    A.keyframes.scale.map((k) => [k.at, k.value]),
    [
      [0, 1],
      [2, 1.3],
    ],
  );
  assert.equal(B.start, 2.5);
});

test('lanes and settings; bad commands say why and the rest still apply', () => {
  const { edit, results } = run(newEdit(), [
    { op: 'add', node: 's1' },
    { op: 'add', node: 'nope' },
    { op: 'settings', shape: '9:16', fps: 24, background: '#101010' },
    { op: 'lane', lane: 'video', mute: true },
    { op: 'move', clip: 'zzz', at: 2 },
    { op: 'settings', shape: '3:2' },
    { op: 'fly' },
  ]);
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false, true, true, false, false, false],
  );
  assert.match(results[1].error, /nothing to add/);
  assert.match(results[4].error, /no clip zzz/);
  assert.match(results[6].error, /no command fly/);
  assert.deepEqual([edit.ratio, edit.fps, edit.bg], ['9:16', 24, '#101010']);
  assert.equal(edit.tracks.find((t) => t.kind === 'video').mute, true);
});

test('words-only settings leave other clips alone', () => {
  const c = { id: 'a', kind: 'video', at: 0, dur: 5 };
  assert.deepEqual(setClip(c, { font: 'Geist', text: 'x' }), c);
  assert.equal(setClip(c, { transition: 'nope' }).trans, undefined);
  assert.equal(setClip(c, { opacity: 3 }).opacity, 1);
});

test('transitions puts one between every scene, or cuts', () => {
  let { edit } = run(newEdit(), [
    { op: 'add', nodes: ['s1', 's2', 's3'] },
    { op: 'transitions', transition: 'dissolve', transition_duration: 1 },
  ]);
  let d = describeEdit(edit).clips.filter((c) => c.kind === 'video');
  assert.deepEqual(
    d.map((c) => c.transition ?? null),
    [null, 'dissolve', 'dissolve'],
  );
  assert.equal(d[1].transition_duration, 1);
  ({ edit } = run(edit, [{ op: 'transitions', transition: null }]));
  assert.ok(describeEdit(edit).clips.every((c) => !c.transition));
  const none = run(newEdit(), [{ op: 'transitions', transition: 'wipe' }]);
  assert.equal(none.results[0].ok, false);
});

test('replace swaps a scene’s file, keeping its place, length, look and transition', () => {
  let { edit, results } = run(newEdit(), [
    { op: 'add', nodes: ['p1', 's2', 's3', 'song'] },
  ]);
  const [p, b, c, song] = results[0].clips;
  ({ edit } = run(edit, [
    { op: 'trim', clip: p, dur: 2.5 },
    {
      op: 'set',
      clip: b,
      transition: 'dissolve',
      x: 40,
      scale: 1.2,
      animate_in: 'rise',
      motion: 'left',
    },
  ]));
  const before = describeEdit(edit).clips;
  const was = (id) => before.find((x) => x.id === id);

  ({ edit, results } = run(edit, [{ op: 'replace', clip: p, node: 's1' }]));
  assert.ok(results[0].ok, JSON.stringify(results));
  let x = clipOf(edit, p);
  assert.deepEqual(
    [x.kind, x.asset, x.node, x.name, x.at, x.dur, x.in, x.len],
    ['video', 'f1', 's1', 'Shot 1', 0, 2.5, undefined, 5],
  );
  assert.equal(edit.tracks.find((t) => t.id === x.track).kind, 'video');
  assert.equal(clipOf(edit, b).at, 2.5);

  ({ edit } = run(edit, [
    { op: 'set', clip: b, volume: 0.4 },
    { op: 'replace', clip: b, node: 'p1' },
  ]));
  x = clipOf(edit, b);
  const d = describeEdit(edit).clips.find((o) => o.id === b);
  assert.deepEqual(
    [x.kind, x.asset, x.vol, x.trans?.type, x.x, x.scale, x.anIn, x.motion],
    ['image', 'f4', undefined, 'dissolve', 40, 1.2, 'rise', 'left'],
  );
  assert.deepEqual([d.start, d.duration], [was(b).start, was(b).duration]);
  assert.equal(edit.tracks.find((t) => t.id === x.track).kind, 'image');

  ({ edit } = run(edit, [
    { op: 'trim', clip: b, dur: 4.5 },
    { op: 'replace', clip: b, node: 's2' },
  ]));
  assert.deepEqual(
    [clipOf(edit, b).dur, clipOf(edit, c).at, lengthOf(edit)],
    [4, 6.5, 12.5],
  );
  assert.equal(clipOf(edit, song).at + clipOf(edit, song).dur, 12.5);

  ({ edit, results } = run(edit, [
    { op: 'replace', clip: c, file: 'f3' },
    { op: 'replace', clip: song, node: 's1' },
    { op: 'replace', clip: c, node: 'song' },
    { op: 'replace', clip: c },
  ]));
  assert.equal(clipOf(edit, c).asset, 'f3');
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false, false, false],
  );
  assert.match(results[1].error, /isn’t a video or a picture/);
  assert.match(results[2].error, /Node song isn’t a video or a picture/);
  assert.match(results[3].error, /Say what replaces it/);
});

test('an overlay stays over the story: trimming, replacing or removing it never moves the scenes', () => {
  let { edit, results } = run(newEdit(), [{ op: 'add', nodes: ['s1', 's2'] }]);
  const story = results[0].clips;
  ({ edit, results } = run(edit, [
    { op: 'add', node: 's3', at: 5, overlay: true, dur: 4 },
    { op: 'add', node: 'p1', at: 0, overlay: true, dur: 3 },
  ]));
  const [cam, pic] = results.map((r) => r.clips[0]);
  assert.deepEqual(describeEdit(edit).scenes, story);
  assert.equal(
    clipOf(edit, pic).motion,
    undefined,
    'a picture over the story comes in still',
  );
  const d = describeEdit(edit).clips;
  assert.ok(
    d.find((c) => c.id === cam).over && d.find((c) => c.id === pic).over,
  );
  ({ edit } = run(edit, [{ op: 'trim', clip: cam, from: 3 }]));
  assert.deepEqual(
    [clipOf(edit, cam).at, clipOf(edit, cam).dur, clipOf(edit, cam).in],
    [5, 3, 3],
    'no longer than what’s left of its 6 s file',
  );
  assert.equal(lengthOf(edit), 9);
  ({ edit } = run(edit, [{ op: 'replace', clip: pic, node: 's2' }]));
  assert.deepEqual(describeEdit(edit).scenes, story);
  assert.ok(clipOf(edit, pic).ov);
  ({ edit } = run(edit, [{ op: 'remove', clip: cam }]));
  assert.deepEqual(
    [describeEdit(edit).scenes, lengthOf(edit), clipOf(edit, story[1]).at],
    [story, 9, 5],
  );
  ({ edit } = run(edit, [{ op: 'set', clip: story[1], over: true }]));
  assert.deepEqual(describeEdit(edit).scenes, [story[0]]);
  ({ edit } = run(edit, [{ op: 'set', clip: story[1], over: false }]));
  assert.deepEqual(describeEdit(edit).scenes, story);
});

test('pictures and videos take rounded corners, read back as they were set', () => {
  let { edit, results } = run(newEdit(), [
    { op: 'add', node: 's1' },
    { op: 'add', node: 's3', at: 0, overlay: true },
  ]);
  const cam = results[1].clips[0];
  ({ edit } = run(edit, [
    {
      op: 'set',
      clip: cam,
      scale: 0.25,
      corner_radius: 30,
      crop: [0.2, 0, 0.8, 1],
    },
  ]));
  assert.deepEqual(
    [clipOf(edit, cam).mask, clipOf(edit, cam).rad],
    ['round', 30],
  );
  assert.equal(
    describeEdit(edit).clips.find((c) => c.id === cam).corner_radius,
    30,
  );
  ({ edit } = run(edit, [{ op: 'set', clip: cam, corner_radius: 0 }]));
  assert.deepEqual(
    [clipOf(edit, cam).mask, clipOf(edit, cam).rad],
    [undefined, undefined],
  );
  assert.equal(
    describeEdit(edit).clips.find((c) => c.id === cam).corner_radius,
    undefined,
  );
});
