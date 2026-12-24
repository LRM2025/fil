import test from 'node:test';
import assert from 'node:assert/strict';
import { frameOf, packEdit, unpackEdit } from '../../src/backend/video/edit.js';
import {
  boxOf,
  carryInto,
  drawFrame,
  poseAt,
  windowOf,
} from '../../src/backend/video/frame.js';
import {
  busyOf,
  easeBusy,
  hasBack,
  isBack,
} from '../../src/backend/video/fitBack.js';
import {
  applyOps,
  describeEdit,
  editText,
} from '../../src/backend/video/ops.js';
import {
  copyName,
  fillLoss,
  fitPatch,
  placeOn,
  plainScene,
  reshapeEdit,
  scenesFitOf,
  withScenesFit,
} from '../../src/backend/video/reshape.js';
import { styleAt } from '../../src/backend/video/captions.js';

const AR = 16 / 9;
const hold = (a, b) => [
  [9.34, a, 'hold'],
  [10.86, a],
  [11.4, b],
];
const onboarding = (more = {}) =>
  unpackEdit({
    v: 1,
    ratio: '4:3',
    fps: 60,
    tracks: [
      { id: 't1', kind: 'text' },
      { id: 'titles', kind: 'video' },
      { id: 'cam', kind: 'video' },
      { id: 'demos', kind: 'video' },
      { id: 'i1', kind: 'image' },
      { id: 's1', kind: 'shape' },
      { id: 'a1', kind: 'audio' },
    ],
    clips: [
      {
        id: 'hook',
        kind: 'video',
        track: 'demos',
        asset: 'a',
        at: 0,
        dur: 9.3,
        len: 9.3,
        ar: 4 / 3,
        mute: true,
      },
      {
        id: 'wall',
        kind: 'video',
        track: 'demos',
        asset: 'b',
        at: 9.3,
        dur: 12,
        len: 12,
        ar: 4 / 3,
        mute: true,
        trans: { type: 'dissolve', dur: 0.4 },
      },
      {
        id: 'part1',
        kind: 'video',
        track: 'cam',
        rec: 'cam',
        ov: true,
        at: 0,
        dur: 21.3,
        ar: AR,
        fit: 'contain',
        mask: 'round',
        rad: 32,
        box: 'landscape',
        x: 464,
        y: 378.5,
        scale: 0.3,
        rr: { a: 0, b: 21.3 },
        keys: {
          x: hold(0, 493),
          y: hold(0, 395),
          scale: hold(1.3334, 0.26),
          opacity: [
            [0, 0, 'hold'],
            [9.34, 1],
          ],
        },
      },
      {
        id: 'title',
        kind: 'video',
        track: 'titles',
        asset: 'h',
        html: {},
        ov: true,
        at: 9.34,
        dur: 1.6,
        len: 1.6,
        ar: 4 / 3,
        name: 'Title · That’s a workflow',
      },
      {
        id: 'voice',
        kind: 'audio',
        track: 'a1',
        asset: 'v',
        at: 0,
        dur: 21.3,
        len: 21.3,
      },
      ...(more.clips || []),
    ],
    cap: {
      on: true,
      file: 'cap1',
      n: 38,
      style: { size: 39, chars: 30 },
      places: [
        { at: 0, end: 2.42, pos: 'b', y: 400 },
        { at: 9.34, end: 10.86, pos: 'b', y: 400 },
      ],
    },
    chapters: [
      { id: 'hk', name: 'Hook', at: 0 },
      { id: 'bn', name: 'Benefit', at: 9.34 },
    ],
  });
const clipOf = (e, id) => e.clips.find((c) => c.id === id);
const win = (e, id, lt) => {
  const c = clipOf(e, id);
  const F = frameOf(e.ratio);
  const W = windowOf(c, poseAt(c, c.at + lt, F), F);
  return {
    w: W.w,
    h: W.h,
    left: F.w / 2 + W.x - W.w / 2,
    right: F.w / 2 - W.x - W.w / 2,
    top: F.h / 2 + W.y - W.h / 2,
    bottom: F.h / 2 - W.y - W.h / 2,
  };
};
const near = (a, b, d = 1) =>
  assert.ok(Math.abs(a - b) <= d, `${a} isn’t within ${d} of ${b}`);

