import test from 'node:test';
import assert from 'node:assert/strict';
import {
  keptKey,
  mergeEdits,
  packEdit,
  unpackEdit,
  rebase,
  stepOver,
  moveClips,
  patchClip,
  clipOf,
  trimStory,
  removeClips,
  endOf,
  seenEnd,
} from '../../src/backend/video/edit.js';
import { Keeper } from '../../src/backend/video/keeper.js';

const jsonb = (v) =>
  Array.isArray(v)
    ? v.map(jsonb)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
            .map((k) => [k, jsonb(v[k])]),
        )
      : v;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edit = () =>
  packEdit(
    unpackEdit({
      v: 1,
      ratio: '16:9',
      fps: 30,
      tracks: [
        { id: 't1', kind: 'text' },
        { id: 'v1', kind: 'video' },
        { id: 'a1', kind: 'audio' },
      ],
      clips: [
        {
          id: 'A',
          track: 'v1',
          kind: 'video',
          at: 0,
          dur: 4,
          asset: 'fa',
          name: 'Shot A',
          trans: { type: 'dissolve', dur: 0.5 },
        },
        {
          id: 'B',
          track: 'v1',
          kind: 'video',
          at: 4,
          dur: 4,
          asset: 'fb',
          name: 'Shot B',
        },
        {
          id: 'T',
          track: 't1',
          kind: 'text',
          at: 1,
          dur: 2,
          text: 'Hello',
          style: 'title',
        },
        {
          id: 'M',
          track: 'a1',
          kind: 'audio',
          at: 0,
          dur: 8,
          asset: 'fm',
          vol: 0.8,
        },
      ],
      cap: { on: true, preset: 'bold', style: { size: 40, color: '#fff' } },
    }),
  );
const withClip = (e, id, patch) => ({
  ...e,
  clips: e.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
});
const without = (e, id) => ({
  ...e,
  clips: e.clips.filter((c) => c.id !== id),
});
const clip = (e, id) => e.clips.find((c) => c.id === id);

test('an edit as the database hands it back is the same edit', () => {
  const e = edit();
  const back = jsonb(structuredClone(e));
  assert.notEqual(JSON.stringify(back), JSON.stringify(e));
  assert.equal(keptKey(back), keptKey(e));
  assert.notEqual(keptKey(withClip(e, 'A', { dur: 3 })), keptKey(e));
});

test("the editor's own save coming back isn't taken in as a change", async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const e1 = withClip(e0, 'B', { at: 5 });
  assert.equal(
    await k.save(
      () => e1,
      async () => true,
    ),
    true,
  );
  assert.equal(k.takeIn(e1, e1), null);
  assert.equal(k.takeIn(jsonb(structuredClone(e1)), e1), null);
  assert.ok(k.holds(jsonb(structuredClone(e1))));
});

test('its own save coming back while it is still on its way is no change either', async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const e1 = withClip(e0, 'B', { at: 5 });
  let land;
  const p = k.save(
    () => e1,
    () => new Promise((r) => (land = r)),
  );
  await sleep(0);
  assert.ok(k.saving);
  assert.equal(k.takeIn(jsonb(structuredClone(e1)), e1), null);
  land(true);
  assert.equal(await p, true);
  assert.ok(!k.saving);
});

test('an undo made while its save is on its way is saved too', async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  let here = withClip(e0, 'B', { at: 5 });
  const sends = [];
  const send = async (p) => {
    sends.push(p);
    await sleep(20);
    return true;
  };
  const first = k.save(() => here, send);
  await sleep(5);
  here = e0;
  const second = k.save(() => here, send);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(sends.length, 2);
  assert.equal(keptKey(sends[1]), keptKey(e0));
  assert.ok(k.holds(e0));
});

test('saves land in the order they were made', async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const order = [];
  const send = (ms) => async (p) => {
    await sleep(ms);
    order.push(clip(p, 'B').at);
    return true;
  };
  const a = k.save(() => withClip(e0, 'B', { at: 5 }), send(30));
  const b = k.save(() => withClip(e0, 'B', { at: 6 }), send(1));
  await Promise.all([a, b]);
  assert.deepEqual(order, [5, 6]);
});

test("a save that fails isn't taken as kept, and what can't be read isn't sent", async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const e1 = withClip(e0, 'B', { at: 5 });
  assert.equal(
    await k.save(
      () => e1,
      async () => false,
    ),
    false,
  );
  assert.ok(k.holds(e0));
  let sent = 0;
  assert.equal(
    await k.save(
      async () => false,
      async () => ++sent,
    ),
    false,
  );
  assert.equal(sent, 0);
  assert.equal(
    await k.save(
      () => e0,
      async () => ++sent,
    ),
    true,
  );
  assert.equal(sent, 0);
});

test('a change made elsewhere is taken in whole when nothing changed here', () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const theirs = jsonb(withClip(e0, 'T', { text: 'Hi there' }));
  assert.equal(k.takeIn(theirs, e0), theirs);
  assert.ok(k.holds(theirs));
});

