import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newEdit,
  frameOf,
  sizeAt,
  closestRatio,
  addItems,
  addItemAt,
  moveClips,
  trimClip,
  splitClips,
  removeClips,
  duplicateClips,
  cutsOf,
  lengthOf,
  seenEnd,
  packEdit,
  unpackEdit,
  editBytes,
  withLengths,
  snapTo,
  snapTimes,
  timecode,
  laneName,
  laneLabel,
  laneRoom,
  moveLane,
  tidyLanes,
  maxDurOf,
  sourceTime,
  MAX_BYTES,
} from '../../src/backend/video/edit.js';
import {
  valueAt,
  withKey,
  withoutKey,
  poseAt,
  shotsAt,
  fitSize,
  textLayout,
  drawFrame,
  inBox,
} from '../../src/backend/video/frame.js';

const near = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const video = (asset, len = 5) => ({
  kind: 'video',
  asset,
  len,
  node: 'n-' + asset,
});
const image = (asset) => ({ kind: 'image', asset, node: 'n-' + asset });
const audio = (asset, len) => ({ kind: 'audio', asset, len });
const words = (text) => ({ kind: 'text', text });
const lanesOf = (e, kind) => e.tracks.filter((t) => t.kind === kind);
const on = (e, id) => e.clips.find((c) => c.id === id);

test('frames are 1080 on their short side, even, and scale to a resolution', () => {
  assert.deepEqual(frameOf('16:9'), { w: 1920, h: 1080 });
  assert.deepEqual(frameOf('9:16'), { w: 1080, h: 1920 });
  assert.deepEqual(frameOf('4:5'), { w: 1080, h: 1350 });
  assert.deepEqual(frameOf('nope'), { w: 1920, h: 1080 });
  assert.deepEqual(sizeAt('16:9', 720), { w: 1280, h: 720 });
  assert.deepEqual(sizeAt('9:16', 2160), { w: 2160, h: 3840 });
  assert.equal(closestRatio(1280, 720), '16:9');
  assert.equal(closestRatio(720, 1280), '9:16');
  assert.equal(closestRatio(1000, 1010), '1:1');
  assert.equal(closestRatio(0, 0), '16:9');
});

test('four videos become four scenes one after another on the video lane', () => {
  const [e, ids] = addItems(newEdit(), [
    video('a', 5),
    video('b', 6),
    video('c', 4.5),
    video('d'),
  ]);
  assert.equal(ids.length, 4);
  const cs = ids.map((id) => on(e, id));
  assert.deepEqual(
    cs.map((c) => c.at),
    [0, 5, 11, 15.5],
  );
  assert.deepEqual(
    cs.map((c) => c.dur),
    [5, 6, 4.5, 5],
  );
  assert.ok(cs.every((c) => c.track === 'v1'));
  assert.equal(lengthOf(e), 20.5);
  assert.equal(cs[0].asset, 'a');
  assert.equal(cs[0].node, 'n-a');
  const [e2, more] = addItems(e, [video('e', 2)]);
  assert.equal(on(e2, more[0]).at, 20.5);
});

test('mixed items: scenes in order on their own lanes, music under them, words over them', () => {
  const [e, ids] = addItems(newEdit(), [
    video('a', 5),
    image('p'),
    video('b', 4),
    audio('song', 60),
    words('Hello'),
    words('World'),
  ]);
  const [a, p, b, song, w1, w2] = ids.map((id) => on(e, id));
  assert.deepEqual([a.at, p.at, b.at], [0, 5, 8]);
  assert.equal(p.track, 'i1');
  assert.equal(p.dur, 3);
  assert.equal(p.motion, 'in');
  assert.equal(a.track, 'v1');
  assert.equal(song.at, 0);
  assert.equal(song.dur, 12);
  assert.ok(song.fadeOut > 0);
  assert.deepEqual([w1.at, w1.dur, w2.at, w2.dur], [0, 5, 5, 3]);
  assert.equal(w1.text, 'Hello');
  assert.equal(w1.track, 't1');
  assert.equal(seenEnd(e), 12);
});

test('a clip that would cover another goes to a new lane of its kind, above', () => {
  const [e] = addItems(newEdit(), [video('a', 5)]);
  const [e2, id] = addItemAt(e, video('b', 3), 1, 'v1');
  const b = on(e2, id);
  assert.notEqual(b.track, 'v1');
  const vids = lanesOf(e2, 'video');
  assert.equal(vids.length, 2);
  assert.equal(vids[0].id, b.track);
  assert.equal(laneName(e2, vids[0]), 'Video 2');
  assert.equal(laneName(e2, vids[1]), 'Video');
  const e3 = moveClips(e2, [id], 4.5, { [id]: 'v1' });
  assert.equal(on(e3, id).track, 'v1');
  assert.equal(on(e3, id).at, 5.5);
  assert.equal(lanesOf(tidyLanes(e3), 'video').length, 1);
});