test('a corner camera stays in its corner at the same size, and a full-frame one still covers the frame', () => {
  const was = onboarding();
  const { edit } = reshapeEdit(was, '16:9');
  assert.equal(edit.ratio, '16:9');
  const a = win(was, 'part1', 20),
    b = win(edit, 'part1', 20);
  near(b.w, a.w);
  near(b.h, a.h);
  near(b.right, a.right);
  near(b.bottom, a.bottom);
  near(b.right, 40);
  const full = win(edit, 'part1', 10);
  assert.ok(
    full.left <= 0.5 &&
      full.right <= 0.5 &&
      full.top <= 0.5 &&
      full.bottom <= 0.5,
    'it covers the frame',
  );
  near(full.w, 1920);
  near(full.h, 1080);
});

test('keyframes keep their times and eases, each mapped to the new frame', () => {
  const was = onboarding();
  const c = clipOf(reshapeEdit(was, '16:9').edit, 'part1');
  assert.deepEqual(
    c.keys.scale.map((k) => k[0]),
    [9.34, 10.86, 11.4],
  );
  assert.equal(c.keys.scale[0][2], 'hold');
  assert.deepEqual(c.keys.x, [
    [9.34, 0, 'hold'],
    [10.86, 0],
    [11.4, 733],
  ]);
  assert.deepEqual(c.keys.y, [
    [9.34, 0, 'hold'],
    [10.86, 0],
    [11.4, 395],
  ]);
  assert.deepEqual(c.keys.scale, [
    [9.34, 1, 'hold'],
    [10.86, 1],
    [11.4, 0.195],
  ]);
  assert.deepEqual(c.keys.opacity, clipOf(was, 'part1').keys.opacity);
  near(c.x, 464 + 240);
  assert.equal(c.rr.a, 0, 'what it records again is the same');
});

test('a camera held in one corner, then another, keeps each keyframe’s own corner', () => {
  const wide = { ...onboarding(), ratio: '16:9' };
  const corners = {
    x: [
      [0, -700, 'hold'],
      [8, 700, 'hold'],
      [16, -700, 'hold'],
    ],
    y: [
      [0, 380, 'hold'],
      [8, -380, 'hold'],
      [16, 380, 'hold'],
    ],
    scale: [
      [0, 0.26, 'hold'],
      [8, 0.26, 'hold'],
      [16, 0.26, 'hold'],
    ],
  };
  const was = {
    ...wide,
    clips: wide.clips.map((c) =>
      c.id === 'part1' ? { ...c, x: 0, y: 0, keys: corners } : c,
    ),
  };
  const { edit } = reshapeEdit(was, '4:3');
  for (const lt of [4, 8, 12, 16, 20]) {
    const a = win(was, 'part1', lt),
      b = win(edit, 'part1', lt);
    near(b.w, a.w);
    near(a.left < a.right ? b.left : b.right, Math.min(a.left, a.right));
    near(a.top < a.bottom ? b.top : b.bottom, Math.min(a.top, a.bottom));
  }
});

test('rounded corners the old frame hid stay out of sight: square while it fills the new frame, round in its corner', () => {
  const c = clipOf(reshapeEdit(onboarding(), '16:9').edit, 'part1');
  assert.deepEqual(c.keys.rad, [
    [9.34, 0, 'hold'],
    [10.86, 0],
    [11.4, 32],
  ]);
  const wide = clipOf(
    reshapeEdit({ ...onboarding(), ratio: '16:9' }, '4:3').edit,
    'part1',
  );
  assert.equal(wide.keys.rad, undefined);
});

test('a camera filling a much narrower frame is left for a person to check', () => {
  const { report } = reshapeEdit({ ...onboarding(), ratio: '16:9' }, '9:16');
  assert.ok(
    report.look.some(
      (n) => n.clip === 'part1' && /loses 68% of its picture/.test(n.text),
    ),
  );
  assert.ok(
    !reshapeEdit(onboarding(), '16:9').report.look.some(
      (n) => n.clip === 'part1',
    ),
  );
});

