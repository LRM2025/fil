import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/backend/videoClips.js';

const say = (n, { gapAt = [] } = {}) => {
  const out = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    if (gapAt.includes(i)) t += 1;
    out.push({
      text: `w${i}${i % 6 === 5 ? '.' : ''}`,
      start: t,
      end: t + 0.2,
    });
    t += 0.25;
  }
  return out;
};

test('spoken words leave out marks and tags; lines end at sentences, pauses and 28 words', () => {
  const words = C.spoken([
    ['>>', 0, 0.1],
    ['[Music]', 0.1, 1],
    ['(laughs)', 1, 1.2],
    ['So', 1.3, 1.4, 'speaker_0'],
    ['>>Why', 1.5, 1.7],
  ]);
  assert.deepEqual(
    words.map((w) => w.text),
    ['So', 'Why'],
  );
  const lines = C.linesOf(say(20, { gapAt: [8] }));
  assert.deepEqual(
    lines.map((l) => [l.first, l.last]),
    [
      [0, 5],
      [6, 7],
      [8, 11],
      [12, 17],
      [18, 19],
    ],
  );
  assert.equal(lines[0].text, 'w0 w1 w2 w3 w4 w5.');
  assert.equal(
    C.linesOf(
      Array.from({ length: 40 }, (_, i) => ({
        text: 'x',
        start: i * 0.1,
        end: i * 0.1 + 0.05,
      })),
    )[0].last,
    27,
  );
});

test('windows of 20 minutes overlap by 90 s, a short tail joining the last', () => {
  const lines = Array.from({ length: 300 }, (_, i) => ({
    id: i,
    start: i * 10,
    end: i * 10 + 9,
  }));
  const w = C.windowsOf(lines);
  assert.equal(w[0][0], 0);
  assert.ok(lines[w[0][1]].end - lines[w[0][0]].start <= 1200);
  assert.ok(w[1][0] < w[0][1], 'they overlap');
  assert.equal(w.at(-1)[1], 299);
  assert.equal(C.windowsOf(lines.slice(0, 50)).length, 1);
});

test('each window looks for its share of what a run judges, never more than the stretch holds', () => {
  assert.equal(C.windowWant(10, 1200, 1520), 12);
  assert.equal(C.windowWant(10, 410, 1520), 5);
  assert.equal(C.windowWant(5, 1200, 3600), 3);
  assert.equal(C.windowWant(10, 240, 240), 9);
  assert.equal(C.windowWant(15, 600, 600, 'long'), 10);
  assert.equal(C.windowWant(5, 5, 600), 1);
});

test('the editor’s cuts keep a “not”, never chop one or two real words, and drop filler', () => {
  const words = [
    'I',
    'do',
    'not',
    'think',
    'so',
    'um',
    'uh',
    'we',
    'we',
    'built',
    'it',
    'really',
    'fast',
  ].map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 }));
  assert.deepEqual(
    C.guardedGaps(
      [
        { first: 0, last: 1 },
        { first: 3, last: 4 },
      ],
      words,
    ),
    [{ first: 0, last: 4 }],
  );
  assert.deepEqual(
    C.guardedGaps(
      [
        { first: 0, last: 4 },
        { first: 8, last: 12 },
      ],
      words,
    ),
    [
      { first: 0, last: 4 },
      { first: 8, last: 12 },
    ],
  );
  assert.deepEqual(
    C.guardedGaps(
      [
        { first: 7, last: 10 },
        { first: 12, last: 12 },
      ],
      words,
    ),
    [{ first: 7, last: 12 }],
  );
});