test('a lane moved up or down draws over the lanes under it, sound lanes staying at the bottom', () => {
  let [e, ids] = addItems(newEdit(), [
    video('a', 6),
    audio('vo', 6),
    words('Hi'),
  ]);
  [e] = addItemAt(e, image('logo'), 1, 'i1');
  const vid = ids[0],
    pic = e.clips.find((c) => c.kind === 'image').id;
  const order = (x) => x.tracks.map((t) => t.id);
  assert.deepEqual(order(e), ['t1', 'i1', 'v1', 'a1']);
  assert.deepEqual(
    shotsAt(e, 2)
      .map((s) => s.clip.id)
      .filter((id) => id !== ids[2]),
    [vid, pic],
  );
  const up = moveLane(e, 'v1', 1);
  assert.deepEqual(order(up), ['t1', 'v1', 'i1', 'a1']);
  assert.deepEqual(
    shotsAt(up, 2)
      .map((s) => s.clip.id)
      .filter((id) => id !== ids[2]),
    [pic, vid],
  );
  assert.deepEqual(order(unpackEdit(packEdit(up))), ['t1', 'v1', 'i1', 'a1']);
  assert.deepEqual(laneRoom(e, 'v1'), [0, 3]);
  assert.deepEqual(laneRoom(e, 'a1'), [3, 4]);
  assert.deepEqual(order(moveLane(e, 'v1', 4)), ['t1', 'i1', 'v1', 'a1']);
  assert.deepEqual(order(moveLane(e, 'a1', 0)), order(e));
  assert.deepEqual(order(moveLane(e, 't1', 3)), ['i1', 'v1', 't1', 'a1']);
  assert.equal(moveLane(e, 'v1', 2), e);
  assert.equal(moveLane(e, 'v1', 3), e);
  assert.equal(moveLane(e, 'nope', 0), e);
});

test('agents move a lane above or below another', () => {
  let [e] = addItems(newEdit(), [video('a', 6), audio('vo', 6)]);
  [e] = addItemAt(e, image('logo'), 1, 'i1');
  const order = (x) => x.tracks.map((t) => t.id);
  let out = applyOps(e, [{ op: 'lane', lane: 'v1', above: 'i1' }]);
  assert.ok(out.results[0].ok);
  assert.deepEqual(order(out.edit), ['t1', 'v1', 'i1', 'a1']);
  out = applyOps(out.edit, [
    { op: 'lane', lane: 'video', below: 'image', hide: true },
  ]);
  assert.deepEqual(order(out.edit), ['t1', 'i1', 'v1', 'a1']);
  assert.equal(out.edit.tracks.find((t) => t.id === 'v1').hide, true);
  out = applyOps(e, [
    { op: 'lane', lane: 'a1', above: 'v1' },
    { op: 'lane', lane: 'v1', above: 'v1' },
  ]);
  assert.match(out.results[0].error, /stay above the sound lanes/);
  assert.match(out.results[1].error, /another lane/);
  assert.deepEqual(order(out.edit), order(e));
});

test('agents and people name a lane, and clearing it gives back its own', () => {
  const [e] = addItems(newEdit(), [video('a', 6), audio('vo', 6)]);
  const lane = (x) => x.tracks.find((t) => t.id === 'v1');
  let out = applyOps(e, [
    { op: 'lane', lane: 'v1', name: '  Eye   contact  ' },
  ]);
  assert.ok(out.results[0].ok);
  assert.equal(lane(out.edit).name, 'Eye contact');
  assert.equal(laneName(out.edit, lane(out.edit)), 'Eye contact');
  assert.equal(laneLabel('x'.repeat(60)).length, 40);
  const packed = packEdit(
    applyOps(out.edit, [{ op: 'remove', clip: out.edit.clips[0].id }]).edit,
  );
  assert.equal(packed.tracks.find((t) => t.id === 'v1')?.name, 'Eye contact');
  out = applyOps(out.edit, [{ op: 'lane', lane: 'v1', name: '' }]);
  assert.equal(lane(out.edit).name, undefined);
  assert.equal(laneName(out.edit, lane(out.edit)), 'Video');
});

test('agents lay a camera out as the inspector does: rounded portrait, full frame, half', () => {
  let [e] = addItems(newEdit(), [video('a', 10)]);
  const placeholder = {
    id: 'cam1',
    track: 'c1',
    kind: 'video',
    rec: 'cam',
    ov: true,
    at: 0,
    dur: 5,
    mask: 'circle',
    fit: 'contain',
    scale: 0.34,
    x: 722.4,
    y: 302.4,
  };
  e = {
    ...e,
    tracks: [{ id: 'c1', kind: 'video' }, ...e.tracks],
    clips: [...e.clips, placeholder],
  };
  const cam = (x) => x.clips.find((c) => c.id === 'cam1');
  let out = applyOps(e, [
    { op: 'set', clip: 'cam1', set: { camera: 'rounded' } },
  ]);
  assert.ok(out.results[0].ok, out.results[0].error);
  assert.deepEqual(
    [cam(out.edit).mask, cam(out.edit).box, cam(out.edit).crop],
    ['round', 'portrait', [0.289, 0, 0.711, 1]],
  );
  assert.deepEqual(
    [cam(out.edit).x, cam(out.edit).y, cam(out.edit).scale],
    [732.9, 250.6, 0.462],
  );
  out = applyOps(out.edit, [
    { op: 'set', clip: 'cam1', set: { camera: 'full' } },
  ]);
  assert.deepEqual(
    [
      cam(out.edit).mask,
      cam(out.edit).box,
      cam(out.edit).scale,
      cam(out.edit).x,
    ],
    [undefined, undefined, undefined, undefined],
  );
  out = applyOps(out.edit, [
    {
      op: 'set',
      clip: 'cam1',
      set: { camera_size: 'half', camera_split: 'v' },
    },
  ]);
  assert.deepEqual([cam(out.edit).fill, cam(out.edit).split], ['half', 'v']);
  out = applyOps(e, [
    { op: 'set', clip: 'cam1', set: { camera_box: 'square', x: 0 } },
  ]);
  assert.deepEqual(
    [cam(out.edit).mask, cam(out.edit).box, cam(out.edit).x],
    ['round', 'square', 0],
  );
  out = applyOps(e, [
    { op: 'set', clip: e.clips[0].id, set: { camera: 'full' } },
    { op: 'set', clip: 'cam1', set: { camera: 'oval' } },
  ]);
  assert.match(out.results[0].error, /isn’t a camera/);
  assert.match(out.results[1].error, /"circle", "rounded" or "full"/);
});