test('a value not keyed that now has to move gets keyframes where what moves it has them', () => {
  const was = onboarding({
    clips: [
      {
        id: 'pip',
        kind: 'image',
        track: 'i1',
        asset: 'p',
        ov: true,
        at: 0,
        dur: 5,
        ar: 1,
        fit: 'contain',
        x: 300,
        y: 100,
        keys: {
          scale: [
            [1, 0.2],
            [2, 1, 'linear'],
          ],
        },
      },
    ],
  });
  const c = clipOf(reshapeEdit(was, '16:9').edit, 'pip');
  assert.ok(c.keys.x?.length === 2, 'its place follows its size');
  assert.deepEqual(
    c.keys.x.map((k) => k[0]),
    [1, 2],
  );
  assert.deepEqual(
    c.keys.x,
    [
      [1, 400],
      [2, 540, 'linear'],
    ],
    'small it was mid-frame; large, near the edge',
  );
});

test('a path’s bends scale with the frame', () => {
  const was = onboarding({
    clips: [
      {
        id: 'flying',
        kind: 'image',
        track: 'i1',
        asset: 'p',
        ov: true,
        at: 0,
        dur: 5,
        ar: 1,
        fit: 'contain',
        scale: 0.2,
        keys: {
          x: [
            [0, -300, null, [0, 90]],
            [2, 300, null, [60, 0]],
          ],
          y: [
            [0, 0, null, [0, 30]],
            [2, 0, null, [30, 0]],
          ],
        },
      },
    ],
  });
  const c = clipOf(reshapeEdit(was, '16:9').edit, 'flying');
  assert.deepEqual(c.keys.x[0][3], [0, 120]);
  assert.deepEqual(c.keys.y[0][3], [0, 30]);
  assert.equal(c.keys.x[0][1], -400, 'as far across as it was');
});

test('a scene whose picture doesn’t fill the new shape fits on a background, or fills it if asked', () => {
  const was = onboarding();
  const { edit, report } = reshapeEdit(was, '16:9');
  const hook = clipOf(edit, 'hook');
  assert.equal(hook.fit, 'contain');
  assert.equal(hook.back, 'auto');
  assert.ok(hasBack(hook));
  assert.deepEqual(report.scenes, { fit: 2, fill: 0 });
  const F = frameOf('16:9');
  const box = boxOf({ clip: hook, pose: poseAt(hook, 1, F) }, F, {
    dims: () => ({ w: 2880, h: 2160 }),
  });
  assert.deepEqual([box.w, box.h], [1920, 1080]);
  const filled = reshapeEdit(was, '16:9', { scenes: 'fill' });
  assert.equal(clipOf(filled.edit, 'hook').fit, undefined);
  assert.deepEqual(filled.report.scenes, { fit: 0, fill: 2 });
  assert.ok(
    filled.report.look.some(
      (n) => n.clip === 'hook' && /loses 25% of its height/.test(n.text),
    ),
    'a crop it made is said',
  );
  assert.equal(
    clipOf(reshapeEdit(was, '16:9', { back: '#0b0c10' }).edit, 'hook').back,
    '#0b0c10',
  );
});

test('a picture that loses little fills the frame; one that fits it stays as it is; a camera always fills', () => {
  assert.ok(fillLoss(4 / 3, frameOf('16:9')) > 0.24);
  const was = onboarding({
    clips: [
      {
        id: 'close',
        kind: 'video',
        track: 'demos',
        asset: 'c',
        at: 21.3,
        dur: 2,
        ar: 1.7,
        mute: true,
      },
      {
        id: 'wide',
        kind: 'video',
        track: 'demos',
        asset: 'w',
        at: 23.3,
        dur: 2,
        ar: AR,
        mute: true,
      },
      {
        id: 'talk',
        kind: 'video',
        track: 'demos',
        asset: 't',
        at: 25.3,
        dur: 2,
        ar: AR,
        rec: 'cam',
      },
    ],
  });
  const { edit } = reshapeEdit(was, '16:9');
  assert.equal(clipOf(edit, 'close').fit, undefined, 'under 8% lost: it fills');
  assert.equal(clipOf(edit, 'wide').fit, undefined);
  assert.equal(clipOf(edit, 'wide').back, undefined);
  assert.equal(
    clipOf(reshapeEdit({ ...was, ratio: '16:9' }, '9:16').edit, 'talk').back,
    undefined,
    'a face isn’t put in a strip',
  );
});