test('an edit stays near its plan, at least 5 s, its hook a short cold open', () => {
  const words = say(400);
  const c = {
    title: 'Plan',
    hookText: 'Hook',
    planned: [{ first: 100, last: 180 }],
    scores: { overall: 7 },
  };
  const ok = C.applyEdit(
    c,
    {
      keep: [
        { first: 100, last: 140 },
        { first: 150, last: 180 },
      ],
      hook: [{ first: 160, last: 171 }],
      title: 'Tight',
      hook_text: 'Why now',
      emphasis: [120, 300],
    },
    words,
  );
  assert.deepEqual(ok.keep, [
    { first: 100, last: 140 },
    { first: 150, last: 180 },
  ]);
  assert.deepEqual(ok.hook, [{ first: 160, last: 171 }]);
  assert.deepEqual(
    [ok.title, ok.hookText, ok.emphasis],
    ['Tight', 'Why now', [120]],
  );
  assert.equal(C.applyEdit(c, { keep: [{ first: 100, last: 105 }] }, words), c);
  assert.equal(C.applyEdit(c, { keep: [{ first: 300, last: 390 }] }, words), c);
  assert.deepEqual(
    C.applyEdit(
      c,
      { keep: [{ first: 100, last: 180 }], hook: [{ first: 120, last: 180 }] },
      words,
    ).hook,
    [],
  );
  assert.deepEqual(
    C.playedOf(ok).map((s) => s.first),
    [160, 100, 150],
  );
});

test('overlapping candidates keep the better; line plans map to word spans inside their window', () => {
  const words = say(400);
  const lines = C.linesOf(words);
  const a = {
    planned: C.spansOfLines([[10, 20]], lines),
    scores: { overall: 8 },
  };
  const b = {
    planned: C.spansOfLines([[12, 22]], lines),
    scores: { overall: 6 },
  };
  const d = {
    planned: C.spansOfLines([[40, 45]], lines),
    scores: { overall: 5 },
  };
  assert.deepEqual(C.dedupe([b, a, d], words), [a, d]);
  assert.deepEqual(C.spansOfLines([[5, 90]], lines, [0, 30]), [
    { first: lines[5].first, last: lines[30].last },
  ]);
});

test('head to head: Swiss pairs never meet twice when they can avoid it; Bradley–Terry ranks the winners', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const met = new Set(['a|b']);
  const pairs = C.swissPairs(ids, { a: 3, b: 2, c: 1, d: 0, e: 0 }, met);
  assert.equal(pairs.length, 2);
  assert.notDeepEqual(pairs[0], ['a', 'b']);
  const games = [
    ['a', 'b', 1],
    ['a', 'c', 1],
    ['b', 'c', 1],
    ['c', 'd', 1],
    ['b', 'd', 0.5],
  ];
  const p = C.bradleyTerry(['a', 'b', 'c', 'd'], games);
  const order = Object.keys(p).sort((x, y) => p[y] - p[x]);
  assert.deepEqual(order, ['a', 'b', 'c', 'd']);
  assert.ok(Number.isFinite(p.a));
});

test('a clip is framed on its one face, else shown whole; pieces split where the framing changes', () => {
  const shots = [
    { start: 0, end: 10, faces: [{ x: 'left', size: 'close' }], screen: false },
    {
      start: 10,
      end: 20,
      faces: [{ x: 'left' }, { x: 'right' }],
      screen: false,
    },
    {
      start: 20,
      end: 30,
      faces: [{ x: 'right', size: 'close' }],
      screen: false,
    },
  ];
  assert.deepEqual(C.frameAt(shots, 5), { fit: 'crop', x: 0.27 });
  assert.deepEqual(C.frameAt(shots, 15), { fit: 'fit' });
  assert.deepEqual(
    C.frameAt(
      [{ start: 0, end: 9, faces: [{ x: 'left', cx: 0.18 }], screen: false }],
      2,
    ),
    { fit: 'crop', x: 0.18 },
  );
  assert.deepEqual(
    C.frameAt(
      [{ start: 0, end: 9, faces: [{ x: 'left', cx: 0.01 }], screen: false }],
      2,
    ),
    { fit: 'crop', x: 0.05 },
  );
  const words = Array.from({ length: 100 }, (_, i) => ({
    text: `w${i}`,
    start: i * 0.3,
    end: i * 0.3 + 0.25,
  }));
  const c = {
    keep: [{ first: 20, last: 80 }],
    hook: [{ first: 90, last: 95 }],
    emphasis: [30],
  };
  const L = C.layoutOf(c, words, shots);
  assert.deepEqual(
    L.pieces.map((p) => [p.fit, p.x ?? null]),
    [
      ['crop', 0.73],
      ['crop', 0.27],
      ['fit', null],
      ['crop', 0.73],
    ],
  );
  assert.equal(L.pieces[0].at, 0);
  assert.ok(
    Math.abs(
      L.secs - (L.pieces.at(-1).at + L.pieces.at(-1).e - L.pieces.at(-1).s),
    ) < 0.002,
  );
  assert.equal(L.words.length, 6 + 61);
  assert.equal(L.words.find((w) => w[0] === 'w30')[3], 1);
  const caps = C.captionsOf(L.words);
  assert.ok(caps.every((x) => x.words.length <= 3));
});