test('moves never go before the start, nor onto a lane of another kind', () => {
  const [e, [a, p]] = addItems(newEdit(), [video('a', 5), image('p')]);
  const e2 = moveClips(e, [a, p], -10, { [a]: 'i1' });
  assert.equal(on(e2, a).at, 0);
  assert.equal(on(e2, a).track, 'v1');
  assert.equal(on(e2, p).at, 5);
});

test('trims keep within the file and the neighbours', () => {
  const [e, [a, b]] = addItems(newEdit(), [video('a', 5), video('b', 5)]);
  let e2 = trimClip(e, a, 'end', 9);
  assert.equal(on(e2, a).dur, 5);
  e2 = trimClip(e2, a, 'end', 3);
  assert.equal(on(e2, a).dur, 3);
  e2 = trimClip(e2, b, 'start', 6);
  assert.equal(on(e2, b).at, 6);
  assert.equal(on(e2, b).in, 1);
  assert.equal(on(e2, b).dur, 4);
  e2 = trimClip(e2, b, 'start', 1);
  assert.equal(on(e2, b).at, 5);
  assert.equal(on(e2, b).in, undefined);
  const [e3, [p]] = addItems(newEdit(), [image('p')]);
  assert.equal(on(trimClip(e3, p, 'end', 30), p).dur, 30);
  assert.equal(maxDurOf({ kind: 'video', len: 10, in: 2, speed: 2 }), 4);
});

test('splitting cuts a clip in two at the playhead, the second half later in the file', () => {
  const [e, [a]] = addItems(newEdit(), [video('a', 8)]);
  const withAnims = {
    ...e,
    clips: e.clips.map((c) => ({
      ...c,
      anIn: 'fade',
      anOut: 'fade',
      trans: { type: 'dissolve' },
    })),
  };
  const [e2, [r]] = splitClips(withAnims, [a], 3);
  const L = on(e2, a),
    R = on(e2, r);
  assert.deepEqual([L.at, L.dur, R.at, R.dur, R.in], [0, 3, 3, 5, 3]);
  assert.equal(L.anIn, 'fade');
  assert.equal(L.anOut, undefined);
  assert.equal(R.anOut, 'fade');
  assert.equal(R.anIn, undefined);
  assert.equal(R.trans, undefined);
  assert.equal(sourceTime(R, 4), 4);
  assert.equal(splitClips(e, null, 20)[1].length, 0);
});

test('ripple delete closes the gap on the lane', () => {
  const [e, [a, b, c]] = addItems(newEdit(), [
    video('a', 5),
    video('b', 4),
    video('c', 3),
  ]);
  const plain = removeClips(e, [b]);
  assert.equal(on(plain, c).at, 9);
  const rip = removeClips(e, [b], { ripple: true });
  assert.equal(on(rip, c).at, 5);
  assert.equal(on(rip, a).at, 0);
});

test('duplicates go straight after', () => {
  const [e, [a]] = addItems(newEdit(), [video('a', 5)]);
  const [e2, [d]] = duplicateClips(e, [a]);
  assert.equal(on(e2, d).at, 5);
  assert.equal(on(e2, d).track, 'v1');
  assert.notEqual(d, a);
});

test('cuts are found between scenes on any lane', () => {
  const [e, [a, p, b]] = addItems(newEdit(), [
    video('a', 5),
    image('p'),
    video('b', 4),
  ]);
  const cuts = cutsOf(e);
  assert.deepEqual(
    cuts.map((c) => [c.from.id, c.clip.id, c.at]),
    [
      [a, p, 5],
      [p, b, 8],
    ],
  );
});

test('snapping picks the nearest time within reach', () => {
  const [e] = addItems(newEdit(), [video('a', 5)]);
  const times = snapTimes(e, 2.5);
  assert.deepEqual(snapTo(4.93, times, 0.1), [5, 5]);
  assert.deepEqual(snapTo(2.45, times, 0.1), [2.5, 2.5]);
  assert.deepEqual(snapTo(3.5, times, 0.1), [3.5, null]);
});

test('packed small, unpacked whole', () => {
  const [e] = addItems(newEdit(), [video('a', 5), image('p'), words('Hi')]);
  const packed = packEdit(e);
  const v = packed.clips.find((c) => c.kind === 'video');
  assert.equal(v.in, undefined);
  assert.equal(v.speed, undefined);
  assert.equal(v.scale, undefined);
  const back = unpackEdit(JSON.parse(JSON.stringify(packed)));
  assert.deepEqual(
    back.clips.map((c) => c.id),
    e.clips.map((c) => c.id),
  );
  assert.equal(back.ratio, '16:9');
  assert.ok(editBytes(e) < 1200);
  assert.equal(unpackEdit(null), null);
  assert.equal(unpackEdit({ clips: 'no' }), null);
  const lost = unpackEdit({
    ...packed,
    tracks: [],
    clips: [{ ...v, track: 'zz' }],
  });
  assert.equal(
    lost.clips[0].track,
    lost.tracks.find((t) => t.kind === 'video').id,
  );
  const many = addItems(
    newEdit(),
    Array.from({ length: 60 }, (_, i) =>
      video(
        '00000000-0000-4000-8000-0000000000' + String(i).padStart(2, '0'),
        5,
      ),
    ),
  )[0];
  assert.ok(editBytes(many) < MAX_BYTES, editBytes(many));
});

