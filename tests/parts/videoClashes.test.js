import test from 'node:test';
import assert from 'node:assert/strict';
import {
  keptKey,
  packEdit,
  unpackEdit,
  mergeEdits,
  stepOver,
  clipOf,
  endOf,
  trimStory,
  patchClip,
  removeClips,
  isScene,
} from '../../src/backend/video/edit.js';
import {
  ClashNotes,
  MINE_MS,
  clashWords,
  isRecent,
  lostHere,
  noteMine,
  putBack,
  receiptOf,
  underStep,
  underSteps,
  valueAt,
  withMine,
  withReceipt,
} from '../../src/backend/video/clashes.js';

const story = () => {
  let at = 0;
  const clips = [4, 4, 4, 4].map((dur, i) => {
    const c = {
      id: 'ABCD'[i],
      track: 'v1',
      kind: 'video',
      at,
      dur,
      asset: 'f' + i,
      name: 'Shot ' + 'ABCD'[i],
      src: 600,
    };
    at += dur;
    return c;
  });
  clips.push({
    id: 'M',
    track: 'a1',
    kind: 'audio',
    at: 0,
    dur: at,
    asset: 'fm',
    src: 600,
    name: 'Music',
  });
  clips.push({
    id: 'T',
    track: 't1',
    kind: 'text',
    at: 1,
    dur: 1,
    text: 'Hello',
  });
  return unpackEdit({
    v: 1,
    ratio: '16:9',
    fps: 30,
    tracks: [
      { id: 't1', kind: 'text' },
      { id: 'v1', kind: 'video' },
      { id: 'a1', kind: 'audio' },
    ],
    clips,
    chapters: [{ id: 'aa', at: 0, name: 'One' }],
    cap: { on: true, style: { size: 40 } },
  });
};
const P = packEdit;
const lostIn = (b, o, t) => {
  const lost = [];
  const out = unpackEdit(mergeEdits(P(b), P(o), P(t), [], { lost }));
  return { out, lost };
};
const AVA = 'ava-id';
const recent = () => true;

test('what a path holds, and a receipt for it', () => {
  const e = P(story());
  assert.equal(valueAt(e, ['clips', 'A', 'dur']), 4);
  assert.equal(valueAt(e, ['clips', 'Z', 'dur']), undefined);
  assert.equal(valueAt(e, ['cap', 'style', 'size']), 40);
  assert.equal(valueAt(e, ['chapters', 'aa', 'name']), 'One');
  assert.equal(valueAt(e, ['ratio']), '16:9');
  assert.equal(receiptOf([{ path: ['ratio'] }], null), null);
  assert.equal(receiptOf([], AVA), null);
  assert.deepEqual(receiptOf([{ path: ['ratio'] }], AVA).paths, [['ratio']]);
  const list = ['a', 'b', 'c', 'd'].reduce(
    (l, id) => withReceipt(l, { id }),
    undefined,
  );
  assert.deepEqual(
    list.map((x) => x.id),
    ['b', 'c', 'd'],
  );
});

test('she lost: only what was hers, a moment ago, and is now something else', () => {
  const e = story();
  const hers = patchClip(e, 'M', { vol: 0.5 });
  const his = patchClip(e, 'M', { vol: 0.2 });
  const r = { id: 'r1', to: AVA, paths: [['clips', 'M', 'vol']] };
  const seen = new Set();
  const out = lostHere([r], AVA, seen, P(hers), P(his), recent);
  assert.deepEqual(out, [{ path: ['clips', 'M', 'vol'], mine: 0.5 }]);
  assert.deepEqual(lostHere([r], AVA, seen, P(hers), P(his), recent), []);
  const s2 = new Set();
  assert.deepEqual(
    lostHere([{ ...r, to: 'zed' }], AVA, s2, P(hers), P(his), recent),
    [],
  );
  assert.ok(s2.has('r1'));
  assert.deepEqual(lostHere([r], AVA, new Set(), P(his), P(his), recent), []);
  assert.deepEqual(
    lostHere([r], AVA, new Set(), P(hers), P(his), () => false),
    [],
  );
  assert.deepEqual(lostHere(null, AVA, new Set(), P(hers), P(his), recent), []);
});