test('a screen with its speaker in a small camera window is stacked; old readings and big faces stay whole', () => {
  const shot = {
    start: 0,
    end: 10,
    screen: true,
    faces: [{ x: 'left', cx: 0.13, box: [300, 70, 560, 190], size: 'close' }],
    screen_box: [0, 0, 1000, 1000],
    camera_box: [250, 20, 750, 230],
  };
  assert.deepEqual(C.boxOf([250, 20, 750, 230]), [0.02, 0.25, 0.23, 0.75]);
  assert.equal(C.boxOf([0, 0, 0, 0]), null);
  assert.deepEqual(C.frameAt([shot], 5), {
    fit: 'stack',
    screen: [0.23, 0, 1, 1],
    face: [0.02, 0.25, 0.23, 0.75],
    x: 0.13,
    y: 0.43,
    area: [0, 0, 1, 1],
    win: [0.02, 0.25, 0.23, 0.75],
    head: [0.07, 0.3, 0.19, 0.56],
  });
  const wide = C.frameAt(
    [
      {
        ...shot,
        faces: [{ x: 'left', cx: 0.2, box: [300, 170, 500, 230], size: 'far' }],
        camera_box: [100, 0, 900, 400],
      },
    ],
    5,
  );
  assert.deepEqual(
    [wide.screen, wide.face],
    [
      [0.4, 0, 1, 1],
      [0.1, 0.22, 0.3, 0.62],
    ],
  );
  assert.deepEqual(
    C.frameAt([{ ...shot, camera_box: [0, 0, 0, 0] }], 5).face,
    [0, 0.17, 0.274, 0.768],
  );
  assert.deepEqual(
    C.frameAt(
      [
        {
          start: 0,
          end: 10,
          screen: true,
          faces: [{ x: 'left', cx: 0.13, size: 'close' }],
        },
      ],
      5,
    ),
    { fit: 'fit' },
  );
  assert.deepEqual(
    C.frameAt(
      [
        {
          ...shot,
          faces: [
            { x: 'center', cx: 0.5, box: [100, 300, 900, 700], size: 'close' },
          ],
          camera_box: [0, 0, 0, 0],
        },
      ],
      5,
    ),
    { fit: 'fit' },
  );
  assert.deepEqual(C.frameAt([{ ...shot, screen_box: [0, 0, 0, 0] }], 5), {
    fit: 'fit',
  });
  const words = Array.from({ length: 100 }, (_, i) => ({
    text: `w${i}`,
    start: i * 0.3,
    end: i * 0.3 + 0.25,
  }));
  const shots = [
    shot,
    { ...shot, start: 10, end: 20, camera_box: [255, 20, 752, 231] },
    { ...shot, start: 20, end: 30, camera_box: [140, 20, 860, 320] },
  ];
  const L = C.layoutOf({ keep: [{ first: 0, last: 99 }] }, words, shots);
  assert.deepEqual(
    L.pieces.map((p) => [p.fit, p.s, p.face[3]]),
    [
      ['stack', 0, 0.75],
      ['stack', 20, 0.826],
    ],
  );
});

