import test from 'node:test';
import assert from 'node:assert/strict';

import {
  gifWriter,
  indicesOf,
  lzw,
  paletteOf,
} from '../../src/backend/video/gif.js';
import {
  colourOf,
  cutsOf,
  lottieKind,
  pathRecorder,
  prop,
  shapeGroups,
  thin,
} from '../../src/backend/video/lottie.js';
import {
  FORMATS,
  GIF_FPS,
  GIF_SIZES,
  codecsFor,
  formatOf,
} from '../../src/backend/video/render.js';
import {
  drawFrame,
  partsOf,
  seeThrough,
  textLayout,
  unitLooks,
} from '../../src/backend/video/frame.js';
import * as E from '../../src/backend/video/edit.js';

function unlzw(bytes, min) {
  let bit = 0;
  const get = (size) => {
    let v = 0;
    for (let i = 0; i < size; i++, bit++)
      v |= ((bytes[bit >> 3] >> (bit & 7)) & 1) << i;
    return v;
  };
  const clear = 1 << min,
    eoi = clear + 1;
  let size, dict, prev;
  const reset = () => {
    dict = Array.from({ length: clear }, (_, i) => [i]);
    dict.push([], []);
    size = min + 1;
    prev = null;
  };
  reset();
  const out = [];
  for (;;) {
    const code = get(size);
    if (code === clear) {
      reset();
      continue;
    }
    if (code === eoi) break;
    const entry =
      code < dict.length ? dict[code] : [...dict[prev], dict[prev][0]];
    out.push(...entry);
    if (prev !== null && dict.length < 4096) {
      dict.push([...dict[prev], entry[0]]);
      if (dict.length === 1 << size && size < 12) size++;
    }
    prev = code;
  }
  return out;
}
function framesOf(bytes) {
  assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
  let p = 13;
  const out = [];
  let gce = null;
  let loops = false;
  while (bytes[p] !== 0x3b) {
    if (bytes[p] === 0x21) {
      const label = bytes[p + 1];
      if (label === 0xf9)
        gce = {
          disposal: (bytes[p + 3] >> 2) & 7,
          clear: bytes[p + 3] & 1,
          delay: bytes[p + 4] | (bytes[p + 5] << 8),
          index: bytes[p + 6],
        };
      if (label === 0xff)
        loops =
          String.fromCharCode(...bytes.slice(p + 3, p + 14)) === 'NETSCAPE2.0';
      p += 2;
      while (bytes[p]) p += bytes[p] + 1;
      p++;
    } else if (bytes[p] === 0x2c) {
      const u = (i) => bytes[p + i] | (bytes[p + i + 1] << 8);
      const f = { x: u(1), y: u(3), w: u(5), h: u(7), ...gce };
      const n = 1 << ((bytes[p + 9] & 7) + 1);
      f.palette = bytes.slice(p + 10, p + 10 + n * 3);
      p += 10 + n * 3;
      const min = bytes[p++];
      const data = [];
      while (bytes[p]) {
        data.push(...bytes.slice(p + 1, p + 1 + bytes[p]));
        p += bytes[p] + 1;
      }
      p++;
      f.idx = unlzw(Uint8Array.from(data), min);
      out.push(f);
    } else throw new Error('bad block at ' + p);
  }
  return { frames: out, loops };
}
const fill = (w, h, at) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) px.set(at(x, y), (y * w + x) * 4);
  return px;
};

test('GIF: LZW codes read back as written, past a full table', () => {
  for (const [n, colours] of [
    [10, 2],
    [5000, 4],
    [40000, 256],
  ]) {
    const idx = Uint8Array.from(
      { length: n },
      (_, i) => (i * 7 + (i >> 5)) % colours,
    );
    let min = 2;
    while (1 << min < colours) min++;
    assert.deepEqual(unlzw(lzw(idx, min), min), [...idx], `${n} of ${colours}`);
  }
});

test('GIF: each frame’s own colours, near the picture’s; gradients dithered, flat colours exact', () => {
  const px = fill(64, 32, (x, y) =>
    x < 32 ? [230, 40, 50, 255] : [x * 4, 100, 255 - y * 4, 255],
  );
  const pal = paletteOf(px, 16);
  assert.ok(pal.n <= 16 && pal.n > 4);
  const idx = indicesOf(px, 64, pal, { dither: 0 });
  const r = idx[0];
  assert.ok(Math.abs(pal.rgb[r * 3] - 230) < 10 && pal.rgb[r * 3 + 1] < 60);
  const clear = fill(4, 4, (x) =>
    x < 2 ? [0, 0, 0, 0] : [255, 255, 255, 255],
  );
  const cp = paletteOf(clear, 255, { clear: true });
  assert.equal(cp.n, 1, 'clear pixels make no colour');
  const ci = indicesOf(clear, 4, cp, { clear: cp.n });
  assert.deepEqual([ci[0], ci[3]], [cp.n, 0]);
});

