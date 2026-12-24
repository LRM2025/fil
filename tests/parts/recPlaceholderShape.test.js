import test from 'node:test';
import assert from 'node:assert/strict';
import { newEdit, frameOf } from '../../src/backend/video/edit.js';
import { boxOf, drawFrame, shotsAt } from '../../src/backend/video/frame.js';
import { camLayout } from '../../src/backend/video/record.js';

function placeholder(layout) {
  const e = newEdit();
  const F = frameOf(e.ratio);
  const c = {
    id: 'cam',
    track: 'cam',
    kind: 'video',
    rec: 'cam',
    ov: true,
    ar: 16 / 9,
    at: 0,
    dur: 4,
    ...layout(F),
  };
  return {
    ...e,
    tracks: [{ id: 'cam', kind: 'video' }, ...e.tracks],
    clips: [c],
  };
}

function drawn(e) {
  const calls = [];
  const ctx = {
    calls,
    filter: 'none',
    getTransform: () => ({ a: 0.5, b: 0 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText: (s) => ({ width: s.length * 10 }),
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
    'stroke',
    'roundRect',
    'arc',
    'fillText',
    'setLineDash',
    'moveTo',
    'lineTo',
    'closePath',
    'quadraticCurveTo',
    'bezierCurveTo',
    'ellipse',
    'strokeRect',
  ])
    ctx[m] = (...a) => calls.push([m, ...a]);
  ctx.drawImage = () => {};
  drawFrame(ctx, e, 1, { W: 960, H: 540, media: () => null, marks: true });
  const scale = calls.find((c) => c[0] === 'scale' && c[1] === c[2])?.[1] ?? 1;
  const first = calls.find(
    (c) => c[0] === 'roundRect' || c[0] === 'rect' || c[0] === 'arc',
  );
  const size =
    first[0] === 'arc' ? [first[3] * 2, first[3] * 2] : [first[3], first[4]];
  const [shot] = shotsAt(e, 1);
  const b = boxOf(shot, frameOf(e.ratio), { dims: () => null });
  return { w: size[0] * scale, h: size[1] * scale, bw: b.w, bh: b.h };
}

for (const [name, layout] of [
  ['Square', (F) => camLayout('round', F, 16 / 9, { box: 'square' })],
  ['Portrait', (F) => camLayout('round', F, 16 / 9, { box: 'portrait' })],
  ['Half', (F) => camLayout('round', F, 16 / 9, { fill: 'half' })],
  ['Circle', (F) => camLayout('circle', F)],
  ['Landscape', (F) => camLayout('round', F, 16 / 9, { box: 'landscape' })],
]) {
  test(`a ${name} camera to record is drawn the shape its handles show`, () => {
    const d = drawn(placeholder(layout));
    assert.ok(Math.abs(d.w / d.h - d.bw / d.bh) < 0.01, JSON.stringify(d));
    assert.ok(
      Math.abs(d.w - d.bw) < 1 && Math.abs(d.h - d.bh) < 1,
      JSON.stringify(d),
    );
  });
}