test('a camera bubble that grows and shrinks between stretches is cropped from its own window each time', () => {
  const small = { cam: [250, 21, 748, 231], face: [330, 70, 611, 184] },
    big = { cam: [143, 21, 857, 321], face: [264, 113, 646, 273] };
  const at = (start, end, b, screen) => ({
    start,
    end,
    screen: true,
    faces: [{ x: 'left', cx: 0.13, box: b.face, size: 'close' }],
    screen_box: screen,
    camera_box: b.cam,
  });
  const shots = [
    at(0, 8, small, [0, 0, 1000, 1000]),
    at(8, 16, big, [78, 338, 922, 978]),
    at(16, 30, small, [0, 0, 1000, 1000]),
  ];
  const words = Array.from({ length: 100 }, (_, i) => ({
    text: `w${i}`,
    start: i * 0.3,
    end: i * 0.3 + 0.25,
  }));
  const L = C.layoutOf({ keep: [{ first: 0, last: 99 }] }, words, shots);
  assert.deepEqual(
    L.pieces.map((p) => [p.s, p.face]),
    [
      [0, [0.021, 0.25, 0.231, 0.748]],
      [8, [0.021, 0.143, 0.321, 0.857]],
      [16, [0.021, 0.25, 0.231, 0.748]],
    ],
  );
  assert.deepEqual(
    L.pieces.map((p) => p.screen[0]),
    [0.231, 0.338, 0.231],
  );
});

test('what finding clips holds: a finder call a window, an editor call a candidate, the judging', () => {
  assert.equal(C.clipsCredits(3600, 10), 168);
  assert.ok(C.clipsCredits(600, 5) >= 10);
  assert.equal(C.clipsPath('w', 'n'), 'w/clips/n.json');
});

test('a kept clip is a 9:16 edit: cropped on its speaker, or whole over a blurred copy, with its hook and captions', async () => {
  const { clipEdit, cropX, sourceWords } =
    await import('../../src/backend/video/clipsEdit.js');
  const { packEdit } = await import('../../src/backend/video/edit.js');
  const asset = '11111111-2222-4333-8444-555555555555';
  assert.ok(Math.abs(cropX(0.27, 1920, 1080) - 785) < 1);
  assert.ok(Math.abs(cropX(0, 1920, 1080) - 1166.7) < 1);
  const clip = {
    secs: 9,
    hookText: 'The one thing',
    pieces: [
      { s: 100, e: 104, at: 0, fit: 'crop', x: 0.27 },
      { s: 200, e: 205, at: 4, fit: 'fit' },
    ],
    words: [
      ['We', 0.1, 0.3, 0],
      ['built', 0.4, 0.8, 1],
      ['it', 4.2, 4.4, 0],
      ['fast.', 4.5, 4.9, 0],
    ],
  };
  const { edit, track } = clipEdit(clip, {
    asset,
    len: 3600,
    w: 1920,
    h: 1080,
  });
  assert.equal(edit.ratio, '9:16');
  const vids = edit.clips.filter((c) => c.kind === 'video');
  assert.deepEqual(
    vids.map((c) => [
      c.at,
      c.dur,
      c.in,
      c.fit || 'cover',
      c.ov || false,
      c.mute || false,
      c.blur || 0,
    ]),
    [
      [0, 4, 100, 'cover', false, false, 0],
      [4, 5, 200, 'cover', false, true, 48],
      [4, 5, 200, 'contain', true, false, 0],
    ],
  );
  const hook = edit.clips.find((c) => c.kind === 'text');
  assert.deepEqual(
    [hook.text, hook.at, hook.dur, hook.pos],
    ['The one thing', 0, 3, 't'],
  );
  assert.deepEqual(
    sourceWords(clip).map((w) => w[1]),
    [100.1, 100.4, 200.2, 200.5],
  );
  assert.deepEqual(
    track.words[asset].map((w) => w[0]),
    ['We', 'built', 'it', 'fast.'],
  );
  assert.equal(edit.cap.preset, 'bold');
  assert.equal(edit.cap.n, 4);
  assert.equal(packEdit(edit).clips.find((c) => c.blur).blur, 48);
});

