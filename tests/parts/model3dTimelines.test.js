import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, Scene } from 'three';
import { applyOps } from '../../src/backend/model3d/scene.js';
import {
  createTimeline,
  createTimelines,
  findTimeline,
  MAIN,
  motionTime,
  nextTimelineId,
  poseMotions,
  timelineAction,
  timelineOf,
  timelinesOf,
  timelineWords,
  valueAt,
} from '../../src/backend/model3d/timeline.js';
import { timelineKeyOps } from '../../src/backend/model3d/timelineKeys.js';
import { eventWords, normalAction } from '../../src/backend/model3d/states.js';
import { createPlayer } from '../../src/backend/model3d/interact.js';
import { chainSeconds } from '../../src/backend/model3d/sequence.js';
import {
  sceneData,
  sceneModule,
} from '../../src/backend/model3d/codeExport.js';
import { cleanAgentOps } from '../../server/model3d.js';
import { model3dRules } from '../../server/model3dChat.js';

const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
function scene() {
  const root = new Scene();
  const ctx = {
    root,
    models: new Map(),
    anims: {
      current: [
        new AnimationClip('Walk', 2, []),
        new AnimationClip('Wave', 1.5, []),
      ],
    },
  };
  const button = applyOps(ctx, [
    {
      t: 'add',
      shape: 'box',
      p: [0, 0.5, 0],
      color: '#3366ff',
      name: 'Button',
    },
  ]).ids[0];
  const lamp = applyOps(ctx, [
    { t: 'add', shape: 'sphere', p: [2, 1, 0], color: '#ffffff', name: 'Lamp' },
  ]).ids[0];
  return { root, ctx, button, lamp };
}

test('timelines added, copied, renamed and taken away: keys go to the one named, the first stays', () => {
  const { root, ctx, button } = scene();
  assert.deepEqual(
    timelinesOf(root).map((t) => [t.id, t.name]),
    [[MAIN, 'Timeline 1']],
  );
  assert.equal(nextTimelineId(root), 't1');
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 1,
      value: [0, 1, 0],
    },
  ]);
  const add = applyOps(ctx, [
    { t: 'tlAdd', name: 'Open', set: { length: 2, loop: false } },
  ]);
  assert.equal(add.newTimeline, 't1');
  applyOps(ctx, [
    {
      t: 'tlKey',
      tl: 't1',
      kind: 'part',
      target: button,
      prop: 'scale',
      time: 0,
      value: [1, 1, 1],
    },
    {
      t: 'tlKey',
      tl: 'open',
      kind: 'part',
      target: button,
      prop: 'scale',
      time: 2,
      value: [2, 2, 2],
    },
  ]);
  const open = timelineOf(root, 't1');
  assert.deepEqual(
    [
      open.name,
      open.length,
      open.loop,
      open.autoplay,
      Object.keys(open.tracks),
    ],
    ['Open', 2, false, false, [`part:${button}:scale`]],
  );
  assert.deepEqual(Object.keys(timelineOf(root).tracks), [
    `part:${button}:position`,
  ]);
  assert.equal(findTimeline(root, 'OPEN'), 't1');
  assert.equal(findTimeline(root, 'Nope'), null);
  applyOps(ctx, [
    { t: 'tlAdd', copy: 'Open' },
    { t: 'tlAdd', name: 'Open' },
  ]);
  assert.deepEqual(
    timelinesOf(root).map((t) => [t.id, t.name, Object.keys(t.tracks).length]),
    [
      [MAIN, 'Timeline 1', 1],
      ['t1', 'Open', 1],
      ['t2', 'Open copy', 1],
      ['t3', 'Open 2', 0],
    ],
  );
  applyOps(ctx, [
    { t: 'tlName', tl: MAIN, name: 'Intro' },
    { t: 'tlName', tl: 't3', name: 'Close' },
  ]);
  assert.deepEqual(
    timelinesOf(root).map((t) => t.name),
    ['Intro', 'Open', 'Open copy', 'Close'],
  );
  applyOps(ctx, [
    {
      t: 'eventAdd',
      event: {
        on: 'click',
        part: button,
        actions: [{ do: 'timeline', timeline: 'Open copy' }],
      },
    },
  ]);
  assert.equal(root.userData.fil.events[0].actions[0].timeline, 't2');
  const gone = applyOps(ctx, [{ t: 'tlRemove', tl: 't2' }]);
  assert.deepEqual(
    [timelinesOf(root).length, root.userData.fil.events.length],
    [3, 0],
  );
  gone.undo();
  assert.deepEqual(
    [timelinesOf(root).length, root.userData.fil.events.length],
    [4, 1],
  );
  assert.match(
    applyOps(ctx, [{ t: 'tlRemove', tl: MAIN }]).skipped[0].why,
    /first timeline stays/,
  );
  assert.match(
    applyOps(ctx, [
      {
        t: 'tlKey',
        tl: 'Nope',
        kind: 'part',
        target: button,
        prop: 'scale',
        time: 0,
      },
    ]).skipped[0].why,
    /no timeline Nope/,
  );
  const [k] = timelineKeyOps(
    root,
    [{ t: 'vis', id: button, v: false }],
    1,
    't1',
  );
  assert.deepEqual(
    [k.t, k.tl, k.prop, k.value],
    ['tlKey', 't1', 'visible', false],
  );
  assert.equal(
    timelineKeyOps(root, [{ t: 'vis', id: button, v: false }], 1)[0].tl,
    undefined,
  );
  assert.deepEqual(
    timelineWords(timelineOf(root, 't1'), () => 'Button'),
    {
      id: 't1',
      name: 'Open',
      seconds: 2,
      loop: false,
      autoplay: false,
      frame: '16:9',
      tracks: ['Button scale: 0, 2'],
    },
  );
});