test('a scene whose shape isn’t on its clip, as an agent’s edit may have it, fits safely and is measured when it can be', () => {
  const was = onboarding();
  const blind = {
    ...was,
    clips: was.clips.map((c) =>
      c.id === 'hook' || c.id === 'wall' ? { ...c, ar: undefined } : c,
    ),
  };
  const { edit, report } = reshapeEdit(blind, '16:9');
  assert.equal(clipOf(edit, 'hook').back, 'auto');
  assert.deepEqual(report.scenes, { fit: 2, fill: 0 });
  assert.ok(
    !report.look.some((n) => n.clip === 'hook'),
    'drawn, it knows its own shape: nothing to say',
  );
  const dims = (c) =>
    c.id === 'hook' ? { w: 1920, h: 1080 } : { w: 1440, h: 1080 };
  const told = reshapeEdit(blind, '16:9', { dims }).edit;
  assert.equal(clipOf(told, 'hook').fit, undefined);
  assert.equal(clipOf(told, 'wall').fit, 'contain');
  const fill = withScenesFit(edit, 'fill');
  assert.equal(clipOf(fill, 'hook').fit, undefined);
  assert.equal(clipOf(withScenesFit(fill, 'fit', 'blur'), 'hook').back, 'blur');
  assert.equal(scenesFitOf(fill).list.length, 0);
  assert.equal(
    scenesFitOf(fill, { dims })
      .list.map((c) => c.id)
      .join(),
    'wall',
  );
  const pic = onboarding({
    clips: [
      {
        id: 'blind',
        kind: 'image',
        track: 'i1',
        asset: 'p',
        ov: true,
        at: 0,
        dur: 2,
        fit: 'contain',
        scale: 0.2,
        x: 400,
      },
    ],
  });
  assert.ok(
    reshapeEdit(pic, '16:9').report.look.some(
      (n) => n.clip === 'blind' && /hasn’t been read/.test(n.text),
    ),
  );
});

test('every scene that doesn’t fill can change at once, or one at a time', () => {
  const { edit } = reshapeEdit(onboarding(), '16:9');
  assert.deepEqual(scenesFitOf(edit).fit, 'fit');
  assert.deepEqual(
    scenesFitOf(edit).list.map((c) => c.id),
    ['hook', 'wall'],
  );
  const fill = withScenesFit(edit, 'fill');
  assert.equal(scenesFitOf(fill).fit, 'fill');
  assert.equal(clipOf(fill, 'hook').back, undefined);
  const fit = withScenesFit(fill, 'fit', 'blur');
  assert.equal(clipOf(fit, 'wall').back, 'blur');
  const one = applyOps(edit, [
    { op: 'set', clip: 'wall', set: { fit: 'fill', fit_background: null } },
  ]).edit;
  assert.equal(scenesFitOf(one).fit, 'mixed');
  const blue = applyOps(one, [
    { op: 'set', clip: 'wall', set: { fit_background: '#123456' } },
  ]).edit;
  assert.equal(clipOf(blue, 'wall').fit, 'contain');
  assert.equal(clipOf(blue, 'wall').back, '#123456');
  assert.equal(
    applyOps(one, [
      { op: 'set', clip: 'wall', set: { fit_background: 'sparkles' } },
    ]).results[0].ok,
    false,
  );
});