test('file lengths learned later shorten clips that ran past them', () => {
  const [e, [a]] = addItems(newEdit(), [{ kind: 'video', asset: 'a' }]);
  assert.equal(on(e, a).dur, 5);
  const e2 = withLengths(e, { a: 3.2 });
  assert.equal(on(e2, a).dur, 3.2);
  assert.equal(on(e2, a).len, 3.2);
  assert.equal(withLengths(e2, { a: 3.2 }), e2);
});

test('timecodes show minutes and seconds to the hundredth, on a frame', () => {
  assert.equal(timecode(0), '0:00.00');
  assert.equal(timecode(65.5, 30), '1:05.50');
  assert.equal(timecode(3725, 25), '1:02:05.00');
  assert.equal(timecode(1 + 29 / 30, 30), '0:01.97');
  assert.equal(timecode(1.01, 24), '0:01.00');
  assert.equal(timecode(59.999, 30), '1:00.00');
});

test('keyframes ease between values and hold at the ends', () => {
  let c = { id: 'c', kind: 'image', at: 0, dur: 4 };
  assert.equal(valueAt(c, 'scale', 1), 1);
  c = withKey(c, 'scale', 0, 1);
  c = withKey(c, 'scale', 2, 2);
  near(valueAt(c, 'scale', 1), 1.5);
  assert.equal(valueAt(c, 'scale', 3), 2);
  c = withKey(c, 'scale', 2, 3);
  assert.equal(c.keys.scale.length, 2);
  assert.equal(valueAt(c, 'scale', 3), 3);
  const one = withoutKey(c, 'scale', 0);
  assert.deepEqual(one.keys.scale, [[2, 3]]);
  const none = withoutKey(one, 'scale', 2);
  assert.equal(none.keys, undefined);
  assert.equal(none.scale, 3);
});

test('a picture closing in grows over its time; words come in and go out', () => {
  const F = frameOf('16:9');
  const p = {
    id: 'p',
    kind: 'image',
    at: 2,
    dur: 4,
    motion: 'in',
    amount: 0.1,
  };
  near(poseAt(p, 2, F).s, 1);
  near(poseAt(p, 6, F).s, 1.1);
  const w = {
    id: 'w',
    kind: 'text',
    at: 0,
    dur: 3,
    anIn: 'fade',
    anOut: 'rise',
  };
  near(poseAt(w, 0, F).op, 0);
  near(poseAt(w, 1, F).op, 1);
  assert.ok(poseAt(w, 2.9, F).op < 0.5);
  assert.ok(poseAt(w, 2.9, F).y < 0);
});

test('a dissolve shows both scenes across the cut', () => {
  let [e, [a, b]] = addItems(newEdit(), [video('a', 5), video('b', 5)]);
  e = {
    ...e,
    clips: e.clips.map((c) =>
      c.id === b ? { ...c, trans: { type: 'dissolve', dur: 1 } } : c,
    ),
  };
  const before = shotsAt(e, 4.4).map((s) => s.clip.id);
  assert.deepEqual(before, [a]);
  const mid = shotsAt(e, 5);
  assert.deepEqual(
    mid.map((s) => s.clip.id),
    [a, b],
  );
  near(mid[0].pose.op, 1);
  near(mid[1].pose.op, 0.5, 1e-3);
  assert.deepEqual(
    shotsAt(e, 5.6).map((s) => s.clip.id),
    [b],
  );
  const [plain] = addItems(newEdit(), [video('a', 5), video('b', 5)]);
  assert.equal(shotsAt(plain, 5).length, 1);
});

test('a dip to black hides one scene, then the other, under black', () => {
  let [e, [a, b]] = addItems(newEdit(), [video('a', 5), video('b', 5)]);
  e = {
    ...e,
    clips: e.clips.map((c) =>
      c.id === b ? { ...c, trans: { type: 'black', dur: 1 } } : c,
    ),
  };
  const early = shotsAt(e, 4.75);
  assert.equal(early.find((s) => s.clip.id === b).pose.op, 0);
  const top = early.find((s) => s.dip);
  assert.ok(top && top.dip.a > 0.1 && top.dip.a < 0.9);
  near(shotsAt(e, 5).find((s) => s.dip).dip.a, 1);
  assert.equal(shotsAt(e, 5.25).find((s) => s.clip.id === a).pose.op, 0);
});

test('hidden lanes and sounds are not drawn', () => {
  let [e, [a]] = addItems(newEdit(), [video('a', 5), audio('s', 5)]);
  assert.deepEqual(
    shotsAt(e, 1).map((s) => s.clip.id),
    [a],
  );
  e = {
    ...e,
    tracks: e.tracks.map((t) => (t.id === 'v1' ? { ...t, hide: true } : t)),
  };
  assert.equal(shotsAt(e, 1).length, 0);
});

test('fit covers or contains', () => {
  const F = { w: 1920, h: 1080 };
  assert.deepEqual(fitSize(1080, 1920, F, 'contain'), [607.5, 1080]);
  assert.deepEqual(fitSize(1080, 1920, F, 'cover'), [
    1920,
    1920 * (1920 / 1080),
  ]);
});