test('a timeline played as an interaction asks: back, over and over, back and forth a number of times, after a delay', () => {
  const { root, ctx, button } = scene();
  applyOps(ctx, [
    { t: 'tlAdd', name: 'Rise', set: { length: 2 } },
    {
      t: 'tlKey',
      tl: 't1',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 0,
      value: [0, 0, 0],
      ease: 'linear',
    },
    {
      t: 'tlKey',
      tl: 't1',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 2,
      value: [0, 2, 0],
    },
  ]);
  const o = root.children.find((c) => c.userData.fid === button);
  let ended = 0;
  const p = createTimeline(root, { end: () => ended++ }, 't1');
  p.play({ delay: 0.5 });
  p.tick(0.4);
  assert.equal(p.time, 0);
  p.tick(0.6);
  assert.ok(near(p.time, 0.5) && near(o.position.y, 0.5));
  p.tick(5);
  assert.deepEqual([p.time, p.playing, ended], [2, false, 1]);
  p.play({ reverse: true });
  p.tick(0.5);
  assert.ok(near(p.time, 1.5) && p.reversed);
  p.tick(5);
  assert.deepEqual([p.time, p.playing], [0, false]);
  const frames = (x, seconds) => {
    for (let n = Math.round(seconds * 60); n > 0; n--) x.tick(1 / 60);
  };
  p.play({ repeat: 'yoyo', count: 2 });
  frames(p, 2.5);
  assert.ok(near(p.time, 1.5) && p.reversed);
  frames(p, 5);
  assert.ok(near(p.time, 0.5) && p.playing);
  frames(p, 1);
  assert.deepEqual([p.time, p.playing], [0, false]);
  p.play({ repeat: 'yoyo', count: 2 });
  p.tick(7.5);
  assert.ok(near(p.time, 0.5) && p.playing && p.reversed);
  p.play({ repeat: 'loop', count: 3 });
  p.tick(2 * 3 + 1);
  assert.deepEqual([p.time, p.playing], [2, false]);
  p.rewind();
  assert.ok(p.time === 0 && near(o.position.y, 0) && !p.playing);
  p.play({ repeat: 'loop' });
  p.tick(9.5);
  assert.ok(near(p.time, 1.5) && p.playing);
  p.pause();
  p.tick(1);
  assert.ok(near(p.time, 1.5));
  p.at(2);
  p.play({ keep: true });
  p.tick(0.1);
  assert.equal(p.playing, false);
  p.stop();
  assert.equal(o.position.y, 0.5);
});