test('a change made elsewhere while something here is unsaved keeps both', () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const ours = withClip(e0, 'B', { at: 5 });
  const theirs = jsonb(withClip(e0, 'T', { text: 'Hi there' }));
  const took = k.takeIn(theirs, ours);
  assert.equal(clip(took, 'B').at, 5);
  assert.equal(clip(took, 'T').text, 'Hi there');
  assert.ok(k.holds(theirs));
  assert.ok(!k.holds(took));
});

test('merging: the side that changed a clip has it, ours where both did', () => {
  const base = edit();
  const ours = without(
    withClip(withClip(base, 'A', { dur: 3 }), 'B', { name: 'Ours' }),
    'M',
  );
  const theirs = withClip(
    withClip(without(base, 'T'), 'B', { name: 'Theirs' }),
    'M',
    { vol: 0.2 },
  );
  const m = mergeEdits(base, ours, theirs);
  assert.equal(clip(m, 'A').dur, 3);
  assert.equal(clip(m, 'B').name, 'Ours');
  assert.equal(clip(m, 'T'), undefined);
  assert.equal(clip(m, 'M'), undefined);
});

test('merging: clips, lanes and settings made there come in', () => {
  const base = edit();
  const ours = withClip(base, 'A', { dur: 3 });
  const theirs = {
    ...base,
    ratio: '9:16',
    tracks: [{ id: 't2', kind: 'text' }, ...base.tracks],
    clips: [
      ...base.clips,
      { id: 'N', track: 't2', kind: 'text', at: 0, dur: 1, text: 'New' },
    ],
    cap: { ...base.cap, preset: 'karaoke' },
  };
  const m = mergeEdits(base, ours, theirs);
  assert.equal(m.ratio, '9:16');
  assert.equal(m.cap.preset, 'karaoke');
  const lanes = base.tracks.map((t) => t.id);
  assert.deepEqual(lanes, ['t1', 'i1', 'v1', 'a1']);
  assert.deepEqual(
    m.tracks.map((t) => t.id),
    ['t2', ...lanes],
  );
  assert.equal(clip(m, 'N').track, 't2');
  assert.equal(clip(m, 'A').dur, 3);
  const ours2 = {
    ...ours,
    tracks: [...base.tracks, { id: 'a2', kind: 'audio' }],
  };
  const theirs2 = {
    ...base,
    tracks: [
      base.tracks[0],
      { id: 'v2', kind: 'video' },
      ...base.tracks.slice(1),
    ],
  };
  assert.deepEqual(
    mergeEdits(base, ours2, theirs2).tracks.map((t) => t.id),
    ['t1', 'v2', 'i1', 'v1', 'a1', 'a2'],
  );
});

test("merging: a clip as this tab sent it isn't someone else's change", () => {
  const base = edit();
  const sent = withClip(base, 'B', { at: 5 });
  const theirs = withClip(sent, 'T', { text: 'Hi there' });
  const m = mergeEdits(base, base, theirs, [sent]);
  assert.equal(clip(m, 'B').at, 4);
  assert.equal(clip(m, 'T').text, 'Hi there');
});

test('a change made elsewhere on top of a save still on its way keeps an undo made since', async () => {
  const e0 = edit();
  const k = new Keeper(e0);
  const e1 = withClip(e0, 'B', { at: 5 });
  let land;
  const p = k.save(
    () => e1,
    () => new Promise((r) => (land = r)),
  );
  await sleep(0);
  const took = k.takeIn(jsonb(withClip(e1, 'T', { text: 'Hi there' })), e0);
  assert.equal(clip(took, 'B').at, 4);
  assert.equal(clip(took, 'T').text, 'Hi there');
  land(true);
  await p;
});

test('a drag let go keeps what changed while it was held', () => {
  const base = unpackEdit(edit());
  const draft = moveClips(base, ['T'], 1);
  const cur = patchClip(base, 'M', { vol: 0.2 });
  const out = rebase(draft, base, cur);
  assert.equal(clipOf(out, 'T').at, 2);
  assert.equal(clipOf(out, 'M').vol, 0.2);
  assert.equal(
    clipOf(rebase(draft, base, moveClips(base, ['T'], -0.5)), 'T').at,
    2,
  );
  assert.equal(rebase(draft, base, base), draft);
});

const nodeOf = (packed) => {
  const node = {
    version: 1,
    packed,
    write: (p, from) => {
      if (from !== node.version) return 'moved';
      node.version += 1;
      node.packed = jsonb(structuredClone(p));
      return node.version;
    },
  };
  return node;
};
const saveUp = async (k, node, here) => {
  for (let i = 0; i < 4; i++) {
    const r = await k.save(
      () => here.edit,
      async (p, from) => node.write(p, from),
    );
    if (r !== 'moved') return r;
    here.edit = k.takeIn(node.packed, here.edit, node.version) || here.edit;
  }
  return 'moved';
};
const cut = (e, id, at, newId) => {
  const c = clip(e, id);
  const left = at - c.at;
  return {
    ...withClip(e, id, { dur: left }),
    clips: [
      ...withClip(e, id, { dur: left }).clips,
      { ...c, id: newId, at, dur: c.dur - left },
    ],
  };
};