function fakeCtx() {
  const calls = [];
  const ctx = {
    calls,
    font: '',
    measureText(s) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] || 10);
      return { width: [...s].length * px * 0.5 };
    },
  };
  for (const m of [
    'save',
    'restore',
    'setTransform',
    'fillRect',
    'translate',
    'rotate',
    'scale',
    'beginPath',
    'rect',
    'clip',
    'fill',
    'roundRect',
    'fillText',
    'drawImage',
  ])
    ctx[m] = (...a) => calls.push([m, ...a]);
  return ctx;
}

test('words wrap to the frame and sit at their spot', () => {
  const F = frameOf('16:9');
  const ctx = fakeCtx();
  const c = {
    kind: 'text',
    text: 'one two three four five six seven eight nine ten eleven twelve',
    size: 100,
  };
  const L = textLayout(ctx, c, F);
  assert.ok(L.lines.length > 1);
  assert.ok(Math.max(...L.widths) <= 0.84 * F.w);
  assert.equal(L.cx, F.w / 2);
  const lower = textLayout(ctx, { ...c, text: 'Hi', pos: 'bl' }, F);
  assert.ok(lower.cx < F.w / 4 && lower.cy > F.h * 0.75);
});

test('a frame draws the background, then each scene and words in order', () => {
  let [e] = addItems(newEdit(), [video('a', 5), words('Hello')]);
  const ctx = fakeCtx();
  const media = (c, time) => ({ img: { id: c.asset, time }, w: 1920, h: 1080 });
  drawFrame(ctx, e, 1, { W: 960, H: 540, media });
  const names = ctx.calls.map((c) => c[0]);
  assert.ok(names.indexOf('fillRect') < names.indexOf('drawImage'));
  assert.ok(names.indexOf('drawImage') < names.indexOf('fillText'));
  const img = ctx.calls.find((c) => c[0] === 'drawImage')[1];
  assert.equal(img.id, 'a');
  near(img.time, 1);
});

test('boxes are picked even when turned', () => {
  const b = { cx: 100, cy: 100, w: 100, h: 20, rot: 90 };
  assert.ok(inBox(b, 100, 140));
  assert.ok(!inBox(b, 140, 100));
});

import {
  trimStory,
  insertScenes,
  insertPoint,
  landsOnScene,
  inStory,
  rippleFrom,
  putAside,
  replaceMedia,
  trackOf,
  withLane,
} from '../../src/backend/video/edit.js';

function story() {
  const [e, ids] = addItems(newEdit(), [
    video('a', 5),
    video('b', 5),
    video('c', 5),
    video('d', 5),
    audio('song', 60),
    words('Title'),
  ]);
  return [e, ids];
}
const order = (e) =>
  e.clips
    .filter((c) => c.kind === 'video' || c.kind === 'image')
    .sort((x, y) => x.at - y.at)
    .map((c) => c.asset);

test('trimming a scene’s end moves the scenes after it, and the music ends with them', () => {
  const [e, [a, b, c, d, song]] = story();
  const t = trimStory(e, a, 'end', 4);
  assert.deepEqual(
    [on(t, a).dur, on(t, b).at, on(t, c).at, on(t, d).at],
    [4, 4, 9, 14],
  );
  assert.equal(E_end(t, song), 19);
  const u = trimStory(t, a, 'end', 9);
  assert.equal(on(u, a).dur, 5);
  assert.equal(on(u, d).at, 15);
});
const E_end = (e, id) => on(e, id).at + on(e, id).dur;

test('trimming the start of a scene after another keeps it there, later into its file', () => {
  const [e, [a, b, c]] = story();
  const t = trimStory(e, b, 'start', 6.5);
  assert.deepEqual(
    [on(t, b).at, on(t, b).dur, on(t, b).in, on(t, c).at],
    [5, 3.5, 1.5, 8.5],
  );
  const u = trimStory(t, b, 'start', 2);
  assert.deepEqual(
    [on(u, b).at, on(u, b).dur, on(u, b).in, on(u, c).at],
    [5, 5, undefined, 10],
  );
});

test('deleting a scene closes up the story; other gaps stay', () => {
  const [e, [a, b, c, d, song]] = story();
  const t = removeClips(e, [b], { ripple: 'scenes' });
  assert.deepEqual(order(t), ['a', 'c', 'd']);
  assert.deepEqual([on(t, c).at, on(t, d).at], [5, 10]);
  assert.equal(E_end(t, song), 15);
  assert.equal(t.clips.find((x) => x.kind === 'text').at, 0);
});

test('a scene dragged over another goes in at the nearest cut', () => {
  const [e, [a, b, c, d]] = story();
  assert.ok(inStory(e, on(e, d)));
  assert.equal(insertPoint(e, [d], 6), 5);
  const t = insertScenes(e, [d], 5);
  assert.deepEqual(order(t), ['a', 'd', 'b', 'c']);
  assert.deepEqual([on(t, d).at, on(t, b).at, on(t, c).at], [5, 10, 15]);
  assert.equal(lengthOf(t), 20);
  assert.deepEqual(order(insertScenes(e, [c], 0)), ['c', 'a', 'b', 'd']);
});

test('a new scene dropped over one on its lane goes in, the rest making room', () => {
  const [e] = story();
  const [e2, id] = addItemAt(e, video('x', 2), 7, 'v1');
  assert.ok(landsOnScene(e2, [id], 0, { [id]: 'v1' }));
  const t = insertScenes(e2, [id], 7, { [id]: 'v1' }, { fresh: true });
  assert.deepEqual(order(t), ['a', 'x', 'b', 'c', 'd']);
  assert.equal(on(t, id).at, 5);
  assert.equal(on(t, id).track, 'v1');
  assert.equal(lengthOf(t), 22);
  const [e3, p] = addItemAt(e, image('p'), 7, 'i1');
  assert.ok(!landsOnScene(e3, [p], 0));
});