test('this person’s changes are noted by clip, for a little while', () => {
  const e = story();
  const at = new Map();
  noteMine(at, e, patchClip(e, 'M', { vol: 0.5 }), 1000);
  assert.ok(at.has('clips M'));
  assert.ok(!at.has('clips A'));
  noteMine(at, e, { ...e, cap: { on: false } }, 1000);
  assert.ok(at.has('cap'));
  noteMine(at, e, removeClips(e, ['T']), 1000);
  assert.ok(at.has('clips T'));
  assert.equal(isRecent(at, ['clips', 'M', 'vol'], 1000 + MINE_MS - 1), true);
  assert.equal(isRecent(at, ['clips', 'M', 'vol'], 1000 + MINE_MS + 1), false);
  assert.equal(isRecent(at, ['cap', 'style', 'size'], 1001), true);
  assert.equal(isRecent(at, ['clips', 'A', 'dur'], 1001), false);
});

test('how it reads', () => {
  const name = (id) => ({ A: 'Shot A', B: 'Shot B' })[id] ?? null;
  const f = (...p) => ({ path: p, mine: 1 });
  assert.equal(
    clashWords('Kit', [f('clips', 'A', 'vol')], name),
    'Kit changed the volume of Shot A just as you did, so your change was replaced.',
  );
  assert.equal(
    clashWords('Kit', [f('clips', 'A', 'vol'), f('clips', 'A', 'dur')], name),
    'Kit changed the volume and length of Shot A just as you did, so your changes were replaced.',
  );
  assert.equal(
    clashWords('Kit', [f('clips', 'A', 'mystery')], name),
    'Kit changed Shot A just as you did, so your change was replaced.',
  );
  assert.equal(
    clashWords('Kit', [f('clips', 'A', 'vol'), f('clips', 'B', 'vol')], name),
    'Kit changed 2 clips just as you did, so your changes were replaced.',
  );
  assert.equal(
    clashWords('Kit', [f('cap', 'style', 'size')], name),
    'Kit changed the captions just as you did, so your change was replaced.',
  );
  assert.equal(
    clashWords('Kit', [f('ratio')], name),
    'Kit changed the shape just as you did, so your change was replaced.',
  );
  assert.equal(
    clashWords('Kit', [{ path: ['clips', 'A'], mine: undefined }], name),
    'Kit changed Shot A just as you removed it, so it’s back.',
  );
  assert.equal(
    clashWords('Kit', [{ path: ['clips', 'A'], mine: { id: 'A' } }], name),
    'Kit removed Shot A just as you changed it, so your change is gone.',
  );
  assert.equal(
    clashWords('Kit’s agent', [f('clips', 'Z', 'vol')], name),
    'Kit’s agent changed the volume of that clip just as you did, so your change was replaced.',
  );
});

