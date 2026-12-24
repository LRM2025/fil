import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import {
  FREEZE_DUR,
  freezeAt,
  frameOf,
  whyNoFreeze,
} from '../../src/backend/video/freeze.js';
import { heard } from '../../src/backend/video/mix.js';
import { heardClip } from '../../src/backend/video/captions.js';
import { soundEdit } from '../../src/backend/video/splits.js';
import { drawFrame } from '../../src/backend/video/frame.js';
import { Player, carriesOn } from '../../src/backend/video/player.js';
import { applyOps, describeClip } from '../../src/backend/video/ops.js';

function film() {
  let e = E.newEdit();
  [e] = E.addItems(e, [
    { kind: 'video', asset: 'a', name: 'Hook shot', len: 10 },
    { kind: 'video', asset: 'b', name: 'Interview', len: 30 },
    { kind: 'image', asset: 'c', name: 'Outro card' },
  ]);
  const [a, b, c] = e.clips;
  e = E.patchClip(e, b.id, {
    in: 4,
    crop: [0.1, 0, 0.9, 1],
    fx: [{ type: 'mono', amount: 1 }],
    x: 40,
    trans: { type: 'dissolve' },
  });
  e = E.trimStory(e, b.id, 'end', 30);
  e = E.patchClip(e, c.id, { dur: 10 });
  const lane = (kind) => e.tracks.find((t) => t.kind === kind).id;
  e = {
    ...e,
    clips: [
      ...e.clips,
      {
        id: 'vo',
        kind: 'audio',
        track: lane('audio'),
        asset: 'v',
        at: 8,
        dur: 6,
        len: 6,
      },
    ],
  };
  let music;
  [e, music] = E.withLane(e, 'audio');
  e = {
    ...e,
    clips: [
      ...e.clips,
      {
        id: 'mus',
        kind: 'audio',
        track: music,
        asset: 'm',
        at: 0,
        dur: 40,
        len: 300,
      },
    ],
  };
  let over;
  [e, over] = E.withLane(e, 'video');
  e = {
    ...e,
    clips: [
      ...e.clips,
      {
        id: 'br',
        kind: 'video',
        track: over,
        asset: 'r',
        at: 3,
        dur: 5,
        len: 10,
        ov: true,
      },
      {
        id: 'gx',
        kind: 'video',
        track: over,
        asset: 'g',
        at: 9,
        dur: 3,
        len: 3,
        ov: true,
      },
    ],
  };
  return {
    e,
    a: E.clipOf(e, a.id),
    b: E.clipOf(e, b.id),
    c: E.clipOf(e, c.id),
  };
}
const span = (e, id) => [E.clipOf(e, id).at, E.endOf(E.clipOf(e, id))];

test('in the story: the shot stops on its frame and carries on, everything after later by as much', () => {
  const { e, b, c } = film();
  const r = freezeAt(e, b.id, 15);
  assert.ok(r.id, r.why);
  const f = E.clipOf(r.edit, r.id);
  assert.deepEqual(
    [f.at, f.dur, f.freeze, f.track, f.asset],
    [15, FREEZE_DUR, 9, b.track, 'b'],
  );
  assert.deepEqual([f.crop, f.fx, f.x], [b.crop, b.fx, b.x]);
  assert.equal(f.trans, undefined);
  assert.deepEqual(span(r.edit, b.id), [10, 15]);
  const rest = r.edit.clips.find(
    (x) => x.asset === 'b' && x.id !== b.id && x.id !== r.id,
  );
  assert.deepEqual([rest.at, rest.dur, rest.in], [17, 15, 9]);
  assert.equal(rest.trans, undefined);
  assert.deepEqual(span(r.edit, c.id), [32, 42]);
  assert.deepEqual(span(r.edit, 'mus'), [0, 42]);
  assert.deepEqual(span(r.edit, 'vo'), [8, 14]);
  assert.deepEqual(span(r.edit, 'br'), [3, 8]);
  assert.equal(E.lengthOf(r.edit), 42);
  assert.ok(E.inStory(r.edit, f));
});

test('at a clip’s start its first frame before it (its transition with it); at its end, its last after it', () => {
  const { e, a, b } = film();
  const head = freezeAt(e, b.id, 10, 3);
  const f = E.clipOf(head.edit, head.id);
  assert.deepEqual([f.at, f.dur, f.freeze], [10, 3, 4]);
  assert.deepEqual(f.trans, { type: 'dissolve' });
  assert.equal(E.clipOf(head.edit, b.id).trans, undefined);
  assert.deepEqual(span(head.edit, b.id), [13, 33]);
  const tail = freezeAt(e, a.id, 10);
  const g = E.clipOf(tail.edit, tail.id);
  assert.deepEqual([g.at, g.freeze], [10, frameOf(a, 10, 30)]);
  assert.ok(Math.abs(g.freeze - (10 - 1 / 30)) < 1e-3);
  assert.deepEqual(span(tail.edit, b.id), [12, 32]);
  assert.deepEqual(span(tail.edit, a.id), [0, 10]);
});

