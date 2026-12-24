import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/backend/video/edit.js';
import * as C from '../../src/backend/video/captions.js';
import {
  applyOps,
  describeEdit,
  editText,
} from '../../src/backend/video/ops.js';
import { VIDEO_COMMAND } from '../../server/mcpCatalog.js';

const A = '00000000-0000-4000-8000-0000000000c1';
const V = '00000000-0000-4000-8000-0000000000c2';
function said(text, from = 0.2) {
  let t = from;
  return text.split(' ').map((w) => {
    const d = 0.1 + w.length * 0.045;
    const out = [w, Math.round(t * 100) / 100, Math.round((t + d) * 100) / 100];
    t += d + (/[.!?]$/.test(w) ? 0.35 : 0.06);
    return out;
  });
}
const SCRIPT =
  'This is the split. Now my face fills the frame. And we are back on the seam again.';
function reel() {
  let [e] = E.addItems({ ...E.newEdit(), ratio: '9:16' }, [
    { kind: 'video', asset: V, len: 10, name: 'Picture' },
  ]);
  [e] = E.addItemAt(
    e,
    { kind: 'audio', asset: A, len: 10, name: 'Voice' },
    0,
    null,
  );
  const track = C.normTrack({
    v: 1,
    words: { [A]: said(SCRIPT) },
    src: { [A]: 'align' },
  });
  e = {
    ...e,
    cap: {
      on: true,
      file: C.keepTrack(track),
      style: {
        font: 'Inter Tight',
        weight: 800,
        size: 78,
        outline: 5,
        box: 'none',
        anim: 'words',
        pos: 'c',
        y: 0,
        chars: 22,
        lines: 1,
        words: 3,
      },
    },
  };
  return { e, track };
}
const cueSaying = (e, track, word) =>
  C.cuesOf(e, track).find((c) => C.cueText(c).includes(word));

function canvas() {
  const drawn = [];
  const ctx = {
    font: '',
    measureText: (s) => ({ width: String(s).length * 30 }),
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    roundRect() {},
    fill() {},
    strokeText() {},
    fillText: (text, x, y) => drawn.push({ text, y }),
    getTransform: () => ({ a: 1, b: 0 }),
  };
  return { ctx, drawn };
}
const drawnY = (e, t) => {
  const { ctx, drawn } = canvas();
  C.drawCaptions(ctx, e, t, E.frameOf(e.ratio));
  return drawn.length ? drawn[0].y : null;
};

test('ranges put the captions under the chin for a stretch and back on the seam after it', () => {
  const { e, track } = reel();
  C.putTrack(C.trackId(track), track);
  const face = cueSaying(e, track, 'face');
  const seam = cueSaying(e, track, 'back');
  const out = applyOps(
    e,
    [
      {
        op: 'captions',
        ranges: [
          { start: face.at, end: seam.at, position: 'bottom', offset: -380 },
        ],
      },
    ],
    { track },
  );
  assert.equal(out.results[0].ok, true, out.results[0].error);
  const cap = C.capOf(out.edit);
  assert.deepEqual(cap.places, [
    { at: face.at, end: seam.at, pos: 'b', y: -380 },
  ]);
  const mid = (c) => c.at + 0.05;
  assert.equal(drawnY(out.edit, mid(cueSaying(e, track, 'split'))), 960);
  assert.equal(drawnY(out.edit, mid(seam)), 960);
  assert.equal(Math.round(drawnY(out.edit, mid(face))), 1332);
  assert.equal(C.styleOf(cap).pos, 'c');
  assert.equal(C.styleAt(cap, mid(face)).pos, 'b');
  assert.equal(C.styleAt(cap, mid(seam)).y, 0);
});

test('get_video reads the ranges back, in plain words and in its lines', () => {
  const { e, track } = reel();
  const out = applyOps(
    e,
    [
      {
        op: 'captions',
        ranges: [
          { start: 4.1, end: 5, position: 'bottom', offset: -380 },
          { start: 7, end: 8, offset: 120 },
        ],
      },
    ],
    { track },
  );
  const d = describeEdit(out.edit, { track });
  assert.deepEqual(d.captions.ranges, [
    { start: 4.1, end: 5, position: 'bottom', offset: -380 },
    { start: 7, end: 8, position: 'middle', offset: 120 },
  ]);
  const text = editText(out.edit, { track, cues: true });
  assert.match(
    text,
    /Captions sit elsewhere for stretches of time .*4\.1–5 s bottom, offset -380 · 7–8 s middle, offset 120/,
  );
  assert.ok(
    text.split('\n').filter((l) => /^- \S+ · [\d.]+–[\d.]+ s · “.*”$/.test(l))
      .length >= 5,
  );
  const off = applyOps(out.edit, [{ op: 'captions', ranges: [] }], { track });
  assert.equal(C.capOf(off.edit).places, undefined);
  assert.equal(describeEdit(off.edit, { track }).captions.ranges, undefined);
});