test('Use mine puts it back as a person would', () => {
  const e = story();
  assert.equal(
    clipOf(
      withMine(patchClip(e, 'M', { vol: 0.2 }), [
        { path: ['clips', 'M', 'vol'], mine: 0.5 },
      ]),
      'M',
    ).vol,
    0.5,
  );
  assert.equal(
    clipOf(
      withMine(patchClip(e, 'M', { vol: 0.2 }), [
        { path: ['clips', 'M', 'vol'], mine: undefined },
      ]),
      'M',
    ).vol,
    undefined,
  );
  assert.equal(
    clipOf(
      putBack(
        patchClip(e, 'T', { box: { x: 1, y: 2 } }),
        ['clips', 'T', 'box', 'x'],
        9,
      ),
      'T',
    ).box.y,
    2,
  );
  const his = trimStory(e, 'A', 'end', 2);
  const back = withMine(his, [{ path: ['clips', 'A', 'dur'], mine: 3 }]);
  assert.equal(clipOf(back, 'A').dur, 3);
  assert.equal(clipOf(back, 'B').at, 3);
  assert.equal(clipOf(back, 'D').at, 11);
  assert.equal(putBack(e, ['ratio'], '1:1').ratio, '1:1');
  assert.equal(putBack(e, ['cap', 'style', 'size'], 60).cap.style.size, 60);
  assert.equal(
    putBack(e, ['chapters', 'aa', 'name'], 'Mine').chapters[0].name,
    'Mine',
  );
  assert.equal(
    putBack(e, ['tracks', 'v1', 'name'], 'Screen').tracks.find(
      (t) => t.id === 'v1',
    ).name,
    'Screen',
  );
  const gone = withMine(e, [{ path: ['clips', 'B'], mine: undefined }]);
  assert.equal(clipOf(gone, 'B'), undefined);
  assert.equal(clipOf(gone, 'C').at, 4);
  const without = removeClips(e, ['B'], { ripple: 'scenes' });
  const mine = { ...clipOf(e, 'B'), name: 'Mine' };
  const again = withMine(without, [{ path: ['clips', 'B'], mine }]);
  assert.equal(clipOf(again, 'B').name, 'Mine');
  assert.equal(clipOf(again, 'B').at, 4);
  assert.equal(clipOf(again, 'C').at, 8);
  const none = withMine(without, [{ path: ['clips', 'B', 'vol'], mine: 0.2 }]);
  assert.equal(keptKey(P(none)), keptKey(P(without)));
});

test('Use mine is a step: ⌘Z takes it back to theirs, and the earlier step leaves theirs', () => {
  const e = story();
  const hers = patchClip(e, 'M', { vol: 0.5 });
  const his = patchClip(e, 'M', { vol: 0.2 });
  const mine = withMine(his, [{ path: ['clips', 'M', 'vol'], mine: 0.5 }]);
  assert.equal(clipOf(mine, 'M').vol, 0.5);
  assert.equal(clipOf(his, 'M').vol, 0.2);
  const { edit: out, kept } = stepOver(hers, e, his);
  assert.equal(clipOf(out, 'M').vol, 0.2);
  assert.equal(kept, 1);
});
test('taking back the change that won brings back what it went over', () => {
  const e = story();
  const hers = patchClip(e, 'M', { vol: 0.5 });
  const his = patchClip(e, 'M', { vol: 0.2 });
  const { lost } = lostIn(e, his, hers);
  assert.equal(lost.length, 1);
  const before = underStep(e, lost);
  assert.equal(clipOf(before, 'M').vol, 0.5);
  assert.equal(clipOf(underStep(his, lost), 'M').vol, 0.2);
  const a3 = trimStory(e, 'A', 'end', 3);
  const a2 = trimStory(e, 'A', 'end', 2);
  const t = lostIn(e, a2, a3);
  const under = underStep(e, t.lost);
  assert.equal(clipOf(under, 'A').dur, 3);
  assert.equal(clipOf(under, 'B').at, 3);
  assert.ok(Math.abs(endOf(clipOf(under, 'A')) - clipOf(under, 'B').at) < 1e-3);
  const { edit: undone } = stepOver(a2, under, t.out);
  assert.equal(keptKey(P(undone)), keptKey(P(a3)));
});