test('GIF: loops; a frame the same as the last only lengthens it; only what changed is written', async () => {
  const W = 40,
    H = 20;
  const g = gifWriter(W, H);
  const frame = (bx) =>
    fill(W, H, (x, y) =>
      x >= bx && x < bx + 6 && y >= 5 && y < 15
        ? [255, 0, 0, 255]
        : [20, 20, 30, 255],
    );
  g.frame(frame(2), 100);
  g.frame(frame(10), 100);
  g.frame(frame(10), 100);
  g.frame(frame(20), 1000 / 15);
  const { frames, loops } = framesOf(
    new Uint8Array(await g.done().arrayBuffer()),
  );
  assert.ok(loops, 'loops for good');
  assert.equal(frames.length, 3, 'the repeat lengthened the one before');
  assert.deepEqual(
    frames.map((f) => f.delay),
    [10, 20, 7],
  );
  assert.deepEqual([frames[0].x, frames[0].w, frames[0].h], [0, W, H]);
  assert.ok(
    frames[1].w < W && frames[1].x >= 2 && frames[1].x + frames[1].w <= 16,
    `changed box ${frames[1].x}+${frames[1].w}`,
  );
  assert.equal(frames[1].disposal, 1);
  const f0 = frames[0];
  const at = (x, y) => [
    ...f0.palette.slice(f0.idx[y * W + x] * 3, f0.idx[y * W + x] * 3 + 3),
  ];
  assert.ok(at(4, 10)[0] > 200 && at(4, 10)[1] < 40);
  assert.ok(at(30, 2)[0] < 40);
  const c = gifWriter(W, H, { clear: true });
  c.frame(
    fill(W, H, (x) => (x < 20 ? [0, 0, 0, 0] : [0, 200, 0, 255])),
    100,
  );
  c.frame(
    fill(W, H, (x) => (x >= 20 ? [0, 0, 0, 0] : [0, 200, 0, 255])),
    100,
  );
  const cl = framesOf(new Uint8Array(await c.done().arrayBuffer())).frames;
  assert.equal(cl.length, 2);
  assert.ok(cl.every((f) => f.clear === 1 && f.disposal === 2 && f.w === W));
  assert.equal(cl[0].idx[0], cl[0].index, 'clear on the left of the first');
  assert.notEqual(cl[0].idx[30], cl[0].index);
});

test('formats: MP4, WebM, GIF and Lottie; WebM in VP9 (VP8 for see-through where VP9 can’t) with Opus', async () => {
  assert.deepEqual(
    FORMATS.map((f) => f[0]),
    ['mp4', 'webm', 'gif', 'lottie'],
  );
  assert.equal(formatOf('gif')[2], 'image/gif');
  assert.equal(formatOf('lottie')[3], 'json');
  assert.equal(formatOf('nope')[0], 'mp4');
  assert.deepEqual(
    GIF_SIZES.map((s) => s[0]),
    [360, 480, 720],
  );
  assert.deepEqual(GIF_FPS, [10, 15, 24]);
  const asked = [];
  const mb = (can) => ({
    getFirstEncodableVideoCodec: async (list) => (
      asked.push(list),
      list.find((c) => can.includes(c)) || null
    ),
    canEncodeVideo: async (c, o) => (
      asked.push([c, o.alpha]),
      can.includes(c + (o.alpha ? '+alpha' : ''))
    ),
    getFirstEncodableAudioCodec: async (list) => (
      asked.push(list),
      list.find((c) => can.includes(c)) || null
    ),
  });
  assert.deepEqual(
    await codecsFor(mb(['avc', 'vp9', 'aac', 'opus']), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: true,
    }),
    { vcodec: 'avc', acodec: 'aac' },
  );
  assert.deepEqual(
    await codecsFor(mb(['avc', 'vp9', 'aac', 'opus']), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: true,
      format: 'webm',
    }),
    { vcodec: 'vp9', acodec: 'opus' },
  );
  assert.deepEqual(asked.at(-1), ['opus'], 'a WebM’s sound is Opus');
  assert.deepEqual(
    await codecsFor(mb(['vp8+alpha']), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: false,
      format: 'webm',
      alpha: true,
    }),
    { vcodec: 'vp8', acodec: null },
  );
  await assert.rejects(
    codecsFor(mb(['vp9']), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: false,
      format: 'webm',
      alpha: true,
    }),
    /see-through WebM/,
  );
  await assert.rejects(
    codecsFor(mb(['vp9']), {
      width: 1920,
      height: 1080,
      bitrate: 8e6,
      sound: true,
      format: 'webm',
    }),
    /come out silent/,
  );
});