test('two cuts at once: both are kept, with no hole', async () => {
  const start = edit();
  const node = nodeOf(start);
  const ka = new Keeper(start, 1),
    kk = new Keeper(start, 1);
  const a = { edit: cut(start, 'A', 2, 'A2') },
    b = { edit: cut(start, 'B', 6, 'B2') };
  assert.equal(await saveUp(ka, node, a), true);
  const held = node.packed;
  assert.equal(
    await kk.save(
      () => b.edit,
      async (p, from) => node.write(p, from),
    ),
    'moved',
  );
  assert.equal(node.packed, held);
  assert.equal(kk.behind, true);
  assert.equal(await saveUp(kk, node, b), true);
  const end = node.packed;
  assert.deepEqual(end.clips.map((c) => c.id).sort(), [
    'A',
    'A2',
    'B',
    'B2',
    'M',
    'T',
  ]);
  assert.equal(clip(end, 'A').dur, 2);
  assert.equal(clip(end, 'A2').at, 2);
  assert.equal(clip(end, 'B').dur, 2);
  assert.equal(clip(end, 'B2').at, 6);
  const back = ka.takeIn(end, a.edit, node.version);
  assert.equal(keptKey(back), keptKey(end));
});

test('a refused save stays behind until what moved the node comes in', async () => {
  const e = edit();
  const k = new Keeper(e, 3);
  assert.equal(
    await k.save(
      () => withClip(e, 'B', { at: 5 }),
      async () => 'moved',
    ),
    'moved',
  );
  assert.equal(k.behind, true);
  assert.equal(k.holds(e), true);
  k.takeIn(e, e, 3);
  assert.equal(k.behind, true);
  k.takeIn(withClip(e, 'T', { text: 'Hi' }), e, 4);
  assert.equal(k.behind, false);
  assert.equal(k.version, 4);
});

test('a change that came in while a save was on its way is not left behind', async () => {
  const e = edit();
  const k = new Keeper(e, 3);
  const theirs = withClip(e, 'T', { text: 'Hi' });
  let took;
  const r = await k.save(
    () => withClip(e, 'B', { at: 5 }),
    async () => {
      took = k.takeIn(theirs, withClip(e, 'B', { at: 5 }), 4);
      return 'moved';
    },
  );
  assert.equal(r, 'moved');
  assert.equal(k.behind, false);
  assert.equal(clip(took, 'T').text, 'Hi');
  assert.equal(clip(took, 'B').at, 5);
});

test('its own save landing never takes back something newer that came in', async () => {
  const e = edit();
  const k = new Keeper(e, 1);
  const s1 = withClip(e, 'B', { at: 5 });
  const s2 = withClip(s1, 'T', { text: 'Hi' });
  await k.save(
    () => s1,
    async () => {
      k.takeIn(s2, s1, 3);
      return 2;
    },
  );
  assert.equal(k.version, 3);
  assert.equal(k.holds(s2), true);
});

test('a row older than what it has is passed over', () => {
  const e = edit();
  const newer = withClip(e, 'B', { at: 5 });
  const k = new Keeper(newer, 5);
  assert.equal(k.takeIn(e, newer, 4), null);
  assert.equal(k.version, 5);
});

test("someone else's undo reaches a tab whose last save it takes back", async () => {
  const e = edit();
  const k = new Keeper(e, 1);
  const s1 = withClip(e, 'B', { at: 5 });
  await k.save(
    () => s1,
    async () => 2,
  );
  assert.equal(keptKey(k.takeIn(e, s1, 3)), keptKey(e));
});

test('merging: different fields of one clip are both kept', () => {
  const e = edit();
  const out = mergeEdits(
    e,
    withClip(e, 'B', { at: 5 }),
    withClip(e, 'B', { dur: 3 }),
  );
  assert.equal(clip(out, 'B').at, 5);
  assert.equal(clip(out, 'B').dur, 3);
  const s = withClip(e, 'T', { box: { x: 1, y: 2 } });
  const both = mergeEdits(
    s,
    withClip(s, 'T', { box: { x: 9, y: 2 } }),
    withClip(s, 'T', { box: { x: 1, y: 7 } }),
  );
  assert.deepEqual(clip(both, 'T').box, { x: 9, y: 7 });
  assert.equal(
    clip(
      mergeEdits(e, withClip(e, 'B', { dur: 2 }), withClip(e, 'B', { dur: 3 })),
      'B',
    ).dur,
    2,
  );
});