test('a cropped clip closes in on a far face, as far as its picture stays sharp, and is kept framed so', async () => {
  const { clipEdit, faceCrop, steadyFace } =
    await import('../../src/backend/video/clipsEdit.js');
  const cam = [
    [1, 0.499, 0.469, 0.352],
    [2, 0.508, 0.461, 0.359],
    [3, 0.593, 0.447, 0.348],
    [4, 0.458, 0.43, 0.32],
    [5, 0.3, 0.2, 0.08],
  ];
  assert.deepEqual(steadyFace(cam), {
    cx: 0.508,
    cy: 0.461,
    h: 0.352,
    box: [0.458, 0.43, 0.593, 0.469],
  });
  assert.equal(
    steadyFace([
      [1, 0.5, 0.4, 0.1],
      [2, 0.2, 0.7, 0.3],
      [3, 0.8, 0.2, 0.05],
      [4, 0.52, 0.41, 0.1],
      [5, 0.9, 0.9, 0.2],
    ]),
    null,
  );
  assert.equal(
    steadyFace([
      [1, 0.5, 0.4, 0.1],
      [2, 0.85, 0.4, 0.1],
      [3, 0.51, 0.4, 0.1],
    ]).cx,
    0.51,
  );
  assert.equal(steadyFace([[1, 0.5, 0.4, 0.1]]), null);
  assert.deepEqual(
    C.frameAt(
      [
        {
          start: 0,
          end: 9,
          faces: [{ x: 'right', cx: 0.7, box: [300, 650, 500, 750] }],
          screen: false,
        },
      ],
      2,
    ),
    { fit: 'crop', x: 0.7, head: [0.65, 0.3, 0.75, 0.5] },
  );
  const near = (a, b) =>
    a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) < 2e-4);
  const still = (cx, cy, h) => ({ cx, cy, h, box: [cx, cy, cx, cy] });
  assert.ok(
    near(faceCrop(still(0.5, 0.35, 0.33), 1920, 1080), [0.3418, 0, 0.6582, 1]),
  );
  assert.ok(
    near(faceCrop(still(0.5, 0.35, 0.21), 1920, 1080), [0.3418, 0, 0.6582, 1]),
  );
  const mid = faceCrop(still(0.4, 0.42, 0.17), 1920, 1080);
  assert.ok(Math.abs(mid[3] - mid[1] - 0.17 / 0.22) < 2e-4);
  assert.ok(Math.abs((mid[0] + mid[2]) / 2 - 0.4) < 2e-4);
  assert.ok(Math.abs(mid[1] - (0.42 - 0.4 * (0.17 / 0.22))) < 2e-4);
  const far = faceCrop(still(0.7, 0.45, 0.1), 1920, 1080);
  assert.ok(Math.abs(far[3] - far[1] - 560 / 1080) < 2e-4);
  const hd = faceCrop(still(0.7, 0.45, 0.1), 1280, 720);
  assert.ok(Math.abs(hd[3] - hd[1] - 560 / 720) < 2e-4);
  const k4 = faceCrop(still(0.7, 0.45, 0.1), 3840, 2160);
  assert.ok(Math.abs(k4[3] - k4[1] - 0.5) < 2e-4);
  const moving = faceCrop(
    { cx: 0.5, cy: 0.4, h: 0.12, box: [0.45, 0.38, 0.55, 0.42] },
    3840,
    2160,
  );
  assert.ok(
    Math.abs(
      moving[2] - moving[0] - (0.1 * 3840 + 0.12 * 2160 * 0.8) / 0.8 / 3840,
    ) < 2e-4,
  );
  assert.ok(moving[3] - moving[1] > 0.12 / 0.22 && moving[3] < 1);
  assert.deepEqual(faceCrop(still(0.5, 0.4, 0.3), 1080, 1920), [0, 0, 1, 1]);
  const phone = faceCrop(still(0.55, 0.3, 0.15), 1080, 1920);
  assert.ok(
    Math.abs(phone[3] - phone[1] - 0.15 / 0.22) < 2e-4 &&
      Math.abs(phone[2] - phone[0] - 0.15 / 0.22) < 2e-4,
  );
  assert.deepEqual(faceCrop(null, 1920, 1080), [0.3418, 0, 0.6582, 1]);
  const asset = '11111111-2222-4333-8444-555555555555';
  const clip = {
    secs: 9,
    pieces: [
      { s: 100, e: 104, at: 0, fit: 'crop', x: 0.7, box: far },
      { s: 200, e: 205, at: 4, fit: 'crop', x: 0.27 },
    ],
    words: [],
  };
  const vids = clipEdit(clip, {
    asset,
    len: 3600,
    w: 1920,
    h: 1080,
  }).edit.clips.filter((c) => c.kind === 'video');
  assert.deepEqual(vids[0].crop, far);
  assert.equal(vids[0].x || 0, 0);
  assert.equal(vids[1].crop, undefined);
  assert.ok(Math.abs(vids[1].x - 785) < 1);
});