test('Play a timeline: kept as said, in words, run by a click, played back by its second click', () => {
  const { root, ctx, button } = scene();
  applyOps(ctx, [
    { t: 'tlAdd', name: 'Open', set: { length: 1 } },
    {
      t: 'tlKey',
      tl: 'Open',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 0,
      value: [0, 0, 0],
      ease: 'linear',
    },
    {
      t: 'tlKey',
      tl: 'Open',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 1,
      value: [0, 1, 0],
    },
  ]);
  assert.deepEqual(
    normalAction({
      do: 'timeline',
      timeline: 'Open',
      mode: 'reverse',
      repeat: 'yoyo',
      count: 3.4,
      delay: 20,
    }),
    {
      do: 'timeline',
      timeline: 'Open',
      mode: 'reverse',
      repeat: 'yoyo',
      count: 3,
      delay: 10,
    },
  );
  assert.deepEqual(
    normalAction({
      do: 'timeline',
      timeline: 't1',
      mode: 'stop',
      repeat: 'loop',
      count: 2,
    }),
    { do: 'timeline', timeline: 't1', mode: 'stop' },
  );
  assert.equal(normalAction({ do: 'timeline' }), null);
  applyOps(ctx, [
    {
      t: 'eventAdd',
      event: {
        on: 'click',
        part: button,
        toggle: true,
        actions: [{ do: 'timeline', timeline: 'open', repeat: 'once' }],
      },
    },
  ]);
  const e = root.userData.fil.events[0];
  assert.deepEqual(e.actions[0], {
    do: 'timeline',
    timeline: 't1',
    mode: 'play',
    repeat: 'once',
  });
  assert.equal(
    eventWords(
      e,
      () => 'Button',
      undefined,
      () => 'Open',
    ),
    'click (again goes back) on Button: plays Open',
  );
  assert.equal(
    eventWords(
      {
        on: 'start',
        actions: [
          {
            do: 'timeline',
            timeline: 't1',
            mode: 'play',
            repeat: 'yoyo',
            count: 2,
            delay: 0.5,
          },
        ],
      },
      undefined,
      undefined,
      () => 'Open',
    ),
    'start: plays Open, back and forth 2 times after 0.5 s',
  );
  const o = root.children.find((c) => c.userData.fid === button);
  const timelines = createTimelines(root);
  assert.deepEqual([...timelines.keys()], ['t1']);
  const player = createPlayer(root, {
    timeline: (a) => timelineAction(timelines, a, root),
  });
  const t = timelines.get('t1');
  player.pointer({ type: 'click', object: o });
  t.tick(1.2);
  assert.ok(near(o.position.y, 1) && !t.playing);
  player.pointer({ type: 'click', object: o });
  assert.ok(t.reversed && t.playing);
  t.tick(0.4);
  assert.ok(near(o.position.y, 0.6));
  t.tick(1);
  assert.ok(near(o.position.y, 0) && !t.playing);
  player.pointer({ type: 'click', object: o });
  assert.ok(t.playing && !t.reversed);
  for (const x of timelines.values()) x.stop();
  player.stop();
  assert.equal(
    chainSeconds(
      {
        actions: [
          {
            do: 'timeline',
            timeline: 't1',
            mode: 'play',
            repeat: 'yoyo',
            count: 2,
            delay: 0.5,
          },
        ],
      },
      root,
    ),
    4.5,
  );
});