test('rippling moves what starts after and stretches what ran to the end', () => {
  const [e, [a, , , , song]] = story();
  const t = rippleFrom(e, 5, 2, new Set());
  assert.equal(on(t, a).at, 0);
  assert.equal(E_end(t, song), 22);
});

function narrated() {
  const tracks = [
    { id: 't1', kind: 'text' },
    { id: 'i1', kind: 'image' },
    { id: 'v1', kind: 'video' },
    { id: 'a1', kind: 'audio' },
  ];
  const clips = [];
  let at = 0;
  [7.57, 8.49, 5.22].forEach((len, i) => {
    const dur = Math.round((len + 1) * 1000) / 1000;
    clips.push({
      id: 's' + (i + 1),
      track: 'i1',
      kind: 'image',
      at,
      dur,
      asset: 'slide' + (i + 1),
    });
    clips.push({
      id: 'vo' + (i + 1),
      track: 'a1',
      kind: 'audio',
      at: Math.round((at + 0.4) * 1000) / 1000,
      dur: len,
      len,
      asset: 'vo' + (i + 1),
    });
    at += dur;
  });
  return { ...newEdit(), tracks, clips };
}
const stacked = (e) =>
  e.clips.flatMap((a) =>
    e.clips
      .filter(
        (b) =>
          a.id < b.id &&
          a.track === b.track &&
          a.at < b.at + b.dur - 1e-3 &&
          b.at < a.at + a.dur - 1e-3,
      )
      .map((b) => [a.id, b.id]),
  );

test('a scene trimmed shorter than its voiceover puts the voiceover on a lane of its own', () => {
  const e = narrated();
  const t = trimStory(e, 's2', 'end', on(e, 's2').at + 5);
  assert.deepEqual(stacked(t), []);
  assert.deepEqual(
    [on(t, 's3').at, on(t, 'vo3').at, on(t, 'vo3').track],
    [13.57, 13.97, 'a1'],
  );
  assert.deepEqual([on(t, 'vo2').at, on(t, 'vo2').dur], [8.97, 8.49]);
  assert.notEqual(on(t, 'vo2').track, 'a1');
  assert.equal(trackOf(t, on(t, 'vo2').track).kind, 'audio');
  assert.equal(laneName(t, trackOf(t, on(t, 'vo2').track)), 'Audio 2');
  assert.deepEqual(
    putAside(e, t).map((x) => [x.clip.id, x.by.id]),
    [['vo2', 'vo3']],
  );
  const u = trimStory(t, 's2', 'end', on(t, 's2').at + 9.49);
  assert.deepEqual(stacked(u), []);
  assert.equal(on(u, 'vo2').track, on(t, 'vo2').track);
  assert.deepEqual(putAside(t, u), []);
  const s = trimStory(e, 's2', 'start', on(e, 's2').at + 4.5);
  assert.deepEqual(stacked(s), []);
  assert.notEqual(on(s, 'vo2').track, 'a1');
  assert.deepEqual(putAside(e, trimStory(e, 's1', 'end', 20)), []);
});

test('a scene taken out or swapped for a shorter video leaves nothing stacked', () => {
  const e = narrated();
  const d = removeClips(e, ['s2'], { ripple: 'scenes' });
  assert.deepEqual(stacked(d), []);
  assert.equal(on(d, 'vo3').track, 'a1');
  assert.notEqual(on(d, 'vo2').track, 'a1');
  const r = replaceMedia(e, 's2', { kind: 'video', asset: 'clip', len: 4 });
  assert.equal(on(r, 's2').dur, 4);
  assert.deepEqual(stacked(r), []);
  assert.notEqual(on(r, 'vo2').track, 'a1');
});

import { attachedTo, pasteClips } from '../../src/backend/video/edit.js';
import { applyOps } from '../../src/backend/video/ops.js';

function scored() {
  const e = narrated();
  return {
    ...e,
    tracks: [
      { id: 't2', kind: 'text', lock: true },
      { id: 't1', kind: 'text' },
      { id: 'v2', kind: 'video' },
      { id: 'i1', kind: 'image' },
      { id: 'v1', kind: 'video' },
      { id: 'a1', kind: 'audio' },
      { id: 'a2', kind: 'audio' },
      { id: 'a3', kind: 'audio' },
    ],
    clips: [
      ...e.clips,
      {
        id: 'song',
        track: 'a2',
        kind: 'audio',
        at: 0,
        dur: 24.28,
        len: 60,
        asset: 'song',
      },
      {
        id: 'title',
        track: 't1',
        kind: 'text',
        at: 7,
        dur: 3,
        text: 'Part two',
      },
      {
        id: 'whoosh',
        track: 'a3',
        kind: 'audio',
        at: 17.56,
        dur: 1,
        len: 1,
        asset: 'whoosh',
      },
      {
        id: 'click',
        track: 'a1',
        kind: 'audio',
        at: 17.6,
        dur: 0.4,
        len: 0.4,
        asset: 'click',
      },
      {
        id: 'broll',
        track: 'v2',
        kind: 'video',
        at: 12,
        dur: 6.8,
        len: 8,
        asset: 'shot',
        ov: true,
      },
      { id: 'note', track: 't2', kind: 'text', at: 10, dur: 2, text: 'Note' },
    ],
  };
}