test('a reframed video: all of it, framed as its shots are, kept in 9:16, 4:5 or 1:1 with its words as captions, off', async () => {
  const { clipEdit, faceCrop, stackIn, bubbleIn } =
    await import('../../src/backend/video/clipsEdit.js');
  const words = [
    { text: 'Hello', start: 1.2, end: 1.5 },
    { text: 'there.', start: 1.6, end: 2 },
    { text: 'Look', start: 40.1, end: 40.4 },
  ];
  const shots = [
    {
      start: 0,
      end: 30,
      faces: [{ x: 'left', cx: 0.3, box: [200, 200, 500, 400] }],
      screen: false,
    },
    {
      start: 30,
      end: 61,
      faces: [{ x: 'left', cx: 0.12, box: [330, 70, 611, 184] }],
      screen: true,
      screen_box: [0, 240, 1000, 1000],
      camera_box: [250, 21, 748, 231],
    },
  ];
  const clip = C.reframeOf(words, shots, 61);
  assert.deepEqual(
    clip.pieces.map((p) => [p.s, p.e, p.at, p.fit]),
    [
      [0, 30, 0, 'crop'],
      [30, 61, 30, 'stack'],
    ],
  );
  assert.deepEqual(clip.words, [
    ['Hello', 1.2, 1.5, 0],
    ['there.', 1.6, 2, 0],
    ['Look', 40.1, 40.4, 0],
  ]);
  assert.equal(clip.secs, 61);
  assert.equal(C.reframeOf(words, [], 0).secs, 40.4);
  const asset = '11111111-2222-4333-8444-555555555555';
  for (const ratio of ['9:16', '4:5', '1:1']) {
    const { edit, track } = clipEdit(clip, {
      asset,
      len: 61,
      w: 1920,
      h: 1080,
      ratio,
      captions: false,
    });
    assert.equal(edit.ratio, ratio);
    const vids = edit.clips.filter((c) => c.kind === 'video');
    const square = ratio === '1:1';
    assert.equal(vids.length, square ? 4 : 3);
    assert.deepEqual(
      vids.map((c) => c.in),
      square ? [0, 30, 30, 30] : [0, 30, 30],
    );
    assert.equal(edit.cap.on, false);
    assert.equal(edit.cap.n, 3);
    assert.deepEqual(
      track.words[asset].map((w) => w[1]),
      [1.2, 1.6, 40.1],
    );
    const F = {
      '9:16': [1080, 1920],
      '4:5': [1080, 1350],
      '1:1': [1080, 1080],
    }[ratio];
    if (square) {
      const k = bubbleIn(clip.pieces[1], 1920, 1080, ratio);
      const [blur, screen, bubble] = vids.slice(1);
      assert.ok(blur.blur > 0 && blur.mute);
      assert.equal(screen.fit, 'contain');
      assert.ok(!screen.mute);
      assert.deepEqual(screen.crop, k.screen);
      assert.equal(screen.y, k.top / 2);
      assert.equal(F[1] - k.top, 799);
      assert.equal(bubble.mask, 'circle');
      assert.ok(bubble.mute);
      assert.ok(Math.abs(bubble.scale - 0.34) < 0.01);
      assert.ok(bubble.x > 300 && bubble.y > 300, `${bubble.x}, ${bubble.y}`);
      const [x0, y0, x1, y1] = bubble.crop;
      assert.ok(
        Math.abs((x1 - x0) * 1920 - (y1 - y0) * 1080) < 2,
        'a square of the face',
      );
      assert.equal(edit.cap.style?.y, Math.round(k.top / 2 - 540));
      const lane = (c) => edit.tracks.findIndex((t) => t.id === c.track);
      assert.ok(lane(bubble) < lane(screen) && lane(screen) < lane(blur));
    } else {
      const k = stackIn(clip.pieces[1], 1920, 1080, ratio);
      assert.ok(k.top >= F[1] * 0.33 - 1 && k.top <= F[1] * 0.55 + 1);
    }
    const b = faceCrop(
      { cx: 0.3, cy: 0.35, h: 0.1, box: [0.3, 0.35, 0.3, 0.35] },
      1920,
      1080,
      ratio,
    );
    assert.ok(
      Math.abs(((b[2] - b[0]) * 1920) / ((b[3] - b[1]) * 1080) - F[0] / F[1]) <
        0.01,
    );
  }
});