test('motion blocks: a motion from its time for as long as it plays, its last pose held, the next fading in', () => {
  const { root, ctx } = scene();
  applyOps(ctx, [
    { t: 'tlKey', kind: 'motion', time: 0.5, value: 'walk' },
    {
      t: 'tlKey',
      kind: 'motion',
      time: 2.5,
      value: { clip: 'Wave', len: 3, speed: 2 },
    },
  ]);
  const tl = timelineOf(root);
  const tr = tl.tracks['motion:scene:clip'];
  assert.deepEqual(
    tr.keys.map((k) => k.v),
    [
      { clip: 'Walk', len: 2, speed: 1 },
      { clip: 'Wave', len: 3, speed: 2 },
    ],
  );
  assert.equal(tl.length, 5.5);
  assert.match(
    applyOps(ctx, [{ t: 'tlKey', kind: 'motion', time: 0, value: 'Dance' }])
      .skipped[0].why,
    /no motion Dance/,
  );
  assert.deepEqual(valueAt(tr, 0.2), []);
  assert.deepEqual(valueAt(tr, 1.5), [{ clip: 'Walk', at: 1, weight: 1 }]);
  assert.deepEqual(valueAt(tr, 2.6), [
    { clip: 'Walk', at: 2, weight: 0.6 },
    { clip: 'Wave', at: 0.2, weight: 0.4 },
  ]);
  assert.deepEqual(valueAt(tr, 7), [{ clip: 'Wave', at: 6, weight: 1 }]);
  assert.deepEqual(
    [motionTime(2.5, 2), motionTime(4, 2), motionTime(0, 2)],
    [0.5, 2, 0],
  );
  const got = [];
  const p = createTimeline(root, { motion: (list) => got.push(list) });
  p.at(1.5);
  p.stop();
  assert.deepEqual(got, [[{ clip: 'Walk', at: 1, weight: 1 }], null]);
  const made = new Map();
  const mixer = {
    updated: 0,
    clipAction: (c) => {
      if (!made.has(c.name))
        made.set(c.name, {
          clip: c,
          time: 0,
          weight: 0,
          playing: false,
          reset() {},
          play() {
            this.playing = true;
          },
          stop() {
            this.playing = false;
          },
          setEffectiveWeight(w) {
            this.weight = w;
          },
        });
      return made.get(c.name);
    },
    update() {
      this.updated++;
    },
  };
  const driven = new Map();
  poseMotions(
    mixer,
    ctx.anims.current,
    [
      { clip: 'Walk', at: 3, weight: 0.25 },
      { clip: 'Wave', at: 0.5, weight: 0.75 },
    ],
    driven,
  );
  assert.deepEqual(
    [
      made.get('Walk').time,
      made.get('Walk').weight,
      made.get('Walk').paused,
      made.get('Wave').weight,
      mixer.updated,
    ],
    [1, 0.25, true, 0.75, 1],
  );
  poseMotions(
    mixer,
    ctx.anims.current,
    [{ clip: 'Wave', at: 1, weight: 1 }],
    driven,
  );
  assert.deepEqual(
    [made.get('Walk').playing, made.get('Wave').playing, [...driven.keys()]],
    [false, true, ['Wave']],
  );
  poseMotions(mixer, ctx.anims.current, null, driven);
  assert.deepEqual([made.get('Wave').playing, driven.size], [false, 0]);
  applyOps(ctx, [{ t: 'tlDrop', kind: 'motion' }]);
  assert.equal(timelineOf(root).tracks['motion:scene:clip'], undefined);
});