test('a scene deleted takes what plays during it; music and what spans a cut stay', () => {
  const e = scored();
  assert.deepEqual(attachedTo(e, ['s2']).sort(), ['broll', 'click', 'vo2']);
  assert.deepEqual(attachedTo(e, ['vo2', 'song']), []);
  const d = removeClips(e, ['s2'], { ripple: 'scenes', attached: true });
  assert.deepEqual(
    ['vo2', 'click', 'broll'].filter((id) => on(d, id)),
    [],
  );
  assert.deepEqual(stacked(d), []);
  assert.deepEqual(
    [on(d, 's3').at, on(d, 'vo3').at, on(d, 'vo3').track],
    [8.57, 8.97, 'a1'],
  );
  assert.equal(E_end(d, 'song'), E_end(d, 's3'));
  for (const id of ['title', 'whoosh', 'note'])
    assert.equal(on(d, id).at, on(e, id).at);
  assert.notEqual(
    on(removeClips(e, ['s2'], { ripple: 'scenes' }), 'vo2').track,
    'a1',
  );
});

test('a voiceover a little past its scene goes with it, and scenes deleted together take what spans them', () => {
  const e = narrated();
  const t = trimStory(e, 's2', 'end', on(e, 's2').at + 8);
  assert.notEqual(on(t, 'vo2').track, 'a1');
  assert.deepEqual(attachedTo(t, ['s2']), ['vo2']);
  const u = trimStory(e, 's2', 'end', on(e, 's2').at + 7);
  assert.deepEqual(attachedTo(u, ['s2']), []);
  const w = {
    ...e,
    clips: [
      ...e.clips,
      { id: 'w', track: 't1', kind: 'text', at: 12, dur: 10, text: 'Both' },
    ],
  };
  assert.deepEqual(attachedTo(w, ['s2']), ['vo2']);
  assert.deepEqual(attachedTo(w, ['s2', 's3']).sort(), ['vo2', 'vo3', 'w']);
  const d = removeClips(w, ['s2', 's3'], { ripple: 'scenes', attached: true });
  assert.deepEqual(d.clips.map((c) => c.id).sort(), ['s1', 'vo1']);
});

test('closing every gap keeps voiceovers in step with their scenes', () => {
  const e = narrated();
  const d = removeClips(e, ['s2'], { ripple: true, attached: true });
  assert.deepEqual([on(d, 's3').at, on(d, 'vo3').at], [8.57, 8.97]);
  assert.equal(on(d, 'vo2'), undefined);
  assert.deepEqual(stacked(d), []);
  const two = {
    ...e,
    clips: [
      ...e.clips,
      {
        id: 'fx',
        track: 'a1',
        kind: 'audio',
        at: 17.6,
        dur: 0.3,
        len: 0.3,
        asset: 'fx',
      },
    ],
  };
  assert.equal(
    on(removeClips(two, ['s2'], { ripple: true, attached: true }), 'vo3').at,
    8.97,
  );
});

test('agents remove a scene with what plays during it, unless alone', () => {
  const e = narrated();
  const r = applyOps(e, [{ op: 'remove', clip: 's2' }]);
  assert.deepEqual(r.results[0].with, ['vo2']);
  assert.equal(on(r.edit, 'vo2'), undefined);
  assert.equal(on(r.edit, 'vo3').at, 8.97);
  const a = applyOps(e, [{ op: 'remove', clip: 's2', alone: true }]);
  assert.equal(a.results[0].with, undefined);
  assert.ok(on(a.edit, 'vo2'));
  const g = applyOps(e, [{ op: 'remove', clip: 's2', close_gap: false }]);
  assert.deepEqual(
    [on(g.edit, 'vo2').at, on(g.edit, 's3').at],
    [8.97, on(e, 's3').at],
  );
});

test('a scene cut and pasted at a cut brings what played during it along', () => {
  const e = narrated();
  const went = [on(e, 's2'), on(e, 'vo2')];
  const d = removeClips(e, ['s2'], { ripple: 'scenes', attached: true });
  const [p, [s, vo]] = pasteClips(d, went, 0.2);
  const home = { [s]: 'i1', [vo]: 'a1' };
  const t = insertScenes(p, [s], 0.2, home, { fresh: true, riders: [vo] });
  assert.deepEqual(
    [on(t, s).at, on(t, vo).at, on(t, vo).track],
    [0, 0.4, 'a1'],
  );
  assert.deepEqual([on(t, 's1').at, on(t, 'vo1').at], [9.49, 9.89]);
  assert.deepEqual(stacked(t), []);
});

test('a scene dragged to another cut takes what plays during it along', () => {
  const e = narrated();
  const at = insertPoint(e, ['s2'], 24);
  assert.equal(at, 14.79);
  const t = insertScenes(e, ['s2'], at, {}, { riders: attachedTo(e, ['s2']) });
  assert.deepEqual(
    ['s1', 's2', 's3'].map((id) => on(t, id).at),
    [0, 14.79, 8.57],
  );
  assert.deepEqual(
    [on(t, 's2').track, on(t, 's3').dur, t.tracks.length, lengthOf(t)],
    ['i1', 6.22, 4, 24.28],
  );
  assert.deepEqual(
    ['vo1', 'vo2', 'vo3'].map((id) => [on(t, id).at, on(t, id).track]),
    [
      [0.4, 'a1'],
      [15.19, 'a1'],
      [8.97, 'a1'],
    ],
  );
  assert.deepEqual(stacked(t), []);
  const a = insertScenes(e, ['s2'], at);
  assert.deepEqual([on(a, 's2').at, on(a, 'vo2').at], [14.79, 8.97]);
  const s = scored();
  const u = insertScenes(
    s,
    ['s2'],
    14.79,
    {},
    { riders: attachedTo(s, ['s2']) },
  );
  assert.deepEqual(
    ['click', 'broll'].map(
      (id) => Math.round((on(u, id).at - on(u, 's2').at) * 100) / 100,
    ),
    [9.03, 3.43],
  );
  assert.deepEqual(
    [on(u, 'song').at, E_end(u, 'song'), on(u, 'title').at],
    [0, 24.28, 7],
  );
  const ix = (id) => u.tracks.findIndex((x) => x.id === id);
  assert.ok(ix(on(u, 'broll').track) < ix('i1'));
  assert.deepEqual(stacked(u), []);
});