const closed = (e, what) => {
  const list = e.clips.filter(isScene).sort((a, b) => a.at - b.at);
  for (let i = 1; i < list.length; i++)
    assert.ok(
      Math.abs(endOf(list[i - 1]) - list[i].at) < 1e-3,
      `${what}: ${list[i - 1].id} ends at ${endOf(list[i - 1])}, ${list[i].id} starts at ${list[i].at}`,
    );
};
test('a trim of hers under his removal: his ⌘Z brings it back trimmed, the story closed', () => {
  const e = story();
  const hers = trimStory(e, 'B', 'end', 7);
  const his = removeClips(e, ['B'], { ripple: 'scenes' });
  const { out: both, lost } = lostIn(e, his, hers);
  assert.deepEqual(
    lost.map((x) => x.path.join('.')),
    ['clips.B'],
  );
  const want = underStep(e, lost);
  closed(want, 'the step under it');
  assert.equal(clipOf(want, 'B').dur, 3);
  assert.equal(clipOf(want, 'C').at, 7);
  const { edit: undone } = stepOver(underStep(his, lost), want, both);
  closed(undone, 'his undo');
  assert.equal(keptKey(P(undone)), keptKey(P(hers)));
});
test('putting a whole clip back over a different length pulls the story with it', () => {
  const e = story();
  const mine = { ...clipOf(e, 'B'), dur: 3, name: 'Mine' };
  const out = putBack(e, ['clips', 'B'], mine);
  closed(out, 'shorter');
  assert.equal(clipOf(out, 'B').name, 'Mine');
  assert.equal(clipOf(out, 'C').at, 7);
  closed(putBack(out, ['clips', 'B'], { ...mine, dur: 5 }), 'longer');
});
const stepsOf = (list) => {
  const h = {
    past: list.slice(),
    future: [],
    mate: new WeakMap(),
    came: 0,
    merge: null,
  };
  list.forEach((s, i) => h.mate.set(s, { to: list[i + 1], came: 0 }));
  return h;
};
test('only the step that changed a field learns what was under it, and undo all the way stays right', () => {
  const e = story();
  const s1 = patchClip(e, 'T', { text: 'First' });
  const s2 = patchClip(s1, 'M', { vol: 0.2 });
  const s3 = patchClip(s2, 'T', { text: 'Last' });
  const h = stepsOf([e, s1, s2]);
  h.mate.set(s2, { to: s3, came: 0 });
  const hers = patchClip(e, 'M', { vol: 0.5 });
  const { lost } = lostIn(e, s3, hers);
  assert.deepEqual(
    lost.map((x) => x.path.join('.')),
    ['clips.M.vol'],
  );
  underSteps(h, lost);
  assert.equal(clipOf(h.past[1], 'M').vol, 0.5);
  assert.equal(h.past[0], e);
  assert.equal(h.past[2], s2);
  assert.equal(h.mate.get(h.past[1]).to, s2);
  assert.equal(h.came, 1);
  const step = (cur) => {
    const want = h.past.pop();
    const m = h.mate.get(want);
    return stepOver(m.to, want, cur).edit;
  };
  let cur = s3;
  cur = step(cur);
  assert.equal(clipOf(cur, 'T').text, 'First');
  cur = step(cur);
  assert.equal(clipOf(cur, 'M').vol, 0.5);
  cur = step(cur);
  assert.equal(clipOf(cur, 'T').text, 'Hello');
  assert.equal(clipOf(cur, 'M').vol, 0.5);
});
test('both setting one field on every clip of a long edit doesn’t hold the page up', () => {
  let at = 0;
  const clips = Array.from({ length: 2000 }, (_, i) => {
    const c = {
      id: 's' + i,
      track: 'v1',
      kind: 'video',
      at,
      dur: 4,
      asset: 'f' + i,
      name: 'S' + i,
      src: 600,
    };
    at += 4;
    return c;
  });
  const e = unpackEdit({
    v: 1,
    ratio: '16:9',
    fps: 30,
    tracks: [{ id: 'v1', kind: 'video' }],
    clips,
  });
  const all = (vol) => ({ ...e, clips: e.clips.map((c) => ({ ...c, vol })) });
  const { lost } = lostIn(e, all(0.5), all(0.3));
  assert.equal(lost.length, 2000);
  const list = Array.from({ length: 100 }, (_, i) =>
    i % 2 ? patchClip(e, 's1', { name: 'n' + i }) : e,
  );
  const h = stepsOf(list);
  const t = performance.now();
  underSteps(h, lost);
  assert.ok(
    performance.now() - t < 1500,
    `${Math.round(performance.now() - t)} ms`,
  );
  assert.equal(clipOf(h.past[99], 's7').vol, 0.3);
  const none = lost.map((x) => ({ ...x, was: 0.9 }));
  const t2 = performance.now();
  underSteps(stepsOf(list), none);
  assert.ok(
    performance.now() - t2 < 1500,
    `${Math.round(performance.now() - t2)} ms`,
  );
  const trims = lost.slice(0, 300).map((x) => ({
    path: ['clips', x.path[1], 'dur'],
    was: 4,
    mine: 2,
    theirs: 3,
  }));
  const t3 = performance.now();
  const out = underStep(e, trims);
  assert.ok(
    performance.now() - t3 < 1500,
    `${Math.round(performance.now() - t3)} ms`,
  );
  closed(out, 'many trims');
});