test('the agent adds, keys, renames and plays timelines, and puts motions on the character’s row', () => {
  const ids = new Set(['p3']);
  const { ops, timeline, render } = cleanAgentOps(
    [
      { op: 'add_timeline', name: 'Open', seconds: 2, loop: false },
      {
        op: 'scene_key',
        timeline: 'Open',
        time: 1,
        part: 'p3',
        position: [0, 1, 0],
      },
      { op: 'scene_motion', time: 0, motion: 'Walk', seconds: 3, speed: 9 },
      { op: 'scene_delete_key', time: 0, motion: true, timeline: 't1' },
      { op: 'scene_clear', motion: true },
      { op: 'rename_timeline', timeline: 'Open', name: 'Door' },
      { op: 'delete_timeline', timeline: 't2' },
      {
        op: 'add_interaction',
        on: 'hover',
        part: 'p3',
        actions: [
          {
            do: 'timeline',
            timeline: 'Door',
            mode: 'play',
            repeat: 'loop',
            count: 500,
            delay: 0.2,
          },
        ],
      },
      { op: 'scene_timeline', timeline: 'Door', open: true, time: 0 },
      { op: 'render_video', timeline: 'Door', fps: 60 },
    ],
    ids,
    { viewer: { around: 0, height: 20, distance: 4, target: [0, 1, 0] } },
  );
  assert.deepEqual(ops.slice(0, 7), [
    { t: 'tlAdd', name: 'Open', set: { length: 2, loop: false } },
    {
      t: 'tlKey',
      kind: 'part',
      target: 'p3',
      prop: 'position',
      time: 1,
      value: [0, 1, 0],
      tl: 'Open',
    },
    {
      t: 'tlKey',
      kind: 'motion',
      time: 0,
      value: { clip: 'Walk', len: 3, speed: 4 },
    },
    {
      t: 'tlDel',
      kind: 'motion',
      target: 'scene',
      prop: 'clip',
      tl: 't1',
      time: 0,
    },
    { t: 'tlDrop', kind: 'motion' },
    { t: 'tlName', tl: 'Open', name: 'Door' },
    { t: 'tlRemove', tl: 't2' },
  ]);
  assert.deepEqual(ops[7].event.actions, [
    {
      do: 'timeline',
      delay: 0.2,
      repeat: 'loop',
      timeline: 'Door',
      mode: 'play',
      count: 100,
    },
  ]);
  assert.deepEqual(timeline, {
    time: 0,
    open: true,
    timeline: 'Door',
    scene: true,
  });
  assert.deepEqual(render, [
    {
      kind: 'video',
      camera: 'timeline',
      timeline: 'Door',
      fps: 60,
      format: 'mp4',
      size: 'hd',
      background: 'look',
    },
  ]);
  const rules = model3dRules();
  for (const w of [
    'add_timeline',
    'rename_timeline',
    'delete_timeline',
    'scene_motion',
    'sceneTimelines',
    'sceneTimelineOpen',
    '"do":"timeline"',
    '"mode":"play|reverse|pause|stop"',
  ])
    assert.ok(rules.includes(w), w);
});

test('its code carries every timeline, and says how each plays', () => {
  const { root, ctx, button } = scene();
  applyOps(ctx, [
    {
      t: 'tlKey',
      kind: 'part',
      target: button,
      prop: 'position',
      time: 1,
      value: [0, 1, 0],
    },
    { t: 'tlAdd', name: 'Open', set: { length: 2 } },
    {
      t: 'tlKey',
      tl: 'Open',
      kind: 'part',
      target: button,
      prop: 'scale',
      time: 2,
      value: [2, 2, 2],
    },
    { t: 'tlKey', tl: 'Open', kind: 'motion', time: 0, value: 'Wave' },
    { t: 'tlAdd', name: 'Empty' },
  ]);
  const data = sceneData(root.userData.fil);
  assert.deepEqual(
    data.timelines.map((t) => [t.id, t.name]),
    [['t1', 'Open']],
  );
  const text = sceneModule(data, {
    name: 'Box',
    parts: { [button]: 'Button' },
  });
  assert.match(
    text,
    /Its timeline Open, 2 s, looping, waiting for an interaction or view\.timelines\["Open"\]\.play\(\): Button \(scale\); the character \(Wave\)/,
  );
  assert.match(
    text,
    /Its timeline, 4 s, looping, from the start: Button \(position\)/,
  );
});
