import test from 'node:test';
import assert from 'node:assert/strict';
import { playsFor, runFor } from '../../src/backend/video/makeRun.js';
import { modelsFor } from '../../server/models.js';

const F = { w: 1920, h: 1080 };
const model = modelsFor('video').find((m) => m.id === 'grok-imagine-video');

test('a new video for a sped-up clip is as long as the clip plays', () => {
  const clip = (dur, speed) => ({
    id: 'b',
    kind: 'video',
    asset: 'a',
    at: 4,
    dur,
    len: 20,
    ...(speed ? { speed } : {}),
  });
  assert.equal(playsFor(clip(4)), 4);
  assert.equal(playsFor(clip(4, 2)), 8);
  assert.equal(playsFor(clip(8, 0.5)), 4);
  assert.equal(playsFor({ kind: 'image', dur: 4, speed: 2 }), 4);
  const dur = (c, o) =>
    runFor({ c, kind: 'video', model, text: 'Push in', frame: F, ...o }).dur;
  assert.equal(dur(clip(4, 2)), 8);
  assert.equal(dur(clip(8, 0.5)), 5);
  assert.equal(dur(clip(4)), 5);
  assert.ok(
    runFor({ c: clip(4, 2), kind: 'video', model, text: 'Push in', frame: F })
      .cost >
      runFor({ c: clip(4), kind: 'video', model, text: 'Push in', frame: F })
        .cost,
  );
  assert.equal(dur(clip(4, 2), { dur: 15 }), 15);
});

test('the recorded tab times its cursor from when it heard the start, whatever the clocks', async () => {
  const handlers = {};
  const on = (t, f) => (handlers[t] ||= []).push(f);
  const off = (t, f) =>
    (handlers[t] = (handlers[t] || []).filter((x) => x !== f));
  const fire = (t, e) => (handlers[t] || []).forEach((f) => f(e));
  const win = {
    addEventListener: on,
    removeEventListener: off,
    innerWidth: 1000,
    innerHeight: 500,
    devicePixelRatio: 2,
  };
  win.top = win;
  globalThis.window = win;
  globalThis.innerWidth = 1000;
  globalThis.innerHeight = 500;
  globalThis.location = { origin: 'http://fil.test' };
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
    documentElement: { classList: { add() {}, remove() {} } },
  };
  const Real = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = class extends Real {
    constructor(n) {
      super(n);
      this.unref?.();
    }
  };
  const { shareHandle, TAB } =
    await import('../../src/backend/video/captureHandle.js');
  shareHandle();
  const ch = new BroadcastChannel('fil-capture');
  const replies = [];
  ch.onmessage = (e) => e.data?.type === 'data' && replies.push(e.data);
  const theirs = performance.timeOrigin + performance.now() + 3 * 3600e3;
  ch.postMessage({
    type: 'start',
    from: 'fil:recorder',
    tab: TAB,
    id: 'r1',
    t0: theirs,
  });
  await new Promise((r) => setTimeout(r, 30));
  const heard = performance.now();
  for (const [dt, x] of [
    [200, 100],
    [500, 600],
  ])
    fire('pointermove', {
      pointerType: 'mouse',
      clientX: x,
      clientY: 250,
      timeStamp: heard + dt,
      target: null,
    });
  ch.postMessage({ type: 'stop', from: 'fil:recorder', tab: TAB, id: 'r1' });
  await new Promise((r) => setTimeout(r, 60));
  ch.close();
  assert.equal(replies.length, 1);
  const { pts } = replies[0].data;
  const times = pts.filter((_, i) => i % 3 === 0);
  assert.equal(times.length, 2);
  assert.ok(times[0] >= 200 && times[0] < 400, String(times));
  assert.ok(times[1] - times[0] === 300, String(times));
  assert.deepEqual([pts[1], pts[4]], [1000, 6000]);
});