test('captions and their ranges keep their place in the frame’s height', () => {
  const was = onboarding();
  const wide = reshapeEdit(was, '16:9').edit;
  assert.deepEqual(wide.cap.places, was.cap.places);
  assert.equal(styleAt(wide.cap, 1).y, 400);
  assert.equal(styleAt(wide.cap, 5).y, 0);
  const tall = reshapeEdit(
    {
      ...was,
      cap: { ...was.cap, style: { size: 64, chars: 42, y: -100 } },
      ratio: '16:9',
    },
    '9:16',
  ).edit;
  assert.equal(tall.cap.places[0].y, 711);
  assert.equal(tall.cap.style.y, -178);
  assert.ok(tall.cap.style.chars < 42);
  assert.equal(wide.cap.style.chars, 30);
});

test('an HTML page is drawn again at the shape, and a person is told to look at it', () => {
  const { edit, report } = reshapeEdit(onboarding(), '16:9');
  const t = clipOf(edit, 'title');
  near(t.ar, AR, 0.001);
  assert.equal(t.scale, undefined);
  assert.equal(t.x, undefined);
  assert.equal(report.pages, 1);
  assert.ok(
    report.look.some(
      (n) =>
        n.clip === 'title' &&
        /Title · That’s a workflow is a page/.test(n.text),
    ),
  );
});

test('overlays stay on the frame: corners with their corner, the rest as far across; words keep their breaks', () => {
  const was = onboarding({
    clips: [
      {
        id: 'logo',
        kind: 'image',
        track: 'i1',
        asset: 'l',
        ov: true,
        at: 0,
        dur: 5,
        ar: 1,
        fit: 'contain',
        scale: 0.2,
        x: -560,
        y: -380,
      },
      {
        id: 'badge',
        kind: 'image',
        track: 'i1',
        asset: 'b',
        ov: true,
        at: 6,
        dur: 2,
        ar: 1,
        fit: 'contain',
        scale: 0.2,
        x: 200,
        y: 0,
      },
      {
        id: 'box',
        kind: 'shape',
        track: 's1',
        shape: 'rect',
        at: 0,
        dur: 5,
        w: 400,
        h: 100,
        x: 500,
        y: 400,
      },
      {
        id: 'bar',
        kind: 'shape',
        track: 's1',
        shape: 'rect',
        at: 6,
        dur: 2,
        w: 1440,
        h: 120,
        y: 480,
      },
      {
        id: 'wash',
        kind: 'shape',
        track: 's1',
        shape: 'grad',
        at: 9,
        dur: 2,
        w: 1440,
        h: 1080,
      },
      {
        id: 'head',
        kind: 'text',
        track: 't1',
        text: 'Each step feeds the next',
        at: 0,
        dur: 5,
        size: 80,
        pos: 'tl',
        x: 20,
        y: 10,
      },
      {
        id: 'mid',
        kind: 'text',
        track: 't1',
        text: 'Now',
        at: 6,
        dur: 2,
        size: 80,
        x: -300,
      },
    ],
  });
  const { edit } = reshapeEdit(was, '16:9');
  const logo = clipOf(edit, 'logo');
  near(logo.x, -560 - 240);
  near(logo.y, -380);
  assert.equal(
    logo.scale,
    0.2,
    'the same size: a square is 1080 across at size 1 on either frame',
  );
  near(clipOf(edit, 'badge').x, 267);
  const box = clipOf(edit, 'box');
  near(box.x, 740);
  near(box.w, 400);
  assert.equal(
    clipOf(edit, 'bar').w,
    1920,
    'what spanned the frame still does',
  );
  assert.equal(clipOf(edit, 'bar').h, 120);
  assert.deepEqual(
    [clipOf(edit, 'wash').w, clipOf(edit, 'wash').h],
    [1920, 1080],
  );
  const head = clipOf(edit, 'head');
  assert.deepEqual(
    [head.x, head.y],
    [20, 10],
    'its spot is the corner already',
  );
  near(head.wrap, 0.63, 0.001);
  near(clipOf(edit, 'mid').x, -400);
});