test('a see-through background is cleared, so it stays see-through', () => {
  for (const v of [
    '#00000000',
    '#ffffff80',
    '#fff8',
    'transparent',
    'rgba(0,0,0,0.5)',
    'rgba(0 0 0 / 40%)',
  ])
    assert.ok(seeThrough(v), v);
  for (const v of ['#000000', '#000000ff', '#fff', 'rgba(0,0,0,1)', '', null])
    assert.ok(!seeThrough(v), String(v));
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get: (t, k) => (k in t ? t[k] : (...a) => calls.push(k)),
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
  const edit = { ratio: '16:9', tracks: [], clips: [] };
  drawFrame(ctx, { ...edit, bg: '#000000' }, 0, {
    W: 32,
    H: 18,
    media: () => null,
  });
  assert.ok(!calls.includes('clearRect'));
  drawFrame(ctx, { ...edit, bg: '#00000000' }, 0, {
    W: 32,
    H: 18,
    media: () => null,
  });
  assert.ok(calls.includes('clearRect'));
});

test('Lottie: keyframes thinned to the ones that matter; still values stay still', () => {
  const t = [0, 1, 2, 3, 4, 5, 6];
  const v = [0, 10, 20, 30, 30, 30, 30];
  assert.deepEqual(thin(t, v, 0.01), [0, 3, 6]);
  const p = prop(t, v, 0.01);
  assert.equal(p.a, 1);
  assert.deepEqual(
    p.k.map((k) => [k.t, k.s[0]]),
    [
      [0, 0],
      [3, 30],
      [6, 30],
    ],
  );
  assert.deepEqual(
    p.k[0].o,
    { x: [0], y: [0] },
    'straight from one to the next',
  );
  assert.equal(p.k.at(-1).o, undefined);
  assert.deepEqual(
    prop(
      t,
      t.map(() => [5, 6, 0]),
      0.3,
    ),
    { a: 0, k: [5, 6, 0] },
  );
});

test('Lottie: colours, and paths as shapes.js draws them', () => {
  assert.deepEqual(colourOf('#ff0000'), { rgb: [1, 0, 0], a: 1 });
  assert.deepEqual(colourOf('#ffd60a66').a.toFixed(2), '0.40');
  assert.deepEqual(
    colourOf('#0f08').rgb.map((v) => Math.round(v * 255)),
    [0, 255, 0],
  );
  assert.deepEqual(colourOf('rgba(0, 0, 255, 0.5)'), {
    rgb: [0, 0, 1],
    a: 0.5,
  });
  const rec = pathRecorder();
  rec.roundRect(-50, -25, 100, 50, 10);
  rec.fillStyle = '#5560e0';
  rec.fill();
  rec.beginPath();
  rec.ellipse(0, 0, 40, 20, 0, 0, Math.PI * 2);
  rec.strokeStyle = '#ffd60a';
  rec.lineWidth = 8;
  rec.lineCap = 'round';
  rec.stroke();
  rec.beginPath();
  rec.moveTo(0, 0);
  rec.quadraticCurveTo(10, 10, 20, 0);
  rec.lineTo(30, 0);
  rec.stroke();
  const [box, ring, line] = rec.ops;
  assert.equal(box.paths[0].v.length, 8, 'a rounded box: two points a corner');
  assert.ok(box.paths[0].c);
  assert.equal(ring.paths[0].v.length, 4, 'an ellipse: four quarters');
  assert.ok(ring.paths[0].c);
  assert.deepEqual(ring.paths[0].v[0], [40, 0]);
  assert.ok(!line.paths[0].c);
  assert.deepEqual(
    line.paths[0].o[0].map((n) => Math.round(n)),
    [7, 7],
    'a curve’s handle',
  );
  const trim = { a: 1, k: [] };
  const groups = shapeGroups(rec.ops, trim);
  assert.deepEqual(
    groups[0].it.map((x) => x.ty),
    ['sh', 'fl', 'tr'],
  );
  assert.deepEqual(
    groups[1].it.map((x) => x.ty),
    ['sh', 'tm', 'st', 'tr'],
  );
  assert.equal(groups[1].it[1].e, trim, 'lines drawn on with a trim');
  assert.equal(groups[1].it[2].lc, 2, 'round ends');
  assert.equal(groups[1].it[2].w.k, 8);
});