test('a cropped piece is framed afresh where the face moves out of its framing, each framing held 5 seconds at least, and kept as a clip each', async () => {
  const { faceStretches, faceCrop, clipEdit } =
    await import('../../src/backend/video/clipsEdit.js');
  const at = (t) => (t < 21 ? 0.7 : t < 41 ? 0.4 : 0.67);
  const looks = Array.from({ length: 30 }, (_, k) => [
    k * 2 + 1,
    at(k * 2 + 1),
    0.45,
    0.5,
  ]);
  const st = faceStretches(looks, 1920, 1080, { s: 0, e: 60 });
  assert.deepEqual(
    st.map((x) => [x.s, x.e, x.face.cx]),
    [
      [0, 20, 0.7],
      [20, 40, 0.4],
      [40, 60, 0.67],
    ],
  );
  for (const x of st) {
    const [x0, , x1] = faceCrop(x.face, 1920, 1080);
    assert.ok(x0 < x.face.cx && x.face.cx < x1);
  }
  const still = [0.5, 0.52, 0.46, 0.55, 0.59, 0.5, 0.53, 0.48].map((cx, k) => [
    k * 2,
    cx,
    0.45,
    0.35,
  ]);
  assert.equal(faceStretches(still, 1920, 1080, { s: 0, e: 16 }).length, 1);
  const odd = looks
    .slice(0, 10)
    .map((l, k) => (k === 4 ? [l[0], 0.2, 0.45, 0.5] : l));
  assert.equal(faceStretches(odd, 1920, 1080, { s: 0, e: 20 }).length, 1);
  const brief = looks
    .slice(0, 10)
    .map((l, k) => (k === 4 || k === 5 ? [l[0], 0.3, 0.45, 0.5] : l));
  assert.equal(faceStretches(brief, 1920, 1080, { s: 0, e: 20 }).length, 1);
  assert.deepEqual(
    faceStretches([[1, 0.5, 0.4, 0.3]], 1920, 1080, { s: 0, e: 4 }),
    [],
  );
  const boxes = st.map((x) => ({
    s: x.s + 100,
    e: x.e + 100,
    box: faceCrop(x.face, 1920, 1080),
  }));
  const clip = {
    secs: 60,
    pieces: [
      { s: 100, e: 160, at: 0, fit: 'crop', x: 0.5, box: boxes[0].box, boxes },
    ],
    words: [],
  };
  const vids = clipEdit(clip, {
    asset: '11111111-2222-4333-8444-555555555555',
    len: 600,
    w: 1920,
    h: 1080,
  }).edit.clips.filter((c) => c.kind === 'video');
  assert.deepEqual(
    vids.map((c) => [c.at || 0, c.dur, c.in]),
    [
      [0, 20, 100],
      [20, 20, 120],
      [40, 20, 140],
    ],
  );
  assert.deepEqual(
    vids.map((c) => c.crop),
    boxes.map((b) => b.box),
  );
});