test('one caption at a place of its own, and back where the rest are', () => {
  const { e, track } = reel();
  const face = cueSaying(e, track, 'face');
  const out = applyOps(
    e,
    [{ op: 'caption', caption: face.id, position: 'bottom', offset: -380 }],
    { track },
  );
  assert.equal(out.results[0].ok, true, out.results[0].error);
  assert.deepEqual(C.capOf(out.edit).places, [
    { at: face.at, end: face.end, pos: 'b', y: -380 },
  ]);
  const nudged = applyOps(
    out.edit,
    [{ op: 'caption', caption: face.id, offset: -420 }],
    { track },
  );
  assert.deepEqual(C.capOf(nudged.edit).places, [
    { at: face.at, end: face.end, pos: 'b', y: -420 },
  ]);
  const both = applyOps(
    e,
    [
      {
        op: 'caption',
        caption: face.id,
        text: 'Now my face fills',
        position: 'top',
        offset: 200,
      },
    ],
    { track },
  );
  assert.equal(both.results[0].ok, true);
  assert.equal(C.capOf(both.edit).places[0].pos, 't');
  const back = applyOps(
    out.edit,
    [{ op: 'caption', caption: face.id, position: 'default' }],
    { track },
  );
  assert.equal(C.capOf(back.edit).places, undefined);
  const bad = applyOps(
    e,
    [{ op: 'caption', caption: face.id, position: 'left', text: 'x' }],
    { track },
  );
  assert.equal(bad.results[0].ok, false);
  assert.match(bad.results[0].error, /bottom, middle or top/);
  assert.equal(bad.track, track);
});

test('a range over others cuts them round it; a bad range says why', () => {
  let cap = C.withPlace({ on: true }, 2, 8, { pos: 'b', y: -300 });
  cap = C.withPlace(cap, 4, 5, { pos: 't', y: 100 });
  assert.deepEqual(cap.places, [
    { at: 2, end: 4, pos: 'b', y: -300 },
    { at: 4, end: 5, pos: 't', y: 100 },
    { at: 5, end: 8, pos: 'b', y: -300 },
  ]);
  cap = C.withPlace(cap, 3, 6, null);
  assert.deepEqual(
    cap.places.map((p) => [p.at, p.end]),
    [
      [2, 3],
      [6, 8],
    ],
  );
  cap = C.setPlace(cap, 0, { end: 7 });
  assert.deepEqual(
    cap.places.map((p) => [p.at, p.end, p.pos]),
    [
      [2, 7, 'b'],
      [7, 8, 'b'],
    ],
  );
  const { e, track } = reel();
  for (const ranges of [
    [{ start: 5, end: 4 }],
    [{ start: 1, end: 2, position: 'left' }],
    'bottom',
  ]) {
    const r = applyOps(e, [{ op: 'captions', ranges }], { track });
    assert.equal(r.results[0].ok, false, JSON.stringify(ranges));
  }
});

test('places stay on their scenes as the edit changes, and on the node', () => {
  const { e, track } = reel();
  const out = applyOps(
    e,
    [
      {
        op: 'captions',
        ranges: [{ start: 4, end: 6, position: 'bottom', offset: -380 }],
      },
    ],
    { track },
  );
  const cut = applyOps(out.edit, [{ op: 'cut', start: 1, end: 2 }], { track });
  assert.deepEqual(
    C.capOf(cut.edit).places.map((p) => [p.at, p.end]),
    [[3, 5]],
  );
  const inside = applyOps(out.edit, [{ op: 'cut', start: 4.5, end: 5 }], {
    track,
  });
  assert.deepEqual(
    C.capOf(inside.edit).places.map((p) => [p.at, p.end]),
    [[4, 5.5]],
  );
  const packed = E.packEdit(out.edit);
  assert.deepEqual(packed.cap.places, [{ at: 4, end: 6, pos: 'b', y: -380 }]);
  const back = E.unpackEdit({
    ...packed,
    cap: {
      ...packed.cap,
      places: [
        ...packed.cap.places,
        { at: 9, end: 8, pos: 'b' },
        { at: 1, end: 2, pos: 'x' },
      ],
    },
  });
  assert.deepEqual(back.cap.places, [{ at: 4, end: 6, pos: 'b', y: -380 }]);
  const look = applyOps(out.edit, [{ op: 'captions', preset: 'bold' }], {
    track,
  });
  assert.equal(C.capOf(look.edit).places.length, 1);
});

test('edit_video’s schema takes ranges and a caption’s position and offset', () => {
  const p = VIDEO_COMMAND.properties;
  assert.equal(p.ranges.type, 'array');
  assert.deepEqual(Object.keys(p.ranges.items.properties).sort(), [
    'end',
    'offset',
    'position',
    'start',
  ]);
  assert.ok(p.position.enum.includes('default'));
  assert.equal(p.offset.type, 'number');
});