test('words too long for a narrower frame get smaller, and say so', () => {
  const e = {
    ...onboarding({
      clips: [
        {
          id: 'long',
          kind: 'text',
          track: 't1',
          text: 'Supercalifragilistic',
          at: 0,
          dur: 5,
          size: 200,
          wrap: 4,
        },
      ],
    }),
    ratio: '16:9',
  };
  const { edit, report } = reshapeEdit(e, '9:16');
  assert.ok(clipOf(edit, 'long').scale < 0.6);
  assert.ok(
    report.look.some((n) => n.clip === 'long' && /too long/.test(n.text)),
  );
});

test('groups move as one, keeping their layers where they were to each other', () => {
  const was = onboarding({
    clips: [
      {
        id: 'grp',
        kind: 'group',
        track: 'g1',
        at: 0,
        dur: 5,
        px: 500,
        py: 300,
      },
      {
        id: 'g-a',
        kind: 'shape',
        track: 's1',
        shape: 'rect',
        at: 0,
        dur: 5,
        w: 200,
        h: 100,
        x: 450,
        y: 300,
        grp: 'grp',
      },
      {
        id: 'g-b',
        kind: 'text',
        track: 't1',
        text: 'Hi',
        at: 0,
        dur: 5,
        size: 40,
        x: 500,
        y: 300,
        grp: 'grp',
      },
    ],
  });
  was.tracks.unshift({ id: 'g1', kind: 'group' });
  const { edit } = reshapeEdit(was, '16:9');
  const dx = clipOf(edit, 'g-a').x - 450;
  assert.ok(dx > 100, 'as far across as it was');
  near(clipOf(edit, 'g-b').x - 500, dx, 0.2);
  near(clipOf(edit, 'grp').px - 500, dx, 0.2);
});

test('a camera filling half of the frame fills half of the new one', () => {
  const was = onboarding({
    clips: [
      {
        id: 'half',
        kind: 'video',
        track: 'cam',
        rec: 'cam',
        ov: true,
        at: 22,
        dur: 3,
        ar: AR,
        fit: 'contain',
        mask: undefined,
        fill: 'half',
        split: 'v',
        crop: [0.3, 0, 0.7, 1],
        scale: 1,
        x: 360,
        keys: { opacity: [[0, 1]] },
      },
    ],
  });
  const c = clipOf(reshapeEdit(was, '16:9').edit, 'half');
  assert.equal(c.x, 480);
  assert.deepEqual(c.keys.opacity, [[0, 1]]);
});

test('there and back again comes to the same layout', () => {
  const was = onboarding();
  const back = reshapeEdit(reshapeEdit(was, '16:9').edit, '4:3').edit;
  assert.deepEqual(
    clipOf(back, 'part1').keys.x,
    clipOf(was, 'part1').keys.x.map((k) => k),
  );
  assert.deepEqual(clipOf(back, 'part1').keys.y, clipOf(was, 'part1').keys.y);
  const s = clipOf(back, 'part1').keys.scale;
  near(s[2][1], 0.26, 0.001);
  near(s[0][1], 1.3334, 0.001);
  assert.deepEqual(back.cap.places, was.cap.places);
});

test('times, chapters and words aren’t touched', () => {
  const was = onboarding();
  const { edit } = reshapeEdit(was, '16:9');
  for (const c of was.clips) {
    const n = clipOf(edit, c.id);
    assert.deepEqual(
      [n.at, n.dur, n.track, n.in, n.len],
      [c.at, c.dur, c.track, c.in, c.len],
    );
  }
  assert.deepEqual(edit.chapters, was.chapters);
  assert.equal(clipOf(edit, 'voice'), clipOf(was, 'voice'));
  assert.equal(
    reshapeEdit(was, '4:3').edit,
    was,
    'the same shape changes nothing',
  );
});

test('it’s kept on the node and read back: what was adapted, what to look at', () => {
  const { edit } = reshapeEdit(onboarding(), '16:9');
  const kept = unpackEdit(JSON.parse(JSON.stringify(packEdit(edit))));
  assert.equal(clipOf(kept, 'hook').back, 'auto');
  assert.equal(clipOf(kept, 'hook').fit, 'contain');
  assert.equal(kept.reshaped.from, '4:3');
  const d = describeEdit(kept);
  assert.equal(d.reshaped.from, '4:3');
  assert.equal(d.clips.find((c) => c.id === 'hook').fit_background, 'auto');
  const text = editText(kept);
  assert.match(
    text,
    /Made 16:9 from 4:3: 2 scenes fit on a background, 1 camera kept its place, 1 page laid out again\./,
  );
  assert.match(
    text,
    /For a person’s eye: Title · That’s a workflow is a page, laid out again for 16:9/,
  );
  assert.match(text, /\(title\)/);
});