test('Lottie: what goes in as layers, as pictures, or not at all', () => {
  const kind = (c) => lottieKind({ id: 'x', at: 0, dur: 2, ...c });
  assert.equal(kind({ kind: 'text', text: 'Hi' }), 'text');
  assert.equal(
    kind({
      kind: 'text',
      text: 'Hi',
      keys: {
        color: [
          [0, '#fff'],
          [1, '#000'],
        ],
      },
    }),
    'text',
    'a colour that changes: its own keyframes',
  );
  assert.equal(
    kind({
      kind: 'text',
      text: 'Hi',
      keys: {
        size: [
          [0, 40],
          [1, 80],
        ],
      },
    }),
    'frames',
    'a size that changes (its lines laid out again)',
  );
  assert.equal(
    kind({
      kind: 'shape',
      shape: 'rect',
      keys: {
        fill: [
          [0, '#f00'],
          [1, '#00f'],
        ],
        w: [
          [0, 200],
          [1, 400],
        ],
      },
    }),
    'shape',
    'a fill and a size that change',
  );
  assert.equal(
    kind({
      kind: 'shape',
      shape: 'rect',
      fill: '#f00',
      keys: {
        rad: [
          [0, 0],
          [1, 40],
        ],
      },
    }),
    'frames',
    'corners from none to round: its outline changes form',
  );
  assert.equal(
    kind({
      kind: 'shape',
      shape: 'rect',
      fill: '#f00',
      rad: 10,
      keys: {
        rad: [
          [0, 10],
          [1, 40],
        ],
      },
    }),
    'shape',
    'corners rounder',
  );
  assert.equal(kind({ kind: 'shape', shape: 'rect' }), 'shape');
  assert.equal(
    kind({ kind: 'shape', shape: 'ellipse', anIn: 'draw' }),
    'shape',
    'drawn on with a trim',
  );
  assert.equal(
    kind({ kind: 'shape', shape: 'arrow', anIn: 'draw' }),
    'frames',
    'its head comes in as it’s drawn',
  );
  assert.equal(
    kind({ kind: 'shape', shape: 'blur' }),
    null,
    'a blur box needs what’s under it',
  );
  assert.equal(kind({ kind: 'image', asset: 'a' }), 'picture');
  assert.equal(
    kind({
      kind: 'image',
      asset: 'a',
      scr: true,
      bgc: 'graphite',
      zooms: [[0, 1, 2]],
    }),
    'frames',
    'a zooming screenshot',
  );
  assert.equal(kind({ kind: 'video', asset: 'v' }), 'frames');
  assert.equal(kind({ kind: 'video', asset: 's', html: {} }), 'frames');
  assert.equal(kind({ kind: 'video', rec: 'cam' }), null, 'still to record');
  assert.equal(kind({ kind: 'audio', asset: 'a' }), null);
  const F = E.frameOf('16:9');
  const s = { shots: [{ clipRect: [0, 0, 0.5, 1] }, { clipCircle: 0.5 }, {}] };
  const cuts = cutsOf(s, F);
  assert.deepEqual(cuts[0].rect, [0, 0, F.w / 2, F.h]);
  assert.ok(Math.abs(cuts[1].circle - Math.hypot(F.w, F.h) / 4) < 1e-6);
  assert.equal(cuts[2], null);
});

test('words split as Lottie lays them: letters keep their typing place, units their moves', () => {
  const m = { font: '', measureText: (s) => ({ width: [...s].length * 10 }) };
  const F = E.frameOf('16:9');
  const L = textLayout(m, { kind: 'text', text: 'Hi there\nyou', size: 50 }, F);
  const { parts, n } = partsOf(m, L, 'left', -L.bw / 2, 'letter');
  assert.deepEqual(parts.map((p) => p.s).join(''), 'Hithereyou');
  assert.deepEqual(
    parts.map((p) => p.k),
    [0, 1, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(n.letter, 10);
  const P = {
    units: [{ k: 'in', type: 'rise', dur: 1, by: 'word', gap: 0.5 }],
    lt: 0.25,
    dur: 3,
  };
  const looks = unitLooks(m, L, P, 'center', 0);
  assert.equal(looks.length, 3, 'a part a word');
  assert.ok(
    looks[0].op > 0 && looks[0].op < 1 && looks[1].op === 0,
    'the first on its way, the next not yet',
  );
  assert.equal(looks[0].ops[0][0], 'move');
});