test('a stacked clip kept: the face filling the frame under its screen, heard, the screen over it quiet, captions where they meet', async () => {
  const { clipEdit, stackIn, seamOf } =
    await import('../../src/backend/video/clipsEdit.js');
  const { packEdit } = await import('../../src/backend/video/edit.js');
  const { shotsAt, boxOf } = await import('../../src/backend/video/frame.js');
  const asset = '11111111-2222-4333-8444-555555555555';
  const p = {
    s: 100,
    e: 106,
    at: 0,
    fit: 'stack',
    screen: [0.23, 0, 1, 1],
    face: [0.02, 0.25, 0.23, 0.75],
    x: 0.13,
    y: 0.43,
  };
  const k = stackIn(p, 1280, 720);
  assert.equal(k.top, 789);
  assert.ok((k.screen[2] - k.screen[0]) / 0.77 > 0.999);
  const shape = (b) => ((b[2] - b[0]) * 1280) / ((b[3] - b[1]) * 720);
  assert.ok(
    Math.abs(shape(k.screen) - 1080 / 789) < 0.01 &&
      Math.abs(shape(k.face) - 1080 / 1131) < 0.01,
  );
  assert.ok(
    k.face[1] >= 0.25 &&
      k.face[3] <= 0.75 &&
      k.face[0] >= 0.02 &&
      k.face[2] <= 0.23,
    'inside its window',
  );
  const whole = stackIn({ ...p, screen: [0, 0, 1, 1] }, 1920, 1080);
  assert.equal(whole.top, 634);
  assert.ok(Math.abs(whole.screen[2] - whole.screen[0] - 0.958) < 0.001);
  assert.equal(stackIn({ ...p, screen: [0.6, 0, 1, 1] }, 1920, 1080).top, 1056);
  const clip = {
    secs: 9,
    hookText: '',
    pieces: [p, { s: 200, e: 203, at: 6, fit: 'fit' }],
    words: [
      ['We', 0.1, 0.3, 0],
      ['built', 6.4, 6.8, 0],
    ],
  };
  assert.equal(seamOf(clip, 1280, 720), 789);
  assert.equal(
    seamOf({ ...clip, pieces: [{ ...p, e: 101 }, clip.pieces[1]] }, 1280, 720),
    null,
  );
  const { edit } = clipEdit(clip, { asset, len: 3600, w: 1280, h: 720 });
  const vids = edit.clips.filter((c) => c.kind === 'video' && c.at === 0);
  assert.deepEqual(
    vids.map((c) => [
      c.track === 'v1',
      c.ov || false,
      c.mute || false,
      c.fit,
      c.in,
      c.dur,
      c.y,
    ]),
    [
      [true, false, false, 'contain', 100, 6, 394.5],
      [false, true, true, 'contain', 100, 6, 394.5 - 960],
    ],
  );
  assert.deepEqual([vids[0].crop, vids[1].crop], [k.face, k.screen]);
  const F = { w: 1080, h: 1920 };
  const at = shotsAt(edit, 1).map((s) =>
    boxOf(s, F, { dims: () => ({ w: 1280, h: 720 }) }),
  );
  const rows = at
    .map((b) => [
      Math.round(b.cy - b.h / 2),
      Math.round(b.cy + b.h / 2),
      Math.round(b.w),
    ])
    .sort((a, b) => a[0] - b[0]);
  assert.deepEqual(rows, [
    [0, 789, 1080],
    [789, 1920, 1080],
  ]);
  assert.equal(edit.cap.style.y, 789 - 960);
  assert.deepEqual(
    packEdit(edit).clips.find((c) => c.mute && c.crop).crop,
    k.screen,
  );
});

test('pieces of one video look on its own clock, and what they find is kept by the video, so Clips, Keep and Reframe share it', async () => {
  const { faceTimes } = await import('../../src/backend/clipsPlayer.js');
  const { clockTimes } = await import('../../src/backend/clipsBubble.js');
  const { scanOf, momentOf, framingOf } =
    await import('../../src/backend/videoScans.js');
  const whole = faceTimes(0, 600),
    part = faceTimes(37.2, 81.5);
  assert.ok(part.every((t) => whole.includes(t)));
  assert.deepEqual(part.slice(0, 3), [38, 40, 42]);
  assert.equal(faceTimes(0, 3600).length, 224);
  assert.ok(faceTimes(10, 11).length >= 5);
  assert.deepEqual(clockTimes(3.844, 9, 1.5), [5.25, 6.75, 8.25]);
  const all = clockTimes(0, 600, 1.5);
  assert.ok(clockTimes(37.2, 81.5, 1.5).every((t) => all.includes(t)));
  assert.deepEqual(clockTimes(10, 10.5, 1.5), [10.25]);
  const a = scanOf('video-a');
  assert.equal(scanOf('video-a'), a);
  a.faces.set(momentOf(38), [0.5, 0.4, 0.3]);
  assert.deepEqual(
    scanOf('video-a').faces.get(momentOf(38.0001)),
    [0.5, 0.4, 0.3],
  );
  assert.notEqual(scanOf('video-b'), a);
  assert.notEqual(
    framingOf({ screen: [0, 0, 0.8, 1] }),
    framingOf({ screen: [0.2, 0, 1, 1] }),
  );
});
