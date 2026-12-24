import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newEdit,
  clipOf,
  lengthOf,
  removeClips,
  splitClips,
  trimStory,
  setSpeed,
  pickable,
  endOf,
} from '../../src/backend/video/edit.js';
import { valueAt } from '../../src/backend/video/keys.js';
import { applyOps, describeEdit } from '../../src/backend/video/ops.js';

function story(n = 3, extra = []) {
  const tracks = [
    { id: 't1', kind: 'text' },
    { id: 'i1', kind: 'image' },
    { id: 'v1', kind: 'video' },
    { id: 'a1', kind: 'audio' },
  ];
  const ids = ['A', 'B', 'C', 'D'].slice(0, n);
  const clips = [
    ...ids.map((id, i) => ({
      id,
      track: 'v1',
      kind: 'video',
      at: i * 4,
      dur: 4,
      len: 8,
      asset: 'f' + id,
    })),
    {
      id: 'T',
      track: 't1',
      kind: 'text',
      at: 8,
      dur: 4,
      text: 'Chapter three',
    },
    {
      id: 'M',
      track: 'a1',
      kind: 'audio',
      at: 0,
      dur: n * 4,
      len: 60,
      asset: 'song',
    },
    ...extra,
  ];
  return { ...newEdit(), tracks, clips };
}
const at = (e, id) => clipOf(e, id)?.at;
const overlaps = (e) => {
  const out = [];
  for (const a of e.clips)
    for (const b of e.clips)
      if (
        a.id < b.id &&
        a.track === b.track &&
        a.at < endOf(b) - 1e-3 &&
        endOf(a) > b.at + 1e-3
      )
        out.push([a.id, b.id]);
  return out;
};

test('speed set in the inspector moves the story with the clip', () => {
  const e = story();
  const slow = setSpeed(e, 'B', 0.5);
  assert.equal(clipOf(slow, 'B').dur, 8);
  assert.equal(at(slow, 'C'), 12);
  assert.deepEqual(overlaps(slow), []);
  const fast = setSpeed(e, 'B', 2);
  assert.equal(clipOf(fast, 'B').dur, 2);
  assert.equal(at(fast, 'C'), 6);
  assert.equal(lengthOf(fast), 10);
});

test('Delete and close gap keeps titles and music with the story', () => {
  const e = removeClips(story(), ['B'], { ripple: true });
  assert.equal(at(e, 'C'), 4);
  assert.equal(at(e, 'T'), 4);
  assert.equal(endOf(clipOf(e, 'M')), 8);
  const t = removeClips(
    story(3, [
      { id: 'U', track: 't1', kind: 'text', at: 1, dur: 2, text: 'Hi' },
    ]),
    ['U'],
    { ripple: true },
  );
  assert.equal(at(t, 'T'), 6);
  assert.equal(at(t, 'C'), 8);
});

test('a locked lane stays as it is: not picked, not deleted, not rippled', () => {
  const e = {
    ...story(),
    tracks: story().tracks.map((t) =>
      t.id === 't1' ? { ...t, lock: true } : t,
    ),
  };
  assert.ok(!pickable(e).includes('T'));
  assert.ok(pickable(e).includes('A'));
  assert.ok(clipOf(removeClips(e, ['T']), 'T'));
  const d = removeClips(e, ['A'], { ripple: 'scenes' });
  assert.equal(at(d, 'B'), 0);
  assert.equal(at(d, 'T'), 8);
  assert.equal(at(trimStory(e, 'A', 'end', 2), 'T'), 8);
});

test('splitting or trimming a clip keeps its keyframed motion where it was', () => {
  const keyed = {
    ...story(),
    clips: story().clips.map((c) =>
      c.id === 'A'
        ? {
            ...c,
            keys: {
              x: [
                [0, 0],
                [4, 100],
              ],
            },
          }
        : c,
    ),
  };
  const A = clipOf(keyed, 'A');
  const [split, [right]] = splitClips(keyed, ['A'], 2);
  const left = clipOf(split, 'A');
  for (const t of [0, 0.5, 1, 1.5, 2])
    assert.ok(
      Math.abs(valueAt(left, 'x', t) - valueAt(A, 'x', t)) < 0.01,
      `left at ${t}`,
    );
  for (const t of [0, 1, 2])
    assert.ok(
      Math.abs(valueAt(clipOf(split, right), 'x', t) - valueAt(A, 'x', 2 + t)) <
        0.01,
      `right at ${t}`,
    );
  const trimmed = clipOf(trimStory(keyed, 'A', 'start', 1), 'A');
  assert.ok(Math.abs(valueAt(trimmed, 'x', 0) - valueAt(A, 'x', 1)) < 0.01);
});

const NODES = {
  n1: { kind: 'video', asset: 'g1', node: 'n1', name: 'New 1', len: 3 },
  n2: { kind: 'video', asset: 'g2', node: 'n2', name: 'New 2', len: 3 },
};
const item = (ref) => (NODES[ref.node] ? { ...NODES[ref.node] } : null);

test('an agent’s reorder of some scenes plays them in that order, the story as long', () => {
  const e = story(4);
  const r = applyOps(e, [{ op: 'reorder', clips: ['D', 'A'], alone: true }], {
    item,
  });
  assert.ok(r.results[0].ok);
  assert.deepEqual(describeEdit(r.edit).scenes, ['D', 'A', 'B', 'C']);
  assert.deepEqual(
    ['D', 'A', 'B', 'C'].map((id) => at(r.edit, id)),
    [0, 4, 8, 12],
  );
  assert.equal(lengthOf(r.edit), 16);
  assert.deepEqual(overlaps(r.edit), []);
});

test('an agent adding several nodes at a time puts them into the story, not over it', () => {
  const e = story(3);
  const r = applyOps(e, [{ op: 'add', nodes: ['n1', 'n2'], at: 3 }], { item });
  const added = r.results[0].clips;
  assert.deepEqual(
    added.map((id) => at(r.edit, id)),
    [4, 7],
  );
  assert.equal(at(r.edit, 'B'), 10);
  assert.equal(lengthOf(r.edit), 18);
  assert.deepEqual(overlaps(r.edit), []);
  const o = applyOps(
    e,
    [{ op: 'add', nodes: ['n1', 'n2'], at: 3, overlay: true }],
    { item },
  );
  assert.equal(at(o.edit, 'B'), 4);
});