const scenes = (...lens) => {
  let at = 0;
  return {
    v: 1,
    ratio: '16:9',
    fps: 30,
    tracks: [{ id: 'v1', kind: 'video' }],
    clips: lens.map((dur, i) => {
      const c = {
        id: 'ABCD'[i],
        track: 'v1',
        kind: 'video',
        at,
        dur,
        asset: 'f' + i,
      };
      at += dur;
      return c;
    }),
  };
};
const cutOut = (e, id) => {
  const c = clip(e, id);
  return {
    ...e,
    clips: e.clips
      .filter((x) => x.id !== id)
      .map((x) => (x.at > c.at ? { ...x, at: x.at - c.dur } : x)),
  };
};
const layout = (e) =>
  e.clips
    .map((c) => `${c.id}@${c.at}/${c.track}`)
    .sort()
    .join(' ');
test('merging: two people cutting different scenes, either way round', () => {
  const e = scenes(4, 4, 4, 4);
  const a = cutOut(e, 'A'),
    c = cutOut(e, 'C');
  assert.equal(layout(mergeEdits(e, a, c)), 'B@0/v1 D@4/v1');
  assert.equal(layout(mergeEdits(e, c, a)), 'B@0/v1 D@4/v1');
  const u = scenes(4, 6, 4);
  assert.equal(layout(mergeEdits(u, cutOut(u, 'A'), cutOut(u, 'B'))), 'C@0/v1');
  assert.equal(layout(mergeEdits(u, cutOut(u, 'B'), cutOut(u, 'A'))), 'C@0/v1');
  assert.equal(layout(mergeEdits(e, a, a)), 'B@0/v1 C@4/v1 D@8/v1');
});
test('merging: a clip moved by hand on both sides lands where one of them put it', () => {
  const e = edit();
  assert.equal(
    clip(
      mergeEdits(e, withClip(e, 'T', { at: 3 }), withClip(e, 'T', { at: 5 })),
      'T',
    ).at,
    3,
  );
});
test('merging: a clip changed here and taken out there stays, one only moved along goes', () => {
  const e = edit();
  assert.equal(
    clip(
      mergeEdits(e, withClip(e, 'B', { name: 'Here' }), without(e, 'B')),
      'B',
    ).name,
    'Here',
  );
  assert.equal(
    clip(mergeEdits(e, withClip(e, 'B', { at: 2 }), without(e, 'B')), 'B'),
    undefined,
  );
});
test('merging: a caption file and what goes with it come from one side', () => {
  const e = {
    ...edit(),
    cap: { on: true, file: 'c0', n: 10, style: { size: 40 } },
  };
  const out = mergeEdits(
    e,
    { ...e, cap: { ...e.cap, file: 'cOurs', n: 11 } },
    { ...e, cap: { ...e.cap, file: 'cTheirs', n: 12, style: { size: 50 } } },
  );
  assert.equal(out.cap.file, 'cOurs');
  assert.equal(out.cap.n, 11);
  assert.equal(out.cap.style.size, 50);
  const only = mergeEdits(
    e,
    { ...e, cap: { ...e.cap, on: false } },
    { ...e, cap: { ...e.cap, file: 'cTheirs', n: 12 } },
  );
  assert.deepEqual(
    [only.cap.on, only.cap.file, only.cap.n],
    [false, 'cTheirs', 12],
  );
});
test('a tab that can read nothing on the node lets go, and saves over it', async () => {
  const e = edit();
  const k = new Keeper(e, 3);
  assert.equal(
    await k.save(
      () => withClip(e, 'B', { at: 5 }),
      async () => 'moved',
    ),
    'moved',
  );
  assert.equal(k.behind, true);
  k.letGo();
  assert.equal(k.behind, false);
  let from = 'unset';
  assert.equal(
    await k.save(
      () => withClip(e, 'B', { at: 5 }),
      async (p, v) => ((from = v), 9),
    ),
    true,
  );
  assert.equal(from, null);
  assert.equal(k.version, 9);
});
test('merging: a clip nudged here as a cut moves it up keeps both moves', () => {
  const e = edit();
  const ours = withClip(e, 'B', { at: 4.5 });
  const theirs = without(withClip(e, 'B', { at: 0 }), 'A');
  const out = mergeEdits(e, ours, theirs);
  assert.equal(clip(out, 'A'), undefined);
  assert.equal(clip(out, 'B').at, 0.5);
  assert.equal(
    clip(
      mergeEdits(e, withClip(e, 'B', { at: 6 }), withClip(e, 'B', { at: 6 })),
      'B',
    ).at,
    6,
  );
});

test('merging: chapters and lanes by their own ids', () => {
  const e = {
    ...edit(),
    chapters: [
      { id: 'aa', at: 0 },
      { id: 'bb', at: 4, name: 'Two' },
    ],
  };
  const ours = {
    ...e,
    chapters: [...e.chapters, { id: 'cc', at: 6, name: 'Three' }],
  };
  const theirs = {
    ...e,
    chapters: [{ id: 'aa', at: 0, name: 'One' }, e.chapters[1]],
  };
  assert.deepEqual(
    mergeEdits(e, ours, theirs).chapters.map((c) => [c.id, c.name]),
    [
      ['aa', 'One'],
      ['bb', 'Two'],
      ['cc', 'Three'],
    ],
  );
  const lanes = mergeEdits(
    e,
    {
      ...e,
      tracks: e.tracks.map((t) =>
        t.id === 'v1' ? { ...t, name: 'Screen' } : t,
      ),
    },
    {
      ...e,
      tracks: e.tracks.map((t) => (t.id === 'a1' ? { ...t, mute: true } : t)),
    },
  );
  assert.equal(lanes.tracks.find((t) => t.id === 'v1').name, 'Screen');
  assert.equal(lanes.tracks.find((t) => t.id === 'a1').mute, true);
});