test('over the story only that video gets longer; what follows on its lane moves as far as it must', () => {
  const { e } = film();
  const r = freezeAt(e, 'br', 5, 2);
  const f = E.clipOf(r.edit, r.id);
  assert.deepEqual([f.at, f.dur, f.freeze, f.ov], [5, 2, 2, true]);
  assert.deepEqual(span(r.edit, 'br'), [3, 5]);
  const rest = r.edit.clips.find(
    (x) => x.asset === 'r' && x.id !== 'br' && x.id !== r.id,
  );
  assert.deepEqual([rest.at, rest.dur, rest.in], [7, 3, 2]);
  assert.deepEqual(span(r.edit, 'gx'), [10, 13]);
  for (const c of e.clips.filter(E.isScene))
    assert.deepEqual(span(r.edit, c.id), span(e, c.id));
});

test('a freeze frame is silent, holds its frame however long it is, and is trimmed, split and kept like any clip', () => {
  const { e, b } = film();
  const r = freezeAt(e, b.id, 15);
  let x = r.edit;
  const f = E.clipOf(x, r.id);
  assert.equal(heard(x, f), false);
  assert.equal(heardClip(x, f), false);
  assert.equal(E.sourceTime(f, 15), 9);
  assert.equal(E.sourceTime(f, 16.9), 9);
  assert.equal(E.maxDurOf(f), E.MAX_LEN);
  x = E.trimStory(x, f.id, 'end', 15 + 40);
  assert.equal(E.clipOf(x, f.id).dur, 40);
  const [y, [half]] = E.splitClips(x, [f.id], 30);
  assert.deepEqual([E.clipOf(y, half).freeze, E.clipOf(y, half).in], [9, 9]);
  assert.equal(E.trimmed(E.clipOf(x, f.id), 'start', 20).freeze, 9);
  assert.equal(E.trimmed(E.clipOf(x, f.id), 'start', 20).in, 9);
  assert.equal(E.setSpeed(x, f.id, 2), x);
  const back = E.unpackEdit(JSON.parse(JSON.stringify(E.packEdit(x))));
  assert.equal(E.clipOf(back, f.id).freeze, 9);
  assert.ok(!soundEdit(x).clips.some((c) => c.id === f.id && heard(x, c)));
  assert.equal(
    whyNoFreeze(f),
    'It’s a freeze frame already: make it longer instead.',
  );
  assert.match(
    whyNoFreeze(E.clipOf(e, e.clips.find((c) => c.kind === 'image').id)),
    /Only a video/,
  );
});

test('drawn and played on its one frame, as the export draws it', () => {
  const { e, b } = film();
  const { edit, id } = freezeAt(e, b.id, 15);
  const asked = [];
  const ctx = new Proxy(
    {},
    {
      get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })),
      set: (o, k, v) => ((o[k] = v), true),
    },
  );
  for (const t of [15, 15.5, 16.9])
    drawFrame(ctx, edit, t, {
      W: 192,
      H: 108,
      media: (c, time) => (c.id === id && asked.push(time), null),
    });
  assert.deepEqual(asked, [9, 9, 9]);
  const p = new Player({ store: {} });
  p.edit = edit;
  const w = p.wanted(16);
  assert.deepEqual([w.get(id).time, w.get(id).on], [9, false]);
  const soon = p.wanted(14.8);
  assert.equal(soon.get(id).soon, false);
  assert.equal(carriesOn(E.clipOf(edit, b.id), E.clipOf(edit, id)), false);
});

test('agents freeze a frame: at a time, or the last frame after it; read back as a freeze frame', () => {
  const { e, a, b, c } = film();
  const r = applyOps(e, [
    { op: 'freeze', clip: b.id, at: 15, dur: 1.5 },
    { op: 'freeze', clip: a.id },
    { op: 'freeze', clip: c.id },
    { op: 'freeze', clip: b.id, dur: 0 },
  ]);
  assert.deepEqual(
    r.results.map((x) => x.ok),
    [true, true, false, false],
  );
  assert.match(r.results[2].error, /Only a video/);
  const [one, two] = r.results.map((x) => x.clips?.[0]);
  const f1 = E.clipOf(r.edit, one),
    f2 = E.clipOf(r.edit, two);
  assert.deepEqual([f1.dur, f1.freeze], [1.5, 9]);
  assert.equal(f2.at, 10);
  assert.match(r.results[0].line, /holds 9 s of its file from 15 to 16.5 s/);
  const d = describeClip(f1);
  assert.equal(d.freeze_frame, 9);
  assert.equal(d.from, undefined);
});