const clock = () => {
  const c = { t: 1000, jobs: [] };
  c.now = () => c.t;
  c.later = (fn, ms) => {
    const j = { fn, at: c.t + ms };
    c.jobs.push(j);
    return j;
  };
  c.stop = (j) => {
    c.jobs = c.jobs.filter((x) => x !== j);
  };
  c.pass = (ms) => {
    const until = c.t + ms;
    for (;;) {
      const j = c.jobs
        .filter((x) => x.at <= until)
        .sort((a, b) => a.at - b.at)[0];
      if (!j) break;
      c.t = j.at;
      c.jobs = c.jobs.filter((x) => x !== j);
      j.fn();
    }
    c.t = until;
  };
  return c;
};
const KIT = { id: 'kit', name: 'Kit' };
const item = (mine, f = 'vol') => ({ path: ['clips', 'M', f], mine });
test('someone typing or dragging: their many saves are said once, her newest value kept', () => {
  const c = clock();
  const said = [];
  const n = new ClashNotes({
    say: (who, items) => said.push([who.name, items]),
    now: c.now,
    later: c.later,
    stop: c.stop,
  });
  for (let i = 0; i < 12; i++) {
    n.add(KIT, [item(i)]);
    c.pass(700);
  }
  c.pass(3000);
  assert.equal(said.length, 1);
  assert.equal(said[0][1][0].mine, 11);
  c.pass(25000);
  n.add(KIT, [item(40)]);
  c.pass(2000);
  assert.equal(said.length, 2);
});
test('several fields at once are one note; another person is another', () => {
  const c = clock();
  const said = [];
  const n = new ClashNotes({
    say: (who, items) => said.push([who.name, items.length]),
    now: c.now,
    later: c.later,
    stop: c.stop,
  });
  n.add(KIT, [item(1, 'vol')]);
  c.pass(500);
  n.add(KIT, [item(1, 'dur')]);
  c.pass(500);
  n.add({ id: 'zed', name: 'Zed' }, [item(1, 'dur')]);
  c.pass(3000);
  assert.deepEqual(said, [
    ['Kit', 2],
    ['Zed', 1],
  ]);
});
test('nothing is said under a drag; it waits for the let go', () => {
  const c = clock();
  const said = [];
  let dragging = true;
  const n = new ClashNotes({
    say: (who) => said.push(who.name),
    busy: () => dragging,
    now: c.now,
    later: c.later,
    stop: c.stop,
  });
  n.add(KIT, [item(1)]);
  c.pass(4000);
  assert.deepEqual(said, []);
  dragging = false;
  c.pass(400);
  assert.deepEqual(said, ['Kit']);
});
test('a steady stream of new fields still says something within a few seconds', () => {
  const c = clock();
  const said = [];
  const n = new ClashNotes({
    say: (who, items) => said.push(items.length),
    now: c.now,
    later: c.later,
    stop: c.stop,
  });
  for (let i = 0; i < 20; i++) {
    n.add(KIT, [item(1, 'f' + i)]);
    c.pass(600);
  }
  c.pass(2000);
  assert.ok(said.length >= 2 && said[0] < 20);
  assert.equal(
    said.reduce((a, b) => a + b, 0),
    20,
  );
});