test('undo takes back only your own step, and theirs stays', () => {
  const before = unpackEdit(edit());
  const after = patchClip(before, 'B', { vol: 0.5 });
  const cur = patchClip(after, 'T', { text: 'Theirs' });
  const { edit: out, kept } = stepOver(after, before, cur);
  assert.equal(clipOf(out, 'B').vol ?? 1, clipOf(before, 'B').vol ?? 1);
  assert.equal(clipOf(out, 'T').text, 'Theirs');
  assert.equal(kept, 0);
  const back = stepOver(
    out,
    cur,
    patchClip(out, 'T', { text: 'Theirs again' }),
  );
  assert.equal(clipOf(back.edit, 'B').vol, 0.5);
  assert.equal(clipOf(back.edit, 'T').text, 'Theirs again');
});
test('undo leaves what someone has changed since on the same thing, and says so', () => {
  const before = unpackEdit(edit());
  const after = patchClip(before, 'B', { vol: 0.5 });
  const cur = patchClip(after, 'B', { vol: 0.2, name: 'Theirs' });
  const { edit: out, kept } = stepOver(after, before, cur);
  assert.equal(clipOf(out, 'B').vol, 0.2);
  assert.equal(clipOf(out, 'B').name, 'Theirs');
  assert.equal(kept, 1);
});
test('undo brings back a clip you removed, and keeps a clip they added', () => {
  const before = unpackEdit(edit());
  const after = { ...before, clips: before.clips.filter((c) => c.id !== 'T') };
  const cur = patchClip(after, 'B', { name: 'Theirs' });
  const { edit: out } = stepOver(after, before, cur);
  assert.equal(clipOf(out, 'T').text, 'Hello');
  assert.equal(clipOf(out, 'B').name, 'Theirs');
  const added = {
    ...before,
    clips: [...before.clips, { ...clipOf(before, 'T'), id: 'N', at: 5 }],
  };
  const theirs = {
    ...added,
    clips: [...added.clips, { ...clipOf(before, 'T'), id: 'K', at: 3 }],
  };
  const gone = stepOver(added, before, theirs).edit;
  assert.equal(clipOf(gone, 'N'), undefined);
  assert.equal(clipOf(gone, 'K').at, 3);
});
test('undoing a move after a cut of theirs moved it up takes back only your part', () => {
  const before = unpackEdit(edit());
  const after = patchClip(before, 'T', { at: 3 });
  const cur = patchClip(patchClip(after, 'T', { at: 2 }), 'B', { at: 3 });
  const { edit: out, kept } = stepOver(after, before, cur);
  assert.equal(clipOf(out, 'T').at, 0);
  assert.equal(clipOf(out, 'B').at, 3);
  assert.equal(kept, 0);
});
test('undoing a move someone has since moved by hand leaves theirs, and says so', () => {
  const before = unpackEdit(edit());
  const after = patchClip(before, 'T', { at: 3 });
  const { edit: out, kept } = stepOver(
    after,
    before,
    patchClip(after, 'T', { at: 2 }),
  );
  assert.equal(clipOf(out, 'T').at, 2);
  assert.equal(kept, 1);
});