test('settings does the same for an agent, in one command, and says so', () => {
  const was = onboarding();
  const { edit, results } = applyOps(was, [{ op: 'settings', shape: '16:9' }]);
  assert.equal(results[0].ok, true);
  assert.match(results[0].line, /Made 16:9 from 4:3/);
  assert.deepEqual(clipOf(edit, 'part1').keys.x, [
    [9.34, 0, 'hold'],
    [10.86, 0],
    [11.4, 733],
  ]);
  const fill = applyOps(was, [
    { op: 'settings', shape: '16:9', scenes: 'fill' },
  ]).edit;
  assert.equal(clipOf(fill, 'hook').fit, undefined);
  const after = applyOps(edit, [
    { op: 'settings', scenes: 'fill' },
    { op: 'settings', scene_background: 'blur' },
  ]);
  assert.equal(clipOf(after.edit, 'hook').back, 'blur');
  assert.equal(clipOf(after.edit, 'hook').fit, 'contain');
  assert.equal(
    applyOps(was, [{ op: 'settings', scenes: 'nope' }]).results[0].ok,
    false,
  );
  assert.equal(
    applyOps(was, [{ op: 'settings', shape: '16:9', copy: true }]).results[0]
      .ok,
    false,
    'only MCP makes a node',
  );
});

test('a copy’s name says its shape, once', () => {
  assert.equal(
    copyName('Workflows · 1 min', '16:9'),
    'Workflows · 1 min · 16:9',
  );
  assert.equal(
    copyName('Workflows · 1 min · 16:9', '9:16'),
    'Workflows · 1 min · 9:16',
  );
});

test('placeOn: an edge stays that near, the middle stays the middle, and what hung off stays off', () => {
  assert.equal(placeOn(493, 720, 960, 187, 187, 1080), 733);
  assert.equal(placeOn(0, 720, 960, 100, 100, 1080), 0);
  near(placeOn(200, 720, 960, 50, 50, 1080), 266.7);
  assert.equal(placeOn(900, 720, 960, 100, 100, 1080), 1140);
  near(placeOn(600, 960, 540, 100, 100, 1080), 337.5, 1);
  assert.equal(
    placeOn(800, 960, 540, 100, 100, 1080),
    380,
    'by the edge, as near it',
  );
  assert.equal(
    placeOn(30, 720, 960, 650, 650, 1080),
    40,
    'a wide box a little off the middle stays about the middle',
  );
});

test('a scene shown whole keeps its Behind it row, even set to nothing', () => {
  const F = frameOf('16:9');
  const scene = {
    id: 's',
    kind: 'video',
    asset: 'a',
    ar: 4 / 3,
    fit: 'contain',
  };
  assert.equal(
    plainScene(scene, F),
    false,
    'bars someone chose aren’t changed unasked',
  );
  assert.equal(plainScene(scene, F, null, { bars: true }), true);
  assert.equal(
    plainScene({ ...scene, scale: 0.3 }, F, null, { bars: true }),
    false,
    'a small one isn’t a scene',
  );
  assert.deepEqual(fitPatch({ ...scene, fit: undefined }, 'contain', F), {
    fit: 'contain',
    back: 'auto',
  });
  assert.deepEqual(fitPatch({ ...scene, back: 'blur' }, 'contain', F), {
    fit: 'contain',
    back: 'blur',
  });
  assert.deepEqual(fitPatch({ ...scene, back: 'blur' }, 'cover', F), {
    fit: 'cover',
    back: undefined,
  });
});

