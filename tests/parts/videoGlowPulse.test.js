import test from 'node:test';
import assert from 'node:assert/strict';
import { newEdit, clipOf } from '../../src/backend/video/edit.js';
import { applyOps, describeEdit } from '../../src/backend/video/ops.js';
import { keyableFor } from '../../src/backend/video/keys.js';
import {
  SHAPES,
  SHADE_SHAPES,
  pulseAt,
} from '../../src/backend/video/shapes.js';
import { INSERTS, itemOf } from '../../src/backend/video/inserts.js';
import { lottieKind } from '../../src/backend/video/lottie.js';
import { sceneRuntime } from '../../src/backend/video/sceneRuntime.js';
import { VIDEO_SET } from '../../server/mcpCatalog.js';

const NODES = {
  shot: { kind: 'video', asset: 'f1', node: 'shot', name: 'Shot', len: 6 },
  song: { kind: 'audio', asset: 'f2', node: 'song', name: 'Song', len: 30 },
};
const item = (ref) =>
  ref.node ? (NODES[ref.node] ? { ...NODES[ref.node] } : null) : null;
const run = (edit, ops) => applyOps(edit, ops, { item });

test('a glow or a gradient goes behind everything, as big as the frame', () => {
  assert.deepEqual(SHADE_SHAPES, ['glow', 'grad']);
  assert.ok(
    SHAPES.some(([v]) => v === 'glow') && SHAPES.some(([v]) => v === 'grad'),
  );
  let { edit } = run(newEdit(), [
    { op: 'add', nodes: ['shot', 'song'] },
    { op: 'add', insert: 'glow-bg', at: 1, dur: 4 },
    { op: 'add', insert: 'gradient', at: 1, dur: 4 },
  ]);
  const glow = edit.clips.find((c) => c.shape === 'glow'),
    grad = edit.clips.find((c) => c.shape === 'grad');
  const at = (c) => edit.tracks.findIndex((t) => t.id === c.track);
  const shot = edit.clips.find((c) => c.kind === 'video');
  const song = edit.clips.find((c) => c.kind === 'audio');
  assert.ok(
    at(glow) > at(shot) && at(glow) < at(song),
    JSON.stringify(edit.tracks),
  );
  assert.ok(at(grad) > at(shot) && at(grad) < at(song));
  assert.equal(grad.w, 1920);
  assert.equal(grad.h, 1080);
  assert.ok(glow.w > 1920 && glow.h > 1080);
  const tall = itemOf(
    INSERTS.find((it) => it.id === 'gradient'),
    { frame: { w: 1080, h: 1920 } },
  );
  assert.deepEqual([tall.set.w, tall.set.h], [1080, 1920]);
  assert.ok(keyableFor(glow).includes('fill'));
  assert.ok(!keyableFor(glow).includes('stroke'));
  ({ edit } = run(edit, [
    { op: 'set', clip: glow.id, set: { fill: '#ff6a3d', fill_to: '#05070f' } },
  ]));
  const d = describeEdit(edit).clips.find((c) => c.id === glow.id);
  assert.equal(d.fill, '#ff6a3d');
  assert.equal(d.fill_to, '#05070f');
  assert.equal(lottieKind(clipOf(edit, glow.id), edit), 'frames');
});

test('a light runs along a line every few seconds', () => {
  assert.equal(pulseAt({}, 1), null);
  assert.equal(pulseAt({ pulse: 2 }, 0), 0);
  assert.ok(Math.abs(pulseAt({ pulse: 2 }, 1) - 0.5) < 1e-9);
  assert.ok(pulseAt({ pulse: 2 }, 1.9) > 0.95);
  assert.equal(pulseAt({ pulse: 2 }, 2), 0);
  let { edit } = run(newEdit(), [{ op: 'add', insert: 'line', at: 0 }]);
  const id = edit.clips[0].id;
  ({ edit } = run(edit, [{ op: 'set', clip: id, set: { pulse: 50 } }]));
  assert.equal(clipOf(edit, id).pulse, 20);
  assert.equal(describeEdit(edit).clips[0].pulse, 20);
  assert.equal(lottieKind(clipOf(edit, id), edit), 'frames');
  ({ edit } = run(edit, [{ op: 'set', clip: id, set: { pulse: 0 } }]));
  assert.equal(clipOf(edit, id).pulse, undefined);
});

test('a tilted clip blurs what’s away from its middle', () => {
  let { edit } = run(newEdit(), [{ op: 'add', node: 'shot' }]);
  const id = edit.clips[0].id;
  ({ edit } = run(edit, [
    { op: 'set', clip: id, set: { tilt_x: 40, depth_of_field: 500 } },
  ]));
  assert.equal(clipOf(edit, id).dof, 120);
  assert.equal(describeEdit(edit).clips[0].depth_of_field, 120);
  ({ edit } = run(edit, [{ op: 'set', clip: id, set: { depth_of_field: 0 } }]));
  assert.equal(clipOf(edit, id).dof, undefined);
  for (const k of ['depth_of_field', 'fill_to', 'pulse'])
    assert.ok(VIDEO_SET.properties[k], k);
});

test('HTML scenes hold their SVG animations and videos to the clock, and seed Math.random', () => {
  const rt = sceneRuntime('/* shot */');
  assert.match(rt, /Math\.random = \(\) =>/);
  assert.match(rt, /pauseAnimations\(\); svg\.setCurrentTime\(now \/ 1000\)/);
  assert.match(rt, /MP\.play = function/);
  assert.match(
    rt,
    /await window\.__filScene\.settled\(\);\s*const undo = axes\(\);/,
  );
  assert.match(rt, /const back = smil\(\);/);
});