const story = (...lens) => {
  let at = 0;
  const clips = lens.map((dur, i) => {
    const c = {
      id: 'ABCDEF'[i],
      track: 'v1',
      kind: 'video',
      at,
      dur,
      asset: 'f' + i,
      name: 'Shot ' + 'ABCDEF'[i],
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
  });
  clips.push({
    id: 'T',
    track: 't1',
    kind: 'text',
    at: lens[0] + lens[1] + 1,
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
  });
};
const put = (base, ours, theirs) =>
  unpackEdit(mergeEdits(packEdit(base), packEdit(ours), packEdit(theirs)));
const noGaps = (e, what, music = true) => {
  const scenes = e.clips
    .filter((c) => c.kind === 'video')
    .sort((a, b) => a.at - b.at);
  scenes.forEach((c, i) => {
    assert.equal(c.track, 'v1', `${what}: ${c.id} stays on its lane`);
    if (i)
      assert.ok(
        Math.abs(endOf(scenes[i - 1]) - c.at) < 1e-3,
        `${what}: ${scenes[i - 1].id} ends at ${endOf(scenes[i - 1])}, ${c.id} starts at ${c.at}`,
      );
  });
  if (music)
    assert.ok(
      Math.abs(endOf(clipOf(e, 'M')) - seenEnd(e)) < 1e-3,
      `${what}: the music ends at ${endOf(clipOf(e, 'M'))}, the scenes at ${seenEnd(e)}`,
    );
};
test('merging: two equal ripples with nothing taken out leave no gap, and both stay', () => {
  const e = story(4, 4, 4, 4);
  const a = trimStory(e, 'A', 'end', 3);
  const c = trimStory(e, 'C', 'end', 11);
  for (const [what, m] of [
    ['either way', put(e, a, c)],
    ['or the other', put(e, c, a)],
  ]) {
    noGaps(m, what);
    assert.equal(clipOf(m, 'A').dur, 3);
    assert.equal(clipOf(m, 'C').dur, 3);
    assert.equal(clipOf(m, 'D').at, 10);
    assert.equal(clipOf(m, 'M').dur, 14);
  }
  const ab = put(e, trimStory(e, 'A', 'end', 3), trimStory(e, 'B', 'end', 7));
  noGaps(ab, 'side by side');
  assert.equal(clipOf(ab, 'D').at, 10);
});
test('merging: the same trim on both sides is one trim', () => {
  const e = story(4, 4, 4, 4);
  const m = put(e, trimStory(e, 'A', 'end', 3), trimStory(e, 'A', 'end', 3));
  noGaps(m, 'one trim');
  assert.equal(clipOf(m, 'B').at, 3);
  assert.equal(clipOf(m, 'D').at, 11);
});
test('merging: one scene trimmed on both sides, by different amounts: ours, with what follows against it', () => {
  const e = story(4, 4, 4, 4);
  const m = put(e, trimStory(e, 'A', 'end', 2), trimStory(e, 'A', 'end', 3));
  noGaps(m, 'ours shorter');
  assert.equal(clipOf(m, 'A').dur, 2);
  assert.equal(clipOf(m, 'B').at, 2);
  const longer = put(
    e,
    trimStory(e, 'A', 'end', 3),
    trimStory(e, 'A', 'end', 2),
  );
  noGaps(longer, 'ours longer');
  assert.equal(clipOf(longer, 'A').dur, 3);
  noGaps(
    put(e, trimStory(e, 'B', 'end', 9.5), trimStory(e, 'B', 'end', 7)),
    'one each way',
  );
});
test('merging: what plays over a scene stays on it through both trims', () => {
  const e = story(4, 4, 4, 4);
  const m = put(e, trimStory(e, 'A', 'end', 3), trimStory(e, 'C', 'end', 11));
  assert.equal(clipOf(m, 'T').at, 8);
  const same = put(e, trimStory(e, 'A', 'end', 2), trimStory(e, 'A', 'end', 3));
  assert.equal(clipOf(same, 'T').at, 7);
  const over = {
    ...e,
    clips: [
      ...e.clips,
      { id: 'U', track: 't1', kind: 'text', at: 1, dur: 0.5, text: 'Early' },
    ],
  };
  assert.equal(
    clipOf(
      put(over, trimStory(over, 'A', 'end', 2), trimStory(over, 'A', 'end', 3)),
      'U',
    ).at,
    1,
  );
});
test('merging: a gap someone made on purpose stays', () => {
  const e = story(4, 4, 4, 4);
  const moved = patchClip(e, 'C', { at: 9 });
  const m = put(e, moved, trimStory(e, 'A', 'end', 3));
  assert.equal(clipOf(m, 'A').dur, 3);
  assert.equal(clipOf(m, 'B').at, 3);
  assert.ok(Math.abs(clipOf(m, 'C').at - endOf(clipOf(m, 'B'))) > 0.5);
  const held = patchClip(story(4, 4, 4, 4), 'D', { at: 14 });
  const both = put(
    held,
    trimStory(held, 'A', 'end', 3),
    trimStory(held, 'B', 'end', 7),
  );
  assert.ok(clipOf(both, 'D').at - endOf(clipOf(both, 'C')) > 1.5);
});
test('undoing a trim someone has trimmed further: theirs stays, with no gap', () => {
  const e = story(4, 4, 4, 4);
  const mine = trimStory(e, 'A', 'end', 3);
  const cur = trimStory(mine, 'A', 'end', 2);
  const { edit: out, kept } = stepOver(mine, e, cur);
  noGaps(out, 'undo');
  assert.equal(clipOf(out, 'A').dur, 2);
  assert.equal(clipOf(out, 'B').at, 2);
  assert.ok(kept > 0);
  assert.equal(keptKey(packEdit(out)), keptKey(packEdit(cur)));
  noGaps(stepOver(e, mine, cur).edit, 'redo');
});
test('both trim one scene, then one undoes: nobody is left with a gap', () => {
  const e = story(4, 4, 4, 4);
  const ava = trimStory(e, 'A', 'end', 3);
  const kit = trimStory(e, 'A', 'end', 2);
  const both = put(e, kit, ava);
  const a = stepOver(ava, e, both);
  noGaps(a.edit, 'her undo');
  assert.equal(clipOf(a.edit, 'A').dur, 2);
  assert.equal(a.kept > 0, true);
  const k = stepOver(kit, e, both);
  noGaps(k.edit, 'his undo');
  assert.equal(clipOf(k.edit, 'A').dur, 4);
  assert.equal(clipOf(k.edit, 'B').at, 4);
});
test('undoing one of two equal ripples takes back only that one', () => {
  const e = story(4, 4, 4, 4);
  const a = trimStory(e, 'A', 'end', 3);
  const c = trimStory(e, 'C', 'end', 11);
  const both = put(e, c, a);
  const { edit: out } = stepOver(a, e, both);
  noGaps(out, 'undo of hers');
  assert.equal(clipOf(out, 'A').dur, 4);
  assert.equal(clipOf(out, 'C').dur, 3);
  assert.equal(clipOf(out, 'D').at, 11);
});
test('any two sets of trims, either way round, and either undone: no gap, and each trim where only one person made it', () => {
  let seed = 41;
  const rnd = (n) =>
    ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * n;
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
  const trims = (e) => {
    let out = e;
    const made = new Map();
    for (let k = 1 + Math.floor(rnd(3)); k > 0; k--) {
      const id = ids[Math.floor(rnd(ids.length))];
      const c = clipOf(out, id);
      const side = rnd(1) < 0.7 ? 'end' : 'start';
      const by = Math.round((rnd(4) - 2) * 10) / 10 || 0.5;
      out = trimStory(
        out,
        id,
        side,
        side === 'end' ? endOf(c) + by : c.at + by,
      );
      if (clipOf(out, id).dur !== clipOf(e, id).dur)
        made.set(id, clipOf(out, id).dur);
      else made.delete(id);
    }
    return [out, made];
  };
  for (let n = 0; n < 400; n++) {
    const e = story(4, 3, 5, 4, 2, 6);
    const [a, mineA] = trims(e);
    const [k, mineK] = trims(e);
    const both = put(e, k, a);
    const music = [a, k].every(
      (x) => Math.abs(endOf(clipOf(x, 'M')) - seenEnd(x)) < 1e-3,
    );
    noGaps(both, `round ${n}`, music);
    for (const [id, dur] of mineK)
      assert.equal(clipOf(both, id).dur, dur, `round ${n}: ours, ${id}`);
    for (const [id, dur] of mineA)
      if (!mineK.has(id))
        assert.equal(clipOf(both, id).dur, dur, `round ${n}: theirs, ${id}`);
    noGaps(stepOver(a, e, both).edit, `round ${n}: her undo`, false);
    noGaps(stepOver(k, e, both).edit, `round ${n}: his undo`, false);
  }
});

test('merging says what ours went over, and only that', () => {
  const e = edit();
  const lostOf = (o, t, mine = []) => {
    const lost = [];
    mergeEdits(e, o, t, mine, { lost });
    return lost.map((x) => x.path.join('.'));
  };
  assert.deepEqual(
    lostOf(withClip(e, 'B', { dur: 2 }), withClip(e, 'B', { dur: 3 })),
    ['clips.B.dur'],
  );
  assert.deepEqual(
    lostOf(withClip(e, 'B', { dur: 2 }), withClip(e, 'B', { dur: 2 })),
    [],
  );
  assert.deepEqual(
    lostOf(withClip(e, 'B', { dur: 2 }), withClip(e, 'B', { name: 'Other' })),
    [],
  );
  assert.deepEqual(lostOf(e, withClip(e, 'B', { dur: 3 })), []);
  const sent = withClip(e, 'B', { dur: 3 });
  assert.deepEqual(lostOf(withClip(e, 'B', { dur: 2 }), sent, [sent]), []);
  const s = withClip(e, 'T', { box: { x: 1, y: 2 } });
  const lost = [];
  mergeEdits(
    s,
    withClip(s, 'T', { box: { x: 9, y: 2 } }),
    withClip(s, 'T', { box: { x: 7, y: 2 } }),
    [],
    { lost },
  );
  assert.deepEqual(
    lost.map((x) => x.path.join('.')),
    ['clips.T.box.x'],
  );
  assert.deepEqual(lostOf({ ...e, ratio: '9:16' }, { ...e, ratio: '1:1' }), [
    'ratio',
  ]);
  assert.deepEqual(
    lostOf(
      { ...e, cap: { ...e.cap, style: { ...e.cap.style, size: 50 } } },
      { ...e, cap: { ...e.cap, style: { ...e.cap.style, size: 60 } } },
    ),
    ['cap.style.size'],
  );
  assert.deepEqual(
    lostOf(withClip(e, 'B', { name: 'Here' }), without(e, 'B')),
    ['clips.B'],
  );
  assert.deepEqual(
    lostOf(without(e, 'B'), withClip(e, 'B', { name: 'There' })),
    ['clips.B'],
  );
  assert.deepEqual(lostOf(without(e, 'B'), withClip(e, 'B', { at: 2 })), []);
});
test('ripples say what was trimmed, not everything that moved with it', () => {
  const e = story(4, 4, 4, 4);
  const lostOf = (o, t) => {
    const lost = [];
    mergeEdits(packEdit(e), packEdit(o), packEdit(t), [], { lost });
    return lost.map((x) => x.path.join('.')).sort();
  };
  assert.deepEqual(
    lostOf(trimStory(e, 'A', 'end', 2), trimStory(e, 'A', 'end', 3)),
    ['clips.A.dur'],
  );
  assert.deepEqual(
    lostOf(trimStory(e, 'A', 'end', 3), trimStory(e, 'C', 'end', 11)),
    [],
  );
  assert.deepEqual(
    lostOf(trimStory(e, 'C', 'end', 10), trimStory(e, 'C', 'end', 11)),
    ['clips.C.dur'],
  );
  assert.deepEqual(
    lostOf(patchClip(e, 'T', { at: 3 }), patchClip(e, 'T', { at: 5 })),
    ['clips.T.at'],
  );
});
test('a keeper keeps what its last merge went over', () => {
  const e = edit();
  const k = new Keeper(e, 1);
  k.takeIn(withClip(e, 'B', { dur: 3 }), withClip(e, 'B', { dur: 2 }), 2);
  assert.deepEqual(
    k.lost.map((x) => [x.path.join('.'), x.was, x.mine, x.theirs]),
    [['clips.B.dur', 4, 2, 3]],
  );
  k.takeIn(
    withClip(withClip(e, 'B', { dur: 3 }), 'T', { text: 'New' }),
    withClip(e, 'B', { dur: 2 }),
    3,
  );
  assert.deepEqual(k.lost, []);
});
test('merging: a scene trimmed on one side and taken out on the other leaves no gap', () => {
  const e = story(4, 4, 4, 4);
  const trim = trimStory(e, 'B', 'end', 7);
  const gone = removeClips(e, ['B'], { ripple: 'scenes' });
  const out = put(e, gone, trim);
  assert.equal(clipOf(out, 'B'), undefined);
  noGaps(out, 'taken out here', false);
  const kept = put(e, trim, gone);
  assert.equal(clipOf(kept, 'B').dur, 3);
  noGaps(kept, 'trimmed here', false);
});
test('undoing a removal, with a trim of theirs in since: the scene after keeps its length and lane', () => {
  const b = (() => {
    const e = story(4, 4, 4, 5);
    return { ...e, clips: e.clips.filter((c) => c.id !== 'T') };
  })();
  const hers = trimStory(b, 'B', 'end', 7.5);
  const his = removeClips(b, ['C'], { ripple: 'scenes' });
  const both = put(b, his, hers);
  assert.equal(clipOf(both, 'D').dur, 5);
  noGaps(both, 'both in');
  const { edit: out, kept } = stepOver(his, b, both);
  noGaps(out, 'his undo');
  assert.equal(clipOf(out, 'D').dur, 5);
  assert.equal(clipOf(out, 'D').track, 'v1');
  assert.deepEqual(
    out.tracks.map((t) => t.id),
    b.tracks.map((t) => t.id),
  );
  assert.equal(keptKey(packEdit(out)), keptKey(packEdit(hers)));
  assert.equal(kept, 0);
});
test('any trim on one side, any removal on the other, and either undone: nothing is shortened or sent to a lane', () => {
  let seed = 7;
  const rnd = (n) =>
    Math.floor(((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * n);
  for (let n = 0; n < 600; n++) {
    const lens = [3 + rnd(4), 3 + rnd(4), 3 + rnd(4), 3 + rnd(4), 3 + rnd(4)];
    const e0 = story(...lens);
    const e = { ...e0, clips: e0.clips.filter((c) => c.id !== 'T') };
    const ids = ['A', 'B', 'C', 'D', 'E'];
    const t = ids[rnd(5)];
    const r = ids[rnd(5)];
    const hers = trimStory(e, t, 'end', endOf(clipOf(e, t)) - 0.5);
    const his = removeClips(e, [r], { ripple: 'scenes' });
    const both = put(e, his, hers);
    const what = `round ${n}: trim ${t}, remove ${r}`;
    noGaps(both, what, false);
    const undo = stepOver(his, e, both).edit;
    noGaps(undo, what + ', his undo', false);
    for (const id of ids)
      if (id !== t)
        assert.equal(
          clipOf(undo, id).dur,
          clipOf(e, id).dur,
          `${what}: ${id}'s length`,
        );
    assert.equal(undo.tracks.length, e.tracks.length, what + ': lanes');
  }
});
test('a lane each side made for one clip isn’t anyone’s change to tell of', () => {
  const e = edit();
  const lost = [];
  mergeEdits(
    e,
    withClip(e, 'T', { track: 'made-here' }),
    withClip(e, 'T', { track: 'made-there' }),
    [],
    { lost },
  );
  assert.deepEqual(lost, []);
  const chose = [];
  mergeEdits(
    e,
    withClip(e, 'B', { track: 'i1' }),
    withClip(e, 'B', { track: 'made-there' }),
    [],
    { lost: chose },
  );
  assert.deepEqual(
    chose.map((x) => x.path.join('.')),
    ['clips.B.track'],
  );
});