test('a glide between two clips starts from the corners they have then', () => {
  const was = onboarding({ clips: [] });
  const { edit } = reshapeEdit(was, '16:9');
  const next = {
    ...clipOf(edit, 'part1'),
    id: 'part2',
    at: 21.3,
    keys: undefined,
    x: 733,
    y: 395,
    scale: 0.195,
    rad: 32,
  };
  const whole = {
    ...clipOf(edit, 'part1'),
    dur: 5,
    keys: { rad: [[0, 0]] },
    x: undefined,
    y: undefined,
    scale: undefined,
  };
  const e = { ...edit, clips: [{ ...whole, at: 16.3 }, next] };
  const x = carryInto(e, 'part2');
  assert.equal(x.type, 'glide');
  assert.equal(x.va.r, 0);
  assert.equal(x.vb.r, 32);
});

test('what’s behind a fit picture is only known looks, on a clip that can have it', () => {
  assert.ok(isBack('auto') && isBack('blur') && isBack('#0b0c10'));
  assert.ok(!isBack('red') && !isBack(null));
  assert.ok(hasBack({ fit: 'contain', back: 'auto' }));
  assert.ok(!hasBack({ back: 'auto' }), 'filling the frame, nothing shows');
  assert.ok(!hasBack({ fit: 'contain', back: 'auto', mask: 'round' }));
  assert.ok(!hasBack({ fit: 'contain', back: 'auto', cut: 'remove' }));
});

test('an edge that’s flat is carried on; a busy one blurs, and between them it mixes', () => {
  assert.equal(busyOf([Array(64).fill(12), Array(64).fill(12)]), 0);
  const stripes = Array.from({ length: 64 }, (_, i) => (i % 2 ? 0 : 200));
  assert.equal(busyOf([Array(64).fill(12), stripes]), 1);
  const faint = Array.from({ length: 64 }, (_, i) => (i % 2 ? 10 : 34));
  const m = busyOf([faint, faint]);
  assert.ok(m > 0 && m < 1);
});

test('a frame whose edges happen to be flat between busy ones doesn’t flash the bars', () => {
  const f = 1 / 60;
  assert.equal(easeBusy('tiles', 10, 1), 1);
  assert.ok(
    easeBusy('tiles', 10 + f, 0) > 0.98,
    'one flat frame barely moves it',
  );
  assert.ok(easeBusy('tiles', 10 + 2 * f, 1) > 0.98);
  let v = 1;
  for (let i = 3; i <= 100; i++) v = easeBusy('tiles', 10 + i * f, 0);
  assert.equal(v, 0);
  assert.equal(easeBusy('tiles', 10 + 100 * f, 1), 0);
  assert.equal(easeBusy('tiles', 40, 1), 1);
  assert.equal(easeBusy('tiles', 12, 0), 0);
});

test('drawn: the picture whole in the middle, its background only in the bars, and a colour fills them', () => {
  const { edit } = reshapeEdit(onboarding(), '16:9');
  const e = withScenesFit(edit, 'fit', '#112233');
  const calls = [];
  const rec = new Proxy(
    { getTransform: () => ({ a: 1, b: 0 }), filter: 'none', globalAlpha: 1 },
    {
      get(o, k) {
        if (k in o) return o[k];
        return (...args) => calls.push([k, ...args]);
      },
      set(o, k, v) {
        o[k] = v;
        if (k === 'fillStyle') calls.push(['fillStyle', v]);
        return true;
      },
    },
  );
  drawFrame(rec, e, 1, {
    W: 1920,
    H: 1080,
    media: () => ({ img: { width: 2880, height: 2160 }, w: 2880, h: 2160 }),
  });
  const rects = calls.filter((c) => c[0] === 'rect').map((c) => c.slice(1));
  assert.deepEqual(rects, [
    [-960, -540, 241, 1080],
    [719, -540, 241, 1080],
  ]);
  assert.ok(calls.some((c) => c[0] === 'fillStyle' && c[1] === '#112233'));
  const pic = calls.find((c) => c[0] === 'drawImage');
  assert.deepEqual(
    pic.slice(2),
    [-720, -540, 1440, 1080],
    'the whole picture, in the middle',
  );
});
