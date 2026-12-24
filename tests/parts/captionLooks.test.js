import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../src/backend/video/captions.js';
import { clipEdit } from '../../src/backend/video/clipsEdit.js';
import { newEdit } from '../../src/backend/video/edit.js';

function fakeCtx() {
  const log = [];
  const st = {
    letterSpacing: '0px',
    shadowColor: 'transparent',
    shadowBlur: 0,
    fillStyle: '#000',
  };
  const ctx = {
    ...st,
    log,
    measureText(t) {
      return {
        width: t.length * 8 + t.length * parseFloat(ctx.letterSpacing || '0'),
      };
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    roundRect() {},
    fill() {},
    getTransform: () => ({ a: 1, b: 0 }),
    fillRect(x, y, w, h) {
      log.push({ op: 'rect', x, y, w, h, fill: ctx.fillStyle });
    },
    strokeText(text) {
      log.push({ op: 'stroke', text, shadow: ctx.shadowColor });
    },
    fillText(text, x, y) {
      log.push({
        op: 'text',
        text,
        x,
        y,
        fill: ctx.fillStyle,
        shadow: ctx.shadowColor,
        blur: ctx.shadowBlur,
        spacing: ctx.letterSpacing,
      });
    },
  };
  return ctx;
}
const F = { w: 1080, h: 1920 };
const FILE = '11111111-2222-4333-8444-555555555555';
const cueIn = (look) => {
  const S = C.styleOf({ preset: look });
  const words = 'so the first one'
    .split(' ')
    .map((w, i) => [w, i * 0.3, i * 0.3 + 0.25]);
  const edit = {
    ...newEdit({ ratio: '9:16' }),
    clips: [
      {
        id: 'a',
        track: 'a1',
        kind: 'audio',
        asset: FILE,
        at: 0,
        dur: 3,
        len: 3,
      },
    ],
  };
  return {
    S,
    cue: C.cuesOf(edit, { v: 1, words: { [FILE]: words }, src: {} }, S)[0],
  };
};

test('four cinematic looks, offered with the rest', () => {
  for (const k of ['letterbox', 'trailer', 'glow', 'noir'])
    assert.ok(C.CAP_PRESETS[k]?.label, k);
  assert.ok(C.CAP_BOXES.some(([k]) => k === 'bar'));
  assert.equal(C.CAP_BASE.glow, null);
  assert.equal(C.CAP_BASE.track, 0);
});

test('Letterbox lays a band across the frame to its bottom edge', () => {
  const { S, cue } = cueIn('letterbox');
  const ctx = fakeCtx();
  C.drawCue(ctx, cue, S, F, 0.6);
  const band = ctx.log.find((x) => x.op === 'rect');
  assert.equal(band.x, 0);
  assert.equal(band.w, F.w);
  assert.equal(Math.round(band.y + band.h), F.h);
  assert.match(band.fill, /rgba\(0, 0, 0, 1\)/);
  assert.ok(
    ctx.log.some((x) => x.op === 'text' && x.text === 'first' && x.y > band.y),
  );
});

test('Trailer spaces its capitals; Glow lights its words in a warm glow', () => {
  const trailer = cueIn('trailer');
  const a = fakeCtx();
  C.drawCue(a, trailer.cue, trailer.S, F, 0.6);
  const t = a.log.find((x) => x.op === 'text');
  assert.equal(t.text, 'SO');
  assert.equal(t.spacing, `${0.28 * 54}px`);
  const glow = cueIn('glow');
  const b = fakeCtx();
  C.drawCue(b, glow.cue, glow.S, F, 0.6);
  const lit = b.log.find((x) => x.op === 'stroke');
  assert.match(lit.shadow, /rgba\(255, 106, 43, 0\.85\)/);
  const bold = cueIn('bold');
  const c = fakeCtx();
  C.drawCue(c, bold.cue, bold.S, F, 0.6);
  assert.ok(c.log.every((x) => x.op !== 'text' || x.spacing === '0px'));
});

test('a clip is kept in its Clips node’s look; a low one stays low over a stack', () => {
  const clip = {
    secs: 6,
    words: [
      ['Two', 0.2, 0.5],
      ['prompts', 0.6, 1.1],
    ],
    pieces: [
      {
        s: 10,
        e: 16,
        at: 0,
        fit: 'stack',
        screen: [0.24, 0, 1, 1],
        face: [0.021, 0.25, 0.231, 0.748],
        x: 0.12,
        y: 0.45,
      },
    ],
  };
  const kept = (look) =>
    clipEdit(clip, { asset: FILE, len: 600, w: 1920, h: 1080, look }).edit.cap;
  assert.equal(kept().preset, 'bold');
  assert.ok(kept().style?.y < 0, 'Bold social where the screen meets the face');
  assert.equal(kept('trailer').preset, 'trailer');
  assert.ok(
    kept('trailer').style?.y < 0,
    'a look in the middle goes there too',
  );
  assert.equal(kept('letterbox').preset, 'letterbox');
  assert.equal(
    kept('letterbox').style,
    undefined,
    'Letterbox stays on its band',
  );
});