test('agents move and reorder scenes with what plays during them, unless alone', () => {
  const e = narrated();
  const into = (x, i) =>
    Math.round((on(x, 'vo' + i).at - on(x, 's' + i).at) * 100) / 100;
  const r = applyOps(e, [{ op: 'reorder', clips: ['s1', 's3', 's2'] }]);
  assert.deepEqual(r.results[0].with, ['vo1', 'vo3', 'vo2']);
  assert.deepEqual(
    ['s1', 's3', 's2'].map((id) => on(r.edit, id).at),
    [0, 8.57, 14.79],
  );
  assert.deepEqual(
    [1, 2, 3].map((i) => into(r.edit, i)),
    [0.4, 0.4, 0.4],
  );
  assert.ok(
    r.edit.clips
      .filter((c) => c.kind === 'audio')
      .every((c) => c.track === 'a1'),
  );
  assert.deepEqual(stacked(r.edit), []);
  const a = applyOps(e, [
    { op: 'reorder', clips: ['s1', 's3', 's2'], alone: true },
  ]);
  assert.equal(a.results[0].with, undefined);
  assert.deepEqual(
    ['vo2', 'vo3'].map((id) => on(a.edit, id).at),
    [8.97, 18.46],
  );
  const m = applyOps(e, [{ op: 'move', clip: 's3', at: 0 }]);
  assert.deepEqual(m.results[0].with, ['vo3']);
  assert.deepEqual(
    ['s3', 's1', 's2'].map((id) => on(m.edit, id).at),
    [0, 6.22, 14.79],
  );
  assert.deepEqual(
    [1, 2, 3].map((i) => into(m.edit, i)),
    [0.4, 0.4, 0.4],
  );
  assert.deepEqual(stacked(m.edit), []);
  const n = applyOps(e, [{ op: 'move', clip: 's3', at: 0, alone: true }]);
  assert.equal(n.results[0].with, undefined);
  assert.notEqual(into(n.edit, 3), 0.4);
});

test('what goes aside keeps over the story, or a muted lane, as it was', () => {
  const tracks = [
    { id: 't1', kind: 'text' },
    { id: 'v2', kind: 'video' },
    { id: 'i1', kind: 'image' },
    { id: 'v1', kind: 'video' },
    { id: 'a2', kind: 'audio', mute: true },
    { id: 'a1', kind: 'audio' },
  ];
  const e = {
    ...newEdit(),
    tracks,
    clips: [
      { id: 's1', track: 'i1', kind: 'image', at: 0, dur: 10, asset: 'p1' },
      { id: 's2', track: 'i1', kind: 'image', at: 10, dur: 10, asset: 'p2' },
      {
        id: 'b1',
        track: 'v2',
        kind: 'video',
        at: 6,
        dur: 6,
        len: 6,
        asset: 'b1',
        ov: true,
      },
      {
        id: 'b2',
        track: 'v2',
        kind: 'video',
        at: 12,
        dur: 2,
        len: 2,
        asset: 'b2',
        ov: true,
      },
      {
        id: 'm1',
        track: 'a2',
        kind: 'audio',
        at: 1,
        dur: 8,
        len: 8,
        asset: 'm1',
      },
      {
        id: 'm2',
        track: 'a2',
        kind: 'audio',
        at: 10,
        dur: 4,
        len: 4,
        asset: 'm2',
      },
    ],
  };
  const t = trimStory(e, 's1', 'end', 6);
  assert.deepEqual(stacked(t), []);
  const ix = (id) => t.tracks.findIndex((x) => x.id === id);
  assert.notEqual(on(t, 'b1').track, 'v1');
  assert.ok(ix(on(t, 'b1').track) < ix('i1'));
  assert.notEqual(on(t, 'm1').track, 'a2');
  assert.equal(trackOf(t, on(t, 'm1').track).mute, true);
  assert.ok(!t.clips.some((c) => c.track === 'a1'));
});

test('a clip moved to another lane by hand isn’t said to be put aside', () => {
  const e = narrated();
  const [w, lane] = withLane(e, 'audio');
  assert.deepEqual(putAside(w, moveClips(w, ['vo2'], 0, { vo2: lane })), []);
});

test('music dropped under the scenes stops with them, fading out', () => {
  const [e] = addItems(newEdit(), [video('a', 5), video('b', 5)]);
  const [t, id] = addItemAt(e, audio('song', 40), 0, 'a1');
  assert.equal(on(t, id).dur, 10);
  assert.ok(on(t, id).fadeOut > 0);
  assert.equal(lengthOf(t), 10);
  assert.equal(on(trimClip(t, id, 'end', 30), id).dur, 30);
  const [alone, sid] = addItemAt(newEdit(), audio('song', 40), 0);
  assert.equal(on(alone, sid).dur, 40);
  assert.equal(on(alone, sid).fadeOut, undefined);
});
